import { useState } from 'react'
import { Pin } from 'lucide-react'
import { useInventory } from './context'
import { applicable, knownTotal, localDate, money, priorities, shopping, sortItems, sorts, unitsNeeded, type Item, type Sort } from './model'
import { db } from './storage'
import { Empty, Field } from './ui'
import { QuickAdd } from './QuickAdd'

export function Purchases() {
  const { data, copy, exportCsv, openItem, run } = useInventory()
  const [sort, setSort] = useState<Sort>('Priority')
  const [recording, setRecording] = useState('')
  const [adding, setAdding] = useState(false)
  const [creating, setCreating] = useState(false)
  const [query, setQuery] = useState('')
  const purchases = sortItems(shopping(data.items), sort, data.categories).sort((a, b) => Number(b.pinned) - Number(a.pinned))
  const groups = priorities.map(priority => ({
    priority, items: purchases.filter(item => item.priority === priority),
  })).filter(group => group.items.length)
  const ordered = groups.flatMap(group => group.items)
  const total = knownTotal(ordered, item => item.estimatedCost, unitsNeeded)
  const results = query.trim() ? applicable(data.items).filter(item => !item.plannedPurchase &&
    item.name.toLowerCase().includes(query.trim().toLowerCase())) : []
  function closePicker() {
    setAdding(false)
    setCreating(false)
    setQuery('')
  }
  return <>
    <div className="title-line"><h1>Purchases</h1><button className="primary" aria-expanded={adding} onClick={() => adding ? closePicker() : setAdding(true)}>Add Purchase</button></div>
    {adding && <section className="panel"><h2>Add to Purchases</h2>
      {creating ? <QuickAdd planned onAdd={closePicker} cancel={() => setCreating(false)} /> : <>
        <Field label="Find existing equipment"><input type="search" value={query} onChange={event => setQuery(event.target.value)} /></Field>
        {query.trim() && (results.length ? <ul className="plain-list">{results.slice(0, 10).map(item => <li key={item.id} className="line">
          <span>{item.name}<small className="purchase-category muted">{data.categories.find(c => c.id === item.categoryId)?.name}</small></span>
          <button className="secondary" aria-label={'Add ' + item.name + ' to Purchases'} onClick={async () => {
            if (await run(() => db.patchItem(item.id, { plannedPurchase: true }), 'Purchase planned.')) closePicker()
          }}>Add</button>
        </li>)}</ul> : <Empty>No eligible equipment matches.</Empty>)}
        {results.length > 10 && <p className="muted">Showing 10 matches. Refine your search for more specific results.</p>}
        <div className="actions"><button className="secondary" onClick={() => setCreating(true)}>Create new equipment</button><button className="secondary" onClick={closePicker}>Cancel</button></div>
      </>}
    </section>}
    <div className="summary"><strong>{purchases.some(item => item.estimatedCost !== null && unitsNeeded(item) > 0) ? money(total.amount) : '—'}</strong>
      <span>Estimated outstanding purchase cost</span>
      <small>{total.unknown} {total.unknown === 1 ? 'item without a price' : 'items without prices'}</small></div>
    <Field label="Sort purchases"><select value={sort} onChange={e => setSort(e.target.value as Sort)}>{sorts.map(value => <option key={value}>{value}</option>)}</select></Field>
    <div className="actions"><button className="secondary" onClick={() => copy(ordered, 'purchases')}>Copy purchasing list</button><button className="secondary" onClick={() => exportCsv(ordered)}>Export purchases CSV</button></div>
    {!groups.length && <Empty>No purchases planned. Use Add Purchase to plan your first item.</Empty>}
    {groups.map(({ priority, items }) => <section className="subsection" id={priority === 'Essential' ? 'essential-purchases' : undefined} key={priority}>
      <h2>{priority} purchases <small className="count">{items.length}</small></h2>
      <ul className="plain-list">{items.map(item =>
        <li key={item.id} className="purchase-row">
          <div className="line"><button className="text-button item-link" onClick={() => openItem(item)}>{item.name}</button>
            <button className="icon" aria-label={(item.pinned ? 'Unpin ' : 'Pin ') + item.name} aria-pressed={item.pinned} onClick={() => void run(() => db.patchItem(item.id, { pinned: !item.pinned }))}><Pin size={18} /></button></div>
          <small className="muted">{data.categories.find(c => c.id === item.categoryId)?.name} · {item.estimatedCost === null ? 'Price unknown' : money(item.estimatedCost) + ' per unit'} · {unitsNeeded(item)} remaining</small>
          {recording === item.id ? <PurchaseForm item={item} close={() => setRecording('')} /> :
            <div className="actions compact">
              <button className="secondary" onClick={() => setRecording(item.id)}>Mark purchased</button>
              <button className="secondary" onClick={() => openItem(item)}>Edit estimate</button>
              <button className="secondary" onClick={() => void run(() => db.patchItem(item.id, { plannedPurchase: false }), 'Purchase removed.')}>Remove from Purchases</button>
              <button className="secondary" onClick={() => void run(() => db.patchItem(item.id, { status: 'Not Applicable', plannedPurchase: false }))}>Not applicable</button>
            </div>}
        </li>)}</ul>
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
    const ok = await run(() => db.recordPurchase(item.id, quantity, String(fields.get('date')), price === '' ? null : Number(price)), 'Purchase recorded.')
    setBusy(false)
    if (ok) close()
  }}>
    <div className="form-grid">
      <Field label="Total quantity owned"><input name="quantity" type="number" required min={(item.quantity ?? 0) + 1} max="1000000000" step="1" defaultValue={(item.quantity ?? 0) + Math.max(1, unitsNeeded(item))} /></Field>
      <Field label="Actual unit price (USD)"><input name="price" type="number" min="0" max="1000000000" step="0.01" defaultValue={item.purchasePrice ?? ''} /></Field>
      <Field label="Purchase date"><input name="date" type="date" required max={localDate()} defaultValue={localDate()} /></Field>
    </div><div className="actions"><button className="primary" disabled={busy}>Save purchase</button><button type="button" className="secondary" onClick={close}>Cancel</button></div>
  </form>
}
