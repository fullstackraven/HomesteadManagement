import { useEffect, useRef, useState } from 'react'
import { allowDiscard } from './unsaved'
import { PurchaseRecordForm } from './PurchaseForms'
import { PurchaseTransactionDetails } from './PurchaseHistory'
import { SaleDetails, SaleForm } from './SalesHistory'
import { ShoppingBag, Tag } from 'lucide-react'
import { useInventory } from './context'
import { dateLabel } from './dates'
import { ProfileFacts, ProfileSection, WorkspaceAction } from './LivestockWorkspaceUI'
import { actualCents, moneyCents } from './purchaseLedger'
import { saleCents, saleIncludes } from './sales'
import type { Item } from './model'

const date = (value: string) => dateLabel(value, { dateStyle: 'medium' })
const total = (values: (bigint | null)[]) =>
  values.length && values.every(value => value !== null) ? values.reduce<bigint>((sum, value) => sum + (value ?? 0n), 0n) : null

export function ProfileFinancial({ item, allowEntries, acquired, members = [] }: { item: Item; allowEntries: boolean; acquired?: string; members?: Item[] }) {
  const { data } = useInventory()
  const [panel, setPanel] = useState<{ mode: 'record' | 'sale' | 'history' | 'sales'; id?: string }>()
  const choose = (mode: NonNullable<typeof panel>['mode'], id?: string) => { if (allowDiscard()) setPanel({ mode, id }) }
  const close = () => setPanel(undefined)
  const form = useRef<HTMLDivElement>(null)
  useEffect(() => { if (panel) form.current?.scrollIntoView({ block: 'start' }) }, [panel])
  const ids = new Set([item.id, ...members.map(member => member.id)])
  const purchases = data.purchases.filter(row => row.itemId && ids.has(row.itemId))
  const sales = data.sales.filter(row => saleIncludes(row, item.id) ||
    !!(row.itemId && ids.has(row.itemId)) || row.batch?.members.some(member => ids.has(member.itemId)))
  const revenue = (row: typeof sales[number]) => {
    if (row.itemId === item.id || !row.batch || row.batch.voided) return saleCents(row)
    return total(row.batch.members.filter(member => ids.has(member.itemId)).map(member => member.cents === undefined ? null : BigInt(member.cents)))
  }
  const rows = [
    ...purchases.map(row => ({ id: row.id, date: row.date, amount: actualCents(row), name: row.itemId === item.id ? 'Purchase' : 'Purchase · ' + row.equipmentName, mode: 'history' as const })),
    ...sales.map(row => ({ id: row.id, date: row.date, amount: revenue(row), name: row.batch?.voided ? 'Reversed batch sale' : row.batch ? 'Batch sale · ' + row.itemName : row.itemId === item.id ? 'Sale' : 'Sale · ' + row.itemName, mode: 'sales' as const })),
    ...(!purchases.length && acquired ? [{ id: 'acquisition', date: acquired, amount: null, name: 'Acquisition', mode: 'history' as const }] : []),
  ].sort((a, b) => b.date.localeCompare(a.date))
  const purchase = purchases.find(row => row.id === panel?.id)
  const sale = sales.find(row => row.id === panel?.id)
  return <ProfileSection title="Financial history">
    {panel && <div ref={form} className="profile-finance-form">
    {panel.mode === 'record' && <PurchaseRecordForm item={item} fixed close={close} />}
    {panel.mode === 'sale' && <SaleForm itemId={item.id} close={close} />}
    {panel.mode === 'history' && purchase && <PurchaseTransactionDetails key={purchase.id} record={purchase} close={close} />}
    {panel.mode === 'sales' && sale && <SaleDetails key={sale.id} record={sale} close={close} />}
    </div>}
    <div className="overview-card profile-dashboard">
    <ProfileFacts grid rows={[
      [item.livestock?.tracking === 'Group' ? 'Recorded costs' : 'Acquisition cost', moneyCents(total(purchases.map(actualCents)))],
      ['Sale revenue', moneyCents(total(sales.filter(row => !row.batch?.voided).map(revenue)))],
    ]} />
    {rows.map(row => row.id === 'acquisition' ? <p key={row.id} className="profile-record"><strong>Acquisition</strong><small>{date(row.date)}</small></p> : <WorkspaceAction key={row.id} icon={row.mode === 'sales' ? Tag : ShoppingBag}
      run={() => choose(row.mode, row.id)}>
      <strong>{row.name}</strong><small>{date(row.date)} · {moneyCents(row.amount)}</small>
    </WorkspaceAction>)}
    {allowEntries && <>
      <WorkspaceAction icon={ShoppingBag} run={() => choose('record')}>Record purchase</WorkspaceAction>
      <WorkspaceAction icon={Tag} run={() => choose('sale')}>Record sale</WorkspaceAction>
    </>}
    {!rows.length && !allowEntries && <p className="muted">No financial records.</p>}
  </div></ProfileSection>
}
