import { createContext, useContext } from 'react'
import type { PurchaseFocus } from './Transactions'
import type { Data, Item, Preferences } from './model'

export type Context = {
  data: Data
  run: (action: () => unknown | Promise<unknown>, message?: string) => Promise<boolean>
  preferences: (patch: Partial<Preferences>) => Promise<boolean>
  exportCsv: (items?: Item[]) => void
  copy: (items?: Item[], format?: 'purchases') => void
  exportBackup: () => void
  toggleOwnership: (item: Item) => Promise<void>
  openPurchases: (focus: PurchaseFocus) => void
  openItem: (item: Item, returnTo?: PurchaseFocus) => void
}
export const AppContext = createContext<Context | null>(null)
export function useInventory() {
  const value = useContext(AppContext)
  if (!value) throw new Error('Inventory is unavailable.')
  return value
}
