import { activeLivestock, livestockTotals } from './livestock'
import { applicable, coverage, type Item } from './model'

export const ownedInventoryEntry = (item: Item) => item.type === 'Livestock'
  ? activeLivestock(item)
  : item.status === 'Owned'

export function inventoryMetrics(items: Item[]) {
  const entries = applicable(items)
  const equipment = coverage(entries)
  const checklist = entries.filter(item => item.type !== 'Livestock')
  const unreviewed = checklist.filter(item => item.status === 'Unreviewed')
  const livestock = livestockTotals(entries)
  return {
    activeEntries: entries.length,
    ownedEntries: equipment.owned + livestock.records,
    equipment,
    neededEntries: checklist.filter(item => item.status === 'Needed').length,
    unreviewedEntries: unreviewed.length,
    essentialReview: unreviewed.filter(item => item.priority === 'Essential').length,
    livestock,
  }
}
