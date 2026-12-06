import { newItem, type Item } from '../src/model'
import { expect, it } from 'vitest'
import { inventoryMetrics } from '../src/inventoryMetrics'
import { lifeStatuses, livestockDefaults } from '../src/livestock'
import { reportedInventory } from './inventoryMetrics.fixture'

it('separates applicable records, coverage, and animal counts for the reported inventory', () => {
  const { items } = reportedInventory()
  expect(inventoryMetrics(items)).toMatchObject({
    activeEntries: 532, ownedEntries: 344, equipment: { total: 532, owned: 344, percent: 65 },
    neededEntries: 1, unreviewedEntries: 187, livestock: { records: 5, animals: 13, species: 4 },
  })
})

it('keeps historical animal entries accessible without counting them as currently owned or present', () => {
  const animal = reportedInventory().items.find(item => item.name === 'Test ewe')!
  const historical = lifeStatuses.filter(status => status !== 'Active').map(lifeStatus => ({
    ...animal, id: lifeStatus, quantity: 0, status: 'Unreviewed' as const, livestock: { ...animal.livestock!, lifeStatus },
  }))
  expect(inventoryMetrics([animal, ...historical, { ...animal, archived: true },
    { ...animal, status: 'Not Applicable' }])).toMatchObject({
    activeEntries: 0, ownedEntries: 0, equipment: { total: 0, owned: 0, percent: 0 },
    unreviewedEntries: 0, livestock: { records: 1, animals: 1, species: 1 },
  })
})

it('handles empty, livestock-only, and non-livestock inventories', () => {
  const { items } = reportedInventory()
  expect(inventoryMetrics([])).toEqual({
    physicalUnits: new Map(), activeEntries: 0, ownedEntries: 0, equipment: { total: 0, owned: 0, percent: 0 },
    neededEntries: 0, unreviewedEntries: 0, essentialReview: 0, livestock: { records: 0, animals: 0, species: 0 },
  })
  expect(inventoryMetrics(items.filter(item => item.type === 'Livestock'))).toMatchObject({
    activeEntries: 0, ownedEntries: 0, equipment: { total: 0, owned: 0, percent: 0 },
    livestock: { records: 5, animals: 13, species: 4 },
  })
  expect(inventoryMetrics(items.filter(item => item.type !== 'Livestock'))).toMatchObject({
    activeEntries: 532, ownedEntries: 344, equipment: { total: 532, owned: 344, percent: 65 },
    livestock: { records: 0, animals: 0, species: 0 },
  })
})

it('counts quantity populations and active group members without counting the converted container or former species', () => {
  const item = (id: string, species: string, quantity: number | null): Item => ({
    ...newItem('livestock', id), type: 'Livestock', name: id, status: 'Owned', quantity,
    livestock: { ...livestockDefaults, species },
  })
  const container = item('group', 'Pig', null)
  const group: Item = { ...container, trackingMode: 'Individual', livestock: { ...container.livestock!, tracking: 'Group' } }
  const counted = item('flock', 'Chicken', 6)
  const former = item('former', 'Goat', 0)
  const owned: Item = { ...newItem('tools', 'owned'), name: 'Owned tool', status: 'Owned' }
  expect(inventoryMetrics([group, { ...item('pig', 'Pig', 1), collectionId: group.id },
    { ...counted, livestock: { ...counted.livestock!, tracking: 'Group' } },
    { ...former, status: 'Unreviewed', livestock: { ...former.livestock!, lifeStatus: 'Sold' } }, owned])).toMatchObject({
    activeEntries: 1, ownedEntries: 1, equipment: { total: 1, owned: 1, percent: 100 },
    livestock: { animals: 7, species: 2 },
  })
})
