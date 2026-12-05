import 'fake-indexeddb/auto'
import { randomUUID } from 'node:crypto'
import { afterEach, expect, it } from 'vitest'
import { InventoryDatabase } from '../src/storage'
import { backup, parseBackup, validatedBackup } from '../src/backup'
import { initialData, newItem, type Item } from '../src/model'
import { livestockDefaults, livestockTotals } from '../src/livestock'
import { inventoryMetrics } from '../src/inventoryMetrics'
import { catalogCandidates, duplicateSuggestions, mergeConflicts, mergeEvidence, mergedItem, type MergeChoices } from '../src/organization'
import { emptyRefinements, inventorySearchText, refinedMatch } from '../src/inventorySearch'

if (!globalThis.CustomEvent) globalThis.CustomEvent = class<T> extends Event {
  detail: T
  constructor(type: string, options?: CustomEventInit<T>) { super(type); this.detail = options?.detail as T }
  initCustomEvent() {}
}
const databases: InventoryDatabase[] = []
async function setup() { const db = new InventoryDatabase(randomUUID()); databases.push(db); await db.initialize(); return db }
afterEach(async () => { for (const db of databases.splice(0)) await db.delete() })
const choices = (source: Item, target: Item, quantity: MergeChoices['quantity'] = 'target'): MergeChoices => ({ quantity,
  fields: Object.fromEntries(mergeConflicts(source, target).map(key => [key, 'target'])) })

it('keeps free-text locations optional, validates unique reusable names, and preserves quantities and history on rename and removal', async () => {
  const db = await setup()
  const before = await db.read()
  const source = before.items[0], target = before.items[1]
  await db.editItem({ ...source, location: 'Old free text' }, source)
  await db.saveLocation('shed', 'Equipment shed')
  await expect(db.saveLocation('duplicate', ' equipment SHED ')).rejects.toThrow(/unique/)
  await db.assignLocationBatch((await db.read()).items.filter(item => [source.id, target.id].includes(item.id)), 'Equipment shed')
  let data = await db.read()
  expect(data.items.find(item => item.id === source.id)?.locationId).toBe('shed')
  const assignments = data.items.filter(item => item.locationId === 'shed')
  await db.saveLocation('shed', 'North shed', data.locations![0], assignments)
  data = await db.read()
  expect(data.items.filter(item => item.locationId === 'shed').every(item => item.location === 'North shed')).toBe(true)
  expect(inventoryMetrics(data.items)).toEqual(inventoryMetrics(before.items))
  await db.saveLocation('barn', 'Barn')
  const current = await db.read()
  await db.removeLocation(current.locations!.find(row => row.id === 'shed')!, current.items.filter(item => item.locationId === 'shed'), 'barn')
  const removed = await db.read()
  expect(removed.items.filter(item => item.locationId === 'barn')).toHaveLength(2)
  expect(removed.locations).toEqual([{ id: 'barn', name: 'Barn' }])
  expect(parseBackup(validatedBackup(removed))).toEqual(removed)
  const invalid = { ...removed, items: removed.items.map(item => item.id === source.id ? { ...item, locationId: 'missing' } : item) }
  expect(() => parseBackup(JSON.stringify(backup(invalid)))).toThrow(/location/)
  const restored = await setup(); await restored.replace(removed)
  expect((await restored.read()).locations).toEqual(removed.locations)
  const old = initialData()
  expect(parseBackup(JSON.stringify({ ...backup(old), schemaVersion: 16 }))).toEqual(old)
})

it('rolls back location reassignment when a selected record is stale or the destination was removed', async () => {
  const db = await setup()
  await db.saveLocation('barn', 'Barn')
  await db.assignLocationBatch((await db.read()).items.slice(0, 2), 'Barn')
  const snapshot = await db.read()
  const affected = snapshot.items.filter(item => item.locationId === 'barn')
  await db.editItem({ ...affected[1], notes: 'Committed in another tab' }, affected[1])
  await expect(db.removeLocation(snapshot.locations![0], affected, null)).rejects.toThrow(/changed elsewhere/)
  await expect(db.saveLocation('barn', 'New name', snapshot.locations![0], affected)).rejects.toThrow(/changed elsewhere/)
  await expect(db.assignLocationBatch(affected, 'Elsewhere')).rejects.toThrow(/changed elsewhere/)
  const state = await db.read()
  expect(state.items.filter(item => item.location === 'Barn')).toHaveLength(2)
  expect(state.locations).toEqual(snapshot.locations)
  await db.removeLocation(state.locations![0], state.items.filter(item => item.locationId === 'barn'), null)
  expect((await db.read()).items.some(item => item.locationId === 'barn')).toBe(false)
  expect((await db.read()).items).toHaveLength(snapshot.items.length)
})

it('offers conservative duplicate suggestions while preserving distinct individual assets, animals and specialized equipment', () => {
  const make = (name: string): Item => ({ ...newItem('category-1'), name })
  const records = [make('Gun safe'), make('Firearm safes'), { ...make('Gun safe'), archived: true }, make('Hunting rifles'), make('Recreational firearms'),
    { ...make('Gun safe'), collectionId: 'units' }, { ...make('Gun safe'), type: 'Livestock' as const, livestock: { ...livestockDefaults } }]
  expect(duplicateSuggestions(records)).toEqual([records.slice(0, 3)])
  expect(records[2].archived).toBe(true)
  expect(duplicateSuggestions([{ ...make('Chainsaw'), serial: 'UNIT-A' }, { ...make('Chainsaw'), serial: 'UNIT-B' }])).toEqual([])
})

it('requires reviewed merge choices, rejects stale record or history snapshots, preserves financial history and never automatically sums', async () => {
  const db = await setup()
  const initial = await db.read()
  const source = { ...newItem(initial.categories[0].id), name: 'Duplicate hammer', quantity: 3, status: 'Owned' as const, notes: 'Source note' }
  const target = { ...newItem(initial.categories[0].id), name: 'Hammer', quantity: 2, status: 'Owned' as const, notes: 'Target note' }
  await db.createItem(source); await db.createItem(target)
  let data = await db.read()
  let a = data.items.find(item => item.id === source.id)!, b = data.items.find(item => item.id === target.id)!
  expect(() => mergedItem(a, b, { quantity: 'target', fields: {} })).toThrow(/conflicting/)
  expect(mergedItem(a, b, choices(a, b)).quantity).toBe(2)
  expect(mergedItem(a, b, choices(a, b, 'sum')).quantity).toBe(5)
  const differentUnit = { ...a, unit: 'Pounds' }
  expect(() => mergedItem(differentUnit, b, choices(differentUnit, b, 'sum'))).toThrow(/Summing requires/)
  const evidence = mergeEvidence(data, a, b)
  await db.services.add({ id: 'new-history', itemId: source.id, date: '2026-01-01', notes: 'Added elsewhere', cost: 3, hours: null })
  await expect(db.mergeItems(a, b, choices(a, b), evidence)).rejects.toThrow(/history changed/)
  expect((await db.items.get(source.id))?.archived).toBe(false)
  data = await db.read(); a = data.items.find(item => item.id === source.id)!; b = data.items.find(item => item.id === target.id)!
  await db.mergeItems(a, b, choices(a, b, 'sum'), mergeEvidence(data, a, b))
  const result = await db.read()
  expect(result.items.find(item => item.id === target.id)).toMatchObject({ quantity: 5, notes: 'Target note\n\nFrom Duplicate hammer:\nSource note' })
  expect(result.items.find(item => item.id === source.id)?.archived).toBe(true)
  expect(result.services.find(row => row.id === 'new-history')?.itemId).toBe(target.id)
  expect(parseBackup(validatedBackup(result))).toEqual(result)
  await expect(db.mergeItems(a, b, choices(a, b), mergeEvidence(data, a, b))).rejects.toThrow(/changed elsewhere/)
})

it('restores only reviewed defaults, preserves deleted and archived records and treats sports defaults consistently', async () => {
  const db = await setup()
  let data = await db.read()
  const old = data.items[0], sports = data.items.find(item => item.id.startsWith('default-21-'))!
  await db.removeItem(old); await db.removeItem(sports)
  data = await db.read()
  expect(catalogCandidates(data).filter(row => row.deleted)).toHaveLength(2)
  await db.initialize()
  expect((await db.read()).deletedDefaults).toEqual(data.deletedDefaults)
  await db.restoreCatalog([sports.id], data)
  data = await db.read()
  expect(data.items.find(item => item.id === sports.id)?.subcategoryId).toBe(sports.subcategoryId)
  expect(data.deletedDefaults).toEqual([old.id])
  await db.changeItem(data.items.find(item => item.id === sports.id)!, 'toggle-archived')
  await expect(db.restoreCatalog([old.id], data)).rejects.toThrow(/catalog changed/)
  const archived = await db.read()
  await db.restoreCatalog([old.id], archived)
  const restored = await db.read()
  expect(restored.items.find(item => item.id === sports.id)?.archived).toBe(true)
  expect(restored.deletedDefaults).toEqual([])
  expect(parseBackup(validatedBackup(restored))).toEqual(restored)
})

it('restores empty default subcategories explicitly without reorganizing direct items or altering renamed containers', async () => {
  const db = await setup()
  let state = await db.read()
  const group = state.subcategories[0]
  await db.removeSubcategory(group.id, null, true)
  state = await db.read()
  const direct = state.items.filter(item => item.categoryId === group.parentId && !item.subcategoryId)
  await db.restoreCatalog([], state, [group.id])
  const result = await db.read()
  expect(result.subcategories.find(row => row.id === group.id)?.name).toBe(group.name)
  expect(result.items.filter(item => direct.some(old => old.id === item.id)).every(item => !item.subcategoryId)).toBe(true)
  expect(inventoryMetrics(result.items)).toEqual(inventoryMetrics(state.items))
})

it('searches individual identity, origin, current group and location without changing population or coverage', async () => {
  const db = await setup(); const state = await db.read()
  const group = { ...newItem(state.categories[0].id), name: 'Origin litter', type: 'Livestock' as const, quantity: 0,
    livestock: { ...livestockDefaults, tracking: 'Group' as const, species: 'Pig', breed: 'Kunekune' } }
  await db.createItem(group); await db.convertLivestockGroup((await db.items.get(group.id))!, [])
  const parent = (await db.items.get(group.id))!
  await db.addInventoryUnits({ group: parent, origin: { kind: 'Birth litter', groupId: group.id }, members: [{ id: 'pig-identity', name: 'Piglet 01' }] })
  await db.saveLocation('pasture', 'Pasture 1')
  const member = (await db.items.get('pig-identity'))!
  await db.assignLocationBatch([member], 'Pasture 1')
  const current = await db.read(); const animal = current.items.find(row => row.id === member.id)!
  expect(inventorySearchText(animal, current)).toContain('origin litter')
  expect(inventorySearchText(animal, current)).toContain('pasture 1')
  expect(refinedMatch(animal, { ...emptyRefinements, origin: group.id, mode: 'Individual', location: 'Pasture 1', species: 'Pig', breed: 'kune' }, current, new Map())).toBe(true)
  expect(livestockTotals(current.items).animals).toBe(1)
  expect(inventoryMetrics(current.items).equipment).toEqual(inventoryMetrics(state.items).equipment)
  expect(parseBackup(validatedBackup(current))).toEqual(current)
})

it('restores a sports default into its established custom parent without creating a duplicate category', async () => {
  const db = await setup()
  const state = await db.read()
  const sports = state.items.find(item => item.id.startsWith('default-21-'))!
  const parent = state.categories.find(category => category.id === sports.categoryId)!
  await db.categories.add({ ...parent, id: 'existing-sports-category' })
  await db.items.where('categoryId').equals(parent.id).modify({ categoryId: 'existing-sports-category' })
  await db.subcategories.where('parentId').equals(parent.id).modify({ parentId: 'existing-sports-category' })
  await db.categories.delete(parent.id)
  await db.removeItem((await db.items.get(sports.id))!)
  const preview = await db.read()
  await db.restoreCatalog([sports.id], preview)
  const restored = await db.read()
  expect(restored.categories).toHaveLength(state.categories.length)
  expect(restored.items.find(item => item.id === sports.id)?.categoryId).toBe('existing-sports-category')
  expect(parseBackup(validatedBackup(restored))).toEqual(restored)
})

it('preserves both legacy maintenance dates when the merge keeps the source date', async () => {
  const db = await setup()
  const [source, target] = (await db.read()).items
  await db.editItem({ ...source, lastService: '2025-06-01' }, source)
  await db.editItem({ ...target, lastService: '2025-02-01' }, target)
  const snapshot = await db.read()
  const a = snapshot.items.find(item => item.id === source.id)!
  const b = snapshot.items.find(item => item.id === target.id)!
  const decision = choices(a, b)
  decision.fields.lastService = 'source'
  await db.mergeItems(a, b, decision, mergeEvidence(snapshot, a, b))
  const committed = await db.read()
  expect(committed.items.find(item => item.id === b.id)?.lastService).toBe('2025-06-01')
  expect(committed.services).toEqual([expect.objectContaining({ itemId: b.id, date: '2025-02-01', cost: null })])
  expect(parseBackup(validatedBackup(committed))).toEqual(committed)
})

it('creates a group and members together and rolls back invalid or duplicate creation', async () => {
  const db = await setup()
  const categoryId = (await db.read()).categories[0].id
  const group = { ...newItem(categoryId), name: 'Spring litter', type: 'Livestock' as const, status: 'Owned' as const,
    livestock: { ...livestockDefaults, tracking: 'Group' as const, species: 'Pig' } }
  const member = { id: randomUUID(), name: 'Piglet 01' }
  await expect(db.createInventoryGroup({ group, members: [member, { ...member, name: 'Piglet 02' }] }, true)).rejects.toThrow()
  expect(await db.items.get(group.id)).toBeUndefined()
  expect(await db.items.get(member.id)).toBeUndefined()
  const batch = { group, members: [member] }
  await db.createInventoryGroup(batch, true)
  await expect(db.createInventoryGroup(batch, true)).rejects.toThrow()
  const saved = await db.read()
  expect(saved.items.find(item => item.id === group.id)?.trackingMode).toBe('Individual')
  expect(saved.items.filter(item => item.collectionId === group.id)).toHaveLength(1)
  expect(livestockTotals(saved.items).animals).toBe(1)
  expect(parseBackup(validatedBackup(saved)).items).toEqual(saved.items)
})

it('keeps quantity group conversion atomic when the count is stale or a proposed name is invalid', async () => {
  const db = await setup()
  const categoryId = (await db.read()).categories[0].id
  const group = { ...newItem(categoryId), name: 'Workshop hammers', quantity: 2, status: 'Owned' as const }
  await db.createInventoryGroup({ group, members: [] }, false)
  const original = (await db.read()).items.find(row => row.id === group.id)!
  const members = ['Hammer 01', 'Hammer 02'].map(name => ({ name, id: randomUUID() }))
  await db.adjustQuantity(original, 3, 'Count correction')
  await expect(db.changeTracking(original, 'Individual', 2, members)).rejects.toThrow(/changed elsewhere/)
  const current = (await db.read()).items.find(row => row.id === group.id)!
  const third = { name: 'Hammer 03', id: randomUUID() }
  await expect(db.changeTracking(current, 'Individual', 3, [...members, { ...third, name: members[0].name }]))
    .rejects.toThrow(/different name/)
  expect((await db.read()).items.filter(row => row.collectionId === group.id)).toHaveLength(0)
  expect(await db.items.get(group.id)).toMatchObject({ quantity: 3, trackingMode: 'Quantity' })
  await db.changeTracking(current, 'Individual', 3, [...members, third])
  const saved = (await db.read()).items
  expect(saved.filter(row => row.collectionId === group.id).map(row => row.id).sort()).toEqual([...members, third].map(row => row.id).sort())
  const destination = saved.find(row => row.id === group.id)!
  expect(destination).toMatchObject({ quantity: null, trackingMode: 'Individual' })
  const stock = { ...newItem(categoryId), name: 'Counted stock', quantity: 1, status: 'Owned' as const }
  await db.createInventoryGroup({ group: stock, members: [] }, false)
  const countedStock = (await db.read()).items.find(row => row.id === stock.id)!
  await expect(db.transferGroupMembers([countedStock], destination)).rejects.toThrow(/eligible/)
  expect(await db.items.get(stock.id)).toEqual(countedStock)
  expect(parseBackup(validatedBackup(await db.read())).items.find(row => row.id === stock.id)).toEqual(countedStock)
})

it('reviews safe group deletion again inside the transaction and protects origin and record history', async () => {
  const db = await setup()
  const categoryId = (await db.read()).categories[0].id
  const make = async (name: string, withOrigin = false) => {
    const group = { ...newItem(categoryId), name, type: 'Livestock' as const, status: 'Owned' as const,
      livestock: { ...livestockDefaults, species: 'Pig', tracking: 'Group' as const } }
    const member = { id: randomUUID(), name: name + ' 01' }
    await db.createInventoryGroup({ group, members: [member], origin: withOrigin ? { groupId: group.id, kind: 'Birth litter' } : undefined }, true)
    return { group: (await db.read()).items.find(row => row.id === group.id)!, member }
  }
  const first = await make('Group to detach')
  const reviewed = await db.reviewGroupDeletion(first.group)
  await db.renameGroupMembers(first.group, [{ item: reviewed.members[0], name: 'Retained animal' }])
  await expect(db.deleteGroupRecords(first.group, 'all', reviewed.members)).rejects.toThrow(/membership changed/)
  await db.deleteGroupRecords(first.group, 'keep', (await db.reviewGroupDeletion(first.group)).members)
  expect(await db.items.get(first.group.id)).toBeUndefined()
  expect(await db.items.get(first.member.id)).toMatchObject({ name: 'Retained animal' })
  expect((await db.items.get(first.member.id))?.collectionId).toBeUndefined()

  const second = await make('Protected origin group', true)
  const protectedPlan = await db.reviewGroupDeletion(second.group)
  expect(protectedPlan.groupReasons.join(' ')).toContain('origin')
  await expect(db.deleteGroupRecords(second.group, 'all', protectedPlan.members)).rejects.toThrow(/origin/)
  await expect(db.deleteGroupRecords(second.group, 'keep', protectedPlan.members)).rejects.toThrow(/origin/)
  const data = await db.read()
  expect(parseBackup(validatedBackup(data))).toEqual(data)
})
