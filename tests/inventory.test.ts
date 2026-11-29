import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { backup, csv, parseBackup, validDate } from '../src/backup'
import { addDays, coverage, dueStatus, initialData, knownTotal, shopping, unitsNeeded, type Service } from '../src/model'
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
    expect(() => parseBackup(JSON.stringify({ ...payload, schemaVersion: 3 }))).toThrow(/Unsupported/)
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
  const now = initialData()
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
  const expected = { ...legacy, items: [{ ...legacyItem, plannedPurchase: false }] }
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
