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
  stockTracking?: 'Individual' | 'Group'
  created: string
  modified: string
}

export type SaleFields = Pick<Sale, 'itemId' | 'itemName' | 'itemType' | 'date' | 'quantity' | 'price' | 'buyer' | 'notes' | 'adjusted'>

export const saleCents = (record: Sale) => extendedCents(record.price, record.quantity)

export function finance(data: Data, period: string, today: string) {
  const purchases = data.purchases.filter(record => matchesPurchasePeriod(record.date, period, today))
  const sales = data.sales.filter(record => matchesPurchasePeriod(record.date, period, today))
  const balances = collectionBalances(data.items)
  const planned = shopping(data.items, balances)
  const actual = spending(purchases, actualCents)
  const revenue = spending(sales, saleCents)
  const estimate = spending(planned, item => plannedCents(item, currentQuantity(item, balances)))
  const net = actual.total === null || revenue.total === null ? null : actual.total - revenue.total
  return { purchases, sales, planned, actual, revenue, estimate, net, incomplete: actual.incomplete + revenue.incomplete }
}
