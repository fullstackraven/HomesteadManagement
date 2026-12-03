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
