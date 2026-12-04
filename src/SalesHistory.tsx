import { parseCents } from './batchLifecycle'
import { allowDiscard, useFormDraft } from './unsaved'
import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { useInventory } from './context'
import { dateLabel } from './calendar'
import { itemTypes, localDate, type ItemType } from './model'
import { extendedCents, moneyCents, spending, MAX_PURCHASE_VALUE } from './purchaseLedger'
import { saleCents, type Sale } from './sales'
import { db } from './storage'
import { Empty } from './ui'

export function SaleForm({ itemId, record, close }: { itemId?: string; record?: Sale; close: (saved?: Sale) => void }) {
  const { data, run } = useInventory()
  const [id] = useState(() => record?.id ?? crypto.randomUUID())
  const [selected, select] = useState(record?.itemId ?? itemId ?? '')
  const [query, search] = useState('')
  const item = data.items.find(value => value.id === selected)
  const [standalone, setStandalone] = useState(!!record && !record.itemId)
  const [itemType, setItemType] = useState<ItemType>((record?.itemType as ItemType | undefined) ?? itemTypes[0])
  const [name, setName] = useState(record?.itemName ?? '')
  const [date, setDate] = useState(record?.date ?? localDate())
  const [quantity, setQuantity] = useState(String(record?.quantity ?? 1))
  const [price, setPrice] = useState(record?.price == null ? '' : String(record.price))
  const [buyer, setBuyer] = useState(record?.buyer ?? '')
  const [notes, setNotes] = useState(record?.notes ?? '')
  const [adjusted, adjust] = useState(record?.adjusted ?? (!!item && !item.archived && item.status === 'Owned' && (item.quantity ?? 0) > 0))
  const [busy, setBusy] = useState(false)
  const editableStock = !!item && !item.archived && item.status !== 'Not Applicable' && item.quantity !== null
  const available = item?.quantity == null ? null : item.quantity + (record?.adjusted ? record.quantity : 0)
  const draft = useFormDraft(selected, busy)
  return <form ref={draft.form} className="panel" onSubmit={async event => {
    event.preventDefault()
    setBusy(true)
    let saved: Sale | undefined
    const ok = await run(async () => {
      saved = await db.saveSale(id, { itemId: selected || null, itemName: name, itemType: item?.type ?? itemType,
        date, quantity: Number(quantity), price: price === '' ? null : Number(price), buyer: buyer.trim(), notes, adjusted }, record?.modified)
    }, 'Sale saved.')
    if (ok) { draft.commit(); close(saved) }
    else setBusy(false)
  }}>
    <h2>{record ? 'Edit sale' : 'Record a sale'}</h2>
    {!record && !itemId && <div className="actions">
      <button type="button" className="secondary" aria-pressed={!standalone} onClick={() => setStandalone(false)}>Choose inventory</button>
      <button type="button" className="secondary" aria-pressed={standalone} onClick={() => { setStandalone(true); select(''); adjust(false) }}>Standalone sale</button>
    </div>}
    {standalone ? <><label className="field">Item name<input value={name} required onChange={e => setName(e.target.value)} /></label>
      <label className="field">Item type<select value={itemType} disabled={!!record} onChange={e => setItemType(e.target.value as ItemType)}>
        {itemTypes.map(type => <option key={type}>{type}</option>)}</select></label></> :
      item ? <div className="line"><strong>{item.name}</strong>{!record && !itemId &&
        <button type="button" className="text-button" onClick={() => { select(''); adjust(false) }}>Change item</button>}</div> :
      !record && <><label className="field">Search inventory<input value={query} onChange={e => search(e.target.value)} /></label>
        {query.trim() && <ul className="plain-list">{data.items.filter(value => value.name.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8).map(value =>
          <li key={value.id}><button type="button" className="text-button" onClick={() => {
            select(value.id); adjust(!value.archived && value.status === 'Owned' && (value.quantity ?? 0) > 0)
          }}>{value.name}</button></li>)}</ul>}</>}
    <label className="field">Sale date<input required type="date" value={date} max={localDate()} onChange={e => setDate(e.target.value)} /></label>
    <div className="form-grid">
      <label className="field">Quantity sold<input required type="number" min="1" max={MAX_PURCHASE_VALUE} value={quantity} onChange={e => setQuantity(e.target.value)} /></label>
      <label className="field">Sale price per unit (USD)<input type="number" min="0" max={MAX_PURCHASE_VALUE} step="0.01" value={price} onChange={e => setPrice(e.target.value)} /></label>
    </div>
    <p className="line"><span>Total sale proceeds</span><strong>{moneyCents(extendedCents(price === '' ? null : Number(price), quantity === '' ? null : Number(quantity)))}</strong></p>
    <label className="field">Buyer (optional)<input value={buyer} onChange={e => setBuyer(e.target.value)} /></label>
    <label className="field">Notes (optional)<textarea value={notes} onChange={e => setNotes(e.target.value)} /></label>
    {item && <><label className="switch"><input type="checkbox" disabled={!editableStock} checked={adjusted} onChange={e => adjust(e.target.checked)} /> Reduce owned inventory quantity</label>
      <small className="muted">{editableStock ? available + ' available for this sale' : 'Enter a known quantity on the active inventory record before adjusting stock.'}</small></>}
    <div className="actions"><button className="primary" disabled={busy || (!selected && !standalone)}>Save sale</button>
      <button type="button" className="secondary" onClick={() => { if (allowDiscard()) close() }}>Cancel</button></div>
  </form>
}

export function SalesList({ records, select }: { records: Sale[]; select: (record: Sale) => void }) {
  const groups = new Map<string, Sale[]>()
  for (const record of [...records].sort((a, b) => b.date.localeCompare(a.date) || b.created.localeCompare(a.created))) {
    const month = record.date.slice(0, 7)
    const group = groups.get(month) ?? []
    group.push(record)
    groups.set(month, group)
  }
  if (!groups.size) return <Empty>No sales recorded for this period.</Empty>
  return <>{[...groups].map(([month, group]) => <section key={month} className="subsection purchase-group">
    <header className="line purchase-group-head"><h2>{dateLabel(month + '-01', { month: 'long', year: 'numeric' })}</h2>
      <strong>{moneyCents(spending(group, saleCents).total)}</strong></header>
    <ul className="plain-list">{group.map(record => <li key={record.id} id={'sale-' + record.id}>
      <button className="history-row" onClick={() => select(record)}><span><strong>{record.itemName}</strong>
        <small>{dateLabel(record.date, { month: 'short', day: 'numeric' })} · {record.quantity} sold</small></span>
        <strong className="sale-proceeds">{saleCents(record) === null ? 'Unknown' : '+' + moneyCents(saleCents(record))}</strong><ChevronRight size={16} />
      </button>
    </li>)}</ul>
  </section>)}</>
}

export function SaleDetails({ record, close }: { record: Sale; close: (saved?: Sale) => void }) {
  const { data, openItem, run } = useInventory()
  const item = data.items.find(value => value.id === record.itemId)
  const [editing, edit] = useState(false)
  const [removing, remove] = useState(false)
  const [reverse, setReverse] = useState(false)
  if (record.batch && editing) return <BatchSaleCorrection record={record} close={() => edit(false)} />
  if (record.batch) return <section className="panel">
    <h2>{record.itemName}</h2><p>{record.quantity} animals · {record.batch.voided ? 'Reversed' : moneyCents(saleCents(record))}</p>
    <ul className="plain-list">{record.batch.members.map(member => <li key={member.itemId}>
      <button className="text-button" onClick={() => { const animal = data.items.find(value => value.id === member.itemId); if (animal) openItem(animal) }}>{member.name}</button>
      <span className="muted"> · {member.cents === undefined ? 'Individual price unknown' : moneyCents(BigInt(member.cents))}</span>
    </li>)}</ul>
    {!record.batch.voided && <button className="secondary" onClick={() => edit(true)}>Correct batch sale details</button>}
    {!record.batch.voided && <button className="danger" onClick={() => {
      if (confirm('Reverse this sale and restore its animals?')) void run(() => db.reverseBatchSale(record), 'Batch reversed.').then(ok => { if (ok) close() })
    }}>Reverse batch sale</button>}
    <button className="secondary" onClick={() => close()}>Close</button>
  </section>
  if (editing) return <SaleForm record={record} close={saved => saved ? close(saved) : edit(false)} />
  return <section className="panel">
    <h2>{record.itemName}</h2>
    <p>{dateLabel(record.date)}{record.categoryName && ' · ' + record.categoryName}</p>
    <p>{record.quantity} sold · {moneyCents(record.price === null ? null : extendedCents(record.price, 1))} per unit</p>
    <p>Total sale proceeds <strong>{moneyCents(saleCents(record))}</strong></p>
    {record.buyer && <p>Buyer {record.buyer}</p>}
    {record.notes && <p>{record.notes}</p>}
    {record.adjusted && <p className="muted">This sale reduced inventory when recorded.</p>}
    {removing ? <>
      {item && record.adjusted && <label className="switch"><input type="checkbox" checked={reverse} onChange={e => setReverse(e.target.checked)} /> Return {record.quantity} to current inventory</label>}
      <div className="actions"><button className="danger" onClick={async () => {
        if (await run(() => db.removeSale(record, reverse), 'Sale deleted.')) close()
      }}>Confirm delete sale</button><button className="secondary" onClick={() => remove(false)}>Cancel deletion</button></div>
    </> : <div className="actions">
      <button className="secondary" onClick={() => edit(true)}>Edit sale</button>
      {item && <button className="secondary" onClick={() => openItem(item)}>Open inventory item</button>}
      {item && !item.archived && item.quantity === 0 && <button className="secondary" onClick={() => void run(() => db.changeItem(item, 'toggle-archived'), 'Item archived.')}>Archive sold-out item</button>}
      <button className="secondary" onClick={() => remove(true)}>Delete sale</button>
      <button className="secondary" onClick={() => close()}>Close</button>
    </div>}
  </section>
}

function BatchSaleCorrection({ record, close }: { record: Sale; close: () => void }) {
  const { run } = useInventory()
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(undefined, busy)
  return <form className="panel" ref={draft.form} onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    try {
      if (await run(() => db.correctBatchSale(record, { date: String(fields.get('date')),
        totalCents: parseCents(String(fields.get('total'))), buyer: String(fields.get('buyer')), notes: String(fields.get('notes')) }), 'Sale corrected.')) {
        draft.commit(); close()
      }
    } finally { setBusy(false) }
  }}>
    <h2>Correct batch sale</h2>
    <p>The recorded animals stay associated. Price allocations will return to unknown.</p>
    <label className="field">Sale date<input name="date" type="date" required max={localDate()} defaultValue={record.date} /></label>
    <label className="field">Total sale amount (USD)<input name="total" inputMode="decimal" defaultValue={record.batch?.totalCents == null ? '' : (record.batch.totalCents / 100).toFixed(2)} /></label>
    <label className="field">Buyer<input name="buyer" defaultValue={record.buyer} /></label>
    <label className="field">Notes<textarea name="notes" defaultValue={record.notes} /></label>
    <button className="primary" disabled={busy}>Save sale correction</button>
    <button className="secondary" type="button" onClick={() => { if (allowDiscard()) close() }}>Cancel</button>
  </form>
}
