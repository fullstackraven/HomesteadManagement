import { initialData, groupMember, individualCollection, trackingMode, type Data, type Item } from './model'

export const normalizedName = (value: string) => value.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const aliases: Record<string, string> = { 'gun safe': 'firearm safe', 'life jacket': 'personal flotation device',
  'life vest': 'personal flotation device', pfd: 'personal flotation device', sunblock: 'sunscreen',
  'space blanket': 'emergency survival blanket', 'emergency blanket': 'emergency survival blanket',
  'fishing line': 'spare fishing line', 'gun transport case': 'firearm transport case', 'gun safety lock': 'firearm safety lock' }
export function equivalentName(value: string) {
  const irregular: Record<string, string> = { knives: 'knife', batteries: 'battery', brushes: 'brush', boxes: 'box', pliers: 'pliers' }
  const normalized = normalizedName(value).split(' ').map(word => irregular[word] ?? (word.length > 3 && !/(ss|us)$/.test(word) ? word.replace(/s$/, '') : word)).join(' ')
  return aliases[normalized] ?? normalized
}
export const mergeable = (item: Item) => item.type !== 'Livestock' && !item.archived && item.status !== 'Not Applicable' &&
  !groupMember(item) && !individualCollection(item)

export function duplicateSuggestions(items: Item[]) {
  const buckets = new Map<string, Item[]>()
  for (const item of items) {
    // Same names on distinct identified units or animals are not duplicate requirements.
    if (groupMember(item) || individualCollection(item) || item.type === 'Livestock') continue
    const key = item.type + ':' + equivalentName(item.name)
    buckets.set(key, [...(buckets.get(key) ?? []), item])
  }
  return [...buckets.values()].filter(group => group.length > 1 && !(group.every(item => item.serial.trim()) && new Set(group.map(item => normalizedName(item.serial))).size === group.length))
}

export const mergeFields = ['name', 'categoryId', 'subcategoryId', 'priority', 'status', 'desired', 'replacementCost', 'estimatedCost',
  'interval', 'location', 'brand', 'model', 'serial', 'condition', 'lastService', 'nextService', 'serviceNotes', 'unit', 'reorderAt', 'warrantyUntil', 'acquiredOn'] as const
export type MergeField = typeof mergeFields[number]
export type MergeChoices = { quantity: 'target' | 'source' | 'sum'; fields: Partial<Record<MergeField, 'target' | 'source'>> }
export function mergeConflicts(source: Item, target: Item) {
  return mergeFields.filter(key => !(key === 'status' && source.quantity !== null && target.quantity !== null) && !(key === 'subcategoryId' && source.categoryId !== target.categoryId) && source[key] != null && source[key] !== '' && target[key] != null && target[key] !== '' && source[key] !== target[key])
}
export function mergedItem(source: Item, target: Item, choices: MergeChoices): Item {
  if (!mergeable(source) || !mergeable(target) || source.type !== target.type || source.id === target.id || (trackingMode(source) !== trackingMode(target) && !!(source.trackingMode || target.trackingMode))) {
    throw new Error('Only compatible standalone equipment or supplies can be merged. Keep distinct individuals in a group.')
  }
  if (!['source', 'target', 'sum'].includes(choices.quantity) || mergeConflicts(source, target).some(key => !['source', 'target'].includes(choices.fields[key] ?? ''))) {
    throw new Error('Review the quantity and every conflicting field.')
  }
  const result = { ...target } as Item
  for (const key of mergeFields) {
    const choice = choices.fields[key] ?? (target[key] === '' || target[key] == null ? 'source' : 'target')
    Object.assign(result, { [key]: choice === 'source' ? source[key] : target[key] })
  }
  // Placement is an inseparable category/subcategory pair.
  const placement = choices.fields.categoryId === 'source' ? source : target
  if (source.categoryId !== target.categoryId) { result.categoryId = placement.categoryId; result.subcategoryId = placement.subcategoryId }
  result.locationId = result.location === source.location && choices.fields.location === 'source' ? source.locationId :
    result.location === target.location ? target.locationId : source.locationId
  result.quantity = choices.quantity === 'source' ? source.quantity : target.quantity
  const counted = choices.quantity === 'source' ? source : target
  if (result.quantity !== null && result.unit !== counted.unit) throw new Error('Retain the unit belonging to the chosen quantity; no unit conversion is performed.')
  if (choices.quantity === 'sum') {
    if (source.unit !== target.unit || source.quantity === null || target.quantity === null || trackingMode(target) === 'Ownership') throw new Error('Summing requires two known quantities with quantity tracking.')
    result.quantity = source.quantity + target.quantity
    if (result.quantity > 1e9) throw new Error('The combined quantity is too large.')
  }
  if (trackingMode(result) === 'Quantity' && result.quantity !== null) result.status = result.quantity > 0 ? 'Owned' : 'Needed'
  result.notes = source.notes.trim() && source.notes !== target.notes ? [target.notes, `From ${source.name}:\n${source.notes}`].filter(Boolean).join('\n\n') : target.notes
  result.plannedPurchase = source.plannedPurchase || target.plannedPurchase
  result.pinned = source.pinned || target.pinned
  result.stockAdjustments = [...(target.stockAdjustments ?? []), ...(source.stockAdjustments ?? []).map(row => ({ ...row, id: source.id + ':' + row.id }))]
  if (!result.stockAdjustments.length) delete result.stockAdjustments
  return result
}
export function mergeEvidence(data: Data, source: Item, target: Item) {
  const ids = new Set([source.id, target.id])
  return JSON.stringify({ services: data.services.filter(row => ids.has(row.itemId ?? '')),
    purchases: data.purchases.filter(row => ids.has(row.itemId ?? '')), sales: data.sales.filter(row => ids.has(row.itemId ?? '')),
    events: data.events.filter(row => ids.has(row.itemId ?? '') || row.exceptions.some(ex => 'event' in ex && ex.event && ids.has(ex.event.itemId ?? ''))) })
}
export function catalogCandidates(data: Data) {
  const defaults = initialData()
  const occupied = new Set(data.items.map(item => item.id))
  return defaults.items.filter(item => !occupied.has(item.id)).map(original => {
    const originalParent = defaults.categories.find(category => category.id === original.categoryId)!
    const parent = data.categories.find(category => category.id === original.categoryId) ??
      data.categories.find(category => normalizedName(category.name) === normalizedName(originalParent.name))
    const item = parent ? { ...original, categoryId: parent.id } : original
    return { item, deleted: data.deletedDefaults.includes(item.id), blocked: !!parent?.archived,
      equivalents: data.items.filter(existing => existing.type === item.type && equivalentName(existing.name) === equivalentName(item.name)) }
  })
}
export const catalogState = (data: Data) => JSON.stringify({ items: data.items, categories: data.categories,
  subcategories: data.subcategories, deletedDefaults: data.deletedDefaults })
