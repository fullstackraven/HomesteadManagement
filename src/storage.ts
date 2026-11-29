import Dexie, { type Table } from 'dexie'
import { validDate, validItem } from './backup'
import { initialData, localDate, normalizePurchaseIntent, type Data, type Item, type Category, type Service, type Preferences, defaultPrefs } from './model'

interface Meta { id: 'inventory'; prefs: Preferences; deletedDefaults: string[] }
export class InventoryDatabase extends Dexie {
  items!: Table<Item, string>
  categories!: Table<Category, string>
  services!: Table<Service, string>
  meta!: Table<Meta, string>
  recovery!: Table<{ id: 'latest'; data: Data }, string>

  constructor(name = 'HomesteadManagement') {
    super(name)
    // Add schema changes as new versions and migrate them with Dexie upgrade callbacks.
    this.version(1).stores({ items: 'id,categoryId', categories: 'id', services: 'id,itemId', meta: 'id', recovery: 'id' })
    this.version(2).upgrade(async transaction => {
      await transaction.table<Item>('items').toCollection().modify({ plannedPurchase: false })
      await transaction.table<{ data: Data }>('recovery').toCollection().modify(snapshot => {
        snapshot.data.items = snapshot.data.items.map(normalizePurchaseIntent)
      })
    })
  }

  async read(): Promise<Data> {
    return this.transaction('r', [this.items, this.categories, this.services, this.meta], async () => {
      const [items, categories, services, meta] = await Promise.all([
        this.items.toArray(), this.categories.orderBy('id').toArray(), this.services.toArray(), this.meta.get('inventory'),
      ])
      items.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }))
      categories.sort((a, b) => a.order - b.order)
      return { items, categories, services, deletedDefaults: meta?.deletedDefaults ?? [], prefs: { ...defaultPrefs, ...meta?.prefs } }
    })
  }

  async initialize() {
    await this.transaction('rw', [this.items, this.categories, this.services, this.meta], async () => {
      if (!await this.meta.get('inventory')) await this.write(initialData())
    })
  }

  private async write(data: Data) {
    await Promise.all([this.items.clear(), this.categories.clear(), this.services.clear()])
    await Promise.all([
      this.items.bulkPut(data.items), this.categories.bulkPut(data.categories), this.services.bulkPut(data.services),
      this.meta.put({ id: 'inventory', prefs: data.prefs, deletedDefaults: data.deletedDefaults }),
    ])
  }

  async replace(data: Data) {
    await this.transaction('rw', [this.items, this.categories, this.services, this.meta, this.recovery], async () => {
      await this.recovery.put({ id: 'latest', data: await this.read() })
      await this.write(data)
    })
  }

  async preferences(patch: Partial<Preferences>) {
    await this.transaction('rw', this.meta, async () => {
      const meta = await this.meta.get('inventory')
      if (!meta) throw new Error('Inventory has not initialized.')
      await this.meta.put({ ...meta, prefs: { ...meta.prefs, ...patch } })
    })
  }

  async patchItem(id: string, patch: Partial<Item>) {
    if (!await this.items.update(id, { ...patch, modified: new Date().toISOString() })) throw new Error('This equipment record was removed.')
  }

  async saveItem(item: Item, service?: Service) {
    await this.transaction('rw', this.items, this.categories, this.services, async () => {
      if (!validItem(item)) throw new Error('This equipment record contains invalid fields.')
      if (!await this.categories.get(item.categoryId)) throw new Error('Choose an existing category.')
      await this.items.put({ ...item, modified: new Date().toISOString() })
      if (service) await this.services.add(service)
    })
  }

  async mergeItems(sourceId: string, targetId: string) {
    await this.transaction('rw', this.items, this.services, async () => {
      const [source, target] = await this.items.bulkGet([sourceId, targetId])
      if (!source || !target || sourceId === targetId || source.archived || target.archived ||
          source.status === 'Not Applicable' || target.status === 'Not Applicable') {
        throw new Error('Choose two different active, applicable equipment records.')
      }
      const merged: Item = { ...target, modified: new Date().toISOString() }
      for (const key of ['location', 'brand', 'model', 'serial', 'purchaseDate', 'condition', 'lastService', 'nextService', 'serviceNotes'] as const) {
        if (!merged[key]) merged[key] = source[key]
      }
      for (const key of ['quantity', 'desired', 'purchasePrice', 'replacementCost', 'estimatedCost', 'interval'] as const) {
        if (merged[key] === null) merged[key] = source[key]
      }
      if (source.status === 'Owned' || target.status === 'Unreviewed') merged.status = source.status
      merged.plannedPurchase = target.plannedPurchase || source.plannedPurchase
      if (source.plannedPurchase && !target.plannedPurchase) merged.desired = source.desired
      merged.pinned = target.pinned || source.pinned
      if (source.notes.trim() && source.notes !== target.notes) {
        merged.notes = [target.notes, `From ${source.name}:\n${source.notes}`].filter(Boolean).join('\n\n')
      }
      await this.items.put(merged)
      await this.items.update(sourceId, { archived: true, plannedPurchase: false, modified: merged.modified })
      await this.services.where('itemId').equals(sourceId).modify({ itemId: targetId })
    })
  }

  async removeItem(item: Item) {
    await this.transaction('rw', [this.items, this.services, this.meta], async () => {
      if (item.catalog) {
        const meta = await this.meta.get('inventory')
        if (meta) await this.meta.put({ ...meta, deletedDefaults: [...new Set([...meta.deletedDefaults, item.id])] })
      }
      await this.services.where('itemId').equals(item.id).delete()
      await this.items.delete(item.id)
    })
  }

  async recordPurchase(id: string, quantity: number, purchaseDate: string, purchasePrice: number | null) {
    await this.transaction('rw', this.items, async () => {
      const item = await this.items.get(id)
      if (!item || !item.plannedPurchase || item.archived || item.status === 'Not Applicable') {
        throw new Error('This item is no longer planned for purchase.')
      }
      const next: Item = {
        ...item, quantity, purchaseDate, purchasePrice, status: 'Owned',
        plannedPurchase: item.desired !== null && quantity < item.desired,
        modified: new Date().toISOString(),
      }
      if (!validItem(next) || quantity <= (item.quantity ?? 0) || !validDate(purchaseDate) || purchaseDate > localDate()) {
        throw new Error('Enter an increased total quantity, a valid date and an optional unit price.')
      }
      await this.items.put(next)
    })
  }

  async saveCategory(name: string, id?: string, expand = false) {
    return this.transaction('rw', this.categories, this.meta, async () => {
      const trimmed = name.trim()
      if (!trimmed) throw new Error('Enter a list name.')
      const categories = await this.categories.toArray()
      if (categories.some(category => category.id !== id && category.name.trim().toLowerCase() === trimmed.toLowerCase())) {
        throw new Error('A list with that name already exists.')
      }
      const current = categories.find(category => category.id === id)
      if (id && !current) throw new Error('This list was removed.')
      const category = current ? { ...current, name: trimmed } : {
        id: crypto.randomUUID(), name: trimmed, archived: false, order: Math.max(-1, ...categories.map(c => c.order)) + 1,
      }
      await this.categories.put(category)
      if (expand) {
        const meta = await this.meta.get('inventory')
        if (meta) await this.meta.put({ ...meta, prefs: { ...meta.prefs, expanded: [...new Set([...meta.prefs.expanded, category.id])] } })
      }
      return category
    })
  }

  async moveCategory(id: string, offset: -1 | 1) {
    await this.transaction('rw', this.categories, async () => {
      const categories = (await this.categories.toArray()).sort((a, b) => a.order - b.order)
      const index = categories.findIndex(category => category.id === id)
      const target = index + offset
      if (index < 0 || target < 0 || target >= categories.length) return
      const [category] = categories.splice(index, 1)
      categories.splice(target, 0, category)
      await this.categories.bulkPut(categories.map((value, order) => ({ ...value, order })))
    })
  }

  async removeCategory(id: string, destination: string) {
    await this.transaction('rw', this.categories, this.items, async () => {
      const target = await this.categories.get(destination)
      if (id === destination || !target || target.archived) throw new Error('Choose a different active category for this equipment.')
      await this.items.where('categoryId').equals(id).modify({ categoryId: destination, modified: new Date().toISOString() })
      await this.categories.delete(id)
    })
  }

  async restoreCatalog() {
    await this.transaction('rw', this.items, this.categories, this.meta, async () => {
      const defaults = initialData()
      const categories = await this.categories.toArray()
      const ids = new Set(categories.map(category => category.id))
      let nextOrder = Math.max(-1, ...categories.map(category => category.order)) + 1
      await this.categories.bulkAdd(defaults.categories.filter(c => !ids.has(c.id)).map(c => ({ ...c, order: nextOrder++ })))
      const existing = new Set(await this.items.toCollection().primaryKeys())
      await this.items.bulkAdd(defaults.items.filter(item => !existing.has(item.id)))
      await this.meta.update('inventory', { deletedDefaults: [] })
    })
  }
}
export const db = new InventoryDatabase()
