import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { useInventory } from './context'
import { dateLabel } from './dates'
import { money, type Item, type PurchaseTransaction } from './model'
import { actualCents, moneyCents, newestPurchase, spending } from './purchaseLedger'
import { PurchaseRecordForm, StockReconciliation } from './PurchaseForms'
import { db } from './storage'
import { Empty } from './ui'

export const historySorts = ['Newest first', 'Oldest first', 'Highest expenditure', 'Equipment name'] as const
export type HistorySort = typeof historySorts[number]

function amountDescending(a: bigint | null, b: bigint | null) {
  if (a === b) return 0
  if (a === null) return 1
  if (b === null) return -1
  return a > b ? -1 : 1
}
export function PurchaseHistoryList({ records, sort, select }: {
  records: PurchaseTransaction[]; sort: HistorySort; select: (record: PurchaseTransaction) => void
}) {
  const groups = new Map<string, PurchaseTransaction[]>()
  for (const record of records) {
    const month = record.date.slice(0, 7)
    const items = groups.get(month)
    if (items) items.push(record)
    else groups.set(month, [record])
  }
  const months = [...groups].map(([month, items]) => ({ month, items, ...spending(items, actualCents) }))
  months.sort((a, b) => {
    if (sort === 'Highest expenditure') return amountDescending(a.total, b.total) || b.month.localeCompare(a.month)
    return sort === 'Oldest first' ? a.month.localeCompare(b.month) : b.month.localeCompare(a.month)
  })
  if (!months.length) return <Empty>No purchases recorded for this period.</Empty>
  return <>{months.map(({ month, items, total, incomplete }) => <section className="subsection purchase-group" key={month}>
    <div className="line purchase-group-head"><h2>{dateLabel(month + '-01', { month: 'long', year: 'numeric' })}</h2>
      <div><strong>{moneyCents(total)}</strong>{!!incomplete && <small className="muted">{incomplete} incomplete</small>}</div></div>
    <ul className="plain-list">{items.sort((a, b) => {
      if (sort === 'Oldest first') return newestPurchase(b, a)
      if (sort === 'Highest expenditure') return amountDescending(actualCents(a), actualCents(b)) || newestPurchase(a, b)
      if (sort === 'Equipment name') return a.equipmentName.localeCompare(b.equipmentName) || newestPurchase(a, b)
      return newestPurchase(a, b)
    }).map(record => <li id={'purchase-' + record.id} key={record.id}>
      <button className="history-row" onClick={() => select(record)}>
        <span><strong>{record.equipmentName}</strong><small>{[dateLabel(record.date, { dateStyle: 'medium' }), record.quantity === null ? 'Quantity unknown' : record.quantity + ' purchased', record.categoryName].filter(Boolean).join(' · ')}</small></span>
        <span className="history-amount">{actualCents(record) === null ? 'Incomplete' : moneyCents(actualCents(record))}</span><ChevronRight size={16} aria-hidden="true" />
      </button>
    </li>)}</ul>
  </section>)}</>
}

export function PurchaseTransactionDetails({ record, close }: { record: PurchaseTransaction; close: (saved?: PurchaseTransaction) => void }) {
  const { data, openItem, run } = useInventory()
  const [mode, setMode] = useState<'details' | 'edit' | 'delete'>('details')
  const [reconcile, setReconcile] = useState(false)
  const [busy, setBusy] = useState(false)
  const [deleteBaseline, setDeleteBaseline] = useState<{ record: PurchaseTransaction; item?: Item }>()
  const item = data.items.find(item => item.id === record.itemId)
  if (mode === 'edit') return <PurchaseRecordForm item={item} transaction={record} close={saved => {
    if (saved) close(saved)
    else setMode('details')
  }} />
  if (mode === 'delete') return <form className="inset purchase-form" onSubmit={async event => {
    event.preventDefault()
    if (busy || !confirm('Delete this purchase transaction?')) return
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    try {
      if (await run(() => db.deletePurchase(record.id, reconcile ? Number(fields.get('stock')) : undefined, deleteBaseline?.record, deleteBaseline?.item), 'Purchase deleted.')) close()
    } finally { setBusy(false) }
  }}>
    <h2>Delete purchase record</h2>
    <p>{record.equipmentName} · {dateLabel(record.date, { dateStyle: 'medium' })}</p>
    <StockReconciliation item={item} enabled={reconcile} setEnabled={setReconcile} />
    <div className="actions"><button className="danger" disabled={busy}>Confirm deletion</button>
      <button className="secondary" type="button" onClick={() => { setReconcile(false); setMode('details') }}>Cancel</button></div>
  </form>
  return <section className="inset purchase-form">
    <button className="text-button" onClick={() => close()}>Back to history</button>
    <h2>{record.equipmentName}</h2>
    {record.categoryName && <p className="muted">{record.categoryName}</p>}
    <dl className="purchase-facts">
      <dt>Purchase date</dt><dd>{dateLabel(record.date, { dateStyle: 'long' })}</dd>
      <dt>Quantity purchased</dt><dd>{record.quantity ?? 'Unknown'}</dd>
      <dt>Actual unit price</dt><dd>{record.price === null ? 'Unknown' : money(record.price)}</dd>
      <dt>Transaction total</dt><dd>{actualCents(record) === null ? 'Unknown' : moneyCents(actualCents(record))}</dd>
      {record.retailer && <><dt>Retailer</dt><dd>{record.retailer}</dd></>}
    </dl>
    {record.notes && <p className="event-notes">{record.notes}</p>}
    <div className="actions"><button className="secondary" onClick={() => setMode('edit')}>Edit purchase</button>
      <button className="danger" onClick={() => { setDeleteBaseline({ record, item }); setMode('delete') }}>Delete purchase record</button>
      {item && <button className="secondary" onClick={() => openItem(item, { mode: 'history', itemId: item.id })}>Open equipment</button>}</div>
  </section>
}
