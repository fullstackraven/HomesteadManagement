import type { Recipient } from './batchLifecycle'
import type { Category, Item } from './model'

export const species = ['Sheep', 'Pig', 'Chicken', 'Turkey', 'Cattle', 'Goat', 'Duck', 'Goose', 'Rabbit', 'Other'] as const
export const sexes = ['Unknown', 'Female', 'Male', 'Mixed'] as const
export const acquisitions = ['Purchased', 'Born on property', 'Hatched on property', 'Gifted', 'Transferred', 'Other'] as const
export const lifeStatuses = ['Active', 'Sold', 'Deceased', 'Butchered', 'Transferred'] as const
export const healthTypes = ['Medication', 'Deworming', 'Vaccination', 'Veterinary visit', 'Health observation', 'Injury or illness', 'Hoof trimming', 'Parasite treatment', 'Other treatment'] as const
export const movements = ['Birth', 'Hatching', 'Butchering', 'Death', 'Gift received', 'Gift given', 'Transfer in', 'Transfer out'] as const
export const pregnancyStatuses = ['Unknown', 'Exposed', 'Confirmed', 'Not pregnant', 'Delivered'] as const
export const weightUnits = ['lb', 'kg'] as const
export const intendedPurposes = ['Unassigned', 'Breeding', 'For sale', 'Processing', 'Egg production', 'Milk production', 'Other'] as const
export type IntendedPurpose = typeof intendedPurposes[number]
export type LifeStatus = typeof lifeStatuses[number]

export type LivestockProfile = {
  purpose?: IntendedPurpose
  damId?: string
  sireId?: string
  tracking: 'Individual' | 'Group'
  species: string
  breed: string
  sex: typeof sexes[number]
  birth: string
  estimatedBirth: boolean
  acquired: string
  acquisition: typeof acquisitions[number]
  tag: string
  lifeStatus: LifeStatus
}

export const livestockDefaults: LivestockProfile = {
  tracking: 'Individual', species: '', breed: '', sex: 'Unknown', birth: '', estimatedBirth: false,
  acquired: '', acquisition: 'Other', tag: '', lifeStatus: 'Active',
}

type AnimalRecord = {
  id: string
  itemId: string | null
  animalName: string
  date: string
  notes: string
  modified: string
}
export type HealthRecord = AnimalRecord & {
  kind: 'health'; treatment: typeof healthTypes[number]; name: string; dose: string; doseUnit: string
  method: string; provider: string; meatUntil: string; milkUntil: string; followUp: string
  recipients?: Recipient[]
  occurrenceKey?: string
  additionalAnimals?: { itemId: string | null; name: string }[]
}
export type BreedingRecord = AnimalRecord & {
  kind: 'breeding'; partner: string; partnerId: string | null; pregnancy: typeof pregnancyStatuses[number]
  expected: string; delivered: string; offspringRecorded?: boolean; born: number | null; surviving: number | null
}
export type WeightRecord = AnimalRecord & { kind: 'weight'; weight: number; unit: typeof weightUnits[number] }
export type MovementRecord = AnimalRecord & {
  kind: 'movement'; movement: typeof movements[number]; quantity: number; adjusted: boolean
  batchId?: string
  tracking?: LivestockProfile['tracking']
}
export type LivestockRecord = HealthRecord | BreedingRecord | WeightRecord | MovementRecord
export type BirthDestination = { kind: 'none' } | { kind: 'existing'; id: string } |
  { kind: 'group' | 'individual'; name: string }

export const activeLivestock = (item: Item) => item.type === 'Livestock' && !item.archived &&
  item.status === 'Owned' && item.livestock?.lifeStatus === 'Active' && (item.quantity ?? 0) > 0

export function activePurposeCounts(items: Item[]) {
  const counts = new Map<IntendedPurpose, number>()
  for (const item of items) {
    if (!activeLivestock(item) || item.livestock?.tracking !== 'Individual') continue
    const purpose = item.livestock.purpose ?? 'Unassigned'
    counts.set(purpose, (counts.get(purpose) ?? 0) + 1)
  }
  return counts
}

export function livestockTotals(items: Item[]) {
  const active = items.filter(activeLivestock)
  return { records: active.length, animals: active.reduce((sum, item) => sum + (item.quantity ?? 0), 0),
    species: new Set(active.map(item => item.livestock?.species.trim().toLowerCase()).filter(Boolean)).size }
}

export function validAncestry(records: ReadonlyMap<string, Item>, roots: Iterable<Item>) {
  const checked = new Set<string>()
  for (const root of roots) {
    if (checked.has(root.id)) continue
    const visiting = new Set<string>()
    const stack = [{ item: root, exit: false }]
    while (stack.length) {
      const { item, exit } = stack.pop()!
      if (exit) {
        visiting.delete(item.id)
        checked.add(item.id)
        continue
      }
      if (checked.has(item.id)) continue
      if (visiting.has(item.id)) return false
      visiting.add(item.id)
      stack.push({ item, exit: true })
      const profile = item.livestock
      const parents = [profile?.damId, profile?.sireId].filter((id): id is string => !!id)
      if (parents.length && (item.type !== 'Livestock' || profile?.tracking !== 'Individual' ||
          new Set(parents).size !== parents.length)) return false
      for (const id of parents) {
        const parent = records.get(id)
        if (parent?.type !== 'Livestock' || parent.livestock?.tracking !== 'Individual') return false
        stack.push({ item: parent, exit: false })
      }
    }
  }
  return true
}

export function movementDelta(record: MovementRecord) {
  const inbound = ['Birth', 'Hatching', 'Gift received', 'Transfer in'].includes(record.movement)
  return record.adjusted ? record.quantity * (inbound ? 1 : -1) : 0
}

export function departureStatus(movement: MovementRecord['movement']): LifeStatus {
  return movement === 'Death' ? 'Deceased' : movement === 'Butchering' ? 'Butchered' : 'Transferred'
}

export function livestockTitle(record: LivestockRecord) {
  if (record.kind === 'health') return record.name || record.treatment
  if (record.kind === 'breeding') return 'Breeding or exposure'
  if (record.kind === 'movement') return record.movement
  return 'Weight recorded'
}

export const livestockParent = (category: Category) =>
  category.livestockRoot === true || category.name.trim().toLowerCase() === 'livestock'
