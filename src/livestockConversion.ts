import { activeLivestock, livestockDefaults, type LivestockProfile } from './livestock'
import type { Item } from './model'

export type LivestockMemberPreview = {
  name: string
  categoryId: string
  subcategoryId: Item['subcategoryId']
  location: string
  livestock: LivestockProfile
}

export function previewLivestockConversion(group: Item, baseName = group.name): LivestockMemberPreview[] {
  const profile = group.livestock
  const count = group.quantity
  const name = baseName.trim()
  if (!activeLivestock(group) || profile?.tracking !== 'Group' || count === null ||
      !Number.isSafeInteger(count) || count < 1 || count > 100 || !name) {
    throw new Error('Choose an active livestock group with a known count of 1–100 and enter a member name.')
  }
  const digits = Math.max(2, String(count).length)
  return Array.from({ length: count }, (_, index) => ({
    name: name + ' ' + String(index + 1).padStart(digits, '0'),
    categoryId: group.categoryId,
    subcategoryId: group.subcategoryId,
    location: group.location,
    livestock: { ...livestockDefaults, species: profile.species, breed: profile.breed },
  }))
}
