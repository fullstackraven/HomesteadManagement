import { catalogCandidates, catalogState, mergeEvidence, mergedItem, type MergeChoices } from './organization'
import { batchDepartures, type BatchDeparture, type SelectedRecipient } from './batchLifecycle'
import { sportsAdditions } from './sportsCatalog'
import { seasonalYear } from './seasonal/timing'
import { defaultPlanner, type PlannerData } from './seasonal/model'
import { annualStatus, validPlanner } from './seasonal/state'
import { activeLivestock, departureStatus, intendedPurposes, type IntendedPurpose, livestockDefaults, validAncestry, livestockParent, movementDelta, type BirthDestination, type HealthRecord, type MovementRecord, type LivestockRecord, type LifeStatus } from './livestock'
import { previewLivestockConversion } from './livestockConversion'
import { type UnitBatch } from './inventoryGroups'
import type { Sale, SaleFields } from './sales'
import Dexie, { type Table } from 'dexie'
import { backup, deletionConflicts, prepareDeletionRecovery, validatedBackup, validDate, validEvent, validItem, validPurchase, validSale, validLivestockRecord } from './backup'
import { applyService } from './calendar'
import { eventFields, migrateEvent, occurrenceAt, occurrences, reviseSeries } from './recurrence'
import { currentPurchase, legacyLedger, MAX_PURCHASE_VALUE, synchronizePurchaseSummaries } from './purchaseLedger'
import { itemTypeDefaults, newItem, initialData, localDate, normalizePurchaseIntent, type Data, type InventoryLocation, type Item, type Category, type Subcategory, type Service, type ManualEvent, type LegacyEvent, type EventFields, type EventScope, type OccurrenceException, type LegacyPurchase, type PurchaseTransaction, type Priority, type Preferences, collectionBalances, currentQuantity, groupMember, individualCollection, managedGroup, stockReasons, type StockReason, type TrackingMode, defaultPrefs } from './model'

export type PurchaseFields = Pick<PurchaseTransaction, 'date' | 'quantity' | 'price' | 'retailer' | 'notes'>
type PurchaseTarget = { item: Item; create: boolean }

interface Meta { id: 'inventory'; locations?: InventoryLocation[]; replacementToken?: string; sportsCatalogApplied?: boolean; planner?: PlannerData; prefs: Preferences; deletedDefaults: string[] }
export class InventoryDatabase extends Dexie {
  private readonly itemTokens = new WeakMap<Item, string>()
  items!: Table<Item, string>
  categories!: Table<Category, string>
  subcategories!: Table<Subcategory, string>
  services!: Table<Service, string>
  events!: Table<ManualEvent, string>
  purchases!: Table<PurchaseTransaction, string>
  sales!: Table<Sale, string>
  livestockRecords!: Table<LivestockRecord, string>
  meta!: Table<Meta, string>
  recovery!: Table<{ id: 'latest' | 'integrity'; data: Data }, string>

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
    this.version(8).stores({ livestockRecords: 'id,itemId' }).upgrade(async transaction => {
      function addProfile(item: Item): Item {
        return { ...item, livestock: item.livestock ?? (item.type === 'Livestock' ? {
          ...livestockDefaults, tracking: item.quantity === 1 ? 'Individual' : 'Group',
        } : null) }
      }
      await transaction.table<Item>('items').toCollection().modify(item => { item.livestock = addProfile(item).livestock })
      await transaction.table<{ data: Data }>('recovery').toCollection().modify(snapshot => {
        snapshot.data.items = snapshot.data.items.map(addProfile)
        snapshot.data.livestockRecords = []
      })
    })
    this.version(9).stores({ subcategories: 'id,parentId' }).upgrade(transaction =>
      transaction.table<{ data: Data }>('recovery').toCollection().modify(snapshot => {
        snapshot.data.subcategories = []
        snapshot.data.prefs.expandedSubcategories = []
        snapshot.data.prefs.showInactiveLivestock = false
      }))
    this.version(10).upgrade(transaction => transaction.table<{ data: Data }>('recovery').toCollection()
      .modify(snapshot => { snapshot.data.planner = defaultPlanner() }))
  }

  async read(): Promise<Data> {
    return this.transaction('r', [this.items, this.categories, this.services, this.events, this.purchases, this.sales, this.livestockRecords, this.subcategories, this.meta], async () => {
      const [items, categories, services, events, purchases, sales, livestockRecords, subcategories, meta] = await Promise.all([
        this.items.toArray(), this.categories.orderBy('id').toArray(), this.services.toArray(), this.events.toArray(), this.purchases.toArray(), this.sales.toArray(), this.livestockRecords.toArray(), this.subcategories.toArray(), this.meta.get('inventory'),
      ])
      for (const item of items) this.itemTokens.set(item, meta?.replacementToken ?? '')
      items.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }))
      categories.sort((a, b) => a.order - b.order)
      subcategories.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
      return { ...(meta?.locations !== undefined && { locations: meta.locations }), ...(meta?.sportsCatalogApplied !== undefined && { sportsCatalogApplied: meta.sportsCatalogApplied }), planner: meta?.planner ?? defaultPlanner(), items, categories, subcategories, services, events, purchases, sales, livestockRecords, deletedDefaults: meta?.deletedDefaults ?? [], prefs: { ...defaultPrefs, ...meta?.prefs } }
    })
  }

  async initialize() {
    await this.transaction('rw', [this.items, this.categories, this.services, this.events, this.purchases, this.sales, this.livestockRecords, this.subcategories, this.meta], async () => {
      const meta = await this.meta.get('inventory')
      if (!meta) await this.write(initialData())
      else if (!meta.sportsCatalogApplied) {
        const state = await this.read()
        const additions = sportsAdditions(state, newItem)
        await this.categories.bulkAdd(additions.categories)
        await this.subcategories.bulkAdd(additions.subcategories)
        await this.items.bulkAdd(additions.items)
        await this.meta.update('inventory', { sportsCatalogApplied: true })
      }
    })
  }

  private async write(data: Data) {
    await Promise.all([this.items.clear(), this.categories.clear(), this.services.clear(), this.events.clear(), this.purchases.clear(), this.sales.clear(), this.livestockRecords.clear(), this.subcategories.clear()])
    await Promise.all([
      this.items.bulkPut(data.items), this.categories.bulkPut(data.categories), this.services.bulkPut(data.services),
      this.events.bulkPut(data.events), this.purchases.bulkPut(data.purchases), this.sales.bulkPut(data.sales), this.livestockRecords.bulkPut(data.livestockRecords), this.subcategories.bulkPut(data.subcategories),
      this.meta.put({ id: 'inventory', ...(data.locations !== undefined && { locations: data.locations }), prefs: data.prefs, planner: data.planner, sportsCatalogApplied: data.sportsCatalogApplied, deletedDefaults: data.deletedDefaults }),
    ])
  }

  async replace(data: Data) {
    await this.transaction('rw', [this.items, this.categories, this.services, this.events, this.purchases, this.sales, this.livestockRecords, this.subcategories, this.meta, this.recovery], async () => {
      const additions = data.sportsCatalogApplied ? undefined : sportsAdditions(data, newItem)
      const next = additions ? { ...data, sportsCatalogApplied: true, categories: [...data.categories, ...additions.categories],
        subcategories: [...data.subcategories, ...additions.subcategories], items: [...data.items, ...additions.items] } : data
      validatedBackup(next)
      await this.recovery.put({ id: 'latest', data: await this.read() })
      await this.write(next)
      await this.meta.update('inventory', { replacementToken: crypto.randomUUID() })
    })
  }

  async repairDeletionConflicts(expectedIds: string[]) {
    await this.transaction('rw', [this.items, this.categories, this.services, this.events, this.purchases,
      this.sales, this.livestockRecords, this.subcategories, this.meta, this.recovery], async () => {
      const current = await this.read()
      const conflicts = deletionConflicts(current)
      if (!conflicts.length || JSON.stringify(conflicts.map(item => item.id)) !== JSON.stringify(expectedIds)) {
        throw new Error('The conflicts changed. Review the current inventory again.')
      }
      const recovered = prepareDeletionRecovery(JSON.stringify(backup(current)))
      if (!recovered) throw new Error('No conflicting deletion markers were found.')
      validatedBackup({ ...current, deletedDefaults: recovered.data.deletedDefaults })
      await this.recovery.put({ id: 'integrity', data: current })
      await this.meta.update('inventory', { deletedDefaults: recovered.data.deletedDefaults })
    })
  }

  async preferences(patch: Partial<Preferences>) {
    await this.transaction('rw', this.meta, async () => {
      const meta = await this.meta.get('inventory')
      if (!meta) throw new Error('Inventory has not initialized.')
      await this.meta.put({ ...meta, prefs: { ...meta.prefs, ...patch } })
    })
  }

  async updatePlanner(change: (planner: PlannerData) => PlannerData) {
    await this.transaction('rw', this.meta, async () => {
      const meta = await this.meta.get('inventory')
      if (!meta) throw new Error('Inventory has not initialized.')
      const planner = change(meta.planner ?? defaultPlanner())
      if (!validPlanner(planner, validDate)) throw new Error('Check the seasonal task or preference values.')
      await this.meta.update('inventory', { planner })
    })
  }

  async resolvePlannerActivity(id: string, year: number, expected: ReturnType<typeof annualStatus>, action: 'complete' | 'skip' | 'reopen' | 'use-calendar') {
    await this.transaction('rw', [this.meta, this.events, this.items, this.livestockRecords], async () => {
      const meta = await this.meta.get('inventory')
      const planner = meta?.planner ?? defaultPlanner()
      const current = annualStatus(planner, await this.events.toArray(), id, year)
      if (JSON.stringify(current) !== JSON.stringify(expected)) {
        throw new Error('This seasonal activity changed elsewhere. Review the current status and try again.')
      }
      const option = current.option
      if (option) {
        const { series, entry } = option
        if ((action === 'complete' || action === 'skip') && entry.status !== 'scheduled') {
          throw new Error('Only a scheduled occurrence can be completed or skipped.')
        }
        if (action === 'complete') await this.completeEvent(series.id, entry.index, localDate(), '', false, entry.scheduledDate, undefined, series)
        if (action === 'skip') await this.removeEvent(series.id, entry.index, 'one', true, series)
        if (action === 'reopen') await this.reopenEvent(series.id, entry.index, entry.scheduledDate, series)
      }
      await this.updatePlanner(value => ({
        ...value,
        history: [...value.history.filter(row => row.id !== id || row.year !== year),
          ...(!option && (action === 'complete' || action === 'skip') ? [{
            id, year, date: localDate(), status: action === 'complete' ? 'Completed' as const : 'Skipped' as const,
          }] : [])],
      }))
    })
  }

  private async updateItemFields(id: string, patch: Partial<Pick<Item,
    'status' | 'archived' | 'pinned' | 'plannedPurchase' | 'nextService' | 'quantity' | 'livestock' |
    'desired' | 'estimatedCost' | 'priority' | 'subcategoryId' | 'trackingMode' | 'stockAdjustments' | 'collectionId' | 'groupTransfers'>>) {
    if (!await this.items.update(id, { ...patch, modified: new Date().toISOString() })) throw new Error('This equipment record was removed.')
  }

  async changeItem(expected: Item, action: 'toggle-owned' | 'toggle-archived' | 'toggle-pin' | 'remove-plan' | 'exclude') {
    return this.transaction('rw', [this.items, this.meta], async () => {
      const item = await this.requireItem(expected)
      if (action === 'toggle-owned' && (item.type === 'Livestock' || individualCollection(item) || (item.trackingMode === 'Quantity' && item.quantity !== null) || item.archived || item.status === 'Not Applicable')) {
        throw new Error('Choose active, applicable non-livestock inventory to change ownership here.')
      }
      const patch = action === 'toggle-owned' ? { status: item.status === 'Owned' ? 'Needed' as const : 'Owned' as const,
        ...(groupMember(item) && { quantity: item.status === 'Owned' ? 0 : 1 }) }
        : action === 'toggle-archived' ? { archived: !item.archived }
        : action === 'toggle-pin' ? { pinned: !item.pinned }
        : action === 'exclude' ? { status: 'Not Applicable' as const, plannedPurchase: false }
        : { plannedPurchase: false }
      if (!validItem({ ...item, ...patch })) throw new Error('This inventory change is invalid.')
      await this.updateItemFields(item.id, patch)
      const updated = (await this.items.get(item.id))!
      this.itemTokens.set(updated, this.itemTokens.get(expected) ?? ((await this.meta.get('inventory'))?.replacementToken ?? ''))
      return updated
    })
  }

  async adjustQuantity(expected: Item, quantity: number, reason: StockReason) {
    await this.transaction('rw', [this.items, this.meta], async () => {
      const item = await this.requireItem(expected)
      if (item.type === 'Livestock' || groupMember(item) || individualCollection(item) || item.trackingMode === 'Ownership' ||
          item.archived || item.status === 'Not Applicable' || !stockReasons.includes(reason) ||
          (reason !== 'Count correction' && (item.quantity === null || quantity >= item.quantity))) {
        throw new Error('Choose active quantity-tracked inventory and an applicable adjustment.')
      }
      if (quantity === item.quantity) return
      await this.reconcileStock(item, quantity)
      await this.updateItemFields(item.id, { trackingMode: 'Quantity', stockAdjustments: [...(item.stockAdjustments ?? []),
        { id: crypto.randomUUID(), at: new Date().toISOString(), before: item.quantity, after: quantity, reason }] })
    })
  }

  async changeTracking(expected: Item, mode: TrackingMode, quantity: number | null, namedMembers?: UnitBatch['members']) {
    await this.transaction('rw', [this.items, this.meta, this.categories, this.subcategories], async () => {
      const item = await this.requireItem(expected)
      if (item.type === 'Livestock' || groupMember(item) || individualCollection(item) || item.archived || item.status === 'Not Applicable') {
        throw new Error('Tracking conversion requires an active equipment or supply entry without individual history.')
      }
      const now = new Date().toISOString()
      let units: Item[] = []
      if (namedMembers && mode !== 'Individual') throw new Error('Choose individual tracking for named members.')
      if (mode === 'Individual') {
        if (quantity === null || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100 ||
            (item.quantity !== null && quantity !== item.quantity) || (item.quantity === null && item.status !== 'Owned')) {
          throw new Error('Convert an owned balance of 1–100 units. Correct any known quantity before converting.')
        }
        if (namedMembers && namedMembers.length !== quantity) throw new Error('Preserve the recorded quantity during conversion.')
        const total = namedMembers ? 0 : quantity
        units = Array.from({ length: total }, (_, index): Item => ({
          ...newItem(item.categoryId, crypto.randomUUID(), now), name: item.name + ' ' + String(index + 1).padStart(2, '0'),
          collectionId: item.id, subcategoryId: item.subcategoryId, type: item.type, unit: item.unit, status: 'Owned', quantity: 1,
          priority: item.priority, location: item.location, brand: item.brand, model: item.model,
        }))
      } else if (mode === 'Ownership' && item.quantity !== null) {
        throw new Error('Keep the quantity mode for an entry with a known stock balance.')
      } else if (mode === 'Quantity' && item.quantity !== null && quantity !== item.quantity) {
        throw new Error('Use the stock adjustment controls to correct the known quantity.')
      }
      const next: Item = { ...item, trackingMode: mode, quantity: mode === 'Quantity' ? quantity : null,
        status: quantity === null || mode === 'Ownership' ? item.status : quantity > 0 ? 'Owned' : 'Needed' }
      if (!validItem(next)) throw new Error('Enter valid tracking details.')
      if (namedMembers) await this.writeUnitBatch({ group: next, members: namedMembers })
      else await this.items.bulkAdd(units)
      await this.updateItemFields(item.id, { trackingMode: mode, quantity: next.quantity, status: next.status })
    })
  }

  async convertLivestockGroup(expected: Item, members: UnitBatch['members']) {
    await this.transaction('rw', [this.items, this.meta, this.categories, this.subcategories], async () => {
      const group = await this.requireItem(expected)
      if (group.trackingMode || group.livestock?.tracking !== 'Group' || group.livestock.lifeStatus !== 'Active' ||
          group.archived || group.status === 'Not Applicable') throw new Error('Choose an active quantity group.')
      if (group.quantity !== 0) previewLivestockConversion(group)
      if (group.quantity !== members.length) throw new Error('The conversion must preserve the recorded population.')
      await this.writeUnitBatch({ group: { ...group, trackingMode: 'Individual', quantity: null }, members })
      await this.updateItemFields(group.id, { trackingMode: 'Individual', quantity: null })
    })
  }

  async addInventoryUnits(batch: UnitBatch) {
    await this.transaction('rw', [this.items, this.meta, this.categories, this.subcategories], async () => {
      const group = await this.requireItem(batch.group)
      if (!batch.members.length) throw new Error('Enter at least one individual.')
      await this.writeUnitBatch({ ...batch, group })
    })
  }

  async enableEmptyEquipmentGroup(expected: Item) {
    await this.transaction('rw', [this.items, this.meta], async () => {
      const item = await this.requireItem(expected)
      if (item.type === 'Livestock' || item.archived || item.status === 'Not Applicable' ||
          item.status === 'Owned' || item.collectionId || item.origin || item.groupTransfers ||
          (item.quantity !== null && item.quantity !== 0) || individualCollection(item)) {
        throw new Error('Choose an empty equipment entry.')
      }
      await this.updateItemFields(item.id, { trackingMode: 'Individual', quantity: null })
    })
  }

  private async writeUnitBatch({ group, members, origin, birth, acquired, location, notes, categoryId = group.categoryId, subcategoryId = group.subcategoryId, breed }: UnitBatch) {
    if (!individualCollection(group) || group.archived || group.status === 'Not Applicable' ||
        members.length > 100 || [birth, acquired].some(date => date && (!validDate(date) || date > localDate()))) {
      throw new Error('Choose an active group, up to 100 units and valid historical dates.')
    }
    const category = await this.categories.get(categoryId)
    if (!category || category.archived) throw new Error('Choose an active category for the new units.')
    await this.validateSubcategory({ ...group, categoryId, subcategoryId })
    if (origin) {
      const source = await this.items.get(origin.groupId)
      if (!source || source.archived || !individualCollection(source) || !this.sameGroupType(group, source) ||
          (group.type !== 'Livestock' && origin.kind !== 'Acquisition batch')) {
        throw new Error('Choose a compatible origin group.')
      }
    }
    const names = new Set((await this.items.filter(item => item.collectionId === group.id).toArray())
      .map(item => item.name.trim().toLowerCase()))
    const now = new Date().toISOString()
    const sharedLocation = await this.locationFields(location ?? group.location)
    const units = members.map(({ id, name }): Item => {
      const normalized = name.trim().toLowerCase()
      if (!normalized || names.has(normalized)) throw new Error('Enter a different name for each new member in this group.')
      names.add(normalized)
      return { ...newItem(categoryId, id, now), name: name.trim(), type: group.type, quantity: 1, status: 'Owned',
        subcategoryId, collectionId: group.id, ...(origin && { origin }),
        unit: group.unit, priority: group.priority, ...sharedLocation, notes: notes ?? '',
        brand: group.brand, model: group.model,
        ...(group.livestock ? { livestock: { ...livestockDefaults, species: group.livestock.species, breed: breed?.trim() ?? group.livestock.breed,
          birth: birth ?? '', acquired: acquired ?? '' } } : acquired && { acquiredOn: acquired }),
      }
    })
    const deleted = new Set((await this.meta.get('inventory'))?.deletedDefaults)
    if (units.some(unit => deleted.has(unit.id))) throw new Error('A member ID belongs to a deleted catalog record.')
    if (!units.every(validItem)) throw new Error('Check the group and member details.')
    await this.items.bulkAdd(units)
  }

  private sameGroupType(a: Item, b: Item) {
    return a.type === b.type && (a.type !== 'Livestock' ||
      a.livestock?.species.trim().toLowerCase() === b.livestock?.species.trim().toLowerCase())
  }

  async transferGroupMembers(expected: Item[], destination: Item | null) {
    await this.transaction('rw', [this.items, this.meta], async () => {
      if (!expected.length || new Set(expected.map(item => item.id)).size !== expected.length) throw new Error('Choose members to move.')
      const next = destination ? await this.requireItem(destination) : null
      if (next && (!individualCollection(next) || next.archived || next.status === 'Not Applicable')) throw new Error('Choose an active destination group.')
      const members = await Promise.all(expected.map(item => this.requireItem(item)))
      const to = next?.id ?? null
      const at = new Date().toISOString()
      for (const item of members) {
        if (item.trackingMode || item.catalog || (item.collectionId ?? null) === to || item.archived || item.status !== 'Owned' || item.quantity !== 1 ||
            (item.type === 'Livestock' && (!activeLivestock(item) || item.livestock?.tracking !== 'Individual')) || (next && !this.sameGroupType(item, next))) {
          throw new Error('Review the selection. Each member must be active and eligible for the destination.')
        }
      }
      for (const item of members) {
        await this.updateItemFields(item.id, { collectionId: to ?? undefined,
          groupTransfers: [...(item.groupTransfers ?? []), { from: item.collectionId ?? null, to, at }] })
      }
    })
  }

  async assignLivestockPurpose(expected: readonly Item[], purpose: IntendedPurpose) {
    await this.transaction('rw', [this.items, this.meta], async () => {
      if (!expected.length || new Set(expected.map(item => item.id)).size !== expected.length || !intendedPurposes.includes(purpose)) {
        throw new Error('Choose individual animals and an intended purpose.')
      }
      const selection = await Promise.all(expected.map(item => this.requireItem(item)))
      if (selection.some(item => !activeLivestock(item) || item.quantity !== 1 || item.livestock?.tracking !== 'Individual')) {
        throw new Error('Review the selection. Every animal must be an active individual.')
      }
      for (const item of selection) {
        const profile = item.livestock!
        if ((profile.purpose ?? 'Unassigned') === purpose) continue
        await this.updateItemFields(item.id, { livestock: { ...profile, purpose: purpose === 'Unassigned' ? undefined : purpose } })
      }
    })
  }

  private async requireItem(expected: Item) {
    const current = await this.items.get(expected.id)
    if (!current) throw new Error('This inventory item was deleted elsewhere. Your changes were not saved.')
    const token = this.itemTokens.get(expected)
    if (token !== undefined && token !== ((await this.meta.get('inventory'))?.replacementToken ?? '')) {
      throw new Error('Inventory was restored or reset elsewhere. Reopen this item before saving.')
    }
    if (JSON.stringify(current) !== JSON.stringify(expected)) {
      throw new Error('This inventory item changed elsewhere. Reopen it before saving your changes.')
    }
    return current
  }

  async createInventoryGroup(batch: UnitBatch, individual: boolean, useLivestockCategory = false) {
    return this.transaction('rw', [this.items, this.meta, this.categories, this.subcategories, this.services, this.purchases], async () => {
      const { group } = batch
      if (group.catalog || group.archived || group.trackingMode || groupMember(group) ||
          (group.type === 'Livestock' && group.livestock?.tracking !== 'Group')) throw new Error('Choose a new inventory group.')
      if (!useLivestockCategory && (await this.categories.get(group.categoryId))?.archived !== false) throw new Error('Choose an active category.')
      const initial = { ...group, quantity: individual ? (group.type === 'Livestock' ? 0 : null) : group.quantity }
      await this.createItem(initial, undefined, useLivestockCategory)
      const saved = (await this.items.get(group.id))!
      if (!individual) {
        if (saved.type === 'Livestock') return saved
        await this.updateItemFields(saved.id, { trackingMode: 'Quantity' })
        return (await this.items.get(saved.id))!
      }
      if (!batch.members.length) throw new Error('Enter at least one member.')
      const container = { ...saved, trackingMode: 'Individual' as const, quantity: null }
      if (!validItem(container)) throw new Error('Check the group details.')
      await this.items.put(container)
      await this.writeUnitBatch({ ...batch, group: container })
      return container
    })
  }

  createItem(item: Item, service?: Service, useLivestockCategory = false, newSubcategory?: string) {
    return this.saveItem(item, service, undefined, useLivestockCategory, newSubcategory)
  }

  editItem(item: Item, baseline: Item, service?: Service, useLivestockCategory = false, newSubcategory?: string) {
    return this.saveItem(item, service, baseline, useLivestockCategory, newSubcategory)
  }

  private async saveItem(item: Item, service?: Service, baseline?: Item, useLivestockCategory = false, newSubcategory?: string) {
    await this.transaction('rw', [this.items, this.categories, this.services, this.purchases, this.subcategories, this.meta], async () => {
      if (!validItem(item) || item.lastService > localDate() ||
        (item.plannedPurchase && item.type === 'Livestock' && item.livestock?.lifeStatus !== 'Active')) {
        throw new Error('Check this item’s details, dates and quantity.')
      }
      if (baseline && item.id !== baseline.id) throw new Error('The inventory item ID cannot be changed.')
      const current = baseline ? await this.requireItem(baseline) : await this.items.get(item.id)
      if (item.trackingMode !== current?.trackingMode || item.collectionId !== current?.collectionId ||
          JSON.stringify(item.origin) !== JSON.stringify(current?.origin) || JSON.stringify(item.groupTransfers) !== JSON.stringify(current?.groupTransfers) ||
          ((current?.origin || current?.groupTransfers) && item.type !== current.type) ||
          ((current?.collectionId || current?.origin || current?.groupTransfers) && current.type === 'Livestock' &&
            (item.quantity !== current.quantity || item.livestock?.lifeStatus !== current.livestock?.lifeStatus)) ||
          JSON.stringify(item.stockAdjustments) !== JSON.stringify(current?.stockAdjustments) ||
          (((current?.collectionId || current?.origin || current?.groupTransfers) && current.type !== 'Livestock' || (current?.trackingMode === 'Quantity' && item.type !== 'Livestock')) && item.quantity !== current.quantity) ||
          ((current?.trackingMode || current?.collectionId) && item.type !== current.type)) {
        throw new Error('Use the tracking and stock actions to change this inventory balance.')
      }
      if (!baseline && (current || (await this.meta.get('inventory'))?.deletedDefaults.includes(item.id))) {
        throw new Error('This inventory ID is already in use or belongs to a deleted default.')
      }
      if (useLivestockCategory && item.type === 'Livestock') item = { ...item, categoryId: (await this.livestockCategory()).id }
      const category = await this.categories.get(item.categoryId)
      if (!category) throw new Error('Choose an existing category.')
      if (newSubcategory !== undefined) {
        const group = await this.writeSubcategory(item.categoryId, newSubcategory)
        item = { ...item, subcategoryId: group.id }
      }
      await this.validateSubcategory(item)
      if (item.livestock?.damId || item.livestock?.sireId || (current?.type === 'Livestock' &&
          (item.type !== current.type || item.livestock?.tracking !== current.livestock?.tracking))) {
        const animals = new Map((await this.items.toArray()).map(record => [record.id, record]))
        animals.set(item.id, item)
        if (!validAncestry(animals, animals.values())) throw new Error('Choose valid individual parents. Ancestry cannot contain a cycle.')
      }
      const previous = baseline ?? current
      const latest = await this.latestPurchase(item.id)
      if (item.purchaseDate !== (previous?.purchaseDate ?? '') || item.purchasePrice !== (previous?.purchasePrice ?? null)) {
        if (!item.purchaseDate && latest) throw new Error('Delete the dated transaction in Purchase History to remove it.')
        if (item.purchaseDate) {
          if (item.purchaseDate > localDate()) throw new Error('Purchase dates must be today or earlier.')
          await this.purchases.put(latest ? { ...latest, date: item.purchaseDate, price: item.purchasePrice } :
            await this.newTransaction(item, category.name, { date: item.purchaseDate, price: item.purchasePrice, quantity: null, retailer: '', notes: '' }))
        }
      }
      const summary = await this.latestPurchase(item.id)
      item = { ...item, ...await this.locationFields(item.location) }
      const withPurchase = summary ? { ...item, purchaseDate: summary.date, purchasePrice: summary.price } : item
      const update = service ? applyService(withPurchase, service) : withPurchase
      if (service && (!validDate(service.date) || service.date > localDate() || service.itemId !== item.id ||
          [service.cost, service.hours].some(value => value !== null && (!Number.isFinite(value) || value < 0 || value > MAX_PURCHASE_VALUE)))) {
        throw new Error('Enter a valid service date no later than today and valid service details.')
      }
      if (service && item.lastService !== update.lastService) await this.preserveLegacyService(item, item.id)
      const result = { ...update, modified: new Date().toISOString() }
      if (baseline) await this.items.put(result)
      else await this.items.add(result)
      if (service) await this.services.add(service)
    })
  }

  async correctService(expected: Service, item: Item, fields: Pick<Service, 'date' | 'cost' | 'hours' | 'notes'>) {
    await this.transaction('rw', [this.items, this.meta, this.services], async () => {
      const current = await this.requireItem(item)
      const service = await this.services.get(expected.id)
      if (!service || service.itemId !== current.id || JSON.stringify(service) !== JSON.stringify(expected)) {
        throw new Error('This service record changed elsewhere. Reopen it before correcting it.')
      }
      if (!validDate(fields.date) || fields.date > localDate() ||
          [fields.cost, fields.hours].some(value => value !== null && (!Number.isFinite(value) || value < 0 || value > MAX_PURCHASE_VALUE))) {
        throw new Error('Enter a valid service date, cost and operating hours.')
      }
      await this.services.put({ ...service, ...fields })
      if (current.lastService === service.date || fields.date > current.lastService) {
        const history = await this.services.where('itemId').equals(current.id).toArray()
        const latest = history.sort((a, b) => b.date.localeCompare(a.date))[0]
        const next = applyService({ ...current, lastService: '' }, latest)
        // Preserve an explicitly scheduled reminder that differs from the interval-derived date.
        const derived = applyService({ ...current, lastService: '' }, { ...service, date: current.lastService }).nextService
        await this.items.put({ ...current, lastService: next.lastService,
          nextService: current.nextService === derived ? next.nextService : current.nextService,
          modified: new Date().toISOString() })
      }
    })
  }

  async scheduleService(id: string, date: string, expected?: Item) {
    if (date && !validDate(date)) throw new Error('Enter a valid service date.')
    await this.transaction('rw', [this.items, this.meta], async () => {
      const item = expected ? await this.requireItem(expected) : await this.items.get(id)
      if (!item || item.id !== id || item.archived || item.status === 'Not Applicable') throw new Error('Choose active equipment.')
      await this.updateItemFields(id, { nextService: date })
    })
  }

  async completeService(id: string, expectedDate: string, service: Service, expected?: Item) {
    await this.transaction('rw', [this.items, this.categories, this.services, this.purchases, this.subcategories, this.meta], async () => {
      const item = expected ? await this.requireItem(expected) : await this.items.get(id)
      if (!item || item.id !== id || item.archived || item.status === 'Not Applicable' || item.nextService !== expectedDate || service.date < item.lastService) {
        throw new Error('This maintenance schedule has changed.')
      }
      await this.editItem(item, item, service)
    })
  }

  private async validateEventLink(event: EventFields) {
    if (event.documentedTreatment && (!event.itemId || (await this.items.get(event.itemId))?.type !== 'Livestock')) {
      throw new Error('Choose the animal or group receiving this treatment.')
    }
    if (!event.itemId && event.documentedService) throw new Error('Choose equipment for documented service.')
    if (!event.itemId) return
    const item = await this.items.get(event.itemId)
    if (!item || (event.documentedService && item.type !== 'Equipment & assets') || (event.type === 'Maintenance' && (item.archived || item.status === 'Not Applicable'))) {
      throw new Error('Choose active equipment for this event.')
    }
  }

  async saveEvent(event: ManualEvent) {
    await this.transaction('rw', [this.events, this.items, this.meta], async () => {
      if (!validEvent(event) || event.exceptions.some(exception => exception.kind === 'complete' && exception.event.documentedService)) {
        throw new Error('Enter valid Calendar event details and record documented service through completion.')
      }
      await this.validateEventLink(event)
      if (event.seasonal) {
        const planner = (await this.meta.get('inventory'))?.planner ?? defaultPlanner()
        const linked = (await this.events.toArray()).filter(value => value.seasonal?.id === event.seasonal?.id)
        if (annualStatus(planner, linked, event.seasonal.id, event.seasonal.year).option) {
          throw new Error('A Calendar event is already scheduled for this recommendation and year.')
        }
      }
      await this.events.add(event)
    })
  }

  private checkEventSnapshot(current: ManualEvent | undefined, expected?: ManualEvent) {
    if (expected && JSON.stringify(current) !== JSON.stringify(expected)) {
      throw new Error('This Calendar series changed elsewhere. Reopen the occurrence before trying again.')
    }
  }

  async editEvent(id: string, index: number, scope: EventScope, draft: ManualEvent, expected?: ManualEvent) {
    await this.transaction('rw', [this.events, this.items, this.livestockRecords], async () => {
      const series = await this.events.get(id)
      this.checkEventSnapshot(series, expected)
      const current = series && occurrenceAt(series, index)
      if (!series || !current || current.status === 'completed' || current.status === 'skipped') {
        throw new Error('This occurrence can no longer be edited.')
      }
      if (!validEvent(draft)) throw new Error('Enter valid Calendar event details.')
      await this.validateEventLink(draft)
      if (scope !== 'one' && (series.recurrence?.monthlyWeekday || draft.recurrence?.monthlyWeekday)) {
        const revised = reviseSeries({ ...draft, exceptions: [] }, series, index, scope)
        if (scope === 'future' && index > 0 && draft.date < current.scheduledDate) {
          throw new Error('Start the revised series on or after this occurrence to keep earlier dates separate.')
        }
        const schedule = { ...revised, exceptions: [] }
        if (revised.exceptions.some(exception =>
          occurrenceAt(schedule, exception.index)?.scheduledDate !== exception.scheduledDate)) {
          throw new Error('These changes conflict with saved occurrence history. Edit a later occurrence and its future dates instead.')
        }
      }
      if (scope === 'one' && series.recurrence) {
        await this.events.put({ ...series, exceptions: [...series.exceptions.filter(e => e.index !== index),
          { kind: 'override', index, scheduledDate: current.scheduledDate, event: eventFields(draft) }] })
      } else if (scope === 'future' && index > 0 && series.recurrence) {
        const successor = reviseSeries({ ...draft, id: crypto.randomUUID(),
          ...(series.seasonal && { seasonal: { ...series.seasonal, year: seasonalYear(draft.date) } }),
        }, series, index, scope)
        await this.events.put({ ...series, cutoff: index, exceptions: series.exceptions.filter(e => e.index < index) })
        await this.events.add(successor)
        for (const exception of series.exceptions) if (exception.kind === 'complete' && exception.index > index) {
          const oldKey = series.id + ':' + exception.index
          const record = await this.livestockRecords.filter(value => value.kind === 'health' && value.occurrenceKey === oldKey).first()
          if (record?.kind !== 'health') continue
          const key = successor.id + ':' + (exception.index - index)
          await this.livestockRecords.put({ ...record, occurrenceKey: key })
        }
      } else {
        await this.events.put(reviseSeries({ ...draft, id }, series, index, scope))
      }
    })
  }

  async completeEvent(id: string, index: number, completedDate: string, completionNotes = '', correct = false, expectedDate?: string, care?: Pick<HealthRecord, 'name' | 'treatment' | 'dose' | 'doseUnit'> & Partial<Pick<HealthRecord, 'method' | 'provider' | 'meatUntil' | 'milkUntil'>>, expected?: ManualEvent, associate?: HealthRecord, documented?: { item: Item; service: Service }, selected?: SelectedRecipient[]) {
    const tables = [this.events, this.livestockRecords, this.items]
    await this.transaction('rw', documented ? [...tables, this.services, this.categories, this.purchases, this.subcategories, this.meta] : selected ? [...tables, this.meta] : tables, async () => {
      if (!validDate(completedDate) || completedDate > localDate()) throw new Error('Enter a completion date no later than today.')
      const series = await this.events.get(id)
      this.checkEventSnapshot(series, expected)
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
      const key = series.id + ':' + index
      const item = current.event.itemId ? await this.items.get(current.event.itemId) : undefined
      if (associate && (!current.event.documentedTreatment || care)) throw new Error('Choose one treatment recording method.')
      if (current.event.documentedTreatment) {
        if (correct) throw new Error('Correct the treatment from the linked animal’s health history.')
        if (item?.type !== 'Livestock' || (!associate && !care?.name.trim())) {
          throw new Error('Record the treatment or select an existing treatment before completing this occurrence.')
        }
        if (associate) {
          const latest = await this.livestockRecords.get(associate.id)
          if (JSON.stringify(latest) !== JSON.stringify(associate) || associate.itemId !== item.id ||
            associate.treatment === 'Health observation' || !associate.name.trim() || associate.occurrenceKey || associate.date !== completedDate) {
            throw new Error('This treatment cannot be associated. Select an unchanged, unlinked treatment for this animal or group.')
          }
          await this.livestockRecords.put({ ...associate, occurrenceKey: key, modified: new Date().toISOString() })
        }
        if (care?.treatment === 'Health observation') throw new Error('Choose a documented treatment activity.')
      }
      if (current.event.documentedService) {
        if (!documented || !item || item.type !== 'Equipment & assets' || item.archived || item.status === 'Not Applicable' ||
            documented.item.id !== item.id || documented.service.date !== completedDate || correct) {
          throw new Error('Record service for this equipment before completing the occurrence.')
        }
        const latest = await this.requireItem(documented.item)
        await this.editItem(latest, latest, documented.service)
      } else if (documented) throw new Error('This occurrence does not require a service record.')
      if (selected && (!care || !item || associate || !current.event.documentedTreatment)) {
        throw new Error('Choose recipients for a new documented treatment.')
      }
      const recipients = selected && item ? await this.treatmentRecipients(item, selected) : undefined
      const completion: OccurrenceException = { kind: 'complete', index, scheduledDate: current.scheduledDate,
        event: current.event, completedDate, completionNotes, ...(documented && { serviceId: documented.service.id }) }
      await this.events.put({ ...series, exceptions: [...series.exceptions.filter(e => e.index !== index), completion] })
      const baseId = 'care-completion:' + key
      const previousRecord = await this.livestockRecords.get(baseId)
      const recordId = current.event.documentedTreatment && previousRecord ? crypto.randomUUID() : baseId
      const existing = (previousRecord?.kind === 'health' && previousRecord.occurrenceKey === key ? previousRecord : undefined) ?? (correct ? await this.livestockRecords.filter(record =>
        record.kind === 'health' && record.occurrenceKey === key).first() : undefined)
      const origin = care && series.id.startsWith('livestock-followup:')
        ? await this.livestockRecords.get(series.id.slice('livestock-followup:'.length)) : undefined
      if (existing?.kind === 'health' || (care && item?.type === 'Livestock')) {
        const details = care ?? (existing?.kind === 'health' ? existing : undefined)
        if (!details) return
        const record: HealthRecord = {
          id: existing?.id ?? recordId, occurrenceKey: key, itemId: current.event.itemId, animalName: item?.name ?? current.event.equipmentName,
          kind: 'health', date: completedDate, notes: completionNotes, modified: new Date().toISOString(),
          ...(recipients && { recipients }),
          treatment: details.treatment, name: details.name, dose: details.dose, doseUnit: details.doseUnit,
          method: care?.method ?? (existing?.kind === 'health' ? existing.method : ''), provider: care?.provider ?? (existing?.kind === 'health' ? existing.provider : ''),
          meatUntil: care?.meatUntil ?? (existing?.kind === 'health' ? existing.meatUntil : ''), milkUntil: care?.milkUntil ?? (existing?.kind === 'health' ? existing.milkUntil : ''),
          followUp: existing?.kind === 'health' ? existing.followUp : '',
          additionalAnimals: existing?.kind === 'health' ? existing.additionalAnimals : origin?.kind === 'health' ? origin.additionalAnimals : undefined,
        }
        if (!validLivestockRecord(record)) throw new Error('Invalid livestock treatment record.')
        await this.livestockRecords.put(record)
      }

    })
  }

  async reopenEvent(id: string, index: number, expectedDate: string, expected?: ManualEvent, detachTreatment = false) {
    await this.transaction('rw', [this.events, this.livestockRecords], async () => {
      const series = await this.events.get(id)
      this.checkEventSnapshot(series, expected)
      const current = series && occurrenceAt(series, index)
      if (!series || !current || (current.status !== 'completed' && current.status !== 'skipped') || current.scheduledDate !== expectedDate) {
        throw new Error('This completion has changed. Reopen the event to try again.')
      }
      if (current.status === 'completed' && current.event.documentedService) {
        throw new Error('Completed documented service is preserved in equipment history.')
      }
      const treatment = current.status === 'completed' ? await this.livestockRecords.filter(record =>
        record.kind === 'health' && record.occurrenceKey === id + ':' + index).first() : undefined
      if (treatment && (!detachTreatment || !current.event.documentedTreatment)) {
        throw new Error('This completion has a livestock health record. Open the event to correct the completion details.')
      }
      const pending = { ...series, exceptions: series.exceptions.filter(exception => exception.index !== index) }
      const original = occurrenceAt(pending, index)
      if (!original || (current.status === 'completed' && original.status !== 'scheduled') || original.scheduledDate !== expectedDate) {
        throw new Error('Later completions or schedule changes prevent reopening this occurrence.')
      }
      if (JSON.stringify(original.event) !== JSON.stringify(current.event)) {
        pending.exceptions.push({ kind: 'override', index, scheduledDate: expectedDate, event: current.event })
      }
      if (treatment?.kind === 'health') {
        const { occurrenceKey: _key, ...record } = treatment
        await this.livestockRecords.put({ ...record, modified: new Date(Math.max(Date.now(), Date.parse(record.modified) + 1)).toISOString() })
      }
      await this.events.put(pending)
    })
  }

  async removeEvent(id: string, index: number, scope: EventScope, skip = false, expected?: ManualEvent) {
    await this.transaction('rw', this.events, async () => {
      const series = await this.events.get(id)
      this.checkEventSnapshot(series, expected)
      const current = series && occurrenceAt(series, index)
      if (!series || !current) return
      if (scope === 'one' && current.status === 'completed') throw new Error('Completed history is preserved.')
      if (!skip && !series.recurrence && !series.exceptions.length) { await this.events.delete(id); return }
      if (scope === 'one') {
        await this.events.put({ ...series, exceptions: [...series.exceptions.filter(e => e.index !== index),
          skip ? { kind: 'skip', index, scheduledDate: current.scheduledDate, event: current.event }
            : { kind: 'delete', index, scheduledDate: current.scheduledDate }] })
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
      series.exceptions.some(exception => 'event' in exception && exception.event?.itemId === previous.id))
    await this.events.bulkPut(changed.map(series => ({
      ...reassign(series), exceptions: series.exceptions.map(exception => 'event' in exception && exception.event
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

  async mergeItems(sourceSnapshot: Item, targetSnapshot: Item, choices: MergeChoices, evidence: string) {
    await this.transaction('rw', [this.items, this.meta, this.categories, this.subcategories, this.services, this.events, this.purchases, this.sales, this.livestockRecords], async () => {
      const source = await this.requireItem(sourceSnapshot)
      const target = await this.requireItem(targetSnapshot)
      if (mergeEvidence(await this.read(), source, target) !== evidence) throw new Error('Related history changed. Review the merge preview again.')
      const sourceId = source.id, targetId = target.id
      const merged = { ...mergedItem(source, target, choices), modified: new Date().toISOString() }
      const destination = await this.categories.get(merged.categoryId)
      if (!destination || destination.archived) throw new Error('Choose an active destination category.')
      await this.validateSubcategory(merged)
      if (!validItem(merged)) throw new Error('The resulting inventory record is invalid.')
      // The selected date stays on the surviving item. Preserve any displaced legacy
      // date as history, unless a service record already represents that date.
      if (source.lastService !== merged.lastService) await this.preserveLegacyService(source, targetId, target)
      if (target.lastService !== merged.lastService) await this.preserveLegacyService(target, targetId, source)
      await this.purchases.where('itemId').equals(sourceId).modify({ itemId: targetId })
      // Quantity follows the explicit preview choice. Prior sale adjustments must not be replayed against the target.
      await this.sales.where('itemId').equals(sourceId).filter(record => !record.adjusted).modify({ itemId: targetId })
      await this.sales.where('itemId').equals(sourceId).filter(record => record.adjusted).modify({ itemId: null })
      await this.relinkEvents(source, target)
      if (!merged.purchaseDate && merged.purchasePrice === null && !source.purchaseDate) merged.purchasePrice = source.purchasePrice
      await this.items.put(merged)
      if (await this.latestPurchase(merged.id)) await this.updatePurchaseSummary(merged)
      await this.items.update(sourceId, { archived: true, plannedPurchase: false, purchaseDate: '', purchasePrice: source.purchaseDate ? null : source.purchasePrice, lastService: '', nextService: '', modified: merged.modified })
      await this.services.where('itemId').equals(sourceId).modify({ itemId: targetId })
    })
  }

  private groupDeletionTables() {
    return [this.items, this.services, this.events, this.purchases, this.sales, this.livestockRecords, this.meta]
  }

  private async deletionPlan(item: Item) {
    const [items, services, events, purchases, sales, records, meta] = await Promise.all([
      this.items.toArray(), this.services.toArray(), this.events.toArray(), this.purchases.toArray(),
      this.sales.toArray(), this.livestockRecords.toArray(), this.meta.get('inventory'),
    ])
    const members = items.filter(row => row.collectionId === item.id)
    const dependencies = (ids: Set<string>) => {
      const linked = (id?: string | null) => !!id && ids.has(id)
      return [
        items.some(row => linked(row.origin?.groupId) || row.groupTransfers?.some(move => linked(move.from) || linked(move.to)) ||
          linked(row.livestock?.damId) || linked(row.livestock?.sireId)) ||
          items.some(row => linked(row.id) && (row.origin || row.groupTransfers?.length)) ? 'origin, ancestry or transfer history' : '',
        services.some(row => linked(row.itemId)) || items.some(row => linked(row.id) && (row.lastService || row.nextService)) ? 'service history or schedules' : '',
        purchases.some(row => linked(row.itemId)) || sales.some(row => linked(row.itemId) || row.batch?.members.some(member => linked(member.itemId))) ||
          items.some(row => linked(row.id) && (row.purchaseDate || row.stockAdjustments?.length)) ? 'purchase, sale or stock history' : '',
        records.some(row => linked(row.itemId) || (row.kind === 'breeding' && linked(row.partnerId)) ||
          (row.kind === 'health' && (row.recipients?.some(member => linked(member.itemId)) || row.additionalAnimals?.some(member => linked(member.itemId))))) ||
          items.some(row => linked(row.id) && row.livestock && row.livestock.lifeStatus !== 'Active') ? 'livestock records or lifecycle history' : '',
        events.some(row => linked(row.itemId) || row.exceptions.some(exception => 'event' in exception && linked(exception.event?.itemId))) ||
          meta?.planner?.custom.some(task => linked(task.itemId)) ? 'Calendar or planner links' : '',
        items.some(row => linked(row.id) && row.catalog) ? 'catalog records' : '',
      ].filter(Boolean)
    }
    return { members, groupReasons: dependencies(new Set([item.id])),
      allReasons: dependencies(new Set([item.id, ...members.map(row => row.id)])) }
  }

  reviewGroupDeletion(expected: Item) {
    return this.transaction('r', this.groupDeletionTables(), async () => this.deletionPlan(await this.requireItem(expected)))
  }

  async deleteGroupRecords(expected: Item, mode: 'keep' | 'all', reviewedMembers: readonly Item[]) {
    if (mode !== 'keep' && mode !== 'all') throw new Error('Choose a deletion scope.')
    await this.transaction('rw', this.groupDeletionTables(), async () => {
      const item = await this.requireItem(expected)
      if (!managedGroup(item) && !groupMember(item)) throw new Error('Choose a group or a member.')
      const plan = await this.deletionPlan(item)
      if (plan.members.length !== reviewedMembers.length || plan.members.some(member =>
        !reviewedMembers.some(reviewed => JSON.stringify(reviewed) === JSON.stringify(member)))) {
        throw new Error('Group membership changed. Review deletion again.')
      }
      const reasons = mode === 'all' ? plan.allReasons : plan.groupReasons
      if (reasons.length) throw new Error('Archive this entry to preserve ' + reasons.join(', ') + '.')
      if (mode === 'keep') {
        for (const member of plan.members) {
          const next = { ...member, collectionId: undefined, modified: new Date().toISOString() }
          if (!validItem(next)) throw new Error('A member cannot be kept as an independent record.')
          await this.items.put(next)
        }
      } else await this.items.bulkDelete(plan.members.map(member => member.id))
      await this.items.delete(item.id)
    })
  }

  async renameGroupMembers(expectedGroup: Item, entries: readonly { item: Item; name: string }[]) {
    await this.transaction('rw', [this.items, this.meta], async () => {
      const group = await this.requireItem(expectedGroup)
      const selected = await this.requireBatchMembers(entries.map(entry => entry.item), group.type === 'Livestock' ? 'livestock' : 'equipment')
      if (group.archived || !individualCollection(group) || selected.some(item => item.collectionId !== group.id)) {
        throw new Error('Select active members of this group.')
      }
      const chosen = new Set(selected.map(item => item.id))
      const others = await this.items.filter(item => !chosen.has(item.id) && (item.collectionId === group.id ||
        item.origin?.groupId === group.id || !!item.groupTransfers?.some(move => move.from === group.id || move.to === group.id))).toArray()
      const used = new Set(others.map(item => item.name.trim().toLowerCase()))
      const updates = selected.map((item, index) => {
        const name = entries[index].name.trim()
        const key = name.toLowerCase()
        const next = { ...item, name, modified: new Date().toISOString() }
        if (used.has(key) || !validItem(next)) throw new Error('Enter a different name for each member.')
        used.add(key)
        return next
      })
      await this.items.bulkPut(updates)
    })
  }

  async removeItem(item: Item) {
    await this.transaction('rw', [this.items, this.services, this.events, this.purchases, this.sales, this.livestockRecords, this.subcategories, this.meta], async () => {
      const current = await this.requireItem(item)
      if (managedGroup(current) || groupMember(current)) {
        throw new Error('Archive individually tracked inventory to preserve its unit history.')
      }
      if (current.type === 'Livestock' && (await this.sales.filter(sale => !!sale.batch?.members.some(member => member.itemId === current.id)).first() ||
          await this.livestockRecords.filter(record => record.kind === 'health' && !!record.recipients?.some(row => row.itemId === current.id)).first())) {
        throw new Error('Archive the animal to preserve its batch history.')
      }
      if (current.type === 'Livestock' && await this.items.filter(record =>
        record.livestock?.damId === current.id || record.livestock?.sireId === current.id).first()) {
        throw new Error('Archive this animal to preserve its descendants’ ancestry.')
      }
      if (current.catalog) {
        const meta = await this.meta.get('inventory')
        if (meta) await this.meta.put({ ...meta, deletedDefaults: [...new Set([...meta.deletedDefaults, item.id])] })
      }
      await this.preserveLegacyService(current, null)
      await this.services.where('itemId').equals(item.id).modify({ itemId: null, equipmentName: current.name })
      await this.purchases.where('itemId').equals(item.id).modify({ itemId: null })
      await this.sales.where('itemId').equals(item.id).modify({ itemId: null })
      await this.livestockRecords.where('itemId').equals(item.id).modify({ itemId: null })
      await this.livestockRecords.toCollection().modify(record => {
        if (record.kind === 'breeding' && record.partnerId === item.id) record.partnerId = null
        if (record.kind === 'health' && record.additionalAnimals?.some(link => link.itemId === item.id)) {
          record.additionalAnimals = record.additionalAnimals.map(link => link.itemId === item.id ? { ...link, itemId: null } : link)
        }
      })
      await this.relinkEvents(current, null)
      const planner = (await this.meta.get('inventory'))?.planner
      if (planner?.custom.some(task => task.itemId === item.id)) {
        await this.meta.update('inventory', { planner: { ...planner, custom: planner.custom.map(task =>
          task.itemId === item.id ? { ...task, itemId: null } : task) } })
      }
      await this.items.delete(item.id)
    })
  }

  private async requireBatchMembers(expected: readonly Item[], type: 'livestock' | 'equipment') {
    if (!expected.length || expected.length > 1000 || new Set(expected.map(member => member.id)).size !== expected.length) {
      throw new Error('Select between 1 and 1,000 distinct individuals.')
    }
    const members = await Promise.all(expected.map(item => this.requireItem(item)))
    if (members.some(item => type === 'livestock'
      ? !activeLivestock(item) || item.livestock?.tracking !== 'Individual' || item.quantity !== 1
      : item.type === 'Livestock' || !groupMember(item) || item.archived || item.status !== 'Owned' || item.quantity !== 1)) {
      throw new Error('Review the selection. All selected individuals must be active.')
    }
    return members
  }

  async sellLivestockBatch(id: string, group: Item, expected: readonly Item[], facts: {
    date: string; buyer: string; notes: string; totalCents: number | null; allocations?: number[]
  }) {
    return this.transaction('rw', [this.items, this.meta, this.categories, this.sales], async () => {
      const parent = await this.requireItem(group)
      const members = await this.requireBatchMembers(expected, 'livestock')
      if (!id.trim() || parent.archived || parent.type !== 'Livestock' || members.some(member => member.collectionId !== parent.id) ||
          facts.date > localDate() || (facts.allocations && facts.allocations.length !== members.length)) {
        throw new Error('Review the group, date and price allocations.')
      }
      const now = new Date().toISOString()
      const record: Sale = {
        id, itemId: parent.id, itemName: parent.name, itemType: 'Livestock',
        categoryName: (await this.categories.get(parent.categoryId))?.name ?? '',
        date: facts.date, buyer: facts.buyer, notes: facts.notes, quantity: members.length, price: null,
        adjusted: true, created: now, modified: now,
        batch: { totalCents: facts.totalCents, members: members.map((member, index) => ({
          itemId: member.id, name: member.name, ...(facts.allocations && { cents: facts.allocations[index] }),
        })) },
      }
      if (!validSale(record)) throw new Error('Enter a valid total and allocations that add up to the sale amount.')
      await this.sales.add(record)
      for (const member of members) await this.applyAnimalDelta(member, -1, 'Sold')
      return record
    })
  }

  async correctBatchSale(expected: Sale, facts: { date: string; totalCents: number | null; buyer: string; notes: string }) {
    await this.transaction('rw', this.sales, async () => {
      const current = await this.sales.get(expected.id)
      if (!current?.batch || current.batch.voided || JSON.stringify(current) !== JSON.stringify(expected)) throw new Error('This sale changed elsewhere.')
      const next: Sale = { ...current, date: facts.date, buyer: facts.buyer, notes: facts.notes, batch: { ...current.batch, totalCents: facts.totalCents,
        members: current.batch.members.map(({ itemId, name }) => ({ itemId, name })) }, modified: new Date().toISOString() }
      if (!validSale(next) || facts.date > localDate()) throw new Error('Enter valid sale details.')
      await this.sales.put(next)
    })
  }

  async reverseBatchSale(expected: Sale) {
    await this.transaction('rw', [this.items, this.sales, this.livestockRecords], async () => {
      const sale = await this.sales.get(expected.id)
      if (!sale?.batch || sale.batch.voided || JSON.stringify(sale) !== JSON.stringify(expected)) {
        throw new Error('This batch sale changed elsewhere.')
      }
      const members = await this.items.bulkGet(sale.batch.members.map(member => member.itemId))
      await this.checkBatchReversal(members, 'Sold', sale.date, sale.id)
      for (const member of members) await this.applyAnimalDelta(member, 1, 'Sold')
      await this.sales.put({ ...sale, adjusted: false, batch: { ...sale.batch, voided: true }, modified: new Date().toISOString() })
    })
  }

  private async checkBatchReversal(items: (Item | undefined)[], status: LifeStatus, date: string, operation: string) {
    const ids = new Set(items.map(item => item?.id))
    if (items.some(item => !item || item.archived || item.status === 'Not Applicable' || item.quantity !== 0 || item.livestock?.lifeStatus !== status) ||
        await this.livestockRecords.filter(record => record.kind === 'movement' && record.itemId !== null &&
          ids.has(record.itemId) && record.adjusted && record.batchId !== operation && record.date >= date).first() ||
        await this.sales.filter(record => record.id !== operation && record.adjusted && record.date >= date &&
          (ids.has(record.itemId ?? undefined) || !!record.batch?.members.some(member => ids.has(member.itemId)))).first()) {
      throw new Error('Later stock or lifecycle changes prevent reversing this batch.')
    }
  }

  async departLivestockBatch(id: string, expected: readonly Item[], movement: BatchDeparture, date: string, notes: string) {
    await this.transaction('rw', [this.items, this.meta, this.livestockRecords], async () => {
      const animals = await this.requireBatchMembers(expected, 'livestock')
      if (!id.trim() || !batchDepartures.includes(movement) || !validDate(date) || date > localDate()) {
        throw new Error('Enter a valid departure type and date.')
      }
      const modified = new Date().toISOString()
      const rows: MovementRecord[] = animals.map(animal => ({ id: id + ':' + animal.id, batchId: id,
        itemId: animal.id, animalName: animal.name, date, notes, modified,
        kind: 'movement', movement, quantity: 1, tracking: 'Individual', adjusted: true }))
      if (await this.livestockRecords.filter(row => row.kind === 'movement' && row.batchId === id).first()) {
        throw new Error('This batch was already recorded.')
      }
      await this.livestockRecords.bulkAdd(rows)
      for (const animal of animals) await this.applyAnimalDelta(animal, -1, departureStatus(movement))
    })
  }

  async reverseBatchDeparture(expected: MovementRecord) {
    await this.transaction('rw', [this.items, this.livestockRecords, this.sales], async () => {
      const id = expected.batchId
      const current = await this.livestockRecords.get(expected.id)
      if (!id || JSON.stringify(current) !== JSON.stringify(expected)) throw new Error('This departure changed elsewhere.')
      const records = (await this.livestockRecords.filter(row => row.kind === 'movement' && row.batchId === id).toArray()) as MovementRecord[]
      if (!records.length || records.some(row => !row.adjusted || row.movement !== expected.movement || row.date !== expected.date || !row.itemId)) {
        throw new Error('This batch is already reversed or inconsistent.')
      }
      const members = await this.items.bulkGet(records.map(row => row.itemId!))
      const status = departureStatus(expected.movement)
      await this.checkBatchReversal(members, status, expected.date, id)
      for (const member of members) await this.applyAnimalDelta(member, 1, status)
      await this.livestockRecords.bulkPut(records.map(row => ({ ...row, adjusted: false, modified: new Date().toISOString() })))
    })
  }

  private async treatmentRecipients(group: Item, selection: readonly SelectedRecipient[]) {
    const members = await this.requireBatchMembers(selection.map(row => row.item), 'livestock')
    if (group.archived || !individualCollection(group) || members.some(item => item.collectionId !== group.id)) {
      throw new Error('All recipients must be active members of the selected group.')
    }
    return members.map((item, index) => ({ itemId: item.id, name: item.name,
      dose: selection[index].dose, doseUnit: selection[index].doseUnit, notes: selection[index].notes }))
  }

  async assignLocationBatch(expected: readonly Item[], name: string) {
    await this.transaction('rw', [this.items, this.meta], async () => {
      if (!expected.length || expected.length > 1000 || new Set(expected.map(item => item.id)).size !== expected.length) throw new Error('Select distinct inventory records.')
      const members = await Promise.all(expected.map(item => this.requireItem(item)))
      if (members.some(item => item.archived || item.status === 'Not Applicable')) throw new Error('Choose active inventory records.')
      const location = await this.locationFields(name)
      for (const item of members) await this.items.update(item.id, { ...location, modified: new Date().toISOString() })
    })
  }

  private async locationFields(name: string) {
    const locations = (await this.meta.get('inventory'))?.locations ?? []
    const found = locations.find(row => row.name.trim().toLowerCase() === name.trim().toLowerCase())
    return { location: found?.name ?? name, locationId: found?.id }
  }

  async saveLocation(id: string, name: string, expected?: InventoryLocation, affected: readonly Item[] = []) {
    await this.transaction('rw', [this.items, this.meta], async () => {
      const meta = await this.meta.get('inventory')
      if (!meta) throw new Error('Inventory is not initialized.')
      const locations = meta.locations ?? []
      const current = locations.find(row => row.id === id)
      if (JSON.stringify(current) !== JSON.stringify(expected)) throw new Error('This location changed elsewhere.')
      const clean = name.trim()
      if (!id.trim() || !clean || clean.length > 120 || locations.some(row => row.id !== id && row.name.trim().toLowerCase() === clean.toLowerCase())) {
        throw new Error('Enter a unique location name, up to 120 characters.')
      }
      if (current) {
        await this.requireLocationItems(id, affected)
        for (const item of affected) await this.items.update(item.id, { location: clean, modified: new Date().toISOString() })
      }
      await this.meta.update('inventory', { locations: [...locations.filter(row => row.id !== id), { id, name: clean }] })
    })
  }

  private async requireLocationItems(id: string, expected: readonly Item[]) {
    const current = await this.items.filter(item => item.locationId === id).toArray()
    if (current.length !== expected.length || current.some(row => !expected.some(item => item.id === row.id))) {
      throw new Error('Location assignments changed. Review them again.')
    }
    for (const item of expected) await this.requireItem(item)
  }

  async removeLocation(expected: InventoryLocation, affected: readonly Item[], destination: string | null) {
    await this.transaction('rw', [this.items, this.meta], async () => {
      const meta = await this.meta.get('inventory')
      const locations = meta?.locations ?? []
      if (!meta || JSON.stringify(locations.find(row => row.id === expected.id)) !== JSON.stringify(expected)) throw new Error('This location changed elsewhere.')
      const target = locations.find(row => row.id === destination && row.id !== expected.id)
      if (destination && !target) throw new Error('Choose another valid location.')
      await this.requireLocationItems(expected.id, affected)
      for (const item of affected) await this.items.update(item.id, { location: target?.name ?? '', locationId: target?.id, modified: new Date().toISOString() })
      await this.meta.update('inventory', { locations: locations.filter(row => row.id !== expected.id) })
    })
  }

  async equipmentBatch(id: string, expected: readonly Item[], action: 'Location' | 'Condition' | 'Disposal' | 'Service' | 'Acquisition',
    facts: { date: string; value: string; notes: string; cost: number | null }) {
    await this.transaction('rw', [this.items, this.meta, this.services, this.categories, this.purchases, this.subcategories], async () => {
      const members = await this.requireBatchMembers(expected, 'equipment')
      if (!['Location', 'Condition', 'Disposal', 'Service', 'Acquisition'].includes(action) || !validDate(facts.date) || facts.date > localDate()) throw new Error('Enter a valid historical date.')
      for (const member of members) {
        if (action === 'Service') await this.editItem(member, member, {
          id: id + ':' + member.id, itemId: member.id, date: facts.date, notes: facts.notes, cost: facts.cost, hours: null,
        })
        else if (action === 'Acquisition') await this.items.update(member.id, { acquiredOn: facts.date, modified: new Date().toISOString() })
        else if (action === 'Disposal') await this.updateItemFields(member.id, { quantity: 0, status: 'Needed',
          stockAdjustments: [...(member.stockAdjustments ?? []), { id: id + ':' + member.id,
            at: facts.date + 'T12:00:00.000Z', before: 1, after: 0, reason: 'Disposal' }] })
        else await this.items.put({ ...member, ...(action === 'Location' ? await this.locationFields(facts.value) : { condition: facts.value }), modified: new Date().toISOString() })
      }
    })
  }

  async recordBatchTreatment(group: Item, record: HealthRecord, selection: readonly SelectedRecipient[]) {
    await this.transaction('rw', [this.items, this.meta, this.livestockRecords], async () => {
      const parent = await this.requireItem(group)
      const recipients = await this.treatmentRecipients(parent, selection)
      const entry = { ...record, itemId: parent.id, animalName: parent.name, recipients }
      if (!validLivestockRecord(entry) || !entry.name.trim() || entry.date > localDate() || entry.occurrenceKey || entry.followUp) {
        throw new Error('Enter valid treatment details.')
      }
      await this.livestockRecords.add(entry)
    })
  }

  async saveSale(id: string, fields: SaleFields, expectedModified?: string) {
    return this.transaction('rw', [this.items, this.categories, this.sales], async () => {
      const existing = await this.sales.get(id)
      if (existing?.batch) throw new Error('Use the batch sale reversal workflow.')
      if (existing?.modified !== expectedModified) throw new Error('This sale changed. Reopen it before saving.')
      if (existing && existing.itemId !== fields.itemId) throw new Error('The associated inventory item cannot be changed.')
      const item = fields.itemId ? await this.items.get(fields.itemId) : undefined
      if (fields.itemId && !item) throw new Error('The inventory item is unavailable.')
      const category = item ? await this.categories.get(item.categoryId) : undefined
      const now = new Date(Math.max(Date.now(), existing ? Date.parse(existing.modified) + 1 : 0)).toISOString()
      const record: Sale = { ...fields, id, itemName: existing?.itemName ?? item?.name ?? fields.itemName.trim(),
        itemType: existing?.itemType ?? item?.type ?? fields.itemType, categoryName: existing?.categoryName ?? category?.name ?? '',
        created: existing?.created ?? now, modified: now, stockTracking: existing?.adjusted ? existing.stockTracking : item?.livestock?.tracking }
      if (!validSale(record) || record.date > localDate() || (record.adjusted && !record.itemId && !existing)) throw new Error('Enter a name, a sale date no later than today, and a positive quantity.')
      const before = existing?.adjusted ? existing.quantity : 0
      const after = record.adjusted ? record.quantity : 0
      if (before !== after) {
        if (existing?.adjusted && item && (existing.itemType !== item.type || existing.stockTracking !== item.livestock?.tracking)) throw new Error('Restore the original item type before correcting its stock adjustment.')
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
      if (current?.batch) throw new Error('Use the batch sale reversal workflow.')
      if (current?.modified !== record.modified) throw new Error('This sale changed. Reopen it before deleting.')
      if (reverse && current.adjusted) {
        const item = current.itemId ? await this.items.get(current.itemId) : undefined
        if (item && (current.itemType !== item.type || current.stockTracking !== item.livestock?.tracking)) throw new Error('Restore the original item type before reversing its stock adjustment.')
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
    if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > (groupMember(item) ? 1 : MAX_PURCHASE_VALUE)) {
      throw new Error('This adjustment exceeds the available stock or quantity limit.')
    }
    if (item.type === 'Livestock') {
      await this.applyAnimalDelta(item, delta, 'Sold')
    } else {
      await this.updateItemFields(item.id, { quantity, status: quantity > 0 ? 'Owned' : 'Unreviewed' })
    }
  }

  private async livestockCategory() {
    const categories = await this.categories.toArray()
    const existing = categories.find(category => category.name.trim().toLowerCase() === 'livestock') ?? categories.find(livestockParent)
    if (existing?.archived) throw new Error('Restore the Livestock category or choose another category.')
    if (existing) return existing
    const category = { id: crypto.randomUUID(), name: 'Livestock', archived: false,
      order: Math.max(-1, ...categories.map(value => value.order)) + 1 }
    await this.categories.add(category)
    return category
  }

  private async applyAnimalDelta(item: Item | undefined, delta: number, departure: LifeStatus) {
    if (!item?.livestock || item.type !== 'Livestock' || item.archived || item.status === 'Not Applicable' || item.quantity === null || individualCollection(item)) {
      throw new Error('Restore the linked animal record and enter a known quantity before adjusting inventory.')
    }
    const { livestock } = item
    const quantity = item.quantity + delta
    if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > MAX_PURCHASE_VALUE ||
        (livestock.tracking === 'Individual' && quantity > 1)) throw new Error('This livestock change exceeds available stock or the tracking limit.')
    if (livestock.lifeStatus !== 'Active' && (delta < 0 || livestock.lifeStatus !== departure)) {
      throw new Error('The current life-cycle status conflicts with this change. Review the linked animal before retrying.')
    }
    const lifeStatus = livestock.tracking === 'Individual' && quantity === 0 ? departure : 'Active'
    await this.updateItemFields(item.id, { quantity, status: quantity ? 'Owned' : 'Unreviewed',
      livestock: { ...livestock, lifeStatus },
      plannedPurchase: lifeStatus === 'Active' && item.plannedPurchase })
  }

  async recordBatchWeights(operation: string, expected: readonly Item[], date: string, unit: 'lb' | 'kg', weights: readonly number[]) {
    await this.transaction('rw', [this.items, this.meta, this.livestockRecords], async () => {
      const members = await this.requireBatchMembers(expected, 'livestock')
      if (!operation || weights.length !== members.length || date > localDate()) throw new Error('Enter a valid date and a weight for each animal.')
      const modified = new Date().toISOString()
      const records: LivestockRecord[] = members.map((member, index) => ({
        id: operation + ':' + member.id, itemId: member.id, animalName: member.name,
        kind: 'weight', weight: weights[index], unit, date, notes: '', modified,
      }))
      if (!records.every(validLivestockRecord)) throw new Error('Enter valid weights and a historical date.')
      await this.livestockRecords.bulkAdd(records)
    })
  }

  async saveLivestockRecord(record: LivestockRecord, expectedModified?: string, birth: BirthDestination = { kind: 'none' }) {
    await this.transaction('rw', [this.livestockRecords, this.items, this.categories, this.events, this.subcategories], async () => {
      const previous = await this.livestockRecords.get(record.id)
      if ((previous?.kind === 'movement' && previous.batchId) || (record.kind === 'movement' && record.batchId)) {
        throw new Error('Correct this departure through its batch reversal.')
      }
      if (previous?.kind === 'health' && previous.recipients && record.kind === 'health') {
        if (record.recipients && (record.recipients.length !== previous.recipients.length ||
            record.recipients.some((row, index) => row.itemId !== previous.recipients![index].itemId))) {
          throw new Error('Treatment corrections must preserve the recorded recipients.')
        }
        record = { ...record, recipients: record.recipients ?? previous.recipients }
      }
      if (previous?.modified !== expectedModified || (previous && (record.kind !== previous.kind || record.itemId !== previous.itemId))) {
        throw new Error('This record changed. Reopen it before saving.')
      }
      const item = record.itemId ? await this.items.get(record.itemId) : undefined
      if (!previous && record.kind === 'health' && record.occurrenceKey) {
        throw new Error('Link a treatment from its Calendar occurrence.')
      }
      if ((!previous && item?.type !== 'Livestock') || !validLivestockRecord(record) || record.date > localDate()) {
        throw new Error('Choose a livestock record and enter a valid historical date and details.')
      }
      const modified = new Date(Math.max(Date.now(), previous ? Date.parse(previous.modified) + 1 : 0)).toISOString()
      const updated = { ...record, animalName: previous?.animalName ?? item?.name ?? record.animalName, modified }
      if (updated.kind === 'movement') {
        const earlier = previous?.kind === 'movement' ? previous : undefined
        const before = earlier ? movementDelta(earlier) : 0
        const after = movementDelta(updated)
        if (before && earlier?.tracking !== item?.livestock?.tracking && before !== after) {
          throw new Error('The tracking method changed. Restore it before correcting the previous adjustment.')
        }
        if (before < 0 && after < 0 && earlier?.movement !== updated.movement) throw new Error('Reverse the earlier departure before changing its type.')
        if (before && after && Math.sign(before) !== Math.sign(after)) throw new Error('Reverse the earlier adjustment before changing its direction.')
        if (before !== after) {
          const departure = departureStatus(before && after === 0 && earlier ? earlier.movement : updated.movement)
          await this.applyAnimalDelta(item, after - before, departure)
        }
        updated.tracking = earlier?.tracking ?? item?.livestock?.tracking
      }
      if (updated.kind === 'breeding') {
        const earlier = previous?.kind === 'breeding' ? previous : undefined
        if (updated.partnerId && !(await this.items.get(updated.partnerId))) throw new Error('Choose an available breeding partner.')
        if (updated.delivered && (updated.delivered < updated.date || updated.delivered > localDate())) throw new Error('Enter a delivery date from the breeding date through today.')
        if (updated.expected && updated.expected < updated.date) throw new Error('Expected delivery must follow the breeding date.')
        updated.offspringRecorded = earlier?.offspringRecorded ?? false
        if (birth.kind !== 'none') {
          if (updated.offspringRecorded) throw new Error('Offspring were already added from this record.')
          const quantity = updated.surviving ?? updated.born ?? 0
          if (!item?.livestock || !updated.delivered || quantity < 1 || quantity > (birth.kind === 'individual' ? 100 : MAX_PURCHASE_VALUE)) {
            throw new Error('Enter an actual delivery date and valid number of offspring before adding inventory.')
          }
          await this.addOffspring(item, updated.delivered, quantity, birth)
          updated.offspringRecorded = true
        }
      }
      if (updated.kind === 'health' && updated.additionalAnimals?.length) {
        const ids = updated.additionalAnimals.flatMap(link => link.itemId ?? [])
        if (new Set(ids).size !== ids.length || ids.includes(updated.itemId ?? '') ||
            (await this.items.bulkGet(ids)).some(value => !value)) {
          throw new Error('Check the additional livestock linked to this record.')
        }
      }
      if (updated.kind === 'health' && updated.followUp !== (previous?.kind === 'health' ? previous.followUp : '')) {
        const id = 'livestock-followup:' + updated.id
        const existing = await this.events.get(id)
        if (updated.followUp) {
          if (!item || (!activeLivestock(item) && !(individualCollection(item) && !item.archived &&
              await this.items.filter(unit => unit.collectionId === item.id && activeLivestock(unit)).first()))) throw new Error('Only active livestock can have a follow-up scheduled.')
          const event: ManualEvent = { id, title: 'Follow-up: ' + (updated.name || updated.treatment),
            type: 'Livestock care', date: updated.followUp, notes: '', itemId: item.id, equipmentName: item.name,
            anchorDay: Number(updated.followUp.slice(8)), recurrence: null, cutoff: null, exceptions: [] }
          if (existing?.exceptions.length || existing?.recurrence) throw new Error('Edit this follow-up in Calendar to preserve its history and recurrence.')
          await this.events.put(event)
        } else if (existing && !existing.exceptions.length && !existing.recurrence) {
          await this.events.delete(id)
        } else if (existing) throw new Error('Cancel this follow-up in Calendar to preserve its history.')
      }
      if (updated.kind === 'health' && previous?.kind === 'health' && updated.occurrenceKey !== previous.occurrenceKey) {
        throw new Error('Change the Calendar association from the linked occurrence.')
      }
      if (updated.kind === 'health' && updated.occurrenceKey && previous?.kind === 'health') {
        const split = updated.occurrenceKey.lastIndexOf(':')
        const series = await this.events.get(updated.occurrenceKey.slice(0, split))
        const index = Number(updated.occurrenceKey.slice(split + 1))
        const prior = series?.exceptions.find(e => e.index === index && e.kind === 'complete')
        if (prior?.kind === 'complete' && prior.event.documentedTreatment &&
          (!updated.name.trim() || updated.treatment === 'Health observation')) {
          throw new Error('The linked Calendar occurrence requires a documented treatment.')
        }
        if (series && prior?.kind === 'complete' && updated.date !== previous.date) {
          if (series.recurrence?.basis === 'completion' && series.exceptions.some(e =>
            e.kind === 'complete' && ((e.index < index && e.completedDate > updated.date) ||
              (e.index > index && e.completedDate < updated.date)))) throw new Error('The corrected date must stay in order with completed care.')
          await this.events.put({ ...series, exceptions: series.exceptions.map(e => e.index === index
            ? { ...prior, completedDate: updated.date } : e) })
        }
      }
      if (previous) await this.livestockRecords.put(updated)
      else await this.livestockRecords.add(updated)
    })
  }

  private async addOffspring(parent: Item, date: string, quantity: number, birth: Exclude<BirthDestination, { kind: 'none' }>) {
    if (birth.kind === 'existing') {
      const group = await this.items.get(birth.id)
      if (!group || group.livestock?.tracking !== 'Group' ||
          group.livestock.species.toLowerCase() !== parent.livestock?.species.toLowerCase()) throw new Error('Choose a group of the same species.')
      await this.applyAnimalDelta(group, quantity, 'Active')
      return
    }
    if (!birth.name.trim()) throw new Error('Enter a name for the new offspring records.')
    const category = await this.livestockCategory()
    const count = birth.kind === 'individual' ? quantity : 1
    const hatched = ['chicken', 'turkey', 'duck', 'goose'].includes(parent.livestock?.species.toLowerCase() ?? '')
    const offspring = Array.from({ length: count }, (_, index): Item => ({
      ...newItem(category.id), name: birth.name.trim() + (count > 1 ? ' ' + (index + 1) : ''),
      type: 'Livestock', quantity: count === 1 ? quantity : 1, status: 'Owned',
      livestock: { ...livestockDefaults, tracking: birth.kind === 'group' ? 'Group' : 'Individual',
        species: parent.livestock?.species ?? '', breed: parent.livestock?.breed ?? '',
        birth: date, acquired: date, acquisition: hatched ? 'Hatched on property' : 'Born on property' },
    }))
    await this.items.bulkAdd(offspring)
  }

  async cancelAnimalSchedule(itemId: string, eventId: string) {
    await this.transaction('rw', this.events, async () => {
      const event = await this.events.get(eventId)
      if (!event || event.itemId !== itemId || event.type !== 'Livestock care') throw new Error('This livestock schedule changed.')
      const upcoming = occurrences(event, { from: localDate(), to: '9999-12-31' }, 1, true)[0]
      // A departed animal may also have an outstanding past appointment.
      const pending = upcoming ?? occurrences(event, { from: event.date, to: localDate() }, 1, true)[0]
      if (!pending) throw new Error('There is no outstanding occurrence to cancel.')
      await this.events.put({ ...event, cutoff: pending.index, exceptions: event.exceptions.filter(e =>
        e.kind === 'complete' || e.index < pending.index) })
    })
  }

  async removeLivestockRecord(record: LivestockRecord, reverse: boolean) {
    await this.transaction('rw', [this.items, this.livestockRecords, this.events], async () => {
      const current = await this.livestockRecords.get(record.id)
      if (!current || current.modified !== record.modified) throw new Error('This record changed. Reopen it before deleting.')
      if (current.kind === 'movement' && current.batchId) throw new Error('Reverse the batch to correct this departure.')
      if (current.kind === 'movement' && current.adjusted && reverse) {
        const item = current.itemId ? await this.items.get(current.itemId) : undefined
        if (item?.livestock?.tracking !== current.tracking) throw new Error('Restore the original tracking method before reversing this change.')
        await this.applyAnimalDelta(item, -movementDelta(current), departureStatus(current.movement))
      }
      if (current.kind === 'health' && current.occurrenceKey) {
        const separator = current.occurrenceKey.lastIndexOf(':')
        const series = await this.events.get(current.occurrenceKey.slice(0, separator))
        const linked = series && occurrenceAt(series, Number(current.occurrenceKey.slice(separator + 1)))
        if (linked?.status === 'completed' && linked.event.documentedTreatment) {
          throw new Error('Reopen the linked Calendar treatment before deleting this health record.')
        }
      }
      if (current.kind === 'health' && current.followUp) {
        const event = await this.events.get('livestock-followup:' + current.id)
        if (event && !event.exceptions.length && !event.recurrence) await this.events.delete(event.id)
      }
      await this.livestockRecords.delete(current.id)
    })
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
    if (target.create && (existing || (await this.meta.get('inventory'))?.deletedDefaults.includes(target.item.id))) {
      throw new Error('This inventory ID is already in use or belongs to a deleted default.')
    }
    const item = existing ?? (target.create ? { ...target.item, name: target.item.name.trim() } : undefined)
    if (!item || !validItem(item)) throw new Error('Choose equipment or enter a name and category.')
    const category = await this.categories.get(item.categoryId)
    if (!category || (!existing && category.archived)) throw new Error('Choose an active category for new equipment.')
    if (!existing) {
      if (item.trackingMode || item.collectionId || item.origin || item.groupTransfers || item.livestock?.damId || item.livestock?.sireId || item.stockAdjustments) throw new Error('Set tracking on the saved inventory item.')
      await this.validateSubcategory(item)
      await this.items.add(item)
    }
    return { item, categoryName: category.name }
  }

  private validateTransaction(record: PurchaseTransaction) {
    if (!validPurchase(record) || !validDate(record.date) || record.date > localDate()) {
      throw new Error('Enter a purchase date no later than today, a valid quantity and an optional unit price.')
    }
  }

  private async reconcileStock(item: Item, quantity: number) {
    if (individualCollection(item) || item.trackingMode === 'Ownership') {
      throw new Error('Record spending only or choose a quantity-tracked item or individual unit.')
    }
    if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > (groupMember(item) ? 1 : MAX_PURCHASE_VALUE)) {
      throw new Error('Enter a valid current stock quantity for this record.')
    }
    if (item.type === 'Livestock' && item.livestock?.tracking === 'Individual' && quantity > 1) throw new Error('An individual animal can only have one unit.')
    if (item.type === 'Livestock' && quantity > 0 && item.livestock?.lifeStatus !== 'Active') throw new Error('Create a new animal or reverse its departure before adding stock.')
    const status = item.archived || item.status === 'Not Applicable' ? item.status : quantity > 0 ? 'Owned' : item.type === 'Livestock' ? 'Unreviewed' : 'Needed'
    await this.updateItemFields(item.id, {
      quantity, status, plannedPurchase: item.plannedPurchase && (item.desired === null
        ? quantity <= (item.quantity ?? 0) : quantity < item.desired),
    })
  }

  async planPurchase(target: PurchaseTarget, remaining: number, estimate: number | null, priority: Priority, expectedBalance?: number | null) {
    await this.transaction('rw', [this.items, this.categories, this.subcategories, this.meta], async () => {
      if (!target.create) await this.requireItem(target.item)
      const { item } = await this.purchaseTarget(target)
      const balance = individualCollection(item) ? currentQuantity(item, collectionBalances(await this.items.toArray())) : item.quantity
      if (expectedBalance !== undefined && expectedBalance !== balance) throw new Error('Inventory quantity changed. Reopen the purchase plan.')
      const next = { ...item, desired: (balance ?? 0) + remaining, estimatedCost: estimate, priority, plannedPurchase: true }
      if (item.archived || item.status === 'Not Applicable' || (item.type === 'Livestock' && item.livestock?.lifeStatus !== 'Active') ||
          !Number.isSafeInteger(remaining) || remaining < 1 || !validItem(next)) {
        throw new Error('Choose active equipment and enter a valid outstanding quantity and estimate.')
      }
      await this.updateItemFields(item.id, { desired: next.desired, estimatedCost: estimate, priority, plannedPurchase: true })
    })
  }

  async recordPurchase(target: PurchaseTarget, fields: PurchaseFields, addStock: boolean, previousStock?: number) {
    return this.transaction('rw', [this.items, this.categories, this.purchases, this.subcategories, this.meta], async () => {
      const { item, categoryName } = await this.purchaseTarget(target)
      const record = await this.newTransaction(item, categoryName, fields)
      this.validateTransaction(record)
      if (fields.quantity === null) throw new Error('Enter the quantity purchased in this transaction.')
      if (addStock && (individualCollection(item) || item.trackingMode === 'Ownership')) {
        throw new Error('Record spending only or choose a quantity-tracked item or individual unit.')
      }
      if (addStock && (item.archived || item.status === 'Not Applicable')) throw new Error('Restore this equipment before adding inventory units.')
      await this.purchases.add(record)
      if (addStock) {
        if (item.quantity === null && item.status === 'Owned' && !target.create) await this.requireItem(target.item)
        const starting = item.quantity ?? (item.status === 'Owned' ? previousStock : 0)
        if (starting === undefined || !Number.isSafeInteger(starting) || starting < 0) {
          throw new Error('Enter the known quantity owned before adding the purchased units.')
        }
        await this.reconcileStock(item, starting + fields.quantity)
        if (item.type === 'Livestock' && item.livestock && !item.livestock.acquired && starting === 0) {
          await this.updateItemFields(item.id, { livestock: { ...item.livestock, acquired: fields.date, acquisition: 'Purchased' } })
        }

      }
      await this.updatePurchaseSummary(item)
      return record
    })
  }

  async editPurchase(id: string, fields: PurchaseFields, stock?: number, expected?: PurchaseTransaction, expectedItem?: Item) {
    return this.transaction('rw', [this.items, this.purchases, this.meta], async () => {
      const previous = await this.purchases.get(id)
      if (!previous) throw new Error('This purchase was removed.')
      if (expected && JSON.stringify(previous) !== JSON.stringify(expected)) throw new Error('This purchase changed elsewhere. Reopen it before editing.')
      if (stock !== undefined && expectedItem) await this.requireItem(expectedItem)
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

  async deletePurchase(id: string, stock?: number, expected?: PurchaseTransaction, expectedItem?: Item) {
    await this.transaction('rw', [this.items, this.purchases, this.meta], async () => {
      const record = await this.purchases.get(id)
      if (expected && JSON.stringify(record) !== JSON.stringify(expected)) throw new Error('This purchase changed elsewhere. Reopen it before deleting.')
      if (!record) return
      if (stock !== undefined && expectedItem) await this.requireItem(expectedItem)
      const item = record.itemId ? await this.items.get(record.itemId) : undefined
      if (stock !== undefined && !item) throw new Error('This purchase has no linked equipment to reconcile.')
      await this.purchases.delete(id)
      if (item) {
        if (stock !== undefined) await this.reconcileStock(item, stock)
        await this.updatePurchaseSummary(item)
      }
    })
  }

  private async validateSubcategory(item: Pick<Item, 'subcategoryId' | 'categoryId'>) {
    if (item.subcategoryId == null) return
    const group = await this.subcategories.get(item.subcategoryId)
    if (group?.parentId !== item.categoryId) {
      throw new Error('Choose a subcategory from this category.')
    }
  }

  private async writeSubcategory(parentId: string, name: string, id?: string, expectedName?: string) {
    const parent = await this.categories.get(parentId)
    const groups = await this.subcategories.where('parentId').equals(parentId).toArray()
    const trimmed = name.trim()
    if (!parent || parent.archived) throw new Error('Choose an active inventory category.')
    if (!trimmed) throw new Error('Enter a subcategory name.')
    if (groups.some(group => group.id !== id && group.name.trim().toLowerCase() === trimmed.toLowerCase())) {
      throw new Error('A subcategory with that name already exists.')
    }
    const current = groups.find(group => group.id === id)
    if (id && !current) throw new Error('This subcategory was removed.')
    if (expectedName !== undefined && current?.name !== expectedName) throw new Error('This subcategory was renamed elsewhere. Reopen it before renaming.')
    const group = current ? { ...current, name: trimmed } : {
      id: crypto.randomUUID(), parentId, name: trimmed, order: Math.max(-1, ...groups.map(value => value.order)) + 1,
    }
    if (livestockParent(parent) && !parent.livestockRoot) await this.categories.update(parentId, { livestockRoot: true })
    await this.subcategories.put(group)
    return group
  }

  saveSubcategory(parentId: string, name: string, id?: string, expectedName?: string) {
    return this.transaction('rw', [this.categories, this.subcategories], () => this.writeSubcategory(parentId, name, id, expectedName))
  }

  async moveSubcategory(id: string, direction: -1 | 1) {
    await this.transaction('rw', this.subcategories, async () => {
      const group = await this.subcategories.get(id)
      if (!group) throw new Error('This subcategory was removed.')
      const siblings = (await this.subcategories.where('parentId').equals(group.parentId).toArray())
        .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
      const index = siblings.findIndex(value => value.id === id)
      const other = index + direction
      if (other < 0 || other >= siblings.length) return
      siblings[index] = siblings[other]
      siblings[other] = group
      await this.subcategories.bulkPut(siblings.map((value, order) => ({ ...value, order })))
    })
  }

  async assignSubcategory(itemId: string, groupId: string | null, expected?: Item) {
    await this.transaction('rw', [this.items, this.subcategories, this.meta], async () => {
      const item = expected ? await this.requireItem(expected) : await this.items.get(itemId)
      if (!item || item.id !== itemId) throw new Error('This inventory item is unavailable.')
      await this.validateSubcategory({ ...item, subcategoryId: groupId })
      await this.updateItemFields(itemId, { subcategoryId: groupId })
    })
  }

  async removeSubcategory(id: string, destination: string | null, confirmed = false, domain?: 'equipment' | 'livestock') {
    await this.transaction('rw', [this.items, this.subcategories, this.meta], async () => {
      const group = await this.subcategories.get(id)
      if (!group) return
      if (destination && (id === destination || (await this.subcategories.get(destination))?.parentId !== group.parentId)) {
        throw new Error('Choose another subcategory under the same parent.')
      }
      const assigned = this.items.where('categoryId').equals(group.parentId).filter(item => item.subcategoryId === id)
      if (domain && await assigned.filter(item => (item.type === 'Livestock') !== (domain === 'livestock')).first()) {
        throw new Error('This subcategory is shared by equipment and livestock.')
      }
      if (!confirmed && await assigned.count()) throw new Error('Confirm how to reassign the items in this subcategory.')
      await assigned.modify({ subcategoryId: destination })
      await this.subcategories.delete(id)
      const meta = await this.meta.get('inventory')
      if (meta) await this.meta.update('inventory', { 'prefs.expandedSubcategories': (meta.prefs.expandedSubcategories ?? []).filter(key => key !== id) })
    })
  }

  async saveCategory(name: string, id?: string, expand = false, expectedName?: string) {
    return this.transaction('rw', this.categories, this.meta, async () => {
      const trimmed = name.trim()
      if (!trimmed) throw new Error('Enter a list name.')
      const categories = await this.categories.toArray()
      if (categories.some(category => category.id !== id && category.name.trim().toLowerCase() === trimmed.toLowerCase())) {
        throw new Error('A list with that name already exists.')
      }
      const current = categories.find(category => category.id === id)
      if (id && !current) throw new Error('This list was removed.')
      if (expectedName !== undefined && current?.name !== expectedName) throw new Error('This list was renamed elsewhere. Reopen it before renaming.')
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

  async removeCategory(id: string, destination?: string, { equipmentOnly = false } = {}) {
    await this.transaction('rw', [this.categories, this.items, this.subcategories, this.meta], async () => {
      if (equipmentOnly && await this.items.where('categoryId').equals(id).filter(item => item.type === 'Livestock').first()) {
        throw new Error('This list contains livestock.')
      }
      if (!destination) {
        if (await this.items.where('categoryId').equals(id).count()) throw new Error('Move the equipment before deleting this list.')
        await this.removeCategorySubcategories(id)
        await this.categories.delete(id)
        return
      }
      const target = await this.categories.get(destination)
      if (id === destination || !target || target.archived) throw new Error('Choose a different active category for this equipment.')
      await this.items.where('categoryId').equals(id).modify({ categoryId: destination, subcategoryId: null, modified: new Date().toISOString() })
      await this.removeCategorySubcategories(id)
      await this.categories.delete(id)
    })
  }

  private async removeCategorySubcategories(id: string) {
    const groups = this.subcategories.where('parentId').equals(id)
    const removed = new Set(await groups.primaryKeys())
    await groups.delete()
    const meta = await this.meta.get('inventory')
    if (meta) await this.meta.update('inventory', { 'prefs.expandedSubcategories': (meta.prefs.expandedSubcategories ?? []).filter(key => !removed.has(key) && key !== 'closed:' + id + ':uncategorized') })
  }

  async restoreCatalog(ids: readonly string[], expected: Data, containers: readonly string[] = []) {
    await this.transaction('rw', [this.items, this.categories, this.subcategories, this.meta, this.services, this.events, this.purchases, this.sales, this.livestockRecords], async () => {
      const current = await this.read()
      if (catalogState(current) !== catalogState(expected)) throw new Error('The catalog changed. Review the restoration preview again.')
      if (deletionConflicts(current).length) throw new Error('Review conflicting deletion markers in Settings first.')
      if ((!ids.length && !containers.length) || new Set(ids).size !== ids.length || new Set(containers).size !== containers.length) throw new Error('Select distinct defaults to restore.')
      const candidates = catalogCandidates(current)
      const rows = ids.map(id => candidates.find(row => row.item.id === id))
      if (rows.some(row => !row || row.blocked)) throw new Error('A selected default is unavailable or its parent category is archived.')
      const defaults = initialData()
      let order = Math.max(-1, ...current.categories.map(row => row.order)) + 1
      for (const id of [...containers].sort((a, b) => Number(defaults.categories.some(row => row.id === b)) - Number(defaults.categories.some(row => row.id === a)))) {
        const category = defaults.categories.find(row => row.id === id)
        const subcategory = defaults.subcategories.find(row => row.id === id)
        if (category) {
          if (await this.categories.get(id) || current.categories.some(row => row.name.trim().toLowerCase() === category.name.trim().toLowerCase())) throw new Error('This category already exists. Archived and renamed categories are kept.')
          await this.categories.add({ ...category, order: order++ })
        } else if (subcategory) {
          if (await this.subcategories.get(id)) throw new Error('This subcategory already exists.')
          const parentDefault = defaults.categories.find(row => row.id === subcategory.parentId)!
          const parent = await this.categories.get(subcategory.parentId) ?? current.categories.find(row => row.name.trim().toLowerCase() === parentDefault.name.trim().toLowerCase())
          if (parent?.archived) throw new Error('The parent category is archived.')
          if (!parent) {
            const category = defaults.categories.find(row => row.id === subcategory.parentId)!
            await this.categories.add({ ...category, order: order++ })
          }
          const parentId = parent?.id ?? subcategory.parentId
          const siblings = await this.subcategories.where('parentId').equals(parentId).toArray()
          if (siblings.some(row => row.name.trim().toLowerCase() === subcategory.name.trim().toLowerCase())) throw new Error('An equivalent subcategory already exists; keep its stable identity.')
          await this.subcategories.add({ ...subcategory, parentId, order: Math.max(-1, ...siblings.map(row => row.order)) + 1 })
        } else throw new Error('Choose a valid default container.')
      }
      for (const row of rows) {
        const item = row!.item
        if (!await this.categories.get(item.categoryId)) {
          const parent = defaults.categories.find(category => category.id === item.categoryId)!
          await this.categories.add({ ...parent, order: order++ })
        }
        if (item.subcategoryId) {
          const existing = await this.subcategories.get(item.subcategoryId)
          if (existing && existing.parentId !== item.categoryId) throw new Error('The default subcategory now belongs to another category. Review it before restoring.')
          if (!existing) {
            const group = defaults.subcategories.find(group => group.id === item.subcategoryId)!
            const siblings = await this.subcategories.where('parentId').equals(item.categoryId).toArray()
            const named = siblings.find(sibling => sibling.name.trim().toLowerCase() === group.name.trim().toLowerCase())
            if (named) item.subcategoryId = named.id
            else await this.subcategories.add({ ...group, parentId: item.categoryId, order: Math.max(-1, ...siblings.map(sibling => sibling.order)) + 1 })
          }
        }
        await this.items.add(item)
      }
      await this.meta.update('inventory', { deletedDefaults: current.deletedDefaults.filter(id => !ids.includes(id)) })
    })
  }
}
export const db = new InventoryDatabase()
