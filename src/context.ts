import { createContext, useContext } from 'react'
import type { TransactionFocus } from './Transactions'
import type { Data, Item, Preferences } from './model'

export type Context = {
  data: Data
  errorNotice?: string
  run: (action: () => unknown | Promise<unknown>, message?: string) => Promise<boolean>
  preferences: (patch: Partial<Preferences>) => Promise<boolean>
  exportCsv: (items?: Item[]) => void
  copy: (items?: Item[], format?: 'purchases') => void
  exportBackup: () => void
  ownershipPending: (id: string) => boolean
  toggleOwnership: (item: Item) => Promise<void>
  openTransactions: (focus: TransactionFocus) => void
  openGroup: (item: Item) => void
  openItem: (item: Item, returnTo?: TransactionFocus, recordFocus?: string) => void
}
export const AppContext = createContext<Context | null>(null)
export function useInventory() {
  const value = useContext(AppContext)
  if (!value) throw new Error('Inventory is unavailable.')
  return value
}
