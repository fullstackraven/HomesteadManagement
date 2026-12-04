import type { Item } from './model'

export const batchDepartures = ['Butchering', 'Death', 'Transfer out', 'Gift given'] as const
export type BatchDeparture = typeof batchDepartures[number]
export type Recipient = { itemId: string; name: string; dose: string; doseUnit: string; notes: string }
export type SelectedRecipient = Omit<Recipient, 'itemId' | 'name'> & { item: Item }

export function parseCents(value: string): number | null {
  if (!value.trim()) return null
  const match = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(value.trim())
  if (!match) throw new Error('Enter dollars and at most two decimal places.')
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
}
