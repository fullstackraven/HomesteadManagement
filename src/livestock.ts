import type { Category, Item } from './model'

export const species = ['Sheep', 'Pig', 'Chicken', 'Turkey', 'Cattle', 'Goat', 'Duck', 'Goose', 'Rabbit', 'Other'] as const
export const sexes = ['Unknown', 'Female', 'Male', 'Mixed'] as const
export const acquisitions = ['Purchased', 'Born on property', 'Hatched on property', 'Gifted', 'Transferred', 'Other'] as const
export const lifeStatuses = ['Active', 'Sold', 'Deceased', 'Butchered', 'Transferred'] as const
export const healthTypes = ['Medication', 'Deworming', 'Vaccination', 'Veterinary visit', 'Health observation', 'Injury or illness', 'Hoof trimming', 'Parasite treatment', 'Other treatment'] as const
export const movements = ['Birth', 'Hatching', 'Butchering', 'Death', 'Gift received', 'Gift given', 'Transfer in', 'Transfer out'] as const
export const pregnancyStatuses = ['Unknown', 'Exposed', 'Confirmed', 'Not pregnant', 'Delivered'] as const
export const weightUnits = ['lb', 'kg'] as const
export type LifeStatus = typeof lifeStatuses[number]

export type LivestockProfile = {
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
  tracking?: LivestockProfile['tracking']
}
export type LivestockRecord = HealthRecord | BreedingRecord | WeightRecord | MovementRecord
export type BirthDestination = { kind: 'none' } | { kind: 'existing'; id: string } |
  { kind: 'group' | 'individual'; name: string }

export const activeLivestock = (item: Item) => item.type === 'Livestock' && !item.archived &&
  item.status === 'Owned' && item.livestock?.lifeStatus === 'Active' && (item.quantity ?? 0) > 0

export function livestockTotals(items: Item[]) {
  const active = items.filter(activeLivestock)
  return { records: active.length, animals: active.reduce((sum, item) => sum + (item.quantity ?? 0), 0),
    species: new Set(active.map(item => item.livestock?.species.trim().toLowerCase()).filter(Boolean)).size }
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
