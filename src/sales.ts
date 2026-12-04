import { extendedCents, actualCents, matchesPurchasePeriod, plannedCents, spending } from './purchaseLedger'
import { collectionBalances, currentQuantity, shopping, type Data } from './model'

export type Sale = {
  id: string
  itemId: string | null
  itemName: string
  categoryName: string
  itemType: string
  date: string
  quantity: number
  price: number | null
  buyer: string
  notes: string
  adjusted: boolean
  batch?: { totalCents: number | null; members: { itemId: string; name: string; cents?: number }[]; voided?: true }
  stockTracking?: 'Individual' | 'Group'
  created: string
  modified: string
}

export type SaleFields = Pick<Sale, 'itemId' | 'itemName' | 'itemType' | 'date' | 'quantity' | 'price' | 'buyer' | 'notes' | 'adjusted'>

export const saleCents = (record: Sale) => record.batch
  ? record.batch.voided ? 0n : record.batch.totalCents === null ? null : BigInt(record.batch.totalCents)
  : extendedCents(record.price, record.quantity)
export const saleIncludes = (record: Sale, id: string) => record.itemId === id || !!record.batch?.members.some(member => member.itemId === id)

export function finance(data: Data, period: string, today: string) {
  const purchases = data.purchases.filter(record => matchesPurchasePeriod(record.date, period, today))
  const sales = data.sales.filter(record => matchesPurchasePeriod(record.date, period, today))
  const services = data.services.filter(record => matchesPurchasePeriod(record.date, period, today))
  const maintenance = spending(services, record => extendedCents(record.cost, 1))
  const balances = collectionBalances(data.items)
  const planned = shopping(data.items, balances)
  const actual = spending(purchases, actualCents)
  const revenue = spending(sales, saleCents)
  const estimate = spending(planned, item => plannedCents(item, currentQuantity(item, balances)))
  const net = actual.total === null || revenue.total === null ? null : actual.total - revenue.total
  return { purchases, sales, services, maintenance, planned, actual, revenue, estimate, net, incomplete: actual.incomplete + revenue.incomplete }
}
