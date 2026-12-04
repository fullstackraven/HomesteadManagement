import type { GroupOrigin, Item } from './model'

export type UnitBatch = {
  group: Item
  members: { id: string; name: string }[]
  origin?: GroupOrigin
  birth?: string
  acquired?: string
  location?: string
  notes?: string
  categoryId?: string
  subcategoryId?: string | null
  breed?: string
}

export function numberedNames(name: string, count: number, start: number, width: number) {
  const base = name.trim()
  if (!base || !Number.isSafeInteger(count) || count < 1 || count > 100 ||
      !Number.isSafeInteger(start) || start < 1 || start > 9999 ||
      !Number.isSafeInteger(width) || width < 0 || width > 4) return []
  return Array.from({ length: count }, (_, index) => width === 0 && count === 1 ? base :
    base + ' ' + String(start + index).padStart(width, '0'))
}

const livestockMemberNames: Record<string, string> = {
  pig: 'Piglet', sheep: 'Lamb', chicken: 'Chick', turkey: 'Poult',
  cattle: 'Calf', goat: 'Kid', duck: 'Duckling',
}

export function suggestedMemberName(species?: string) {
  const type = species?.trim()
  return (type && Object.hasOwn(livestockMemberNames, type.toLowerCase()) ? livestockMemberNames[type.toLowerCase()] : type) || 'Member'
}

export function nextMemberNumber(base: string, names: string[]) {
  const prefix = base.trim().toLowerCase() + ' '
  return names.reduce((next, name) => {
    const value = name.trim().toLowerCase()
    const suffix = value.slice(prefix.length)
    return value.startsWith(prefix) && /^\d{1,5}$/.test(suffix) ? Math.max(next, Number(suffix) + 1) : next
  }, 1)
}
