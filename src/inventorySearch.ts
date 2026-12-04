import { currentQuantity, trackingMode, type Data, type Item } from './model'

export type InventoryRefinements = { type: string; mode: string; location: string; purpose: string; lifecycle: string; species: string; breed: string; group: string; origin: string; minimum: string }
export const emptyRefinements: InventoryRefinements = { type: '', mode: '', location: '', purpose: '', lifecycle: '', species: '', breed: '', group: '', origin: '', minimum: '' }
const indexes = new WeakMap<Data, { categories: Map<string, string>; subcategories: Map<string, string>; names: Map<string, string> }>()
export function inventorySearchText(item: Item, data: Data) {
  let index = indexes.get(data)
  if (!index) {
    index = { categories: new Map(data.categories.map(row => [row.id, row.name])), subcategories: new Map(data.subcategories.map(row => [row.id, row.name])), names: new Map(data.items.map(row => [row.id, row.name])) }
    indexes.set(data, index)
  }
  return [item.name, item.brand, item.model, item.serial, item.location, item.notes, item.condition, item.quantity,
    trackingMode(item), item.livestock?.tag, item.livestock?.species, item.livestock?.breed, item.livestock?.purpose,
    item.livestock?.lifeStatus, index.categories.get(item.categoryId),
    index.subcategories.get(item.subcategoryId ?? ''),
    index.names.get(item.origin?.groupId ?? ''), index.names.get(item.collectionId ?? ''),
  ].filter(value => value !== undefined && value !== null).join(' ').toLowerCase()
}
export function refinedMatch(item: Item, filters: InventoryRefinements, data: Data, balances: Map<string, number>) {
  return (!filters.type || item.type === filters.type) && (!filters.mode || trackingMode(item) === filters.mode) &&
    (!filters.location || item.location === filters.location) && (!filters.group || item.collectionId === filters.group) &&
    (!filters.origin || item.origin?.groupId === filters.origin) && (!filters.purpose || (item.type === 'Livestock' && (item.livestock?.purpose ?? 'Unassigned') === filters.purpose)) &&
    (!filters.lifecycle || item.livestock?.lifeStatus === filters.lifecycle) &&
    (!filters.species || item.livestock?.species.toLowerCase().includes(filters.species.toLowerCase())) &&
    (!filters.breed || item.livestock?.breed.toLowerCase().includes(filters.breed.toLowerCase())) &&
    (!filters.minimum || (currentQuantity(item, balances) ?? -1) >= Number(filters.minimum)) &&
    !!data.categories.find(row => row.id === item.categoryId && (!row.archived || data.prefs.showArchived))
}
