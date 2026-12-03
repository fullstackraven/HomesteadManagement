import { allowDiscard, useFormDraft } from './unsaved'
import { useState } from 'react'
import { useInventory } from './context'
import { collectionBalances, currentQuantity, individualCollection, localDate, newItem, priorities, unitsNeeded, type Item, type Priority, type PurchaseTransaction } from './model'
import { db } from './storage'
import { extendedCents, MAX_PURCHASE_VALUE, moneyCents } from './purchaseLedger'
import { Empty, Field } from './ui'

const optionalNumber = (value: FormDataEntryValue | null) => value === null || value === '' ? null : Number(value)

function PurchaseEquipment({ item, pick, create, setCreate, historical }: {
  item?: Item; pick: (item?: Item) => void; create: boolean; setCreate: (create: boolean) => void; historical: boolean
}) {
  const { data } = useInventory()
  const [query, setQuery] = useState('')
  const term = query.trim().toLowerCase()
  const choices = term ? data.items.filter(item =>
    (historical || (!item.archived && item.status !== 'Not Applicable')) && item.name.toLowerCase().includes(term)).slice(0, 10) : []
  if (item) return <div className="line purchase-selection"><strong>{item.name}</strong><button type="button" className="secondary" onClick={() => pick()}>Change equipment</button></div>
  if (create) return <>
    <Field label="Equipment name"><input name="equipmentName" required /></Field>
    <Field label="Inventory list"><select name="category" defaultValue="" required>
      <option value="" disabled>Choose a list</option>
      {data.categories.filter(category => !category.archived).map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
    </select></Field>
    <button type="button" className="text-button" onClick={() => setCreate(false)}>Find existing equipment</button>
  </>
  return <>
    <Field label="Find existing equipment"><input type="search" value={query} onChange={event => setQuery(event.target.value)} /></Field>
    {term && (choices.length ? <ul className="plain-list equipment-results">{choices.map(choice => <li key={choice.id}>
      <button type="button" className="text-button" onClick={() => pick(choice)}>{choice.name}{choice.archived ? ' (archived)' : ''}</button>
    </li>)}</ul> : <Empty>No matching equipment.</Empty>)}
    <button type="button" className="text-button" onClick={() => setCreate(true)}>Create new equipment</button>
  </>
}

export function PurchasePlanForm({ item: initial, fixed = false, close }: {
  item?: Item; fixed?: boolean; close: (saved?: boolean) => void
}) {
  const { data, run } = useInventory()
  const [item, pick] = useState(initial)
  const balanceOf = (selected?: Item) => selected ? currentQuantity(selected, collectionBalances(data.items)) : null
  const [balance, setBalance] = useState(() => balanceOf(initial))
  const pickItem = (selected?: Item) => { pick(selected); setBalance(balanceOf(selected)) }
  const [create, setCreate] = useState(false)
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(item?.id, busy)
  return <form ref={draft.form} className="inset purchase-form" onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const selected = item ?? { ...newItem(String(fields.get('category'))), name: String(fields.get('equipmentName') ?? '') }
    setBusy(true)
    try {
      if (await run(() => db.planPurchase({ item: selected, create }, Number(fields.get('remaining')),
        optionalNumber(fields.get('estimate')), fields.get('priority') as Priority, item ? balance : undefined), 'Purchase plan saved.')) { draft.commit(); close(true) }
    } finally { setBusy(false) }
  }}>
    <h2>{fixed ? 'Edit estimate' : 'Plan a purchase'}</h2>
    {fixed ? <p>{item?.name}</p> : <PurchaseEquipment item={item} pick={pickItem} create={create} setCreate={setCreate} historical={false} />}
    <div className="form-grid" key={item?.id ?? 'none'}>
      <Field label="Quantity to purchase"><input name="remaining" type="number" min="1" max={MAX_PURCHASE_VALUE} required
        defaultValue={item?.desired != null ? Math.max(1, unitsNeeded(item, balance)) : 1} /></Field>
      <Field label="Estimated purchase unit cost (USD)"><input name="estimate" type="number" min="0" max={MAX_PURCHASE_VALUE} step="0.01" defaultValue={item?.estimatedCost ?? ''} /></Field>
      <Field label="Priority"><select name="priority" defaultValue={item?.priority ?? 'Recommended'}>{priorities.map(priority => <option key={priority}>{priority}</option>)}</select></Field>
    </div>
    <div className="actions"><button className="primary" disabled={busy || (!item && !create)}>Save plan</button>
      <button type="button" className="secondary" onClick={() => { if (allowDiscard()) close() }}>Cancel</button></div>
  </form>
}

export function StockReconciliation({ item, enabled, setEnabled }: { item?: Item; enabled: boolean; setEnabled: (value: boolean) => void }) {
  if (!item || individualCollection(item) || item.trackingMode === 'Ownership') return null
  return <>
    <label className="switch"><input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} /> Reconcile current inventory quantity</label>
    {enabled && <Field label="Current total quantity owned"><input name="stock" type="number" required min="0" max={MAX_PURCHASE_VALUE} defaultValue={item.quantity ?? ''} /></Field>}
  </>
}

export function PurchaseRecordForm({ item: initial, transaction: currentTransaction, fixed = false, close }: {
  item?: Item; transaction?: PurchaseTransaction; fixed?: boolean; close: (saved?: PurchaseTransaction) => void
}) {
  const { run } = useInventory()
  const [transaction] = useState(currentTransaction)
  const [item, pick] = useState(initial)
  const [create, setCreate] = useState(false)
  const [add, setAdd] = useState(() => initial?.status !== 'Owned' && !initial?.quantity)
  const [reconcile, setReconcile] = useState(false)
  const [quantity, setQuantity] = useState(String(transaction ? transaction.quantity ?? '' : 1))
  const [price, setPrice] = useState(String(transaction?.price ?? ''))
  const [busy, setBusy] = useState(false)
  const inactive = item?.archived || item?.status === 'Not Applicable'
  const spendingOnly = !!item && (individualCollection(item) || item.trackingMode === 'Ownership')
  const added = create || (!!item && !inactive && !spendingOnly && add)
  const pickItem = (next?: Item) => { pick(next); setAdd(next?.status !== 'Owned' && !next?.quantity) }
  const draft = useFormDraft(item?.id, busy)
  return <form ref={draft.form} className="inset purchase-form" onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const selected = item ?? { ...newItem(String(fields.get('category'))), name: String(fields.get('equipmentName') ?? '') }
    const values = { date: String(fields.get('date')), quantity: optionalNumber(quantity), price: optionalNumber(price),
      retailer: String(fields.get('retailer')).trim(), notes: String(fields.get('notes')).trim() }
    setBusy(true)
    try {
      let saved: PurchaseTransaction | undefined
      if (await run(async () => {
        saved = transaction ? await db.editPurchase(transaction.id, values, reconcile ? Number(fields.get('stock')) : undefined, transaction, item) :
          await db.recordPurchase({ item: selected, create }, values, added, optionalNumber(fields.get('priorStock')) ?? undefined)
      }, transaction ? 'Purchase updated.' : 'Purchase recorded.') && saved) { draft.commit(); close(saved) }
    } finally { setBusy(false) }
  }}>
    <h2>{transaction ? 'Edit purchase' : 'Record a purchase'}</h2>
    {transaction || fixed ? <p>{transaction?.equipmentName ?? item?.name}</p> :
      <PurchaseEquipment item={item} pick={pickItem} create={create} setCreate={setCreate} historical />}
    <Field label="Purchase date"><input name="date" type="date" max={localDate()} required defaultValue={transaction?.date ?? localDate()} /></Field>
    <div className="form-grid">
      <Field label="Quantity purchased"><input type="number" required={!transaction} min="1" max={MAX_PURCHASE_VALUE} value={quantity} onChange={event => setQuantity(event.target.value)} /></Field>
      <Field label="Actual unit price (USD)"><input type="number" min="0" max={MAX_PURCHASE_VALUE} step="0.01" value={price} onChange={event => setPrice(event.target.value)} /></Field>
    </div>
    <p>Transaction total <strong>{moneyCents(extendedCents(optionalNumber(price), optionalNumber(quantity)))}</strong></p>
    {!transaction && item && !inactive && !spendingOnly && <Field label="Inventory effect"><select value={add ? 'add' : 'keep'} onChange={event => setAdd(event.target.value === 'add')}>
      <option value="keep">Record spending only</option><option value="add">Add purchased units to inventory</option>
    </select></Field>}
    {!transaction && added && item?.status === 'Owned' && item.quantity === null &&
      <Field label="Quantity owned before this purchase"><input name="priorStock" type="number" min="0" max={MAX_PURCHASE_VALUE} required /></Field>}
    {!transaction && inactive && <p className="muted">Spending only for archived or Not Applicable equipment.</p>}
    {!transaction && !inactive && spendingOnly && <p className="muted">Spending only. Adjust quantity on a counted entry or an individual unit.</p>}
    {transaction && <StockReconciliation item={item} enabled={reconcile} setEnabled={setReconcile} />}
    <Field label="Retailer (optional)"><input name="retailer" defaultValue={transaction?.retailer} /></Field>
    <Field label="Purchase notes (optional)"><textarea name="notes" rows={2} defaultValue={transaction?.notes} /></Field>
    <div className="actions"><button className="primary" disabled={busy || (!transaction && !item && !create)}>Save purchase</button>
      <button type="button" className="secondary" onClick={() => { if (allowDiscard()) close() }}>Cancel</button></div>
  </form>
}
