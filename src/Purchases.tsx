import { useState } from 'react'
import { Pin } from 'lucide-react'
import { useInventory } from './context'
import { applicable, future, knownTotal, localDate, money, shopping, sortItems, sorts, unitsNeeded, type Item, type Sort } from './model'
import { db } from './storage'
import { Empty, Field } from './ui'

export function Purchases() {
  const { data, copy, exportCsv, openItem, run } = useInventory()
  const [sort, setSort] = useState<Sort>('Priority')
  const [recording, setRecording] = useState('')
  const active = applicable(data.items)
  const purchases = sortItems(shopping(data.items), sort, data.categories)
  const total = knownTotal(purchases, item => item.estimatedCost, unitsNeeded)
  const groups: [string, Item[]][] = [
    ['Pinned purchases', purchases.filter(item => item.pinned)],
    ['Essential items needed', purchases.filter(item => !future(item) && item.priority === 'Essential')],
    ['Recommended items needed', purchases.filter(item => !future(item) && item.priority === 'Recommended')],
    ['Future purchases', purchases.filter(future)],
    ['Unreviewed items requiring assessment', sortItems(active.filter(item => item.status === 'Unreviewed'), sort, data.categories)],
  ]
  return <>
    <h1>Purchases</h1><div className="summary"><strong>{purchases.some(item => item.estimatedCost !== null && unitsNeeded(item) > 0) ? money(total.amount) : '—'}</strong>
      <span>Estimated outstanding purchase cost</span>
      <small>{total.unknown} {total.unknown === 1 ? 'item without a price' : 'items without prices'}</small></div>
    <Field label="Sort purchases"><select value={sort} onChange={e => setSort(e.target.value as Sort)}>{sorts.map(value => <option key={value}>{value}</option>)}</select></Field>
    <div className="actions"><button className="secondary" onClick={() => copy(purchases)}>Copy purchasing list</button><button className="secondary" onClick={() => exportCsv(purchases)}>Export purchases CSV</button></div>
    {groups.map(([name, items]) => <section className="subsection" id={name === 'Essential items needed' ? 'essential-purchases' : undefined} key={name}>
      <h2>{name} <small className="count">{items.length}</small></h2>
      {!items.length && <Empty>No items in this group.</Empty>}
      <ul className="plain-list">{items.map(item => {
        const key = name + item.id
        return <li key={item.id} className="purchase-row">
          <div className="line"><button className="text-button item-link" onClick={() => openItem(item)}>{item.name}</button>
            <button className="icon" aria-label={(item.pinned ? 'Unpin ' : 'Pin ') + item.name} aria-pressed={item.pinned} onClick={() => void run(() => db.patchItem(item.id, { pinned: !item.pinned }))}><Pin size={18} /></button></div>
          <small className="muted">{data.categories.find(c => c.id === item.categoryId)?.name} · {item.estimatedCost === null ? 'Price unknown' : money(item.estimatedCost) + ' per unit'}</small>
          {recording === key ? <PurchaseForm item={item} close={() => setRecording('')} /> :
            <div className="actions compact">
              {item.status === 'Unreviewed' && <button className="secondary" onClick={() => void run(() => db.patchItem(item.id, { status: 'Needed' }))}>Mark needed</button>}
              <button className="secondary" onClick={() => setRecording(key)}>Mark purchased</button>
              <button className="secondary" onClick={() => openItem(item)}>Edit estimate</button>
              <button className="secondary" onClick={() => void run(() => db.patchItem(item.id, { status: 'Not Applicable' }))}>Not applicable</button>
            </div>}
        </li>
      })}</ul>
    </section>)}
  </>
}
function PurchaseForm({ item, close }: { item: Item; close: () => void }) {
  const { run } = useInventory()
  const [busy, setBusy] = useState(false)
  return <form className="purchase-form" onSubmit={async e => {
    e.preventDefault()
    if (busy) return
    const fields = new FormData(e.currentTarget)
    const quantity = Number(fields.get('quantity'))
    const price = fields.get('price')
    setBusy(true)
    const ok = await run(() => db.patchItem(item.id, {
      status: 'Owned', purchaseDate: String(fields.get('date')), quantity, purchasePrice: price === '' ? null : Number(price),
    }), 'Purchase recorded.')
    setBusy(false)
    if (ok) close()
  }}>
    <div className="form-grid">
      <Field label="Total quantity owned"><input name="quantity" type="number" required min="1" max="1000000000" step="1" defaultValue={(item.quantity ?? 0) + Math.max(1, unitsNeeded(item))} /></Field>
      <Field label="Actual unit price (USD)"><input name="price" type="number" min="0" max="1000000000" step="0.01" defaultValue={item.purchasePrice ?? ''} /></Field>
      <Field label="Purchase date"><input name="date" type="date" required max={localDate()} defaultValue={localDate()} /></Field>
    </div><div className="actions"><button className="primary" disabled={busy}>Save purchase</button><button type="button" className="secondary" onClick={close}>Cancel</button></div>
  </form>
}
