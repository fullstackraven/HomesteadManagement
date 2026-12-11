import { sportsAdditions } from './sportsCatalog'
import { defaultPlanner, type PlannerData } from './seasonal/model'
import type { LivestockProfile, LivestockRecord } from './livestock'
import type { Sale } from './sales'
import { catalog } from './catalog'

export const priorities = ['Essential', 'Recommended', 'Future'] as const
export const statuses = ['Unreviewed', 'Owned', 'Needed', 'Future', 'Not Applicable'] as const
export const sorts = ['Catalog order', 'Equipment name', 'Priority', 'Category', 'Estimated cost', 'Date added'] as const
export const pages = ['Overview', 'Inventory', 'Transactions', 'Calendar', 'Settings'] as const
export type Priority = typeof priorities[number]
export type Status = typeof statuses[number]
export type Sort = typeof sorts[number]
export type Page = typeof pages[number]
export type Category = { id: string; name: string; order: number; archived: boolean; livestockRoot?: boolean }
export const itemTypes = ['Equipment & assets', 'Consumables & supplies', 'Livestock'] as const
export type ItemType = typeof itemTypes[number]
export const supplyUnits = ['Units', 'Bags', 'Pounds', 'Gallons', 'Bales', 'Boxes'] as const
export const itemTypeDefaults = { type: itemTypes[0] as ItemType, unit: 'Units', reorderAt: null, warrantyUntil: '' }
export type InventoryLocation = { id: string; name: string }
export type Subcategory = { id: string; parentId: string; name: string; order: number }
export const trackingModes = ['Ownership', 'Quantity', 'Individual'] as const
export type TrackingMode = typeof trackingModes[number]
export const stockReasons = ['Count correction', 'Consumption', 'Loss', 'Disposal'] as const
export type StockReason = typeof stockReasons[number]
export type StockAdjustment = { id: string; at: string; before: number | null; after: number; reason: StockReason }
export const originKinds = ['Birth litter', 'Hatch group', 'Acquisition batch'] as const
export type GroupOrigin = { groupId: string; kind: typeof originKinds[number] }
export type GroupTransfer = { from: string | null; to: string | null; at: string }
export type Item = {
  locationId?: string
  origin?: GroupOrigin
  groupTransfers?: GroupTransfer[]
  acquiredOn?: string
  trackingMode?: TrackingMode
  collectionId?: string
  stockAdjustments?: StockAdjustment[]
  subcategoryId?: string | null
  livestock: LivestockProfile | null
  type: ItemType; unit: string; reorderAt: number | null; warrantyUntil: string
  id: string; name: string; categoryId: string; priority: Priority; status: Status
  quantity: number | null; desired: number | null; purchasePrice: number | null
  replacementCost: number | null; estimatedCost: number | null; interval: number | null
  location: string; brand: string; model: string; serial: string; purchaseDate: string
  condition: string; lastService: string; nextService: string; notes: string; serviceNotes: string
  plannedPurchase: boolean; pinned: boolean; archived: boolean; catalog: boolean; created: string; modified: string
}
export type Service = { id: string; itemId: string | null; equipmentName?: string; date: string; notes: string; cost: number | null; hours: number | null }
export const eventTypes = ['Purchase', 'Sale', 'Livestock care', 'Maintenance', 'Cleaning', 'Repair', 'Replacement', 'Inspection', 'Other'] as const
export type EventType = typeof eventTypes[number]
export type RecurrenceInterval = { unit: 'days' | 'months'; step: number }
export type MonthlyWeekday = { ordinal: 1 | 2 | 3 | 4 | -1; weekday: 0 | 1 | 2 | 3 | 4 | 5 | 6 }
export type Recurrence = RecurrenceInterval & {
  basis: 'scheduled' | 'completion'; until: string; count: number | null; monthlyWeekday?: MonthlyWeekday
}
export type EventFields = {
  title: string; type: EventType; date: string; notes: string; itemId: string | null; equipmentName: string
  documentedTreatment?: true
  documentedService?: true
}
export type LegacyEvent = EventFields & {
  id: string; completedDate: string; recurrence: RecurrenceInterval | null; anchorDay: number
}
export type OccurrenceException =
  { index: number; scheduledDate: string; kind: 'delete' } |
  { index: number; scheduledDate: string; kind: 'skip'; event?: EventFields } |
  { index: number; scheduledDate: string; kind: 'override'; event: EventFields } |
  { index: number; scheduledDate: string; kind: 'complete'; event: EventFields; completedDate: string; completionNotes: string; serviceId?: string }
export type ManualEvent = EventFields & {
  seasonal?: { id: string; year: number }
  id: string; recurrence: Recurrence | null; anchorDay: number; cutoff: number | null; exceptions: OccurrenceException[]
}
export type EventScope = 'one' | 'future' | 'series'
export type LegacyPurchase = { id: string; itemId: string | null; equipmentName: string; date: string; price: number | null }
export type PurchaseTransaction = LegacyPurchase & {
  categoryName: string; quantity: number | null; retailer: string; notes: string; recordedAt: string
}
export type Preferences = {
  appearance: 'System' | 'Light' | 'Dark'; page: Page; sort: Sort; priority: Priority | 'All'
  showExcluded: boolean; showArchived: boolean; rememberExpanded: boolean; expanded: string[]
  expandedSubcategories: string[]; showInactiveLivestock: boolean
  lastBackup: string; reminder: number; spotlight: boolean
}
export type Data = { locations?: InventoryLocation[]; sportsCatalogApplied?: boolean; planner: PlannerData; items: Item[]; categories: Category[]; subcategories: Subcategory[]; services: Service[]; events: ManualEvent[]; purchases: PurchaseTransaction[]; sales: Sale[]; livestockRecords: LivestockRecord[]; deletedDefaults: string[]; prefs: Preferences }
export const defaultPrefs: Preferences = {
  appearance: 'System', page: 'Inventory', sort: 'Catalog order', priority: 'All',
  showExcluded: false, showArchived: false, rememberExpanded: true, expanded: ['category-1'],
  expandedSubcategories: [], showInactiveLivestock: false,
  lastBackup: '', reminder: 0, spotlight: true,
}
export function newItem(categoryId: string, id = crypto.randomUUID() as string, timestamp = new Date().toISOString()): Item {
  return {
    ...itemTypeDefaults, livestock: null, id, categoryId, name: '', priority: 'Recommended', status: 'Unreviewed', quantity: null, desired: null,
    purchasePrice: null, replacementCost: null, estimatedCost: null, interval: null,
    location: '', brand: '', model: '', serial: '', purchaseDate: '', condition: '',
    lastService: '', nextService: '', notes: '', serviceNotes: '', plannedPurchase: false, pinned: false,
    archived: false, catalog: false, created: timestamp, modified: timestamp,
  }
}
export function initialData(): Data {
  const categories = catalog.map(([name], order) => ({ id: 'category-' + (order + 1), name, order, archived: false }))
  const timestamp = new Date().toISOString()
  const items = catalog.flatMap(([, ...groups], index) => groups.flatMap((group, priorityIndex) =>
    (group ? group.split('; ') : []).map((name, position) => ({
      ...newItem(categories[index].id, `default-${index + 1}-${priorityIndex + 1}-${position + 1}`, timestamp),
      name: name[0].toUpperCase() + name.slice(1), priority: priorities[priorityIndex], catalog: true,
    }))))
  const sports = sportsAdditions({ categories, subcategories: [], items, deletedDefaults: [] },
    (categoryId, id) => newItem(categoryId, id, timestamp))
  return { sportsCatalogApplied: true, planner: defaultPlanner(), categories: [...categories, ...sports.categories],
    subcategories: sports.subcategories, items: [...items, ...sports.items], services: [], events: [], purchases: [], sales: [], livestockRecords: [], deletedDefaults: [], prefs: structuredClone(defaultPrefs) }
}
export const applicable = (items: Item[]) => items.filter(item => !item.archived && item.status !== 'Not Applicable')
export const managedGroup = (item: Item) => individualCollection(item) || item.livestock?.tracking === 'Group' ||
  (!item.catalog && item.trackingMode === 'Quantity')
export const groupMember = (item: Item) => !!(item.collectionId || item.origin || item.groupTransfers?.length)
export const trackingMode = (item: Item): TrackingMode => groupMember(item) || individualCollection(item) ? 'Individual' :
  item.type === 'Livestock' ? (item.livestock?.tracking === 'Individual' ? 'Individual' : 'Quantity') :
    item.trackingMode ?? (item.quantity !== null || item.type === 'Consumables & supplies' ? 'Quantity' : 'Ownership')
export const individualCollection = (item: Item) => item.trackingMode === 'Individual'
export function collectionBalances(items: Item[]) {
  const counts = new Map<string, number>()
  for (const item of items) if (item.collectionId && !item.archived && item.status === 'Owned' && item.quantity === 1) {
    counts.set(item.collectionId, (counts.get(item.collectionId) ?? 0) + 1)
  }
  return counts
}
export const currentQuantity = (item: Item, balances: ReadonlyMap<string, number>) =>
  individualCollection(item) ? balances.get(item.id) ?? 0 : item.quantity
export const equipmentStatus = (item: Item, balances: ReadonlyMap<string, number>): Status =>
  individualCollection(item) && item.status !== 'Not Applicable' ? (balances.get(item.id) ? 'Owned' : 'Needed') : item.status
export function shopping(items: Item[], balances = collectionBalances(items)) {
  return applicable(items).filter(item => item.plannedPurchase && unitsNeeded(item, currentQuantity(item, balances)) > 0 &&
    (item.type !== 'Livestock' || item.livestock?.lifeStatus === 'Active'))
}
export const normalizePurchaseIntent = <T extends object>(item: T) => ({ ...item, plannedPurchase: false })
export function coverage(items: Item[], balances = collectionBalances(items)) {
  const active = applicable(items).filter(item => item.type !== 'Livestock' && !item.collectionId)
  const owned = active.filter(item => equipmentStatus(item, balances) === 'Owned').length
  return { owned, total: active.length, percent: active.length ? Math.round(owned / active.length * 100) : 0 }
}
export function sortItems(items: Item[], sort: Sort, categories: Category[]) {
  const byName = (a: Item, b: Item) => a.name.localeCompare(b.name)
  const names = new Map(categories.map(category => [category.id, category.name]))
  if (sort === 'Catalog order') return items
  return [...items].sort((a, b) => {
    switch (sort) {
      case 'Equipment name': return byName(a, b)
      case 'Priority': return priorities.indexOf(a.priority) - priorities.indexOf(b.priority) || byName(a, b)
      case 'Category': return (names.get(a.categoryId) ?? '').localeCompare(names.get(b.categoryId) ?? '') || byName(a, b)
      case 'Estimated cost': return (a.estimatedCost ?? Infinity) - (b.estimatedCost ?? Infinity) || byName(a, b)
      case 'Date added': return b.created.localeCompare(a.created) || byName(a, b)
    }
  })
}
export function localDate(date = new Date()) {
  return [date.getFullYear().toString().padStart(4, '0'), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}
export function addDays(date: string, days: number) {
  const value = new Date(date + 'T12:00:00')
  value.setDate(value.getDate() + days)
  return localDate(value)
}
export const dueStatus = (date: string, today = localDate()) => date < today ? 'Overdue' : date === today ? 'Due today' : 'Upcoming'
export const unitsNeeded = (item: Item, quantity = item.quantity) => item.desired === null ? 1 : Math.max(0, item.desired - (quantity ?? 0))
export function knownTotal(items: Item[], unitCost: (i: Item) => number | null, units: (i: Item) => number | null) {
  let cents = 0
  let unknown = 0
  for (const item of items) {
    const cost = unitCost(item)
    const count = units(item)
    if (count === 0) continue
    if (cost === null || count === null) unknown++
    else cents += Math.round(cost * 100) * count
  }
  return { amount: cents / 100, unknown }
}
export const money = (amount: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount)
