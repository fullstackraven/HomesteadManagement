import type { Sale, SaleFields } from './sales'
import Dexie, { type Table } from 'dexie'
import { validDate, validEvent, validItem, validPurchase, validSale } from './backup'
import { applyService } from './calendar'
import { eventFields, migrateEvent, occurrenceAt, reviseSeries } from './recurrence'
import { currentPurchase, legacyLedger, MAX_PURCHASE_VALUE, synchronizePurchaseSummaries } from './purchaseLedger'
import { itemTypeDefaults, initialData, localDate, normalizePurchaseIntent, type Data, type Item, type Category, type Service, type ManualEvent, type LegacyEvent, type EventFields, type EventScope, type OccurrenceException, type LegacyPurchase, type PurchaseTransaction, type Priority, type Preferences, defaultPrefs } from './model'

export type PurchaseFields = Pick<PurchaseTransaction, 'date' | 'quantity' | 'price' | 'retailer' | 'notes'>
type PurchaseTarget = { item: Item; create: boolean }

interface Meta { id: 'inventory'; prefs: Preferences; deletedDefaults: string[] }
export class InventoryDatabase extends Dexie {
  items!: Table<Item, string>
  categories!: Table<Category, string>
  services!: Table<Service, string>
  events!: Table<ManualEvent, string>
  purchases!: Table<PurchaseTransaction, string>
  sales!: Table<Sale, string>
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
    this.version(3).stores({ events: 'id,itemId', purchases: 'id,itemId' }).upgrade(transaction =>
      transaction.table<{ data: Data }>('recovery').toCollection().modify(snapshot => {
        snapshot.data.events = []
        snapshot.data.purchases = []
      }))
    this.version(4).upgrade(async transaction => {
      const events = transaction.table<LegacyEvent>('events')
      const records = await events.toArray()
      await transaction.table<ManualEvent>('events').bulkPut(records.map(migrateEvent))
      await transaction.table<{ data: Omit<Data, 'events'> & { events: LegacyEvent[] } }>('recovery')
        .toCollection().modify(snapshot => { Object.assign(snapshot.data, { events: snapshot.data.events.map(migrateEvent) }) })
    })
    this.version(5).upgrade(async transaction => {
      const [items, categories, history] = await Promise.all([
        transaction.table<Item>('items').toArray(), transaction.table<Category>('categories').toArray(),
        transaction.table<LegacyPurchase>('purchases').toArray(),
      ])
      const purchases = legacyLedger(items, categories, history)
      await transaction.table<PurchaseTransaction>('purchases').bulkPut(purchases)
      await transaction.table<Item>('items').bulkPut(synchronizePurchaseSummaries(items, purchases))
      await transaction.table<{ data: Omit<Data, 'purchases'> & { purchases: LegacyPurchase[] } }>('recovery')
        .toCollection().modify(snapshot => {
          const records = legacyLedger(snapshot.data.items, snapshot.data.categories, snapshot.data.purchases)
          Object.assign(snapshot.data, { items: synchronizePurchaseSummaries(snapshot.data.items, records), purchases: records })
        })
    })
    this.version(6).stores({ sales: 'id,itemId,date' }).upgrade(async transaction => {
      await transaction.table<Meta>('meta').toCollection().modify(meta => {
        if (String(meta.prefs.page) === 'Purchases') meta.prefs.page = 'Transactions'
      })
      await transaction.table<{ data: Data }>('recovery').toCollection().modify(snapshot => {
        snapshot.data.sales = []
        if (String(snapshot.data.prefs.page) === 'Purchases') snapshot.data.prefs.page = 'Transactions'
      })
    })
    this.version(7).upgrade(async transaction => {
      await transaction.table<Item>('items').toCollection().modify(itemTypeDefaults)
      await transaction.table<{ data: Data }>('recovery').toCollection().modify(snapshot => {
        snapshot.data.items = snapshot.data.items.map(item => ({ ...item, ...itemTypeDefaults }))
      })
    })
  }

  async read(): Promise<Data> {
    return this.transaction('r', [this.items, this.categories, this.services, this.events, this.purchases, this.sales, this.meta], async () => {
      const [items, categories, services, events, purchases, sales, meta] = await Promise.all([
        this.items.toArray(), this.categories.orderBy('id').toArray(), this.services.toArray(), this.events.toArray(), this.purchases.toArray(), this.sales.toArray(), this.meta.get('inventory'),
      ])
      items.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }))
      categories.sort((a, b) => a.order - b.order)
      return { items, categories, services, events, purchases, sales, deletedDefaults: meta?.deletedDefaults ?? [], prefs: { ...defaultPrefs, ...meta?.prefs } }
    })
  }

  async initialize() {
    await this.transaction('rw', [this.items, this.categories, this.services, this.events, this.purchases, this.sales, this.meta], async () => {
      if (!await this.meta.get('inventory')) await this.write(initialData())
    })
  }

  private async write(data: Data) {
    await Promise.all([this.items.clear(), this.categories.clear(), this.services.clear(), this.events.clear(), this.purchases.clear(), this.sales.clear()])
    await Promise.all([
      this.items.bulkPut(data.items), this.categories.bulkPut(data.categories), this.services.bulkPut(data.services),
      this.events.bulkPut(data.events), this.purchases.bulkPut(data.purchases), this.sales.bulkPut(data.sales),
      this.meta.put({ id: 'inventory', prefs: data.prefs, deletedDefaults: data.deletedDefaults }),
    ])
  }

  async replace(data: Data) {
    await this.transaction('rw', [this.items, this.categories, this.services, this.events, this.purchases, this.sales, this.meta, this.recovery], async () => {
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

  async saveItem(item: Item, service?: Service, baseline?: Pick<Item, 'purchaseDate' | 'purchasePrice'>) {
    await this.transaction('rw', [this.items, this.categories, this.services, this.purchases], async () => {
      if (!validItem(item)) throw new Error('This equipment record contains invalid fields.')
      const category = await this.categories.get(item.categoryId)
      if (!category) throw new Error('Choose an existing category.')
      const current = await this.items.get(item.id)
      const previous = baseline ?? current
      const latest = await this.latestPurchase(item.id)
      if (item.purchaseDate !== (previous?.purchaseDate ?? '') || item.purchasePrice !== (previous?.purchasePrice ?? null)) {
        if (!item.purchaseDate && latest) throw new Error('Delete the dated transaction in Purchase History to remove it.')
        if (baseline && current && (baseline.purchaseDate !== current.purchaseDate || baseline.purchasePrice !== current.purchasePrice)) {
          throw new Error('The latest purchase changed. Reopen equipment before editing it.')
        }
        if (item.purchaseDate) {
          if (item.purchaseDate > localDate()) throw new Error('Purchase dates must be today or earlier.')
          await this.purchases.put(latest ? { ...latest, date: item.purchaseDate, price: item.purchasePrice } :
            await this.newTransaction(item, category.name, { date: item.purchaseDate, price: item.purchasePrice, quantity: null, retailer: '', notes: '' }))
        }
      }
      const summary = await this.latestPurchase(item.id)
      const withPurchase = summary ? { ...item, purchaseDate: summary.date, purchasePrice: summary.price } :
        previous && baseline && item.purchaseDate === baseline.purchaseDate && item.purchasePrice === baseline.purchasePrice && current
          ? { ...item, purchaseDate: current.purchaseDate, purchasePrice: current.purchasePrice } : item
      const update = service ? applyService(withPurchase, service) : withPurchase
      if (service && (!validDate(service.date) || service.date > localDate() || service.itemId !== item.id)) {
        throw new Error('Enter a valid service date no later than today.')
      }
      if (service && item.lastService !== update.lastService) await this.preserveLegacyService(item, item.id)
      await this.items.put({ ...update, modified: new Date().toISOString() })
      if (service) await this.services.add(service)
    })
  }

  async scheduleService(id: string, date: string) {
    if (date && !validDate(date)) throw new Error('Enter a valid service date.')
    await this.transaction('rw', this.items, async () => {
      const item = await this.items.get(id)
      if (!item || item.archived || item.status === 'Not Applicable') throw new Error('Choose active equipment.')
      await this.patchItem(id, { nextService: date })
    })
  }

  async completeService(id: string, expectedDate: string, service: Service) {
    await this.transaction('rw', [this.items, this.categories, this.services, this.purchases], async () => {
      const item = await this.items.get(id)
      if (!item || item.archived || item.status === 'Not Applicable' || item.nextService !== expectedDate || service.date < item.lastService) {
        throw new Error('This maintenance schedule has changed.')
      }
      await this.saveItem(item, service)
    })
  }

  private async validateEventLink(event: EventFields) {
    if (!event.itemId) return
    const item = await this.items.get(event.itemId)
    if (!item || (event.type === 'Maintenance' && (item.archived || item.status === 'Not Applicable'))) {
      throw new Error('Choose active equipment for this event.')
    }
  }

  async saveEvent(event: ManualEvent) {
    await this.transaction('rw', this.events, this.items, async () => {
      if (!validEvent(event)) throw new Error('Enter valid Calendar event details.')
      await this.validateEventLink(event)
      await this.events.add(event)
    })
  }

  async editEvent(id: string, index: number, scope: EventScope, draft: ManualEvent) {
    await this.transaction('rw', this.events, this.items, async () => {
      const series = await this.events.get(id)
      const current = series && occurrenceAt(series, index)
      if (!series || !current || current.status === 'completed' || current.status === 'skipped') {
        throw new Error('This occurrence can no longer be edited.')
      }
      if (!validEvent(draft)) throw new Error('Enter valid Calendar event details.')
      await this.validateEventLink(draft)
      if (scope === 'one' && series.recurrence) {
        await this.events.put({ ...series, exceptions: [...series.exceptions.filter(e => e.index !== index),
          { kind: 'override', index, scheduledDate: current.scheduledDate, event: eventFields(draft) }] })
      } else if (scope === 'future' && index > 0 && series.recurrence) {
        const successor = reviseSeries({ ...draft, id: crypto.randomUUID() }, series, index, scope)
        await this.events.put({ ...series, cutoff: index, exceptions: series.exceptions.filter(e => e.index < index) })
        await this.events.add(successor)
      } else {
        await this.events.put(reviseSeries({ ...draft, id }, series, index, scope))
      }
    })
  }

  async completeEvent(id: string, index: number, completedDate: string, completionNotes = '', correct = false, expectedDate?: string) {
    await this.transaction('rw', this.events, async () => {
      if (!validDate(completedDate) || completedDate > localDate()) throw new Error('Enter a completion date no later than today.')
      const series = await this.events.get(id)
      const current = series && occurrenceAt(series, index)
      if (!series || !current || (expectedDate && expectedDate !== current.scheduledDate)) {
        throw new Error('This occurrence has changed. Reopen it to try again.')
      }
      if (current.status === 'completed' && !correct) return
      if (current.status !== 'scheduled' && !(correct && current.status === 'completed')) {
        throw new Error('Only the current scheduled occurrence can be completed.')
      }
      if (series.recurrence?.basis === 'completion' && series.exceptions.some(e =>
        e.kind === 'complete' && ((e.index < index && e.completedDate > completedDate) ||
          (e.index > index && e.completedDate < completedDate)))) {
        throw new Error('The completion date must stay in order with the recorded history.')
      }
      const completion: OccurrenceException = { kind: 'complete', index, scheduledDate: current.scheduledDate,
        event: current.event, completedDate, completionNotes }
      await this.events.put({ ...series, exceptions: [...series.exceptions.filter(e => e.index !== index), completion] })
    })
  }

  async removeEvent(id: string, index: number, scope: EventScope, skip = false) {
    await this.transaction('rw', this.events, async () => {
      const series = await this.events.get(id)
      const current = series && occurrenceAt(series, index)
      if (!series || !current) return
      if (scope === 'one' && current.status === 'completed') throw new Error('Completed history is preserved.')
      if (!series.recurrence && !series.exceptions.length) { await this.events.delete(id); return }
      if (scope === 'one') {
        await this.events.put({ ...series, exceptions: [...series.exceptions.filter(e => e.index !== index),
          { kind: skip ? 'skip' : 'delete', index, scheduledDate: current.scheduledDate }] })
      } else {
        const cutoff = scope === 'series' ? 0 : index
        await this.events.put({ ...series, cutoff, exceptions: series.exceptions.filter(e => e.kind === 'complete' || e.index < cutoff) })
      }
    })
  }

  private async relinkEvents(previous: Item, destination: Item | null) {
    const reassign = <T extends EventFields>(event: T): T => event.itemId === previous.id
      ? { ...event, itemId: destination?.id ?? null, equipmentName: destination?.name ?? previous.name } : event
    const changed = (await this.events.toArray()).filter(series => series.itemId === previous.id ||
      series.exceptions.some(exception => 'event' in exception && exception.event.itemId === previous.id))
    await this.events.bulkPut(changed.map(series => ({
      ...reassign(series), exceptions: series.exceptions.map(exception => 'event' in exception
        ? { ...exception, event: reassign(exception.event) } : exception),
    })))
  }

  private async preserveLegacyService(item: Item, destination: string | null, other?: Item) {
    if (!item.lastService || item.lastService === other?.lastService) return
    const ids = other ? [item.id, other.id] : [item.id]
    const matching = await this.services.where('itemId').anyOf(ids).filter(service => service.date === item.lastService).first()
    if (!matching) await this.services.add({ id: crypto.randomUUID(), itemId: destination, equipmentName: item.name,
      date: item.lastService, notes: '', cost: null, hours: null })
  }

  async mergeItems(sourceId: string, targetId: string) {
    await this.transaction('rw', [this.items, this.services, this.events, this.purchases, this.sales], async () => {
      const [source, target] = await this.items.bulkGet([sourceId, targetId])
      if (!source || !target || sourceId === targetId || source.archived || target.archived ||
          source.status === 'Not Applicable' || target.status === 'Not Applicable') {
        throw new Error('Choose two different active, applicable equipment records.')
      }
      const merged: Item = { ...target, modified: new Date().toISOString() }
      for (const key of ['location', 'brand', 'model', 'serial', 'condition', 'lastService', 'nextService', 'serviceNotes'] as const) {
        if (!merged[key]) merged[key] = source[key]
      }
      for (const key of ['quantity', 'desired', 'replacementCost', 'estimatedCost', 'interval'] as const) {
        if (merged[key] === null) merged[key] = source[key]
      }
      if (source.status === 'Owned' || target.status === 'Unreviewed') merged.status = source.status
      merged.plannedPurchase = target.plannedPurchase || source.plannedPurchase
      if (source.plannedPurchase && !target.plannedPurchase) merged.desired = source.desired
      merged.pinned = target.pinned || source.pinned
      if (source.notes.trim() && source.notes !== target.notes) {
        merged.notes = [target.notes, `From ${source.name}:\n${source.notes}`].filter(Boolean).join('\n\n')
      }
      if (target.lastService) await this.preserveLegacyService(source, targetId, target)
      await this.purchases.where('itemId').equals(sourceId).modify({ itemId: targetId })
      // Merge does not add the source stock balance. Prior sale adjustments cannot be replayed against the target.
      await this.sales.where('itemId').equals(sourceId).modify({ itemId: null })
      await this.relinkEvents(source, target)
      if (!merged.purchaseDate && merged.purchasePrice === null && !source.purchaseDate) merged.purchasePrice = source.purchasePrice
      await this.items.put(merged)
      if (await this.latestPurchase(merged.id)) await this.updatePurchaseSummary(merged)
      await this.items.update(sourceId, { archived: true, plannedPurchase: false, purchaseDate: '', purchasePrice: source.purchaseDate ? null : source.purchasePrice, lastService: '', nextService: '', modified: merged.modified })
      await this.services.where('itemId').equals(sourceId).modify({ itemId: targetId })
    })
  }

  async removeItem(item: Item) {
    await this.transaction('rw', [this.items, this.services, this.events, this.purchases, this.sales, this.meta], async () => {
      if (item.catalog) {
        const meta = await this.meta.get('inventory')
        if (meta) await this.meta.put({ ...meta, deletedDefaults: [...new Set([...meta.deletedDefaults, item.id])] })
      }
      const current = await this.items.get(item.id)
      if (!current) return
      await this.preserveLegacyService(current, null)
      await this.services.where('itemId').equals(item.id).modify({ itemId: null, equipmentName: current.name })
      await this.purchases.where('itemId').equals(item.id).modify({ itemId: null })
      await this.sales.where('itemId').equals(item.id).modify({ itemId: null })
      await this.relinkEvents(current, null)
      await this.items.delete(item.id)
    })
  }

  async saveSale(id: string, fields: SaleFields, expectedModified?: string) {
    return this.transaction('rw', [this.items, this.categories, this.sales], async () => {
      const existing = await this.sales.get(id)
      if (existing?.modified !== expectedModified) throw new Error('This sale changed. Reopen it before saving.')
      if (existing && existing.itemId !== fields.itemId) throw new Error('The associated inventory item cannot be changed.')
      const item = fields.itemId ? await this.items.get(fields.itemId) : undefined
      if (fields.itemId && !item) throw new Error('The inventory item is unavailable.')
      const category = item ? await this.categories.get(item.categoryId) : undefined
      const now = new Date(Math.max(Date.now(), existing ? Date.parse(existing.modified) + 1 : 0)).toISOString()
      const record: Sale = { ...fields, id, itemName: existing?.itemName ?? item?.name ?? fields.itemName.trim(),
        itemType: existing?.itemType ?? item?.type ?? fields.itemType, categoryName: existing?.categoryName ?? category?.name ?? '',
        created: existing?.created ?? now, modified: now }
      if (!validSale(record) || record.date > localDate()) throw new Error('Enter a name, a sale date no later than today, and a positive quantity.')
      const before = existing?.adjusted ? existing.quantity : 0
      const after = record.adjusted ? record.quantity : 0
      if (before !== after) {
        if (existing?.adjusted && item && existing.itemType !== item.type) throw new Error('Restore the original item type before correcting its stock adjustment.')
        await this.adjustSaleStock(item, before - after)
      }
      else if (!existing && after && !item) throw new Error('Choose inventory to adjust stock.')
      if (existing) await this.sales.put(record)
      else await this.sales.add(record)
      return record
    })
  }

  async removeSale(record: Sale, reverse: boolean) {
    await this.transaction('rw', [this.items, this.sales], async () => {
      const current = await this.sales.get(record.id)
      if (current?.modified !== record.modified) throw new Error('This sale changed. Reopen it before deleting.')
      if (reverse && current.adjusted) {
        const item = current.itemId ? await this.items.get(current.itemId) : undefined
        if (item && current.itemType !== item.type) throw new Error('Restore the original item type before reversing its stock adjustment.')
        await this.adjustSaleStock(item, current.quantity)
      }
      await this.sales.delete(record.id)
    })
  }

  private async adjustSaleStock(item: Item | undefined, delta: number) {
    if (!item || item.archived || item.status === 'Not Applicable' || item.quantity === null) {
      throw new Error('Restore the linked item and enter its current quantity before adjusting stock. Historical sales can be edited without changing stock.')
    }
    const quantity = item.quantity + delta
    if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > MAX_PURCHASE_VALUE) {
      throw new Error('This adjustment exceeds the available stock or quantity limit.')
    }
    await this.patchItem(item.id, { quantity, status: quantity > 0 ? 'Owned' : 'Unreviewed' })
  }

  private async latestPurchase(itemId: string) {
    return currentPurchase(await this.purchases.where('itemId').equals(itemId).toArray())
  }

  private async updatePurchaseSummary(item: Item) {
    const latest = await this.latestPurchase(item.id)
    await this.items.update(item.id, {
      purchaseDate: latest?.date ?? '', purchasePrice: latest?.price ?? null, modified: new Date().toISOString(),
    })
  }

  private async newTransaction(item: Item, categoryName: string, fields: PurchaseFields): Promise<PurchaseTransaction> {
    const sameItem = await this.purchases.where('itemId').equals(item.id).toArray()
    const newestTime = sameItem.reduce((latest, purchase) => Math.max(latest, Date.parse(purchase.recordedAt) || 0), 0)
    return { ...fields, id: crypto.randomUUID(), itemId: item.id, equipmentName: item.name,
      categoryName, recordedAt: new Date(Math.max(Date.now(), newestTime + 1)).toISOString() }
  }

  private async purchaseTarget(target: PurchaseTarget) {
    const existing = await this.items.get(target.item.id)
    const item = existing ?? (target.create ? { ...target.item, name: target.item.name.trim() } : undefined)
    if (!item || !validItem(item)) throw new Error('Choose equipment or enter a name and category.')
    const category = await this.categories.get(item.categoryId)
    if (!category || (!existing && category.archived)) throw new Error('Choose an active category for new equipment.')
    if (!existing) await this.items.add(item)
    return { item, categoryName: category.name }
  }

  private validateTransaction(record: PurchaseTransaction) {
    if (!validPurchase(record) || !validDate(record.date) || record.date > localDate()) {
      throw new Error('Enter a purchase date no later than today, a valid quantity and an optional unit price.')
    }
  }

  private async reconcileStock(item: Item, quantity: number) {
    if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > MAX_PURCHASE_VALUE) throw new Error('Enter a valid current stock quantity.')
    const status = item.archived || item.status === 'Not Applicable' ? item.status : quantity > 0 ? 'Owned' : 'Needed'
    await this.patchItem(item.id, {
      quantity, status, plannedPurchase: item.plannedPurchase && (item.desired === null
        ? quantity <= (item.quantity ?? 0) : quantity < item.desired),
    })
  }

  async planPurchase(target: PurchaseTarget, remaining: number, estimate: number | null, priority: Priority) {
    await this.transaction('rw', [this.items, this.categories], async () => {
      const { item } = await this.purchaseTarget(target)
      const next = { ...item, desired: (item.quantity ?? 0) + remaining, estimatedCost: estimate, priority, plannedPurchase: true }
      if (item.archived || item.status === 'Not Applicable' || !Number.isSafeInteger(remaining) || remaining < 1 || !validItem(next)) {
        throw new Error('Choose active equipment and enter a valid outstanding quantity and estimate.')
      }
      await this.patchItem(item.id, { desired: next.desired, estimatedCost: estimate, priority, plannedPurchase: true })
    })
  }

  async recordPurchase(target: PurchaseTarget, fields: PurchaseFields, addStock: boolean, previousStock?: number) {
    return this.transaction('rw', [this.items, this.categories, this.purchases], async () => {
      const { item, categoryName } = await this.purchaseTarget(target)
      const record = await this.newTransaction(item, categoryName, fields)
      this.validateTransaction(record)
      if (fields.quantity === null) throw new Error('Enter the quantity purchased in this transaction.')
      if (addStock && (item.archived || item.status === 'Not Applicable')) throw new Error('Restore this equipment before adding inventory units.')
      await this.purchases.add(record)
      if (addStock) {
        const starting = item.quantity ?? (item.status === 'Owned' ? previousStock : 0)
        if (starting === undefined || !Number.isSafeInteger(starting) || starting < 0) {
          throw new Error('Enter the known quantity owned before adding the purchased units.')
        }
        await this.reconcileStock(item, starting + fields.quantity)
      }
      await this.updatePurchaseSummary(item)
      return record
    })
  }

  async editPurchase(id: string, fields: PurchaseFields, stock?: number) {
    return this.transaction('rw', [this.items, this.purchases], async () => {
      const previous = await this.purchases.get(id)
      if (!previous) throw new Error('This purchase was removed.')
      const record = { ...previous, ...fields }
      this.validateTransaction(record)
      await this.purchases.put(record)
      const item = previous.itemId ? await this.items.get(previous.itemId) : undefined
      if (stock !== undefined && !item) throw new Error('This purchase has no linked equipment to reconcile.')
      if (item) {
        if (stock !== undefined) await this.reconcileStock(item, stock)
        await this.updatePurchaseSummary(item)
      }
      return record
    })
  }

  async deletePurchase(id: string, stock?: number) {
    await this.transaction('rw', [this.items, this.purchases], async () => {
      const record = await this.purchases.get(id)
      if (!record) return
      const item = record.itemId ? await this.items.get(record.itemId) : undefined
      if (stock !== undefined && !item) throw new Error('This purchase has no linked equipment to reconcile.')
      await this.purchases.delete(id)
      if (item) {
        if (stock !== undefined) await this.reconcileStock(item, stock)
        await this.updatePurchaseSummary(item)
      }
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

  async saveCategoryOrder(order: string[], previous: string[]) {
    await this.transaction('rw', this.categories, async () => {
      const categories = (await this.categories.orderBy('id').toArray()).sort((a, b) => a.order - b.order)
      const active = categories.filter(category => !category.archived)
      if (active.length !== previous.length || active.some((category, index) => category.id !== previous[index])) {
        throw new Error('The list order changed elsewhere. Cancel and reopen Edit to try again.')
      }
      if (order.length !== active.length || new Set(order).size !== order.length ||
          order.some(id => !previous.includes(id))) throw new Error('The new list order is incomplete.')
      // Keep archived lists in their relative slots and repair duplicate order values from older backups.
      let next = 0
      await this.categories.bulkUpdate(categories.map((category, index) => ({
        key: category.archived ? category.id : order[next++],
        changes: { order: index },
      })))
    })
  }

  async removeCategory(id: string, destination?: string) {
    await this.transaction('rw', this.categories, this.items, async () => {
      if (!destination) {
        if (await this.items.where('categoryId').equals(id).count()) throw new Error('Move the equipment before deleting this list.')
        await this.categories.delete(id)
        return
      }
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
