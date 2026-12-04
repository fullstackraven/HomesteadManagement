import { DisclosureSummary } from './DisclosureSummary'
import { useState } from 'react'
import { useInventory } from './context'
import { collectionBalances, currentQuantity, groupMember, individualCollection, stockReasons, trackingMode, trackingModes, unitsNeeded,
  type Item, type StockReason, type TrackingMode } from './model'
import { db } from './storage'
import { Field } from './ui'
import { allowDiscard, useFormDraft } from './unsaved'

export function InventoryTracking({ item, blocked, onEditing }: { item: Item; blocked: boolean; onEditing: (open: boolean) => void }) {
  const { data, openItem, openTransactions } = useInventory()
  const [editor, setEditor] = useState<'tracking' | 'stock'>()
  const collection = individualCollection(item)
  const quantity = currentQuantity(item, collectionBalances(data.items))
  const units = collection ? data.items.filter(unit => unit.collectionId === item.id) : []
  const parent = data.items.find(row => row.id === item.collectionId)
  const mode = trackingMode(item)
  const available = !item.archived && item.status !== 'Not Applicable'
  const open = (next: 'tracking' | 'stock') => {
    if (!allowDiscard()) return
    setEditor(next)
    onEditing(true)
  }
  const close = () => { setEditor(undefined); onEditing(false) }
  return <details className="panel" open={collection || undefined}>
    <DisclosureSummary>Inventory tracking · {mode}</DisclosureSummary>
    {mode !== 'Ownership' && <p>Current quantity <strong>{quantity ?? 'Unknown'}</strong>{quantity !== null && item.unit !== 'Units' && ' ' + item.unit}</p>}
    {item.desired !== null && <p>Desired quantity {item.desired} · Shortfall {mode === 'Quantity' && quantity === null ? 'unknown' : unitsNeeded(item, quantity)}</p>}
    {parent && <button type="button" className="text-button" onClick={() => openItem(parent)}>View {parent.name} collection</button>}
    {collection && <details>
      <DisclosureSummary>Individual records · {units.length}</DisclosureSummary>
      <ul className="plain-list">{units.map(unit => <li key={unit.id}>
        <button className="text-button" onClick={() => openItem(unit)}>{unit.name}</button>
        <small className="muted"> · {unit.archived ? 'Archived' : unit.status}</small>
      </li>)}</ul>
    </details>}
    {!editor && available && <div className="actions">
      {!collection && !groupMember(item) && <button className="secondary" disabled={blocked} onClick={() => open('tracking')}>Change tracking mode</button>}
      {!collection && !groupMember(item) && mode === 'Quantity' && <button className="secondary" disabled={blocked} onClick={() => open('stock')}>Adjust quantity</button>}
      {!groupMember(item) && item.desired !== null && (mode !== 'Quantity' || quantity !== null) && unitsNeeded(item, quantity) > 0 && <button className="secondary"
        onClick={() => openTransactions({ mode: 'plan', itemId: item.id })}>Plan purchase for shortfall</button>}
    </div>}
    {editor && <TrackingEditor item={item} editor={editor} close={close} />}
    {!!item.stockAdjustments?.length && <details>
      <DisclosureSummary>Quantity adjustments</DisclosureSummary>
      <ul className="plain-list">{[...item.stockAdjustments].reverse().map(row => <li key={row.id}>
        {row.reason} · {row.before ?? 'Unknown'} → {row.after} · {new Date(row.at).toLocaleDateString()}
      </li>)}</ul>
    </details>}
  </details>
}

export function TrackingEditor({ item: initial, editor, close, initialOperation = 'count' }: {
  item: Item
  editor: 'stock' | 'tracking'
  close: () => void
  initialOperation?: 'count' | 'increase' | 'decrease'
}) {
  const { run } = useInventory()
  const [item] = useState(initial)
  const [mode, setMode] = useState<TrackingMode>(trackingMode(item))
  const [operation, setOperation] = useState(initialOperation)
  const [raw, setRaw] = useState(initialOperation === 'count' ? item.quantity?.toString() ?? '' : '1')
  const [reason, setReason] = useState<StockReason>('Count correction')
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(undefined, busy)
  const input = raw === '' ? null : Number(raw)
  const quantity = input === null || editor === 'tracking' || operation === 'count' ? input :
    (item.quantity ?? 0) + (operation === 'increase' ? input : -input)
  return <form ref={draft.form} onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      const success = await run(() => editor === 'stock' ? db.adjustQuantity(item, quantity ?? Number.NaN, reason) :
        db.changeTracking(item, mode, quantity), editor === 'stock' ? 'Quantity adjusted.' : 'Tracking mode saved.')
      if (success) { draft.commit(); close() }
    } finally { setBusy(false) }
  }}>
    {editor === 'tracking' ? <Field label="Tracking mode"><select value={mode} onChange={event => setMode(event.target.value as TrackingMode)}>
      {trackingModes.map(value => <option key={value} disabled={value === 'Ownership' && item.quantity !== null}>{value}</option>)}
    </select></Field> :
      <Field label="Adjustment reason"><select value={reason} onChange={event => setReason(event.target.value as StockReason)}>
        {stockReasons.map(value => <option key={value}>{value}</option>)}
      </select></Field>}
    {editor === 'stock' && item.quantity !== null && <Field label="Quantity operation"><select value={operation} onChange={event => {
      const next = event.target.value as typeof operation
      setOperation(next)
      setRaw(next === 'count' ? String(item.quantity) : '')
    }}>
      <option value="count">Set counted quantity</option><option value="increase">Increase quantity</option><option value="decrease">Decrease quantity</option>
    </select></Field>}
    {(editor === 'stock' || mode !== 'Ownership') && <Field label={editor === 'stock' ? operation === 'count' ? 'New counted quantity' : 'Quantity change' : 'Current counted quantity'}>
      <input type="number" min={mode === 'Individual' ? 1 : 0} max={mode === 'Individual' ? 100 : 1000000000} step={1}
        value={raw} onChange={event => setRaw(event.target.value)} required={editor === 'stock' || mode === 'Individual'}
        readOnly={editor === 'tracking' && item.quantity !== null} />
    </Field>}
    {editor === 'tracking' && mode === 'Individual' && <p className="muted">
      {quantity ?? 'Enter how many'} individual records will be created. Existing transactions and service history stay with this entry.
    </p>}
    {editor === 'stock' && quantity !== null && <p className="muted">{item.quantity ?? 'Unknown'} → {quantity} {item.unit.toLowerCase()}</p>}
    <div className="actions">
      <button className="primary" disabled={busy}>{editor === 'stock' ? 'Save quantity' : 'Confirm tracking change'}</button>
      <button type="button" className="secondary" onClick={() => { if (allowDiscard()) close() }}>Cancel</button>
    </div>
  </form>
}
