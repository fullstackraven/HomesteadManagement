import { mergeConflicts, mergeEvidence } from '../src/organization'
import { reportedInventory } from './inventoryMetrics.fixture'
import { legacyCatalogFixture } from './legacyCatalog.fixture'
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { calendarAttention, calendarEntries, monthCells, monthDate } from '../src/calendar'
import { actionableOccurrences, occurrences, occurrenceAt } from '../src/recurrence'
import { backup, csv, parseBackup, prepareDeletionRecovery, validatedBackup, validDate } from '../src/backup'
import { addDays, coverage, dueStatus, initialData, knownTotal, newItem, shopping, unitsNeeded, type LegacyEvent, type ManualEvent, type Service } from '../src/model'
import { InventoryDatabase } from '../src/storage'
import { actualCents, extendedCents, plannedCents, spending } from '../src/purchaseLedger'
import { finance } from '../src/sales'
import { livestockDefaults } from '../src/livestock'

if (!globalThis.CustomEvent) {
  globalThis.CustomEvent = class CustomEvent<T> extends Event {
    detail: T
    constructor(type: string, options?: CustomEventInit<T>) {
      super(type, options)
      this.detail = options?.detail as T
    }
    initCustomEvent() {}
  }
}
const databases: InventoryDatabase[] = []
function database(name = randomUUID() as string) {
  const db = new InventoryDatabase(name)
  databases.push(db)
  return db
}
afterEach(async () => {
  const current = databases.splice(0)
  for (const db of current) db.close()
  for (const db of current) await db.delete()
})

describe('Catalog and statistics', () => {
  it('creates the complete catalog with stable, distinct IDs and blank personal data', () => {
    const data = initialData()
    expect(data.categories).toHaveLength(21)
    expect(data.items).toHaveLength(674)
    expect(data.categories.map(category => data.items.filter(item => item.categoryId === category.id).length))
      .toEqual([24, 39, 26, 31, 31, 28, 34, 18, 29, 24, 28, 23, 27, 21, 27, 22, 18, 20, 19, 39, 146])
    expect(new Set(data.items.map(item => item.id)).size).toBe(674)
    expect(data.items.map(item => item.id)).toEqual(initialData().items.map(item => item.id))
    expect(data.items.every(item => !item.plannedPurchase && item.status === 'Unreviewed' && item.quantity === null && item.desired === null && item.purchasePrice === null)).toBe(true)
  })
  it('calculates coverage from applicable items and separates review from confirmed needs', () => {
    const [a, b, c, d, e] = initialData().items
    const items = [{ ...a, status: 'Owned', priority: 'Future', plannedPurchase: true }, { ...b, status: 'Needed' },
      { ...c, status: 'Not Applicable', plannedPurchase: true }, { ...d, archived: true, plannedPurchase: true }, e] as typeof a[]
    expect(coverage(items)).toEqual({ owned: 1, total: 3, percent: 33 })
    expect(shopping(items).map(item => item.id)).toEqual([a.id])
  })
  it('totals only known quantities and prices', () => {
    const [a, b] = initialData().items
    const items = [{ ...a, estimatedCost: 19.99, desired: 4, quantity: 1 }, { ...b, estimatedCost: null }]
    expect(knownTotal(items, item => item.estimatedCost, unitsNeeded)).toEqual({ amount: 59.97, unknown: 1 })
  })
  it('uses local calendar dates and distinguishes due from overdue', () => {
    expect(addDays('2028-02-28', 2)).toBe('2028-03-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(dueStatus('2026-11-27', '2026-11-28')).toBe('Overdue')
    expect(dueStatus('2026-11-28', '2026-11-28')).toBe('Due today')
    expect(dueStatus('2026-11-29', '2026-11-28')).toBe('Upcoming')
    expect(validDate('2026-02-30')).toBe(false)
  })
})

describe('IndexedDB and exports', () => {
  it('initializes once under concurrent access and preserves edits and deletions across connections', async () => {
    const first = database()
    await Promise.all([first.initialize(), first.initialize()])
    const [removed, retained] = (await first.read()).items
    await first.removeItem(removed)
    await first.editItem({ ...retained, status: 'Owned', quantity: 4, notes: 'Test only' }, retained)
    first.close()
    const reopened = database(first.name)
    await reopened.initialize()
    const data = await reopened.read()
    expect(data.items).toHaveLength(673)
    expect(data.deletedDefaults).toEqual([removed.id])
    expect(data.items.find(item => item.id === retained.id)).toMatchObject({ status: 'Owned', quantity: 4, notes: 'Test only' })
    await reopened.restoreCatalog([removed.id], await reopened.read())
    expect((await reopened.read()).items).toHaveLength(674)
    expect((await reopened.items.get(retained.id))?.quantity).toBe(4)
  })
  it('reassigns equipment before deleting a category and rejects an invalid destination', async () => {
    const db = database()
    await db.initialize()
    await expect(db.removeCategory('category-1', 'category-1')).rejects.toThrow()
    await db.removeCategory('category-1', 'category-2')
    const data = await db.read()
    expect(data.categories).toHaveLength(20)
    expect(data.items).toHaveLength(674)
    expect(data.items.filter(item => item.categoryId === 'category-2')).toHaveLength(63)
  })
  it('merges duplicate equipment, retains the source and transfers its service history', async () => {
    const db = database()
    await db.initialize()
    const [source, target] = (await db.read()).items
    await db.editItem({ ...source, notes: 'Spare in shed', quantity: 3, status: 'Owned', plannedPurchase: true, desired: 5 }, source,
      { id: 'merged-service', itemId: source.id, date: '2026-11-28', notes: '', cost: null, hours: null })
    await db.editItem({ ...target, quantity: 2, notes: 'Keep this note' }, target)
    await reviewedMerge(db, source.id, target.id)
    expect(await db.items.get(source.id)).toMatchObject({ archived: true, quantity: 3, plannedPurchase: false })
    expect(await db.items.get(target.id)).toMatchObject({ status: 'Owned', quantity: 2, desired: 5, plannedPurchase: true, notes: 'Keep this note\n\nFrom ABC fire extinguishers:\nSpare in shed' })
    expect(await db.services.get('merged-service')).toMatchObject({ itemId: target.id })
  })
  it('round-trips full backups with history, preferences, archived and deleted items', async () => {
    const db = database()
    await db.initialize()
    const [item, removed] = (await db.read()).items
    const service: Service = { id: 'service-1', itemId: item.id, date: '2026-11-28', notes: 'Inspection', cost: 12, hours: 35 }
    await db.editItem({ ...item, archived: true, plannedPurchase: true, nextService: '2026-12-28', interval: 30, purchasePrice: 42, quantity: 2 }, item, service)
    await db.removeItem(removed)
    await db.preferences({ appearance: 'Dark', expanded: ['category-2'] })
    const data = await db.read()
    const restored = parseBackup(JSON.stringify(backup(data)))
    expect(restored).toEqual(data)
    await db.replace(initialData())
    expect((await db.recovery.get('latest'))?.data).toEqual(data)
    await db.replace(restored)
    expect(await db.read()).toEqual(data)
  })
  it('validates malformed, incompatible and dangling backup records without changing inventory', async () => {
    const db = database()
    await db.initialize()
    const data = await db.read()
    const payload = backup(data)
    expect(() => parseBackup('not JSON')).toThrow()
    expect(() => parseBackup(JSON.stringify({ ...payload, schemaVersion: 99 }))).toThrow(/Unsupported/)
    expect(() => parseBackup(JSON.stringify({ ...payload, categories: [] }))).toThrow(/references/)
    expect(() => parseBackup(JSON.stringify({ ...payload, items: [{ ...data.items[0], quantity: -3 }] }))).toThrow(/invalid/)
    expect(await db.read()).toEqual(data)
  })
  it('quotes CSV fields, preserves newlines and neutralizes spreadsheet formulas', () => {
    const data = initialData()
    const item = { ...data.items[0], notes: 'Shed, "north"\nShelf two', location: '=sample' }
    expect(csv([item], data)).toContain('"Shed, ""north""\nShelf two"')
    expect(csv([item], data)).toContain('"\'=sample"')
    expect(csv([item], data)).toContain('\r\n')
  })
})


it('updates a real version 1 database and normalizes legacy downloads without inferring intent', async () => {
  const { events, purchases, ...now } = legacyCatalogFixture()
  expect(events).toEqual([])
  expect(purchases).toEqual([])
  const [item, removed] = now.items
  const { plannedPurchase, ...legacyItem } = { ...item, status: 'Needed', pinned: true, estimatedCost: 27, quantity: 2, purchasePrice: 19, purchaseDate: '2025-01-08' }
  expect(plannedPurchase).toBe(false)
  const legacy = { ...now, items: [legacyItem], deletedDefaults: [removed.id], services: [
    { id: 'v1-service', itemId: item.id, date: '2025-10-01', notes: 'Saved service', cost: null, hours: null },
  ] }
  const name = randomUUID()
  const old = new Dexie(name)
  old.version(1).stores({ items: 'id,categoryId', categories: 'id', services: 'id,itemId', meta: 'id', recovery: 'id' })
  await old.table('items').bulkPut(legacy.items)
  await old.table('categories').bulkPut(legacy.categories)
  await old.table('services').bulkPut(legacy.services)
  await old.table('meta').put({ id: 'inventory', prefs: legacy.prefs, deletedDefaults: legacy.deletedDefaults })
  await old.table('recovery').put({ id: 'latest', data: legacy })
  old.close()
  const db = database(name)
  await db.initialize()
  const expected = { ...legacy, events: [], items: [{ ...legacyItem, plannedPurchase: false }], purchases: [{
    id: 'legacy-current:' + item.id, itemId: item.id, equipmentName: item.name, categoryName: now.categories[0].name,
    date: legacyItem.purchaseDate, price: legacyItem.purchasePrice, quantity: null, retailer: '', notes: '', recordedAt: '',
  }] }
  const upgraded = await db.read()
  expect({ ...upgraded, sportsCatalogApplied: undefined, items: upgraded.items.filter(item => !item.id.startsWith('default-21-')),
    categories: upgraded.categories.filter(category => category.id !== 'category-21'), subcategories: [] }).toEqual(expected)
  expect(upgraded.subcategories).toHaveLength(7)
  expect((await db.recovery.get('latest'))?.data).toEqual(expected)
  const imported = parseBackup(JSON.stringify({ ...legacy, schemaVersion: 1, exportedAt: item.created }))
  expect(imported).toEqual(expected)
  await db.replace(imported)
  const restored = parseBackup(JSON.stringify(backup(await db.read())))
  expect(restored.items.find(value => value.id === item.id)).toEqual(expected.items[0])
  expect(restored.subcategories).toHaveLength(7)
  await db.restoreCatalog((await import('../src/organization')).catalogCandidates(await db.read()).filter(row => !row.deleted && !row.blocked && !row.equivalents.length).map(row => row.item.id), await db.read())
  expect(shopping((await db.read()).items)).toEqual([])
})

it('records a partial purchase and clears intent only once the target is reached', async () => {
  const db = database()
  await db.initialize()
  const [item] = (await db.read()).items
  await db.editItem({ ...item, desired: 5, quantity: 1, plannedPurchase: true, purchasePrice: 12 }, item)
  await db.recordPurchase({ item, create: false }, { quantity: 2, date: '2025-01-01', price: 10, retailer: '', notes: '' }, true)
  expect(await db.items.get(item.id)).toMatchObject({ plannedPurchase: true, status: 'Owned', quantity: 3, purchasePrice: 10 })
  await expect(db.recordPurchase({ item, create: false }, { quantity: 0, date: '2025-01-01', price: 10, retailer: '', notes: '' }, true)).rejects.toThrow(/valid quantity/)
  await db.recordPurchase({ item, create: false }, { quantity: 2, date: '2025-01-02', price: 11, retailer: '', notes: '' }, true)
  expect(await db.items.get(item.id)).toMatchObject({ plannedPurchase: false, status: 'Owned', quantity: 5, purchasePrice: 11, purchaseDate: '2025-01-02' })
})

it('migrates version 2 records and calendar-free recovery snapshots', async () => {
  const name = randomUUID()
  const old = new Dexie(name)
  old.version(2).stores({ items: 'id,categoryId', categories: 'id', services: 'id,itemId', meta: 'id', recovery: 'id' })
  const { events, purchases, ...data } = legacyCatalogFixture()
  data.items[0].plannedPurchase = true
  await old.table('items').bulkPut(data.items)
  await old.table('categories').bulkPut(data.categories)
  await old.table('meta').put({ id: 'inventory', prefs: data.prefs, deletedDefaults: data.deletedDefaults })
  await old.table('recovery').put({ id: 'latest', data })
  old.close()
  const db = database(name)
  await db.initialize()
  const expected = { ...data, events, purchases }
  const upgraded = await db.read()
  expect({ ...upgraded, sportsCatalogApplied: undefined, items: upgraded.items.filter(item => !item.id.startsWith('default-21-')),
    categories: upgraded.categories.filter(category => category.id !== 'category-21'), subcategories: [] }).toEqual(expected)
  expect(upgraded.subcategories).toHaveLength(7)
  expect((await db.recovery.get('latest'))?.data).toEqual(expected)
  expect(parseBackup(JSON.stringify({ ...data, schemaVersion: 2, exportedAt: new Date().toISOString() }))).toEqual(expected)
})

const manual: ManualEvent = {
  id: 'manual-test', title: 'Check filters', type: 'Inspection', date: '2024-01-31',
  itemId: null, equipmentName: '', notes: '', recurrence: { unit: 'months', step: 1, basis: 'scheduled', until: '', count: null },
  anchorDay: 31, cutoff: null, exceptions: [],
}
const historicalRange = { from: '2024-01-01', to: '2026-01-01' }
const dates = (event: ManualEvent, from: string, to: string) => occurrences(event, { from, to }).map(entry => entry.event.date)

it('seeks directly to distant windows and preserves calendar anchors and local days', () => {
  expect(monthDate('2025-12-31', 1)).toBe('2026-01-31')
  expect(monthCells('2024-02-10').at(-1)).toBe('2024-02-29')
  expect(dates(manual, '2024-02-01', '2024-03-31')).toEqual(['2024-02-29', '2024-03-31'])
  expect(dates(manual, '2025-02-01', '2025-02-28')).toEqual(['2025-02-28'])
  const august = { ...manual, date: '2023-08-31', recurrence: { ...manual.recurrence!, step: 6 } }
  expect(dates(august, '2024-02-01', '2024-08-31')).toEqual(['2024-02-29', '2024-08-31'])
  const leap = { ...manual, date: '2024-02-29', anchorDay: 29, recurrence: { ...manual.recurrence!, step: 12 } }
  expect(dates(leap, '2025-01-01', '2028-12-31')).toEqual(['2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29'])
  const week = { ...manual, date: '2026-03-01', recurrence: { ...manual.recurrence!, unit: 'days' as const, step: 7 } }
  expect(dates(week, '2026-03-01', '2026-03-20')).toEqual(['2026-03-01', '2026-03-08', '2026-03-15'])
  const custom = { ...week, recurrence: { ...week.recurrence, step: 11, count: 4, until: '2026-03-12' } }
  expect(dates(custom, '2026-03-01', '2026-05-01')).toEqual(['2026-03-01', '2026-03-12'])
  const ancient = { ...week, date: '1000-01-01', recurrence: { ...week.recurrence, step: 1 } }
  expect(dates(ancient, '2999-01-01', '2999-01-03')).toEqual(['2999-01-01', '2999-01-02', '2999-01-03'])
  expect(occurrences({ ...ancient, recurrence: { ...ancient.recurrence, step: 0 } }, { from: '2999-01-01', to: '2999-01-31' })).toEqual([])
})

it('completes only the chosen fixed occurrences, once each, without moving the schedule', async () => {
  const db = database()
  await db.initialize()
  await db.saveEvent(manual)
  await Promise.all([db.completeEvent(manual.id, 0, '2024-02-02'), db.completeEvent(manual.id, 0, '2024-02-02')])
  await db.completeEvent(manual.id, 1, '2024-02-01')
  const [series] = (await db.read()).events
  expect(series.exceptions).toHaveLength(2)
  expect(occurrenceAt(series, 0)).toMatchObject({ scheduledDate: '2024-01-31', completedDate: '2024-02-02' })
  expect(occurrenceAt(series, 1)).toMatchObject({ scheduledDate: '2024-02-29', completedDate: '2024-02-01' })
  expect(occurrenceAt(series, 2)?.event.date).toBe('2024-03-31')
  await db.reopenEvent(manual.id, 0, '2024-01-31')
  const reopened = (await db.read()).events[0]
  expect(occurrenceAt(reopened, 0)?.status).toBe('scheduled')
  expect(occurrenceAt(reopened, 1)?.status).toBe('completed')
  expect(occurrenceAt(reopened, 2)?.scheduledDate).toBe('2024-03-31')
})

it('projects completion-based dates, blocks future completions and safely recalculates corrections', async () => {
  const db = database()
  await db.initialize()
  const event = { ...manual, recurrence: { ...manual.recurrence!, basis: 'completion' as const, count: 3 } }
  await db.saveEvent(event)
  expect(occurrenceAt(event, 1)).toMatchObject({ status: 'projected', scheduledDate: '2024-02-29' })
  await expect(db.completeEvent(event.id, 1, '2024-02-10')).rejects.toThrow(/current scheduled occurrence/)
  await db.completeEvent(event.id, 0, '2024-02-02')
  const current = async () => (await db.read()).events[0]
  expect(occurrenceAt(await current(), 1)).toMatchObject({ status: 'scheduled', scheduledDate: '2024-03-02' })
  expect(occurrenceAt(await current(), 2)).toMatchObject({ status: 'projected', scheduledDate: '2024-04-02' })
  await db.completeEvent(event.id, 0, '2024-02-06', 'Corrected', true)
  expect(occurrenceAt(await current(), 1)?.scheduledDate).toBe('2024-03-06')
  await db.completeEvent(event.id, 1, '2024-03-08')
  await expect(db.completeEvent(event.id, 0, '2024-03-09', '', true)).rejects.toThrow(/in order/)
  expect(occurrenceAt(await current(), 2)).toMatchObject({ status: 'scheduled', scheduledDate: '2024-04-08' })
  expect(occurrenceAt(await current(), 3)).toBeUndefined()
})

it('preserves exception history across scoped edits, exclusions and series discontinuation', async () => {
  const db = database()
  await db.initialize()
  await db.saveEvent(manual)
  await db.completeEvent(manual.id, 0, '2024-01-31')
  await db.editEvent(manual.id, 1, 'one', { ...manual, title: 'Different task', date: '2024-02-20' })
  let series = (await db.read()).events[0]
  expect(occurrenceAt(series, 1)?.event).toMatchObject({ title: 'Different task', date: '2024-02-20' })
  expect(occurrenceAt(series, 2)?.event.title).toBe(manual.title)
  await db.removeEvent(manual.id, 2, 'one')
  await db.removeEvent(manual.id, 3, 'one', true)
  await db.editEvent(manual.id, 4, 'future', { ...manual, title: 'Future series', date: '2024-05-25', anchorDay: 25 })
  const state = await db.read()
  series = state.events.find(e => e.id === manual.id)!
  const successor = state.events.find(e => e.id !== manual.id)!
  expect(occurrenceAt(series, 0)?.status).toBe('completed')
  expect(occurrenceAt(series, 2)).toBeUndefined()
  expect(occurrenceAt(series, 3)?.status).toBe('skipped')
  expect(occurrenceAt(series, 4)).toBeUndefined()
  expect(occurrenceAt(successor, 1)?.event.date).toBe('2024-06-25')
  await db.editEvent(successor.id, 1, 'series', { ...successor, recurrence: { ...successor.recurrence!, step: 3 } })
  expect(occurrenceAt((await db.events.get(successor.id))!, 1)?.event.date).toBe('2024-08-25')
  await db.removeEvent(successor.id, 1, 'future')
  expect(occurrenceAt((await db.events.get(successor.id))!, 1)).toBeUndefined()
  await db.removeEvent(series.id, 1, 'series')
  const exported = backup(await db.read())
  expect(parseBackup(JSON.stringify(exported))).toEqual(await db.read())
  expect(occurrenceAt((await db.events.get(series.id))!, 0)?.status).toBe('completed')
  expect(occurrenceAt((await db.events.get(series.id))!, 1)).toBeUndefined()
})

it('migrates v3 pending roots independently and keeps historical predecessors inert', async () => {
  const name = randomUUID()
  const old = new Dexie(name)
  old.version(3).stores({ items: 'id,categoryId', categories: 'id', services: 'id,itemId', meta: 'id', recovery: 'id', events: 'id,itemId', purchases: 'id,itemId' })
  const { events: _, ...data } = legacyCatalogFixture()
  const legacy: LegacyEvent[] = [
    { id: 'complete', title: 'Same title', type: 'Maintenance', date: '2026-05-19', notes: '', itemId: data.items[0].id,
      equipmentName: data.items[0].name, completedDate: '2026-05-20', recurrence: { unit: 'months', step: 6 }, anchorDay: 19 },
    { id: 'pending', title: 'Same title', type: 'Maintenance', date: '2026-11-20', notes: '', itemId: data.items[0].id,
      equipmentName: data.items[0].name, completedDate: '', recurrence: { unit: 'months', step: 6 }, anchorDay: 20 },
    { id: 'single', title: 'One-time', type: 'Other', date: '2026-11-19', notes: '', itemId: null,
      equipmentName: '', completedDate: '', recurrence: null, anchorDay: 19 },
  ]
  await old.table('items').bulkPut(data.items)
  await old.table('categories').bulkPut(data.categories)
  await old.table('events').bulkPut(legacy)
  await old.table('meta').put({ id: 'inventory', prefs: data.prefs, deletedDefaults: [] })
  await old.table('recovery').put({ id: 'latest', data: { ...data, events: legacy } })
  old.close()
  const db = database(name)
  await db.initialize()
  const actual = await db.read()
  expect(actual.items.filter(item => !item.id.startsWith('default-21-'))).toEqual(data.items)
  expect(actual.events).toHaveLength(3)
  expect(occurrenceAt(actual.events[0], 0)?.completedDate).toBe('2026-05-20')
  expect(occurrenceAt(actual.events[0], 1)).toBeUndefined()
  expect(occurrenceAt(actual.events[1], 1)).toMatchObject({ scheduledDate: '2027-05-20', status: 'projected' })
  expect(occurrenceAt(actual.events[2], 1)).toBeUndefined()
  expect((await db.recovery.get('latest'))?.data.events).toEqual(actual.events)
  expect(parseBackup(JSON.stringify({ ...data, events: legacy, schemaVersion: 3, exportedAt: new Date().toISOString() })).events).toEqual(actual.events)
})

it('bounds future projections across many long-running series without materializing records', () => {
  const data = initialData()
  data.events = Array.from({ length: 400 }, (_, index) => ({ ...manual, id: 'old-' + index,
    date: '1950-01-01', recurrence: { ...manual.recurrence!, unit: 'days', step: 1 } }))
  const upcoming = calendarEntries(data, { from: '2100-01-01', to: '9999-12-31' }, { upcoming: true })
  expect(upcoming).toHaveLength(20)
  expect(upcoming.every(event => event.date === '2100-01-01')).toBe(true)
  expect(data.events.every(event => event.exceptions.length === 0)).toBe(true)
})

it('preserves purchases and service history across merge, archive, deletion and recovery', async () => {
  const db = database()
  await db.initialize()
  const [source, target] = (await db.read()).items
  await db.editItem({ ...source, plannedPurchase: true, desired: 4, purchaseDate: '2025-01-01', purchasePrice: 40,
    quantity: 1, interval: 15, nextService: '2025-04-08', lastService: '2025-02-10' }, source)
  await db.recordPurchase({ item: source, create: false }, { quantity: 1, date: '2025-01-15', price: 30, retailer: '', notes: '' }, true)
  await db.saveEvent({ ...manual, itemId: source.id, recurrence: null })
  await db.completeService(source.id, '2025-04-08', {
    id: 'calendar-service', itemId: source.id, date: '2025-04-08', notes: 'Changed oil', cost: 15, hours: 90,
  })
  const count = async () => calendarEntries(await db.read(), historicalRange).filter(entry => entry.itemId === source.id)
  expect((await count()).filter(entry => entry.type === 'Purchase').map(entry => entry.date)).toEqual(['2025-01-01', '2025-01-15'])
  expect((await count()).filter(entry => entry.source === 'service')).toHaveLength(2)
  expect((await count()).find(entry => entry.source === 'scheduled')?.date).toBe('2025-04-23')
  await db.changeItem((await db.items.get(source.id))!, 'toggle-archived')
  expect((await count()).some(entry => entry.source === 'scheduled')).toBe(false)
  expect((await count()).filter(entry => entry.done)).toHaveLength(4)
  await db.changeItem((await db.items.get(source.id))!, 'toggle-archived')
  await db.editItem({ ...target, purchaseDate: '2025-01-20', purchasePrice: 60 }, target)
  await reviewedMerge(db, source.id, target.id)
  const merged = await db.read()
  expect(calendarEntries(merged, historicalRange).some(entry => entry.itemId === source.id)).toBe(false)
  expect(calendarEntries(merged, historicalRange).filter(entry => entry.type === 'Purchase')).toHaveLength(3)
  expect(merged.events[0].itemId).toBe(target.id)
  await db.removeItem((await db.items.get(target.id))!)
  const detached = await db.read()
  expect(calendarEntries(detached, historicalRange).filter(entry => entry.done)).toHaveLength(5)
  expect(detached.events[0].itemId).toBeNull()
  expect(detached.services).toContainEqual(expect.objectContaining({ itemId: null, notes: 'Changed oil' }))
  const payload = backup(detached)
  expect(parseBackup(JSON.stringify(payload))).toEqual(detached)
  await db.replace(initialData())
  expect((await db.recovery.get('latest'))?.data).toEqual(detached)
})

it('persists an active category permutation without changing archived slots or other records', async () => {
  const db = database()
  await db.initialize()
  await db.categories.update('category-2', { archived: true })
  await db.items.update('default-1-1-1', { status: 'Owned', plannedPurchase: true })
  const before = await db.read()
  const active = before.categories.filter(category => !category.archived).map(category => category.id)
  const next = [active[1], active[0], ...active.slice(2)]
  await expect(db.saveCategoryOrder([...next.slice(1), next[1]], active)).rejects.toThrow(/incomplete/)
  await db.saveCategoryOrder(next, active)
  const after = await db.read()
  expect(after.categories.slice(0, 3).map(category => category.id)).toEqual(['category-3', 'category-2', 'category-1'])
  expect(after.categories[1]).toEqual(before.categories[1])
  expect({ ...after, categories: before.categories }).toEqual(before)
  expect(parseBackup(JSON.stringify(backup(after)))).toEqual(after)
  await expect(db.saveCategoryOrder(active, active)).rejects.toThrow(/changed elsewhere/)
})

it('migrates existing purchase summaries and history without fabricating quantities or repeating migration', async () => {
  const name = randomUUID()
  const old = new Dexie(name)
  old.version(4).stores({ items: 'id,categoryId', categories: 'id', services: 'id,itemId', meta: 'id',
    recovery: 'id', events: 'id,itemId', purchases: 'id,itemId' })
  const { purchases: _, ...data } = legacyCatalogFixture()
  const item = data.items[0]
  Object.assign(item, { purchaseDate: '2025-05-20', purchasePrice: 25, quantity: 15, desired: 20, plannedPurchase: true })
  const previous = { id: 'previous-receipt', itemId: item.id, equipmentName: item.name, date: '2025-04-20', price: 20 }
  const legacy = { ...data, purchases: [previous], events: [manual] }
  await old.table('items').bulkPut(legacy.items)
  await old.table('categories').bulkPut(legacy.categories)
  await old.table('events').bulkPut(legacy.events)
  await old.table('purchases').put(previous)
  await old.table('meta').put({ id: 'inventory', prefs: legacy.prefs, deletedDefaults: [] })
  await old.table('recovery').put({ id: 'latest', data: legacy })
  old.close()
  const db = database(name)
  await db.initialize()
  const data5 = await db.read()
  expect(data5.items.filter(item => !item.id.startsWith('default-21-'))).toEqual(legacy.items)
  expect(data5.events).toEqual(legacy.events)
  expect(data5.purchases).toHaveLength(2)
  expect(data5.purchases).toEqual(expect.arrayContaining([
    expect.objectContaining({ ...previous, quantity: null }),
    expect.objectContaining({ date: item.purchaseDate, price: 25, quantity: null }),
  ]))
  expect(spending(data5.purchases, actualCents)).toEqual({ total: null, incomplete: 2 })
  expect(parseBackup(JSON.stringify({ ...legacy, schemaVersion: 4, exportedAt: new Date().toISOString() })).purchases)
    .toEqual(expect.arrayContaining(data5.purchases))
  expect((await db.recovery.get('latest'))?.data.purchases).toEqual(expect.arrayContaining(data5.purchases))
  db.close()
  const reopened = database(name)
  await reopened.initialize()
  expect(await reopened.read()).toEqual(data5)
})

it('uses a transaction ledger for partial purchases, date corrections and explicit stock reconciliation', async () => {
  const db = database()
  await db.initialize()
  const item = (await db.read()).items[0]
  const target = { item, create: false }
  const fields = { quantity: 5, date: '2025-06-12', price: 20, retailer: 'Supply shop', notes: 'Order 40' }
  await db.planPurchase(target, 20, 25, 'Essential')
  const first = await db.recordPurchase(target, fields, true)
  const second = await db.recordPurchase(target, { ...fields, price: 24 }, true)
  let state = await db.read()
  expect(spending(state.purchases, actualCents)).toEqual({ total: 22000n, incomplete: 0 })
  expect(spending(shopping(state.items), plannedCents)).toEqual({ total: 25000n, incomplete: 0 })
  expect(state.items[0]).toMatchObject({ purchasePrice: 24, quantity: 10, plannedPurchase: true })
  expect(calendarEntries(state, { from: fields.date, to: fields.date }).filter(event => event.type === 'Purchase')).toHaveLength(2)
  const historical = await db.recordPurchase(target, { ...fields, quantity: 2, price: 12.34, date: '2025-01-03' }, false)
  expect(await db.items.get(item.id)).toMatchObject({ purchasePrice: 24, quantity: 10, plannedPurchase: true })
  await db.editPurchase(historical.id, { ...fields, quantity: 3, date: '2025-01-02' })
  expect(await db.items.get(item.id)).toMatchObject({ quantity: 10, purchasePrice: 24 })
  await db.editItem({ ...(await db.items.get(item.id))!, purchasePrice: 25 }, (await db.items.get(item.id))!)
  expect((await db.purchases.get(second.id))?.price).toBe(25)
  expect((await db.purchases.get(first.id))?.price).toBe(20)
  expect(await db.purchases.count()).toBe(3)
  await db.deletePurchase(historical.id, 8)
  expect(await db.items.get(item.id)).toMatchObject({ quantity: 8, purchasePrice: 25 })
  await db.recordPurchase(target, { ...fields, quantity: 12 }, true)
  expect(await db.items.get(item.id)).toMatchObject({ quantity: 20, plannedPurchase: false })
  state = await db.read()
  expect(parseBackup(JSON.stringify(backup(state)))).toEqual(state)
  expect(extendedCents(999999999.99, 1000000000)).toBe(99999999999000000000n)
})

it('counts actionable fixed occurrences across long histories and applies exceptions on their effective dates', () => {
  const series: ManualEvent = {
    id: 'daily', title: 'Inspection', type: 'Inspection', date: '1900-01-01', itemId: null,
    equipmentName: '', notes: '', anchorDay: 1, cutoff: null,
    recurrence: { unit: 'days', step: 1, basis: 'scheduled', count: null, until: '2026-12-31' },
    exceptions: [
      { kind: 'skip', index: 0, scheduledDate: '1900-01-01' },
      { kind: 'delete', index: 1, scheduledDate: '1900-01-02' },
    ],
  }
  const today = '2026-11-30'
  const data = initialData()
  const item = { ...data.items[0], nextService: '2026-12-30', interval: 1 }
  const pending = { ...series, id: 'pending', date: today, exceptions: [],
    recurrence: { ...series.recurrence!, basis: 'completion' as const } }
  const historyRange = { from: '1900-01-01', to: '2026-11-29' }
  const elapsed = (Date.parse(today) - Date.parse(series.date)) / 86400000
  const result = calendarAttention({ ...data, items: [item], events: [series, pending] }, today)
  expect(result).toMatchObject({ overdue: elapsed - 2, today: 2, next: 31 })
  expect(result.preview.map(entry => entry.date)).toEqual(['1900-01-03', '1900-01-04', '1900-01-05'])
  expect(actionableOccurrences(series, historyRange, () => false).count).toBe(0)

  const overridden: ManualEvent = { ...series, date: '2026-11-25', anchorDay: 25,
    recurrence: { ...series.recurrence!, count: 8 }, exceptions: [
      { kind: 'complete', index: 0, scheduledDate: '2026-11-25', event: { ...series, date: '2026-11-25' },
        completedDate: '2026-11-26', completionNotes: '' },
      { kind: 'override', index: 1, scheduledDate: '2026-11-26', event: { ...series, date: '2026-12-05' } },
      { kind: 'delete', index: 3, scheduledDate: '2026-11-28' },
    ],
  }
  for (const range of [{ from: '2026-11-25', to: '2026-11-29' }, { from: today, to: '2026-12-30' }]) {
    const expected = occurrences(overridden, range).filter(entry => entry.status === 'scheduled')
    expect(actionableOccurrences(overridden, range, () => true)).toEqual({
      count: expected.length, preview: expected.slice(0, 3),
    })
  }
})

it('records authoritative standalone and stock-adjusting sales with atomic corrections', async () => {
  const db = new InventoryDatabase(randomUUID())
  try {
    await db.initialize()
    const item = (await db.read()).items[0]
    await db.editItem({ ...item, quantity: 6, status: 'Owned' }, item)
    const fields = { itemId: item.id, itemName: item.name, itemType: 'Equipment & assets',
      date: '2025-11-19', price: 100, quantity: 2, buyer: '', notes: '', adjusted: true }
    const sale = await db.saveSale('sale', fields)
    expect((await db.items.get(item.id))?.quantity).toBe(4)
    await expect(db.saveSale('sale', fields)).rejects.toThrow(/changed/)
    await expect(db.saveSale('sale', { ...fields, quantity: 7 }, sale.modified)).rejects.toThrow(/stock/)
    expect((await db.sales.get('sale'))?.quantity).toBe(2)
    await db.editItem({ ...(await db.items.get(item.id))!, quantity: 5 }, (await db.items.get(item.id))!)
    const edited = await db.saveSale('sale', { ...fields, quantity: 3 }, sale.modified)
    expect((await db.items.get(item.id))?.quantity).toBe(4)
    await db.removeSale(edited, true)
    expect((await db.items.get(item.id))?.quantity).toBe(7)
    await db.saveSale('history', { ...fields, adjusted: false, quantity: 12, price: 100 })
    await db.saveSale('standalone', { ...fields, itemId: null, itemName: 'Eggs', quantity: 1, price: null, adjusted: false })
    await db.removeItem((await db.items.get(item.id))!)
    const state = await db.read()
    expect(state.sales).toHaveLength(2)
    expect(state.sales.every(record => record.itemId === null)).toBe(true)
    expect(finance(state, 'year', '2025-11-30')).toMatchObject({ net: -120000n, incomplete: 1 })
    expect(calendarEntries(state, { from: '2025-11-19', to: '2025-11-19' }).filter(entry => entry.source === 'sale')).toHaveLength(2)
    expect(calendarAttention(state, '2025-11-30').overdue).toBe(0)
    expect(parseBackup(JSON.stringify(backup(state))).sales).toEqual(state.sales)
  } finally { await db.delete() }
})

it('preserves typed items across backup and keeps livestock outside readiness coverage', () => {
  const data = initialData()
  const [equipment, feed, flock] = data.items
  data.items = [equipment, { ...feed, type: 'Consumables & supplies', unit: 'Bags', reorderAt: 2, status: 'Owned' },
    { ...flock, type: 'Livestock', quantity: 12, status: 'Owned', livestock: { ...livestockDefaults, species: 'Chicken', tracking: 'Group' } }]
  expect(coverage(data.items)).toEqual({ owned: 1, total: 2, percent: 50 })
  expect(parseBackup(JSON.stringify(backup(data))).items).toEqual(data.items)
})

it('reconciles sports defaults once and preserves matching local records and user edits', async () => {
  const db = database()
  const legacy = legacyCatalogFixture()
  const personal = { ...legacy.items[0], id: 'local-reel', name: '  SPINNING REEL ', status: 'Owned' as const, catalog: false, quantity: 3 }
  const safe = { ...personal, id: 'local-safe', name: 'Gun safe' }
  const generic = { ...personal, id: 'local-ear', name: 'Hearing protection' }
  await db.replace({ ...legacy, items: [...legacy.items, personal, safe, generic], deletedDefaults: ['default-21-1-3'] })
  const installed = await db.read()
  const sports = installed.items.filter(item => item.categoryId === 'category-21')
  expect(sports).toHaveLength(143)
  expect(sports.map(item => item.name)).not.toContain('Spinning reels')
  expect(sports.map(item => item.name)).not.toContain('Firearm safe')
  expect(sports.map(item => item.name)).toContain('Electronic hearing protection')
  expect(await db.items.get(personal.id)).toEqual(personal)
  expect(sports.every(item => item.status === legacy.items[0].status)).toBe(true)
  const groups = installed.subcategories.filter(group => group.parentId === 'category-21')
  expect(groups.map(group => sports.filter(item => item.subcategoryId === group.id).length)).toEqual([27, 32, 31, 22, 18, 5, 8])
  const group = groups[0]
  await db.saveSubcategory(group.parentId, 'Angling', group.id)
  await db.removeSubcategory(group.id, null, true)
  await db.items.delete(personal.id)
  await db.initialize()
  expect(await db.subcategories.get(group.id)).toBeUndefined()
  expect(await db.items.get('default-21-1-2')).toBeUndefined()
  expect(await db.items.get('default-21-1-1')).toMatchObject({ subcategoryId: null })
})

it('assigns standard equipment and supplies to custom groups under their own category', async () => {
  const db = database()
  await db.initialize()
  const state = await db.read()
  const item = state.items.find(record => record.id === 'default-21-1-6')!
  const group = await db.saveSubcategory(item.categoryId, 'Custom tackle')
  const other = await db.saveSubcategory(state.categories[0].id, 'Custom tackle')
  await db.assignSubcategory(item.id, group.id)
  await expect(db.assignSubcategory(item.id, other.id)).rejects.toThrow(/from this category/)
  expect((await db.items.get(item.id))?.subcategoryId).toBe(group.id)
  const before = coverage(state.items)
  expect(coverage((await db.read()).items)).toEqual(before)
  expect(parseBackup(JSON.stringify(backup(await db.read()))).items.find(record => record.id === item.id)?.subcategoryId).toBe(group.id)
  await db.removeSubcategory(group.id, null, true)
  expect((await db.items.get(item.id))?.subcategoryId).toBeNull()
})

it('includes sports inventory in coverage while excluding archived and inapplicable items', () => {
  const base = reportedInventory().items
  const sports = initialData().items.filter(item => item.categoryId === 'category-21')
  expect(sports).toHaveLength(146)
  expect(coverage([...base, ...sports])).toEqual({ total: 678, owned: 344, percent: 51 })
  const reviewed = sports.map((item, index) => index < 100 ? { ...item, status: 'Owned' as const } : item)
  expect(coverage([...base, ...reviewed])).toEqual({ total: 678, owned: 444, percent: 65 })
  reviewed[144] = { ...reviewed[144], status: 'Not Applicable' }
  reviewed[145] = { ...reviewed[145], archived: true }
  expect(coverage([...base, ...reviewed]).total).toBe(676)
})

it('rejects stale item edits across connections, deletion and replacement', async () => {
  const first = database()
  await first.initialize()
  const second = new InventoryDatabase(first.name)
  try {
    const [item, removed] = (await first.read()).items
    const [other] = (await second.read()).items
    await second.editItem({ ...other, notes: 'Newer note', quantity: 3, status: 'Owned' }, other)
    await expect(first.editItem({ ...item, brand: 'Independent edit' }, item)).rejects.toThrow(/changed elsewhere/)
    await expect(first.editItem({ ...item, notes: 'Old edit' }, item)).rejects.toThrow(/changed elsewhere/)
    await expect(first.changeItem(item, 'toggle-owned')).rejects.toThrow(/changed elsewhere/)
    expect(await first.items.get(item.id)).toMatchObject({ notes: 'Newer note', quantity: 3, status: 'Owned' })

    const group = await second.saveSubcategory(item.categoryId, 'Assigned group')
    const fresh = (await first.read()).items.find(value => value.id === item.id)!
    await second.assignSubcategory(item.id, group.id)
    await expect(first.editItem({ ...fresh, brand: 'stale' }, fresh)).rejects.toThrow(/changed elsewhere/)
    await expect(first.assignSubcategory(item.id, null, fresh)).rejects.toThrow(/changed elsewhere/)
    const custom = { ...newItem(item.categoryId), name: 'Custom equipment' }
    await first.createItem(custom)
    await first.removeItem((await first.items.get(custom.id))!)
    await expect(first.editItem({ ...custom, notes: 'stale' }, custom)).rejects.toThrow(/deleted elsewhere/)
    await first.removeItem(removed)
    await expect(first.editItem({ ...removed, notes: 'stale' }, removed)).rejects.toThrow(/deleted elsewhere/)
    await expect(first.createItem(removed)).rejects.toThrow(/deleted default/)
    const committed = await first.read()
    expect(committed.deletedDefaults).toContain(removed.id)
    expect(committed.items.some(value => value.id === removed.id || value.id === custom.id)).toBe(false)
    await second.replace(parseBackup(validatedBackup(committed)))
    const beforeRestore = committed.items.find(value => value.id === item.id)!
    await expect(first.editItem({ ...beforeRestore, brand: 'stale after restore' }, beforeRestore)).rejects.toThrow(/restored or reset/)
    expect(parseBackup(validatedBackup(await first.read())).deletedDefaults).toContain(removed.id)
  } finally {
    second.close()
  }
})

it('preserves contradictory source data and repairs only confirmed default markers', async () => {
  const db = database()
  await db.initialize()
  const [item, deleted] = (await db.read()).items
  await db.removeItem(deleted)
  await db.recordPurchase({ item, create: false }, { date: '2025-01-01', quantity: 1, price: 12, retailer: '', notes: '' }, false)
  await db.meta.update('inventory', { deletedDefaults: [deleted.id, item.id] })
  const before = await db.read()
  expect(() => validatedBackup(before)).toThrow(/diagnostic export/)
  const raw = JSON.stringify(backup(before))
  expect(() => parseBackup(raw)).toThrow()
  const preview = prepareDeletionRecovery(raw)!
  expect(preview.conflicts).toEqual([{ id: item.id, name: item.name }])
  expect(preview.data.deletedDefaults).toEqual([deleted.id])
  await expect(db.repairDeletionConflicts([deleted.id])).rejects.toThrow(/changed/)
  expect(await db.read()).toEqual(before)
  await db.repairDeletionConflicts([item.id])
  expect((await db.recovery.get('integrity'))?.data).toEqual(before)
  const after = parseBackup(validatedBackup(await db.read()))
  expect(after.items).toEqual(before.items)
  expect(after.purchases).toEqual(before.purchases)
  expect(after.deletedDefaults).toEqual([deleted.id])
})

it('rolls back a failed replacement after writing the recovery snapshot', async () => {
  const db = database()
  await db.initialize()
  const before = await db.read()
  const next = { ...before, items: before.items.map((item, index) => index ? item : { ...item, name: 'Replacement' }) }
  const rejectReplacement = () => { throw new Error('Simulated storage failure') }
  db.items.hook('creating', rejectReplacement)
  try {
    await expect(db.replace(next)).rejects.toThrow(/Simulated storage failure/)
  } finally {
    db.items.hook('creating').unsubscribe(rejectReplacement)
  }
  expect(await db.read()).toEqual(before)
  expect(await db.recovery.get('latest')).toBeUndefined()
})

it.each(['scheduled', 'completion'] as const)('rejects stale %s recurrence edits and destructive actions', async basis => {
  const first = database()
  await first.initialize()
  const second = new InventoryDatabase(first.name)
  const series = { ...manual, recurrence: { ...manual.recurrence!, basis } }
  try {
    await first.saveEvent(series)
    const stale = (await first.events.get(series.id))!
    const draft = { ...stale, title: 'Stale editor' }
    if (basis === 'completion') await second.completeEvent(series.id, 0, '2024-02-05')
    else await second.editEvent(series.id, 1, 'one', { ...stale, title: 'Moved', date: '2024-02-20' }, stale)
    const committed = await second.events.get(series.id)
    for (const scope of ['one', 'future', 'series'] as const) {
      await expect(first.editEvent(series.id, 1, scope, draft, stale)).rejects.toThrow(/changed elsewhere/)
      await expect(first.removeEvent(series.id, 1, scope, false, stale)).rejects.toThrow(/changed elsewhere/)
    }
    await expect(first.removeEvent(series.id, 1, 'one', true, stale)).rejects.toThrow(/changed elsewhere/)
    expect(await first.events.get(series.id)).toEqual(committed)
    if (basis === 'completion') expect(occurrenceAt(committed!, 0)?.status).toBe('completed')
    else expect(occurrenceAt(committed!, 1)?.event.date).toBe('2024-02-20')
  } finally { second.close() }
})

it('reads only committed backup data while a stock edit succeeds or rolls back', async () => {
  const db = database()
  await db.initialize()
  const [item] = (await db.read()).items
  for (const commit of [true, false]) {
    const save = db.transaction('rw', db.items, async () => {
      await db.items.update(item.id, { status: commit ? 'Owned' : 'Needed' })
      if (!commit) throw new Error('Stock write rejected')
    })
    const result = save.then(() => true, () => false)
    const snapshot = parseBackup(validatedBackup(await db.read()))
    expect(await result).toBe(commit)
    expect(snapshot.items.find(value => value.id === item.id)?.status).toBe('Owned')
  }
})

it('rejects stale purchase and category names without overwriting newer changes', async () => {
  const db = database()
  await db.initialize()
  const data = await db.read()
  const [item] = data.items
  const category = data.categories.find(value => value.id === item.categoryId)!
  const group = await db.saveSubcategory(category.id, 'Initial group')
  await db.saveCategory('Newer list name', category.id, false, category.name)
  await expect(db.saveCategory('Stale list name', category.id, false, category.name)).rejects.toThrow(/renamed elsewhere/)
  await db.saveSubcategory(category.id, 'Newer group name', group.id, group.name)
  await expect(db.saveSubcategory(category.id, 'Stale group name', group.id, group.name)).rejects.toThrow(/renamed elsewhere/)

  const fields = { date: '2025-01-01', quantity: 1, price: 12, retailer: '', notes: '' }
  const record = await db.recordPurchase({ item, create: false }, fields, false)
  await db.editPurchase(record.id, { ...fields, notes: 'Newer ledger note' }, undefined, record)
  await expect(db.editPurchase(record.id, { ...fields, price: 16 }, undefined, record)).rejects.toThrow(/changed elsewhere/)
  await expect(db.deletePurchase(record.id, undefined, record)).rejects.toThrow(/changed elsewhere/)
  expect(await db.purchases.get(record.id)).toMatchObject({ notes: 'Newer ledger note', price: 12 })
})

it('rejects an item editor opened before replacing data with the default catalog', async () => {
  const db = database()
  await db.initialize()
  const [item] = (await db.read()).items
  await db.replace(initialData())
  await expect(db.editItem({ ...item, name: 'Stale name' }, item)).rejects.toThrow(/restored or reset/)
  expect((await db.items.get(item.id))?.name).toBe(item.name)
})

async function reviewedMerge(db: InventoryDatabase, sourceId: string, targetId: string) {
  const data = await db.read()
  const source = data.items.find(item => item.id === sourceId)!, target = data.items.find(item => item.id === targetId)!
  await db.mergeItems(source, target, { quantity: 'target', fields: { ...Object.fromEntries(mergeConflicts(source, target).map(key => [key, 'target'])),
    ...(source.status === 'Owned' && { status: 'source' as const }), ...(source.plannedPurchase && { desired: 'source' as const }) } }, mergeEvidence(data, source, target))
}

it('reports maintenance cents separately, including detached records and unknown costs', () => {
  const data = initialData()
  const item = data.items[0]
  data.services = [
    { id: 'service-a', date: '2025-02-01', itemId: item.id, cost: 0.1, hours: null, notes: '' },
    { id: 'service-b', date: '2025-02-02', itemId: null, equipmentName: item.name, cost: 0.2, hours: null, notes: '' },
    { id: 'service-c', date: '2025-02-03', itemId: item.id, cost: null, hours: null, notes: '' },
    { id: 'service-d', date: '2025-03-01', itemId: item.id, cost: null, hours: null, notes: '' },
  ]
  data.purchases = [{ id: 'parts', itemId: item.id, equipmentName: item.name, categoryName: '', date: '2025-02-01',
    price: 0.3, quantity: 1, retailer: '', notes: '', recordedAt: item.created }]
  const february = finance(data, 'month', '2025-02-15')
  expect(february.maintenance).toEqual({ total: 30n, incomplete: 1 })
  expect(february.actual.total).toBe(30n)
  expect(february.net).toBe(30n)
  expect(finance(data, 'month', '2025-03-03').maintenance).toEqual({ total: null, incomplete: 1 })
  expect(finance(data, '2024', '2026-12-01').services).toEqual([])
})
