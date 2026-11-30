import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { calendarEntries, monthCells, monthDate } from '../src/calendar'
import { occurrences, occurrenceAt } from '../src/recurrence'
import { backup, csv, parseBackup, validDate } from '../src/backup'
import { addDays, coverage, dueStatus, initialData, knownTotal, shopping, unitsNeeded, type LegacyEvent, type ManualEvent, type Service } from '../src/model'
import { InventoryDatabase } from '../src/storage'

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
    expect(data.categories).toHaveLength(20)
    expect(data.items).toHaveLength(528)
    expect(data.categories.map(category => data.items.filter(item => item.categoryId === category.id).length))
      .toEqual([24, 39, 26, 31, 31, 28, 34, 18, 29, 24, 28, 23, 27, 21, 27, 22, 18, 20, 19, 39])
    expect(new Set(data.items.map(item => item.id)).size).toBe(528)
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
    await first.patchItem(retained.id, { status: 'Owned', quantity: 4, notes: 'Test only' })
    first.close()
    const reopened = database(first.name)
    await reopened.initialize()
    const data = await reopened.read()
    expect(data.items).toHaveLength(527)
    expect(data.deletedDefaults).toEqual([removed.id])
    expect(data.items.find(item => item.id === retained.id)).toMatchObject({ status: 'Owned', quantity: 4, notes: 'Test only' })
    await reopened.restoreCatalog()
    expect((await reopened.read()).items).toHaveLength(528)
    expect((await reopened.items.get(retained.id))?.quantity).toBe(4)
  })
  it('reassigns equipment before deleting a category and rejects an invalid destination', async () => {
    const db = database()
    await db.initialize()
    await expect(db.removeCategory('category-1', 'category-1')).rejects.toThrow()
    await db.removeCategory('category-1', 'category-2')
    const data = await db.read()
    expect(data.categories).toHaveLength(19)
    expect(data.items).toHaveLength(528)
    expect(data.items.filter(item => item.categoryId === 'category-2')).toHaveLength(63)
  })
  it('merges duplicate equipment, retains the source and transfers its service history', async () => {
    const db = database()
    await db.initialize()
    const [source, target] = (await db.read()).items
    await db.saveItem({ ...source, notes: 'Spare in shed', quantity: 3, status: 'Owned', plannedPurchase: true, desired: 5 },
      { id: 'merged-service', itemId: source.id, date: '2026-11-28', notes: '', cost: null, hours: null })
    await db.patchItem(target.id, { quantity: 2, notes: 'Keep this note' })
    await db.mergeItems(source.id, target.id)
    expect(await db.items.get(source.id)).toMatchObject({ archived: true, quantity: 3, plannedPurchase: false })
    expect(await db.items.get(target.id)).toMatchObject({ status: 'Owned', quantity: 2, desired: 5, plannedPurchase: true, notes: 'Keep this note\n\nFrom ABC fire extinguishers:\nSpare in shed' })
    expect(await db.services.get('merged-service')).toMatchObject({ itemId: target.id })
  })
  it('round-trips full backups with history, preferences, archived and deleted items', async () => {
    const db = database()
    await db.initialize()
    const [item, removed] = (await db.read()).items
    const service: Service = { id: 'service-1', itemId: item.id, date: '2026-11-28', notes: 'Inspection', cost: 12, hours: 35 }
    await db.saveItem({ ...item, archived: true, plannedPurchase: true, nextService: '2026-12-28', interval: 30, purchasePrice: 42, quantity: 2 }, service)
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
    expect(() => parseBackup(JSON.stringify({ ...payload, schemaVersion: 5 }))).toThrow(/Unsupported/)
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
  const { events, purchases, ...now } = initialData()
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
  const expected = { ...legacy, events: [], purchases: [], items: [{ ...legacyItem, plannedPurchase: false }] }
  expect(await db.read()).toEqual(expected)
  expect((await db.recovery.get('latest'))?.data).toEqual(expected)
  const imported = parseBackup(JSON.stringify({ ...legacy, schemaVersion: 1, exportedAt: item.created }))
  expect(imported).toEqual(expected)
  await db.replace(imported)
  expect(parseBackup(JSON.stringify(backup(await db.read())))).toEqual(expected)
  await db.restoreCatalog()
  expect(shopping((await db.read()).items)).toEqual([])
})

it('records a partial purchase and clears intent only once the target is reached', async () => {
  const db = database()
  await db.initialize()
  const [item] = (await db.read()).items
  await db.patchItem(item.id, { desired: 5, quantity: 1, plannedPurchase: true, purchasePrice: 12 })
  await db.recordPurchase(item.id, 3, '2025-01-01', 10)
  expect(await db.items.get(item.id)).toMatchObject({ plannedPurchase: true, status: 'Owned', quantity: 3, purchasePrice: 10 })
  await expect(db.recordPurchase(item.id, 3, '2025-01-01', 10)).rejects.toThrow(/increased/)
  await db.recordPurchase(item.id, 5, '2025-01-02', 11)
  expect(await db.items.get(item.id)).toMatchObject({ plannedPurchase: false, status: 'Owned', quantity: 5, purchasePrice: 11, purchaseDate: '2025-01-02' })
})

it('migrates version 2 records and calendar-free recovery snapshots', async () => {
  const name = randomUUID()
  const old = new Dexie(name)
  old.version(2).stores({ items: 'id,categoryId', categories: 'id', services: 'id,itemId', meta: 'id', recovery: 'id' })
  const { events, purchases, ...data } = initialData()
  data.items[0].plannedPurchase = true
  await old.table('items').bulkPut(data.items)
  await old.table('categories').bulkPut(data.categories)
  await old.table('meta').put({ id: 'inventory', prefs: data.prefs, deletedDefaults: data.deletedDefaults })
  await old.table('recovery').put({ id: 'latest', data })
  old.close()
  const db = database(name)
  await db.initialize()
  const expected = { ...data, events, purchases }
  expect(await db.read()).toEqual(expected)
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
  const { events: _, ...data } = initialData()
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
  expect(actual.items).toEqual(data.items)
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
  await db.saveItem({ ...source, plannedPurchase: true, desired: 4, purchaseDate: '2025-01-01', purchasePrice: 40,
    quantity: 1, interval: 15, nextService: '2025-04-08', lastService: '2025-02-10' })
  await db.recordPurchase(source.id, 2, '2025-01-15', 30)
  await db.saveEvent({ ...manual, itemId: source.id, recurrence: null })
  await db.completeService(source.id, '2025-04-08', {
    id: 'calendar-service', itemId: source.id, date: '2025-04-08', notes: 'Changed oil', cost: 15, hours: 90,
  })
  const count = async () => calendarEntries(await db.read(), historicalRange).filter(entry => entry.itemId === source.id)
  expect((await count()).filter(entry => entry.type === 'Purchase').map(entry => entry.date)).toEqual(['2025-01-01', '2025-01-15'])
  expect((await count()).filter(entry => entry.source === 'service')).toHaveLength(2)
  expect((await count()).find(entry => entry.source === 'scheduled')?.date).toBe('2025-04-23')
  await db.patchItem(source.id, { archived: true })
  expect((await count()).some(entry => entry.source === 'scheduled')).toBe(false)
  expect((await count()).filter(entry => entry.done)).toHaveLength(4)
  await db.patchItem(source.id, { archived: false })
  await db.saveItem({ ...target, purchaseDate: '2025-01-20', purchasePrice: 60 })
  await db.mergeItems(source.id, target.id)
  const merged = await db.read()
  expect(calendarEntries(merged, historicalRange).some(entry => entry.itemId === source.id)).toBe(false)
  expect(calendarEntries(merged, historicalRange).filter(entry => entry.type === 'Purchase')).toHaveLength(3)
  expect(merged.events[0].itemId).toBe(target.id)
  await db.removeItem(target)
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
