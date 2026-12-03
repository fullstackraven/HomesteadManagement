import { activeLivestock, livestockTotals } from './livestock'
import { applicable, collectionBalances, coverage, equipmentStatus, individualCollection, type Item } from './model'

export const ownedInventoryEntry = (item: Item, balances: ReadonlyMap<string, number> = new Map()) => item.type === 'Livestock'
  ? activeLivestock(item) || (individualCollection(item) && !!balances.get(item.id))
  : equipmentStatus(item, balances) === 'Owned'

export function inventoryMetrics(items: Item[]) {
  const entries = applicable(items).filter(item => !item.collectionId)
  const balances = collectionBalances(items)
  const equipment = coverage(items, balances)
  const checklist = entries.filter(item => item.type !== 'Livestock')
  const unreviewed = checklist.filter(item => equipmentStatus(item, balances) === 'Unreviewed')
  const livestock = livestockTotals(items)
  const physicalUnits = new Map<string, number>()
  for (const item of applicable(items)) {
    if (item.type !== 'Livestock' && !individualCollection(item) && item.status === 'Owned' && item.quantity !== null) {
      physicalUnits.set(item.unit, (physicalUnits.get(item.unit) ?? 0) + item.quantity)
    }
  }
  return {
    physicalUnits,
    activeEntries: entries.length,
    ownedEntries: equipment.owned + entries.filter(item => item.type === 'Livestock' && ownedInventoryEntry(item, balances)).length,
    equipment,
    neededEntries: checklist.filter(item => equipmentStatus(item, balances) === 'Needed').length,
    unreviewedEntries: unreviewed.length,
    essentialReview: unreviewed.filter(item => item.priority === 'Essential').length,
    livestock,
  }
}
