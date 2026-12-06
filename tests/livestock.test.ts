import { legacyCatalogFixture } from './legacyCatalog.fixture'
import { inventoryMetrics } from '../src/inventoryMetrics'
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { backup, csv, parseBackup } from '../src/backup'
import { calendarAttention, calendarEntries } from '../src/calendar'
import { livestockDefaults, livestockTotals, type BreedingRecord, type HealthRecord, type MovementRecord } from '../src/livestock'
import { localDate, newItem, type ManualEvent } from '../src/model'
import { finance } from '../src/sales'
import { InventoryDatabase } from '../src/storage'

const date = '2026-11-19'
const timestamp = '2026-11-19T12:00:00.000Z'
if (!globalThis.CustomEvent) {
  globalThis.CustomEvent = class CustomEvent<T> extends Event {
    detail: T
    constructor(type: string, options?: CustomEventInit<T>) { super(type, options); this.detail = options?.detail as T }
    initCustomEvent() {}
  }
}

it('migrates a version 5 database and its recovery snapshot without rewriting ledgers and recurrence', async () => {
  const name = randomUUID()
  const old = new Dexie(name)
  old.version(5).stores({ items: 'id,categoryId', categories: 'id', services: 'id,itemId',
    events: 'id,itemId', purchases: 'id,itemId', meta: 'id', recovery: 'id' })
  const data = legacyCatalogFixture()
  const item = data.items[0]
  const event: ManualEvent = { id: 'series', type: 'Inspection', date, itemId: item.id, title: 'Inspection',
    equipmentName: item.name, notes: '', anchorDay: 19, cutoff: null, exceptions: [],
    recurrence: { unit: 'months', step: 6, basis: 'scheduled', until: '', count: null } }
  const purchase = { id: 'legacy', itemId: item.id, equipmentName: item.name, categoryName: '', date,
    price: 25, quantity: 4, retailer: '', notes: '', recordedAt: timestamp }
  const { type: _type, unit: _unit, warrantyUntil: _warranty, reorderAt: _threshold, livestock: _livestock, ...legacy } = item
  const prefs = { ...data.prefs, page: 'Purchases' }
  const snapshot = { ...data, items: [legacy], events: [event], purchases: [purchase], prefs }
  await old.table('items').add(legacy)
  await old.table('categories').bulkAdd(data.categories)
  await old.table('events').add(event)
  await old.table('purchases').add(purchase)
  await old.table('meta').add({ id: 'inventory', prefs, deletedDefaults: [] })
  await old.table('recovery').add({ id: 'latest', data: snapshot })
  old.close()
  const db = new InventoryDatabase(name)
  try {
    await db.initialize()
    const state = await db.read()
    expect(state.items[0]).toMatchObject({ type: 'Equipment & assets', livestock: null })
    expect(state.purchases).toEqual([purchase])
    expect(state.events).toEqual([event])
    expect(state.prefs.page).toBe('Transactions')
    expect(state.sales).toEqual([])
    expect(state.livestockRecords).toEqual([])
    const recovery = (await db.recovery.get('latest'))!.data
    expect(parseBackup(JSON.stringify(backup(recovery))).purchases).toEqual([purchase])
    expect(parseBackup(JSON.stringify({ ...snapshot, schemaVersion: 5, exportedAt: timestamp })).purchases).toEqual([purchase])
  } finally { await db.delete() }
})

it('applies livestock adjustments once, preserves financial and care history, and atomically restores a backup', async () => {
  const db = new InventoryDatabase(randomUUID())
  const restored = new InventoryDatabase(randomUUID())
  try {
    await db.initialize()
    const original = await db.read()
    const draft = (name: string, quantity: number, species: string, tracking: 'Group' | 'Individual') => ({
      ...newItem(original.categories[0].id), name, quantity, type: 'Livestock' as const,
      status: quantity ? 'Owned' as const : 'Unreviewed' as const, livestock: { ...livestockDefaults, species, tracking },
    })
    const group = draft('Laying hens', 12, 'Chicken', 'Group')
    const ewe = draft('Katahdin ewe', 0, 'Sheep', 'Individual')
    await db.createItem(group, undefined, true)
    await db.createItem(ewe, undefined, true)
    const base = { itemId: group.id, animalName: group.name, date, notes: '', modified: timestamp }
    const hatch: MovementRecord = { ...base, id: 'hatch', kind: 'movement', movement: 'Hatching', quantity: 4, adjusted: true }
    await db.saveLivestockRecord(hatch)
    expect(inventoryMetrics((await db.read()).items).livestock).toEqual({ records: 1, animals: 16, species: 1 })
    await expect(db.saveLivestockRecord(hatch)).rejects.toThrow(/changed/)
    const sale = { itemId: group.id, itemName: group.name, itemType: group.type, date, price: 400,
      quantity: 3, buyer: '', notes: '', adjusted: true }
    await db.saveSale('flock-sale', sale)
    expect(inventoryMetrics((await db.read()).items).livestock).toEqual({ records: 1, animals: 13, species: 1 })
    await db.saveLivestockRecord({ ...hatch, id: 'death', movement: 'Death', quantity: 1 })
    await db.saveLivestockRecord({ ...hatch, id: 'historical', movement: 'Butchering', quantity: 20, adjusted: false })
    expect((await db.items.get(group.id))?.quantity).toBe(12)
    expect(inventoryMetrics((await db.read()).items).livestock).toEqual({ records: 1, animals: 12, species: 1 })
    const death = (await db.livestockRecords.get('death')) as MovementRecord
    await expect(db.saveLivestockRecord({ ...death, quantity: 200 }, death.modified)).rejects.toThrow(/stock/)
    expect(await db.livestockRecords.get('death')).toEqual(death)

    await db.recordPurchase({ item: ewe, create: false }, { date, quantity: 1, price: 5000, retailer: '', notes: '' }, true)
    await expect(db.recordPurchase({ item: ewe, create: false }, { date, quantity: 1, price: 5000, retailer: '', notes: '' }, true)).rejects.toThrow(/one unit/)
    expect(inventoryMetrics((await db.read()).items)).toMatchObject({ ownedEntries: 0, livestock: { records: 2, animals: 13, species: 2 } })
    const breeding: BreedingRecord = { ...base, id: 'breeding', kind: 'breeding', itemId: ewe.id, animalName: ewe.name,
      expected: '2026-12-13', delivered: '', pregnancy: 'Confirmed', born: null, surviving: null, partner: '', partnerId: null }
    await db.saveLivestockRecord(breeding)
    const health: HealthRecord = { ...base, id: 'care', kind: 'health', itemId: ewe.id, animalName: ewe.name,
      name: 'Hoof check', treatment: 'Health observation', dose: '', doseUnit: '', method: '', provider: '',
      meatUntil: '', milkUntil: '', followUp: '2026-11-25' }
    await db.saveLivestockRecord(health)
    const series = (await db.events.get('livestock-followup:care'))!
    const repeat = { ...series, id: 'care-series', date, anchorDay: 19,
      recurrence: { unit: 'months' as const, step: 6, basis: 'scheduled' as const, until: '', count: null } }
    await db.saveEvent(repeat)
    expect(calendarEntries(await db.read(), { from: '2027-05-19', to: '2027-05-19' }).map(event => event.title)).toContain(repeat.title)
    await db.completeEvent(series.id, 0, '2026-11-26', '', false, series.date,
      { name: 'Follow-up completed', treatment: 'Health observation', dose: '', doseUnit: '' })
    const beforeSale = await db.read()
    expect(calendarAttention(beforeSale, '2026-11-30').next).toBe(1)
    const careEntries = calendarEntries(beforeSale, { from: '2026-11-25', to: '2026-11-26' })
    expect(careEntries.filter(event => event.done).map(event => event.title)).toEqual(['Follow-up completed'])

    const completeSale = await db.saveSale('ewe-sale', { ...sale, itemId: ewe.id, itemName: ewe.name, quantity: 1, price: 250 })
    expect((await db.items.get(ewe.id))?.livestock?.lifeStatus).toBe('Sold')
    expect(livestockTotals((await db.read()).items)).toEqual({ records: 1, animals: 12, species: 1 })
    await db.removeSale(completeSale, true)
    expect((await db.items.get(ewe.id))?.livestock?.lifeStatus).toBe('Active')
    await db.removeItem((await db.items.get(ewe.id))!)
    await db.planPurchase({ item: original.items[0], create: false }, 1, 3000, 'Essential')
    const state = await db.read()
    expect(state.purchases).toHaveLength(1)
    expect(state.sales).toHaveLength(1)
    expect(state.livestockRecords.filter(record => record.animalName === ewe.name).every(record => record.itemId === null)).toBe(true)
    expect(finance(state, 'year', date)).toMatchObject({ actual: { total: 500000n }, revenue: { total: 120000n },
      net: 380000n, estimate: { total: 300000n } })
    expect(finance(state, '2025', date).net).toBe(0n)
    const imported = parseBackup(JSON.stringify(backup(state)))
    await restored.initialize()
    await restored.replace(imported)
    expect(await restored.read()).toEqual(imported)
  } finally { await db.delete(); await restored.delete() }
})

it('records offspring into inventory only once and supports record-only births', async () => {
  const db = new InventoryDatabase(randomUUID())
  try {
    await db.initialize()
    const category = (await db.read()).categories[0]
    const item = { ...newItem(category.id), name: 'Ewe', quantity: 1, status: 'Owned' as const, type: 'Livestock' as const,
      livestock: { ...livestockDefaults, species: 'Sheep' } }
    await db.createItem(item)
    const record: BreedingRecord = { id: 'delivery', itemId: item.id, animalName: item.name, kind: 'breeding',
      date, modified: timestamp, notes: '', partner: '', partnerId: null, pregnancy: 'Delivered',
      expected: '', delivered: localDate(), born: 2, surviving: 2 }
    await db.saveLivestockRecord(record, undefined, { kind: 'individual', name: 'Lamb' })
    const saved = (await db.livestockRecords.get(record.id)) as BreedingRecord
    await expect(db.saveLivestockRecord(saved, saved.modified, { kind: 'group', name: 'Lambs' })).rejects.toThrow(/already/)
    await db.saveLivestockRecord({ ...record, id: 'record-only' })
    expect(inventoryMetrics((await db.read()).items).livestock).toEqual({ records: 3, animals: 3, species: 1 })
  } finally { await db.delete() }
})

it('preserves livestock identity and histories while editing, reordering and removing custom subcategories', async () => {
  const db = new InventoryDatabase(randomUUID())
  try {
    await db.initialize()
    const initial = await db.read()
    const draft = { ...newItem(initial.categories[0].id), name: 'Test group', type: 'Livestock' as const,
      quantity: 4, status: 'Owned' as const, livestock: { ...livestockDefaults, species: 'Chicken', tracking: 'Group' as const } }
    await db.createItem(draft, undefined, true, '  Custom flock  ')
    const item = (await db.items.get(draft.id))!
    const first = (await db.subcategories.get(item.subcategoryId!))!
    expect(first.name).toBe('Custom flock')
    await expect(db.saveSubcategory(item.categoryId, 'custom FLOCK')).rejects.toThrow(/already exists/)
    await expect(db.saveSubcategory(item.categoryId, '   ')).rejects.toThrow(/name/)
    const unrelated = await db.saveSubcategory(initial.categories[0].id, 'Other items')
    await expect(db.assignSubcategory(item.id, unrelated.id)).rejects.toThrow(/from this category/)
    await db.removeSubcategory(unrelated.id, null)
    const second = await db.saveSubcategory(item.categoryId, 'Empty group')
    await db.moveSubcategory(second.id, -1)
    expect((await db.read()).subcategories.filter(group => group.parentId === item.categoryId).map(group => group.id)).toEqual([second.id, first.id])
    await db.saveSubcategory(item.categoryId, 'Renamed flock', first.id)
    expect((await db.items.get(item.id))?.subcategoryId).toBe(first.id)
    await db.recordPurchase({ item, create: false }, { date, quantity: 4, price: 10, retailer: '', notes: '' }, false)
    await db.saveEvent({ id: 'linked', type: 'Livestock care', date, itemId: item.id, title: 'Livestock check',
      equipmentName: item.name, notes: '', anchorDay: 19, cutoff: null, exceptions: [], recurrence: null })
    const before = await db.read()
    await db.assignSubcategory(item.id, second.id)
    await expect(db.removeSubcategory(second.id, first.id)).rejects.toThrow(/Confirm/)
    await db.removeSubcategory(second.id, first.id, true)
    expect((await db.items.get(item.id))?.subcategoryId).toBe(first.id)
    await db.preferences({ expandedSubcategories: [first.id], showInactiveLivestock: true })
    const saved = await db.read()
    expect(inventoryMetrics(saved.items)).toEqual(inventoryMetrics(before.items))
    expect(saved.purchases).toEqual(before.purchases)
    expect(saved.events).toEqual(before.events)
    expect(parseBackup(JSON.stringify(backup(saved)))).toEqual(saved)
    expect(csv(saved.items.filter(value => value.id === item.id), saved)).toContain('"Livestock","Renamed flock"')
    await expect(db.assignSubcategory(item.id, '')).rejects.toThrow(/subcategory/)
    let repairs = 0
    const repaired = parseBackup(JSON.stringify(backup({ ...saved, subcategories: saved.subcategories.filter(group => group.id !== first.id) })), count => { repairs = count })
    expect(repairs).toBe(1)
    expect(repaired.items.find(value => value.id === item.id)?.subcategoryId).toBeNull()
    await db.assignSubcategory(item.id, null)
    expect((await db.items.get(item.id))?.subcategoryId).toBeNull()
    await db.assignSubcategory(item.id, first.id)
    await db.removeCategory(item.categoryId, initial.categories[0].id)
    expect((await db.items.get(item.id))?.subcategoryId).toBeNull()
    expect((await db.read()).subcategories.some(group => group.parentId === item.categoryId)).toBe(false)
    expect((await db.read()).prefs.expandedSubcategories).toEqual([])
  } finally { await db.delete() }
})

it('opens version 8 data and backups without creating livestock groups or assignments', async () => {
  const name = randomUUID()
  const old = new Dexie(name)
  old.version(8).stores({ items: 'id,categoryId', categories: 'id', services: 'id,itemId', events: 'id,itemId',
    purchases: 'id,itemId', meta: 'id', recovery: 'id', sales: 'id,itemId,date', livestockRecords: 'id,itemId' })
  const { subcategories: _groups, ...data } = legacyCatalogFixture()
  const { expandedSubcategories: _expanded, showInactiveLivestock: _inactive, ...prefs } = data.prefs
  data.items.push({ ...newItem(data.categories[0].id, 'z-legacy-animal'), name: 'Legacy animal', type: 'Livestock',
    livestock: { ...livestockDefaults, species: 'Goat' }, quantity: 1, status: 'Owned' })
  const legacy = { ...data, prefs }
  await old.table('items').bulkAdd(data.items)
  await old.table('categories').bulkAdd(data.categories)
  await old.table('meta').add({ id: 'inventory', prefs, deletedDefaults: [] })
  await old.table('recovery').add({ id: 'latest', data: legacy })
  old.close()
  const db = new InventoryDatabase(name)
  try {
    await db.initialize()
    const migrated = await db.read()
    expect(migrated.items.filter(item => !item.id.startsWith('default-21-'))).toEqual(data.items)
    expect(migrated.subcategories).toHaveLength(7)
    expect(migrated.prefs).toMatchObject({ expandedSubcategories: [], showInactiveLivestock: false })
    const parsed = parseBackup(JSON.stringify({ ...legacy, schemaVersion: 8, exportedAt: timestamp }))
    expect(parsed.subcategories).toEqual([])
    expect(parsed.prefs).toEqual(migrated.prefs)
    const recovery = (await db.recovery.get('latest'))!.data
    expect(parseBackup(JSON.stringify(backup(recovery))).subcategories).toEqual([])
  } finally { await db.delete() }
})

it('writes planner data atomically and blocks accidental duplicate Calendar bookings', async () => {
  const db = new InventoryDatabase(randomUUID())
  try {
    await db.initialize()
    await db.updatePlanner(planner => ({ ...planner, notes: { 'freeze-water': 'Check the trough' } }))
    const event: ManualEvent = { id: 'seasonal-first', title: 'Seasonal water check', type: 'Other', date: '2026-12-01',
      seasonal: { id: 'freeze-water', year: 2027 }, itemId: null, equipmentName: '', notes: '',
      cutoff: null, recurrence: null, anchorDay: 1, exceptions: [] }
    await db.saveEvent(event)
    await expect(db.saveEvent({ ...event, id: 'seasonal-duplicate' })).rejects.toThrow(/already scheduled/)
    await db.removeEvent(event.id, 0, 'one')
    await db.saveEvent({ ...event, id: 'seasonal-replacement' })
    const state = await db.read()
    expect(state.planner.notes).toEqual({ 'freeze-water': 'Check the trough' })
    expect(state.events.map(row => row.id)).toEqual(['seasonal-replacement'])
    expect(parseBackup(JSON.stringify(backup(state)))).toEqual(state)
  } finally { await db.delete() }
})

it('requires a documented treatment, rolls back invalid treatment details, and can reopen without deleting health history', async () => {
  const db = new InventoryDatabase(randomUUID())
  try {
    await db.initialize()
    const data = await db.read()
    const animal = { ...newItem(data.categories[0].id), name: 'Test sheep group', type: 'Livestock' as const,
      quantity: 3, status: 'Owned' as const, livestock: { ...livestockDefaults, tracking: 'Group' as const, species: 'Sheep' } }
    await db.createItem(animal)
    const event: ManualEvent = { id: 'test-treatment', title: 'Record care', date, type: 'Livestock care',
      itemId: animal.id, equipmentName: animal.name, notes: '', documentedTreatment: true, anchorDay: 19,
      recurrence: { unit: 'days', step: 7, basis: 'completion', until: '', count: 2 }, cutoff: null, exceptions: [] }
    await db.saveEvent(event)
    await expect(db.completeEvent(event.id, 0, date, '', false, date, undefined, event)).rejects.toThrow(/Record the treatment/)
    const details = { name: 'Synthetic treatment', treatment: 'Other treatment' as const, dose: '', doseUnit: '' }
    await expect(db.completeEvent(event.id, 0, date, '', false, date, { ...details, meatUntil: 'invalid' }, event)).rejects.toThrow(/Invalid livestock/)
    expect((await db.events.get(event.id))?.exceptions).toEqual([])
    expect(await db.livestockRecords.count()).toBe(0)
    const writes = await Promise.allSettled([0, 1].map(() => db.completeEvent(event.id, 0, date, '', false, date, details, event)))
    expect(writes.map(write => write.status).sort()).toEqual(['fulfilled', 'rejected'])
    const [record] = await db.livestockRecords.toArray()
    expect(record).toMatchObject({ occurrenceKey: event.id + ':0', itemId: animal.id, name: details.name })
    expect(parseBackup(JSON.stringify(backup(await db.read()))).livestockRecords).toEqual([record])
    await expect(db.removeLivestockRecord(record, false)).rejects.toThrow(/Reopen the linked/)
    const completed = (await db.events.get(event.id))!
    await db.reopenEvent(event.id, 0, date, completed, true)
    const detached = (await db.livestockRecords.get(record.id)) as HealthRecord
    expect(detached.occurrenceKey).toBeUndefined()
    const reopened = (await db.events.get(event.id))!
    await db.completeEvent(event.id, 0, date, '', false, date, undefined, reopened, detached)
    expect(await db.livestockRecords.count()).toBe(1)
    expect((await db.items.get(animal.id))?.quantity).toBe(3)
    expect(await db.sales.count()).toBe(0)
    expect(await db.purchases.count()).toBe(0)
  } finally { await db.delete() }
})

it('reconciles a legacy Planner skip with its scheduled Calendar event in a single transaction', async () => {
  const { annualStatus } = await import('../src/seasonal/state')
  const db = new InventoryDatabase(randomUUID())
  try {
    await db.initialize()
    const id = 'freeze-water'
    const year = 2026
    const event: ManualEvent = { id: 'season-test', title: 'Synthetic seasonal task', date, type: 'Other',
      seasonal: { id, year }, itemId: null, equipmentName: '', notes: '', anchorDay: 19,
      recurrence: null, cutoff: null, exceptions: [] }
    await db.saveEvent(event)
    await db.updatePlanner(planner => ({ ...planner, history: [
      { id, year, date, status: 'Skipped' },
      { id, year: year - 1, date: '2025-11-19', status: 'Completed' },
    ] }))
    const before = await db.read()
    const stale = annualStatus(before.planner, before.events, id, year)
    expect(stale).toMatchObject({ status: 'Scheduled', direct: { status: 'Skipped' } })
    await db.resolvePlannerActivity(id, year, stale, 'skip')
    const after = await db.read()
    expect(annualStatus(after.planner, after.events, id, year)).toMatchObject({ status: 'Skipped', option: { eventId: 'manual-season-test-0' } })
    expect(after.planner.history).toEqual([{ id, year: year - 1, date: '2025-11-19', status: 'Completed' }])
    await expect(db.resolvePlannerActivity(id, year, stale, 'complete')).rejects.toThrow(/changed elsewhere/)
    await db.resolvePlannerActivity(id, year, annualStatus(after.planner, after.events, id, year), 'reopen')
    const reopened = await db.read()
    expect(annualStatus(reopened.planner, reopened.events, id, year).status).toBe('Scheduled')
  } finally { await db.delete() }
})

it('requires an atomic service record for documented maintenance and keeps ordinary reminders independent', async () => {
  const db = new InventoryDatabase(randomUUID())
  try {
    await db.initialize()
    const data = await db.read()
    const item = { ...newItem(data.categories[0].id), name: 'Test tiller', interval: 7 }
    await db.createItem(item)
    const expected = (await db.items.get(item.id))!
    const reminder: ManualEvent = { id: 'routine-service', title: 'Review tiller', date, type: 'Maintenance', itemId: item.id,
      equipmentName: item.name, notes: '', anchorDay: 19, recurrence: null, cutoff: null, exceptions: [] }
    await db.saveEvent(reminder)
    const legacy = await db.read()
    expect(parseBackup(JSON.stringify({ ...backup(legacy), schemaVersion: 11 })).events).toEqual([reminder])
    await db.completeEvent(reminder.id, 0, date, '', false, date, undefined, reminder)
    expect(await db.services.count()).toBe(0)
    const event: ManualEvent = { ...reminder, id: 'documented-service', documentedService: true }
    await db.saveEvent(event)
    const record = { id: 'new-service', itemId: item.id, date, hours: 2, cost: 25, notes: 'Changed oil' }
    const complete = (cost: number, equipment = expected) => db.completeEvent(event.id, 0, date, '', false, date,
      undefined, event, undefined, { item: equipment, service: { ...record, cost } })
    await expect(db.completeEvent(event.id, 0, date, '', false, date, undefined, event)).rejects.toThrow(/Record service/)
    await expect(complete(-1)).rejects.toThrow(/valid service/)
    expect((await db.events.get(event.id))?.exceptions).toEqual([])
    await db.editItem({ ...expected, notes: 'Edited elsewhere' }, expected)
    await expect(complete(25)).rejects.toThrow(/changed elsewhere/)
    const current = (await db.items.get(item.id))!
    await complete(25, current)
    await expect(complete(25, current)).rejects.toThrow(/series changed/)
    const saved = await db.read()
    expect(saved.services).toEqual([record])
    expect(saved.items.find(value => value.id === item.id)).toMatchObject({ lastService: date, nextService: '2026-11-26' })
    expect(saved.purchases).toEqual([])
    expect(saved.sales).toEqual([])
    expect(parseBackup(JSON.stringify(backup(saved))).events.find(value => value.id === event.id)?.exceptions[0]).toMatchObject({ serviceId: record.id })
    expect(() => parseBackup(JSON.stringify(backup({ ...saved, services: [] })))).toThrow(/invalid service reference/)
    await expect(db.reopenEvent(event.id, 0, date)).rejects.toThrow(/preserved/)
  } finally { await db.delete() }
})

it('bounds the full agenda while including every scheduled occurrence and excluding overdue projections', async () => {
  const db = new InventoryDatabase(randomUUID())
  try {
    await db.initialize()
    const event: ManualEvent = { id: 'daily', title: 'Synthetic task', date: '2026-11-11', type: 'Other',
      itemId: null, equipmentName: '', notes: '', anchorDay: 11, cutoff: null, exceptions: [],
      recurrence: { unit: 'days', step: 1, basis: 'scheduled', count: null, until: '' } }
    await db.saveEvent(event)
    await db.saveEvent({ ...event, id: 'projected', recurrence: { ...event.recurrence!, basis: 'completion' } })
    await db.removeEvent(event.id, 2, 'one', true, event)
    const data = await db.read()
    const range = { from: '2026-11-11', to: '2026-11-17' }
    const upcoming = calendarEntries(data, range, { agenda: 'upcoming' })
    const overdue = calendarEntries(data, range, { agenda: 'overdue' })
    expect(upcoming).toHaveLength(13)
    expect(new Set(upcoming.map(entry => entry.id)).size).toBe(13)
    expect(overdue).toHaveLength(7)
    expect(overdue.every(entry => !entry.projected && !entry.done)).toBe(true)
    expect(calendarAttention(data, '2026-11-18').overdue).toBe(overdue.length)
  } finally { await db.delete() }
})

it('preserves stable inventory history and derives an individual collection from actual owned units', async () => {
  const db = new InventoryDatabase(randomUUID())
  try {
    await db.initialize()
    const data = await db.read()
    const item = { ...newItem(data.categories[0].id), name: 'Test generators', status: 'Owned' as const,
      quantity: 3, desired: 4, purchaseDate: date, purchasePrice: 100, lastService: date, notes: 'Original history' }
    await db.createItem(item)
    const original = (await db.read()).items.find(row => row.id === item.id)!
    expect(parseBackup(JSON.stringify({ ...backup(await db.read()), schemaVersion: 12 })).items.find(row => row.id === item.id)).toEqual(original)
    await db.adjustQuantity(original, 2, 'Loss')
    await expect(db.changeTracking(original, 'Individual', 3)).rejects.toThrow(/changed elsewhere/)
    const adjusted = (await db.read()).items.find(row => row.id === item.id)!
    expect(adjusted.stockAdjustments?.[0]).toMatchObject({ before: 3, after: 2, reason: 'Loss' })
    await expect(db.changeTracking(adjusted, 'Individual', 3)).rejects.toThrow(/Correct any known quantity/)
    await db.changeTracking(adjusted, 'Individual', 2)
    const converted = await db.read()
    const parent = converted.items.find(row => row.id === item.id)!
    const members = converted.items.filter(row => row.collectionId === parent.id)
    expect(parent).toMatchObject({ trackingMode: 'Individual', quantity: null, desired: 4, lastService: date, notes: item.notes })
    expect(members.map(row => row.name)).toEqual(expect.arrayContaining(['Test generators 01', 'Test generators 02']))
    expect(new Set(members.map(row => row.id)).size).toBe(2)
    expect(converted.purchases).toHaveLength(1)
    expect(converted.purchases[0].itemId).toBe(item.id)
    expect(inventoryMetrics(converted.items).equipment).toEqual(inventoryMetrics([...data.items, original]).equipment)
    expect(inventoryMetrics(converted.items).physicalUnits.get('Units')).toBe(2)
    await expect(db.changeTracking(parent, 'Quantity', 2)).rejects.toThrow(/individual history/)
    await expect(db.recordPurchase({ item: parent, create: false }, { date, quantity: 1, price: 100, retailer: '', notes: '' }, true)).rejects.toThrow(/individual unit/)
    expect(await db.purchases.count()).toBe(1)
    await db.saveSale('test-sale', { itemId: members[0].id, itemName: members[0].name, itemType: item.type, date,
      quantity: 1, price: 90, buyer: '', notes: '', adjusted: true })
    const sold = await db.read()
    expect(inventoryMetrics(sold.items).physicalUnits.get('Units')).toBe(1)
    expect(inventoryMetrics(sold.items).equipment).toEqual(inventoryMetrics(converted.items).equipment)
    expect(sold.sales).toHaveLength(1)
    expect(parseBackup(JSON.stringify(backup(sold))).items.filter(row => row.collectionId === parent.id)).toHaveLength(2)
    expect(() => parseBackup(JSON.stringify(backup({ ...sold, items: sold.items.filter(row => row.id !== parent.id) })))).toThrow(/invalid inventory unit relationship/)
  } finally { await db.delete() }
})

it('counts a known quantity independently from ownership and preserves separate adjustment and transaction effects', async () => {
  const db = new InventoryDatabase(randomUUID())
  try {
    await db.initialize()
    const data = await db.read()
    const item = { ...newItem(data.categories[0].id), name: 'Test bedding', type: 'Consumables & supplies' as const, unit: 'Bags' }
    await db.createItem(item)
    await db.changeTracking((await db.read()).items.find(row => row.id === item.id)!, 'Ownership', null)
    const ownership = (await db.read()).items.find(row => row.id === item.id)!
    const owned = await db.changeItem(ownership, 'toggle-owned')
    expect(owned.quantity).toBeNull()
    await db.changeTracking(owned, 'Quantity', 5)
    const counted = (await db.read()).items.find(row => row.id === item.id)!
    expect(inventoryMetrics([counted]).physicalUnits.get('Bags')).toBe(5)
    await expect(db.adjustQuantity(counted, 6, 'Consumption')).rejects.toThrow(/applicable adjustment/)
    await expect(db.adjustQuantity(counted, -1, 'Consumption')).rejects.toThrow(/valid current stock/)
    await db.adjustQuantity(counted, 4, 'Consumption')
    expect(await db.purchases.count()).toBe(0)
    expect(await db.sales.count()).toBe(0)
    const current = (await db.read()).items.find(row => row.id === item.id)!
    await db.recordPurchase({ item: current, create: false }, { date, quantity: 3, price: 5, retailer: '', notes: '' }, true)
    expect((await db.items.get(item.id))?.quantity).toBe(7)
    await db.saveSale('partial', { itemId: current.id, itemName: current.name, itemType: current.type, date,
      quantity: 2, price: 6, buyer: '', notes: '', adjusted: true })
    expect((await db.items.get(item.id))?.quantity).toBe(5)
  } finally { await db.delete() }
})

it('converts a livestock group atomically and preserves its original records and population', async () => {
  const db = new InventoryDatabase(randomUUID())
  const restored = new InventoryDatabase(randomUUID())
  try {
    await db.initialize()
    const category = (await db.read()).categories[0]
    const group: import('../src/model').Item = { ...newItem(category.id), name: 'Converted group', type: 'Livestock',
      quantity: 12, status: 'Owned', livestock: { ...livestockDefaults, tracking: 'Group', species: 'Pig', breed: 'Kunekune' },
      purchaseDate: date, purchasePrice: 75 }
    await db.createItem(group)
    await db.saveLivestockRecord({ id: 'history', itemId: group.id, animalName: group.name, kind: 'weight',
      date, weight: 200, unit: 'lb', notes: 'Group observation', modified: timestamp })
    const before = await db.read()
    const expected = before.items.find(item => item.id === group.id)!
    const members = Array.from({ length: 12 }, (_, index) => ({ id: randomUUID(), name: 'Piglet ' + (index + 1) }))
    await expect(db.convertLivestockGroup(expected, members.slice(1))).rejects.toThrow(/preserve the recorded population/)
    await expect(db.convertLivestockGroup(expected, [{ ...members[0], id: before.items[0].id }, ...members.slice(1)])).rejects.toThrow()
    expect((await db.items.get(group.id))?.quantity).toBe(12)
    expect(await db.items.count()).toBe(before.items.length)
    await db.convertLivestockGroup(expected, members)
    await expect(db.convertLivestockGroup(expected, members)).rejects.toThrow(/changed elsewhere/)
    const after = await db.read()
    const container = after.items.find(item => item.id === group.id)!
    const individuals = after.items.filter(item => item.collectionId === group.id)
    expect(container).toMatchObject({ trackingMode: 'Individual', quantity: null })
    expect(inventoryMetrics(after.items).livestock.animals).toBe(12)
    expect(new Set(individuals.map(item => item.id)).size).toBe(12)
    expect(individuals.every(item => !item.origin && item.livestock?.tracking === 'Individual' && !item.livestock.birth)).toBe(true)
    expect(after.livestockRecords).toEqual(before.livestockRecords)
    expect(after.purchases).toEqual(before.purchases)
    await restored.initialize()
    await restored.replace(parseBackup(JSON.stringify(backup(after))))
    expect((await restored.read()).items.filter(item => item.collectionId === group.id)).toEqual(individuals)
  } finally { await restored.delete(); await db.delete() }
})

it('adds independent batches and transfers management without changing permanent origin or stock', async () => {
  const db = new InventoryDatabase(randomUUID())
  try {
    await db.initialize()
    const category = (await db.read()).categories[0]
    async function createGroup(name: string) {
      const group: import('../src/model').Item = { ...newItem(category.id), name, type: 'Livestock',
        quantity: 0, livestock: { ...livestockDefaults, tracking: 'Group', species: 'Pig', breed: 'Kunekune' } }
      await db.createItem(group)
      await db.convertLivestockGroup((await db.read()).items.find(item => item.id === group.id)!, [])
      return (await db.read()).items.find(item => item.id === group.id)!
    }
    const origin = await createGroup('Birth litter')
    const management = await createGroup('Grow-out')
    const destination = await createGroup('Breeding')
    const members = Array.from({ length: 12 }, (_, index) => ({ id: randomUUID(), name: 'Synthetic piglet ' + (index + 1) }))
    const batch = { group: management, members, origin: { groupId: origin.id, kind: 'Birth litter' as const }, birth: date }
    await db.addInventoryUnits(batch)
    await expect(db.addInventoryUnits(batch)).rejects.toThrow()
    const current = (await db.read()).items.filter(item => item.collectionId === management.id)
    await db.editItem({ ...current[0], notes: 'Changed elsewhere' }, current[0])
    await expect(db.transferGroupMembers(current.slice(0, 2), destination)).rejects.toThrow(/changed elsewhere/)
    const refreshed = (await db.read()).items.filter(item => item.collectionId === management.id)
    await db.transferGroupMembers(refreshed.slice(0, 2), destination)
    const result = await db.read()
    expect(inventoryMetrics(result.items).livestock.animals).toBe(12)
    expect(result.items.filter(item => item.collectionId === destination.id)).toHaveLength(2)
    expect(result.items.filter(item => item.origin?.groupId === origin.id)).toHaveLength(12)
    expect(result.items.find(item => item.id === current[0].id)?.groupTransfers).toMatchObject([{ from: management.id, to: destination.id }])
    expect(result.sales).toEqual([])
    expect(result.purchases).toEqual([])
    expect(parseBackup(JSON.stringify(backup(result))).items).toEqual(result.items)
    await expect(db.removeItem(origin)).rejects.toThrow(/Archive individually tracked/)
  } finally { await db.delete() }
})

it('adds independently identified equipment to an empty group without creating a dated purchase', async () => {
  const db = new InventoryDatabase(randomUUID())
  try {
    await db.initialize()
    const category = (await db.read()).categories[0]
    const group = { ...newItem(category.id), name: 'Generators', location: 'Shed' }
    await db.createItem(group)
    await db.enableEmptyEquipmentGroup((await db.read()).items.find(item => item.id === group.id)!)
    const collection = (await db.read()).items.find(item => item.id === group.id)!
    await db.addInventoryUnits({ group: collection, acquired: date, members: [{ id: randomUUID(), name: 'Generator 01' }] })
    const state = await db.read()
    expect(state.items.find(item => item.collectionId === group.id)).toMatchObject({ acquiredOn: date, purchaseDate: '', location: 'Shed' })
    expect(state.purchases).toEqual([])
    expect(inventoryMetrics(state.items).physicalUnits.get('Units')).toBe(1)
  } finally { await db.delete() }
})

it('assigns purpose to a twelve-member litter atomically without recording any departures or spending', async () => {
  const { activePurposeCounts } = await import('../src/livestock')
  const db = new InventoryDatabase(randomUUID())
  try {
    await db.initialize()
    const initial = await db.read()
    const origin: import('../src/model').Item = { ...newItem(initial.categories[0].id), name: 'Synthetic litter', type: 'Livestock',
      quantity: 0, livestock: { ...livestockDefaults, tracking: 'Group', species: 'Pig' } }
    await db.createItem(origin)
    await db.convertLivestockGroup((await db.read()).items.find(item => item.id === origin.id)!, [])
    const group = (await db.read()).items.find(item => item.id === origin.id)!
    await db.addInventoryUnits({ group, origin: { groupId: group.id, kind: 'Birth litter' },
      members: Array.from({ length: 12 }, (_, i) => ({ id: randomUUID(), name: 'Piglet ' + (i + 1) })) })
    const members = () => db.items.filter(item => item.collectionId === group.id).toArray()
    const selection = await members()
    await db.editItem({ ...selection[1], notes: 'Concurrent edit' }, selection[1])
    await expect(db.assignLivestockPurpose(selection.slice(0, 8), 'For sale')).rejects.toThrow(/changed elsewhere/)
    expect(activePurposeCounts(await members()).get('Unassigned')).toBe(12)
    const current = await members()
    await expect(db.assignLivestockPurpose([current[0], current[0]], 'For sale')).rejects.toThrow(/Choose individual animals/)
    await db.assignLivestockPurpose(current.slice(0, 8), 'For sale')
    await db.assignLivestockPurpose(current.slice(8, 10), 'Breeding')
    await db.assignLivestockPurpose(current.slice(10), 'Processing')
    expect(Object.fromEntries(activePurposeCounts(await members()))).toEqual({ 'For sale': 8, Breeding: 2, Processing: 2 })
    const soldLater = (await members()).find(item => item.livestock?.purpose === 'For sale')!
    await db.assignLivestockPurpose([soldLater], 'Unassigned')
    expect(activePurposeCounts(await members()).get('Unassigned')).toBe(1)
    const data = await db.read()
    expect(livestockTotals(data.items).animals).toBe(12)
    expect(data.items.filter(item => item.origin?.groupId === origin.id)).toHaveLength(12)
    expect(data.sales).toEqual([])
    expect(data.purchases).toEqual([])
    expect(data.livestockRecords).toEqual([])
    expect(parseBackup(JSON.stringify(backup(data)))).toEqual(data)
    const legacy = { ...backup(initial), schemaVersion: 14 }
    expect(parseBackup(JSON.stringify(legacy))).toEqual(initial)
    const malformed = { ...data, items: data.items.map(item => item.id === soldLater.id
      ? { ...item, livestock: { ...item.livestock!, purpose: 'Departed' } } : item) }
    expect(() => parseBackup(JSON.stringify(backup(malformed as typeof data)))).toThrow(/invalid or incomplete/)
  } finally { await db.delete() }
})

it('executes the twelve-piglet lifecycle with one sale, explicit recipients, protected origin and correction', async () => {
  const { saleCents } = await import('../src/sales')
  const db = new InventoryDatabase(randomUUID())
  const restored = new InventoryDatabase(randomUUID())
  try {
    await db.initialize()
    const categoryId = (await db.read()).categories[0].id
    const group = { ...newItem(categoryId), name: 'Kunekune litter', type: 'Livestock' as const, quantity: 0,
      livestock: { ...livestockDefaults, tracking: 'Group' as const, species: 'Pig', breed: 'Kunekune' } }
    await db.createItem(group)
    await db.convertLivestockGroup((await db.items.get(group.id))!, [])
    const container = (await db.items.get(group.id))!
    const batch = { group: container, origin: { groupId: group.id, kind: 'Birth litter' as const },
      members: Array.from({ length: 12 }, (_, i) => ({ id: randomUUID(), name: 'Piglet ' + String(i + 1).padStart(2, '0') })) }
    await db.addInventoryUnits(batch)
    await expect(db.addInventoryUnits(batch)).rejects.toThrow()
    const pigs = await db.items.bulkGet(batch.members.map(row => row.id))
    const animals = pigs.map(pig => pig!)
    await db.assignLivestockPurpose(animals.slice(0, 8), 'For sale')
    await db.assignLivestockPurpose(animals.slice(8, 10), 'Breeding')
    await db.assignLivestockPurpose(animals.slice(10), 'Processing')
    const current = (await db.items.bulkGet(animals.map(row => row.id))).map(row => row!)
    const treatment: HealthRecord = { id: 'selected-treatment', itemId: group.id, animalName: group.name, date, notes: '',
      modified: timestamp, kind: 'health', treatment: 'Other treatment', name: 'Synthetic care', dose: '', doseUnit: '',
      method: '', provider: '', meatUntil: '', milkUntil: '', followUp: '' }
    await db.recordBatchTreatment(container, treatment, current.slice(0, 3).map((item, i) => ({ item, dose: String(i), doseUnit: 'recorded unit', notes: '' })))
    await expect(db.recordBatchTreatment(container, treatment, current.slice(0, 3).map(item => ({ item, dose: '', doseUnit: '', notes: '' })))).rejects.toThrow()
    const sale = await db.sellLivestockBatch('litter-sale', container, current.slice(0, 8), { date, notes: '', buyer: 'Synthetic buyer', totalCents: 80000 })
    expect(saleCents(sale)).toBe(80000n)
    expect(await db.sales.count()).toBe(1)
    expect(livestockTotals((await db.read()).items).animals).toBe(4)
    const breeding = { ...newItem(categoryId), name: 'Breeding pigs', type: 'Livestock' as const, quantity: 0,
      livestock: { ...livestockDefaults, tracking: 'Group' as const, species: 'Pig' } }
    await db.createItem(breeding)
    await db.convertLivestockGroup((await db.items.get(breeding.id))!, [])
    await db.transferGroupMembers(current.slice(8, 10), (await db.items.get(breeding.id))!)
    await db.departLivestockBatch('processing', current.slice(10), 'Butchering', date, 'Synthetic processing')
    const state = await db.read()
    expect(livestockTotals(state.items).animals).toBe(2)
    expect(state.items.filter(item => item.origin?.groupId === group.id)).toHaveLength(12)
    expect(state.items.filter(item => item.livestock?.lifeStatus === 'Sold')).toHaveLength(8)
    expect(state.items.filter(item => item.livestock?.lifeStatus === 'Butchered')).toHaveLength(2)
    expect((state.livestockRecords.find(row => row.kind === 'health') as HealthRecord).recipients).toHaveLength(3)
    db.close()
    await db.open()
    expect(await db.read()).toEqual(state)
    await restored.initialize()
    await restored.replace(parseBackup(JSON.stringify(backup(await db.read()))))
    restored.close()
    await restored.open()
    expect(await restored.read()).toEqual(state)
    const departure = state.livestockRecords.find(row => row.kind === 'movement') as MovementRecord
    await db.reverseBatchDeparture(departure)
    expect(livestockTotals((await db.read()).items).animals).toBe(4)
    await db.reverseBatchSale(sale)
    expect(livestockTotals((await db.read()).items).animals).toBe(12)
    expect(saleCents((await db.sales.get(sale.id))!)).toBe(0n)
    expect(() => parseBackup(JSON.stringify(backup(state)))).not.toThrow()
  } finally { await restored.delete(); await db.delete() }
})

it('rejects stale batch selections and invalid allocations without partial livestock or ledger changes', async () => {
  const db = new InventoryDatabase(randomUUID())
  try {
    await db.initialize()
    const group = { ...newItem((await db.read()).categories[0].id), name: 'Atomic litter', type: 'Livestock' as const,
      quantity: 0, livestock: { ...livestockDefaults, tracking: 'Group' as const } }
    await db.createItem(group)
    await db.convertLivestockGroup((await db.items.get(group.id))!, [])
    const parent = (await db.items.get(group.id))!
    const ids = [randomUUID(), randomUUID()]
    await db.addInventoryUnits({ group: parent, members: ids.map((id, i) => ({ id, name: 'Animal ' + i })) })
    const animals = (await db.items.bulkGet(ids)).map(item => item!)
    const facts = { date, buyer: '', notes: '', totalCents: 101, allocations: [50, 50] }
    await expect(db.sellLivestockBatch('bad-allocation', parent, animals, facts)).rejects.toThrow(/allocations/)
    expect(await db.sales.count()).toBe(0)
    expect(livestockTotals((await db.read()).items).animals).toBe(2)
    await db.editItem({ ...animals[1], notes: 'Other tab' }, animals[1])
    await expect(db.departLivestockBatch('stale-departure', animals, 'Death', date, '')).rejects.toThrow(/changed elsewhere/)
    expect(await db.livestockRecords.count()).toBe(0)
    expect(livestockTotals((await db.read()).items).animals).toBe(2)
    const current = (await db.items.bulkGet(ids)).map(item => item!)
    const sale = await db.sellLivestockBatch('valid-sale', parent, current, { ...facts, allocations: [50, 51] })
    await db.correctBatchSale(sale, { date, buyer: 'Correction', notes: '', totalCents: 103 })
    await expect(db.reverseBatchSale(sale)).rejects.toThrow(/changed elsewhere/)
    const corrected = (await db.sales.get(sale.id))!
    expect(corrected.batch?.totalCents).toBe(103)
    expect(corrected.batch?.members.every(member => member.cents === undefined)).toBe(true)
    expect(livestockTotals((await db.read()).items).animals).toBe(0)
    await db.reverseBatchSale(corrected)
    await expect(db.reverseBatchSale(corrected)).rejects.toThrow()
    expect(livestockTotals((await db.read()).items).animals).toBe(2)
    const state = await db.read()
    expect(parseBackup(JSON.stringify(backup(state)))).toEqual(state)
  } finally { await db.delete() }
})

it('rolls back an equipment service batch on a duplicate history ID and records actual disposal history', async () => {
  const db = new InventoryDatabase(randomUUID())
  try {
    await db.initialize()
    const group = { ...newItem((await db.read()).categories[0].id), name: 'Service units' }
    await db.createItem(group)
    await db.enableEmptyEquipmentGroup((await db.items.get(group.id))!)
    const parent = (await db.items.get(group.id))!
    const ids = [randomUUID(), randomUUID()]
    await db.addInventoryUnits({ group: parent, members: ids.map((id, i) => ({ id, name: 'Generator ' + i })) })
    const members = (await db.items.bulkGet(ids)).map(item => item!)
    const facts = { date, value: '', notes: 'Synthetic service', cost: 15 }
    await db.services.add({ id: 'service-batch:' + ids[1], itemId: ids[1], date, notes: 'Existing record', cost: 1, hours: null })
    await expect(db.equipmentBatch('service-batch', members, 'Service', facts)).rejects.toThrow()
    expect(await db.services.count()).toBe(1)
    expect(await db.items.bulkGet(ids)).toEqual(members)
    await db.equipmentBatch('new-service', members, 'Service', facts)
    expect(await db.services.count()).toBe(3)
    expect(await db.purchases.count()).toBe(0)
    const service = (await db.services.get('new-service:' + ids[0]))!
    const unit = (await db.items.get(ids[0]))!
    await db.correctService(service, unit, { date, cost: 12, hours: 3, notes: 'Corrected actual service' })
    await expect(db.correctService(service, unit, { date, cost: 99, hours: null, notes: '' })).rejects.toThrow(/changed elsewhere/)
    expect((await db.services.get(service.id))?.cost).toBe(12)
    expect(await db.services.count()).toBe(3)
    const serviced = (await db.items.bulkGet(ids)).map(item => item!)
    await expect(db.equipmentBatch('stale', members, 'Disposal', facts)).rejects.toThrow(/changed elsewhere/)
    await db.equipmentBatch('disposal', serviced, 'Disposal', facts)
    const disposed = (await db.items.bulkGet(ids)).map(item => item!)
    expect(disposed.every(item => item.quantity === 0 && item.stockAdjustments?.at(-1)?.reason === 'Disposal')).toBe(true)
    expect(await db.services.count()).toBe(3)
    const state = await db.read()
    expect(parseBackup(JSON.stringify(backup(state)))).toEqual(state)
  } finally { await db.delete() }
})

it('records distinct batch weights atomically and preserves them in a backup', async () => {
  const db = new InventoryDatabase(randomUUID())
  try {
    await db.initialize()
    const initial = await db.read()
    const animal = (name: string) => ({ ...newItem(initial.categories[0].id), name, type: 'Livestock' as const,
      status: 'Owned' as const, quantity: 1, livestock: { ...livestockDefaults, species: 'Goat' } })
    const first = animal('First goat')
    const second = animal('Second goat')
    await db.createItem(first)
    await db.createItem(second)
    const members = (await db.read()).items.filter(item => item.id === first.id || item.id === second.id)
      .sort((a, b) => a.name.localeCompare(b.name))
    await expect(db.recordBatchWeights('invalid', members, date, 'lb', [9, -2])).rejects.toThrow(/valid weights/)
    expect(await db.livestockRecords.count()).toBe(0)
    await db.recordBatchWeights('weighing', members, date, 'kg', [9.1, 8.3])
    await expect(db.recordBatchWeights('weighing', members, date, 'kg', [9.1, 8.3])).rejects.toThrow()
    await db.editItem({ ...members[0], notes: 'Updated elsewhere' }, members[0])
    await expect(db.recordBatchWeights('stale', members, date, 'kg', [10, 9])).rejects.toThrow(/changed elsewhere/)
    const restored = parseBackup(JSON.stringify(backup(await db.read())))
    expect(restored.livestockRecords).toEqual(expect.arrayContaining([
      expect.objectContaining({ itemId: first.id, kind: 'weight', weight: 9.1, unit: 'kg' }),
      expect.objectContaining({ itemId: second.id, kind: 'weight', weight: 8.3, unit: 'kg' }),
    ]))
    expect(restored.livestockRecords).toHaveLength(2)
  } finally { await db.delete() }
})
