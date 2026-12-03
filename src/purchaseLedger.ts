import { unitsNeeded, type Category, type Item, type LegacyPurchase, type PurchaseTransaction } from './model'

export const MAX_PURCHASE_VALUE = 1_000_000_000
export const extendedCents = (unitPrice: number | null, quantity: number | null) =>
  unitPrice === null || quantity === null || !Number.isFinite(unitPrice) || unitPrice < 0 || !Number.isSafeInteger(quantity) || quantity < 0
    ? null : BigInt(Math.round(unitPrice * 100)) * BigInt(quantity)
export const actualCents = (purchase: PurchaseTransaction) => extendedCents(purchase.price, purchase.quantity)
export const plannedCents = (item: Item, quantity = item.quantity) => extendedCents(item.estimatedCost, unitsNeeded(item, quantity))
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
export function moneyCents(cents: bigint | null): string {
  if (cents === null) return '—'
  if (cents < 0n) return '−' + moneyCents(-cents)
  return usd.formatToParts(cents / 100n).map(part => part.type === 'fraction' ? String(cents % 100n).padStart(2, '0') : part.value).join('')
}
export function decimalCents(value: bigint | null) {
  return value === null ? '' : `${value / 100n}.${String(value % 100n).padStart(2, '0')}`
}
export function spending<T>(records: T[], amount: (value: T) => bigint | null) {
  let total = 0n
  let incomplete = 0
  for (const value of records) {
    const cents = amount(value)
    if (cents === null) incomplete++
    else total += cents
  }
  return { total: incomplete > 0 && incomplete === records.length ? null : total, incomplete }
}
export function matchesPurchasePeriod(date: string, period: string, today: string) {
  const prefix = period === 'month' ? today.slice(0, 7) : period === 'year' ? today.slice(0, 4) : period
  return period === 'all' || date.startsWith(prefix)
}

export const newestPurchase = (a: PurchaseTransaction, b: PurchaseTransaction) =>
  b.date.localeCompare(a.date) || b.recordedAt.localeCompare(a.recordedAt) ||
  Number(b.id.startsWith('legacy-current:')) - Number(a.id.startsWith('legacy-current:')) || b.id.localeCompare(a.id)

export function currentPurchase(records: PurchaseTransaction[]) {
  return records.reduce<PurchaseTransaction | undefined>((latest, item) =>
    !latest || newestPurchase(item, latest) < 0 ? item : latest, undefined)
}

export function legacyLedger(items: Item[], categories: Category[], history: LegacyPurchase[]): PurchaseTransaction[] {
  const names = new Map(categories.map(category => [category.id, category.name]))
  const equipment = new Map(items.map(item => [item.id, item]))
  const metadata = { quantity: null, retailer: '', notes: '', recordedAt: '' }
  // Legacy history contains only prior purchases; the current purchase lived exclusively on equipment.
  // Coincident dates and prices do not identify the same transaction.
  const records: PurchaseTransaction[] = history.map(purchase => ({
    ...purchase, ...metadata, categoryName: names.get(equipment.get(purchase.itemId ?? '')?.categoryId ?? '') ?? '',
  }))
  const ids = new Set(records.map(record => record.id))
  for (const item of items) {
    if (!item.purchaseDate) continue
    let id = 'legacy-current:' + item.id
    while (ids.has(id)) id += ':'
    ids.add(id)
    records.push({ ...metadata, id, itemId: item.id, equipmentName: item.name,
      categoryName: names.get(item.categoryId) ?? '', date: item.purchaseDate, price: item.purchasePrice })
  }
  return records
}

export function synchronizePurchaseSummaries(items: Item[], purchases: PurchaseTransaction[]) {
  const latest = new Map<string, PurchaseTransaction>()
  for (const transaction of purchases) {
    if (!transaction.itemId) continue
    const current = latest.get(transaction.itemId)
    if (!current || newestPurchase(transaction, current) < 0) latest.set(transaction.itemId, transaction)
  }
  return items.map(item => {
    const purchase = latest.get(item.id)
    return purchase ? { ...item, purchaseDate: purchase.date, purchasePrice: purchase.price } :
      item.purchaseDate ? { ...item, purchaseDate: '', purchasePrice: null } : item
  })
}
