import { allowDiscard, useFormDraft } from './unsaved'
import { livestockDefaults } from './livestock'
import { ItemTypeField } from './ItemTypeField'
import { useState } from 'react'
import { useInventory } from './context'
import { newItem, priorities, statuses, supplyUnits, type Item, type ItemType } from './model'
import { db } from './storage'
import { Field } from './ui'

export function QuickAdd({ categoryId, onAdd, cancel }: {
  categoryId: string; onAdd: (item: Item) => void; cancel: () => void
}) {
  const { run, data } = useInventory()
  const [type, setType] = useState<ItemType>(data.categories.find(value => value.id === categoryId)?.name.toLowerCase() === 'livestock' ? 'Livestock' : 'Equipment & assets')
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(type, busy)
  return <form ref={draft.form} className="inset" onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const quantity = fields.get('quantity')
    const item: Item = {
      ...newItem(categoryId), type, livestock: type === 'Livestock' ? {
        ...livestockDefaults, species: String(fields.get('species') ?? '').trim(), tracking: fields.get('tracking') === 'Group' ? 'Group' : 'Individual',
      } : null, unit: String(fields.get('unit') ?? 'Units'),
      name: String(fields.get('name')).trim(),
      priority: fields.get('priority') as Item['priority'],
      status: type === 'Livestock' ? Number(quantity) > 0 ? 'Owned' : 'Unreviewed' : fields.get('status') as Item['status'],
      quantity: quantity ? Number(quantity) : type === 'Livestock' ? 0 : null,
    }
    setBusy(true)
    try { if (await run(() => db.createItem(item), 'Equipment added.')) { draft.commit(); onAdd(item) } }
    finally { setBusy(false) }
  }}>
    <Field label={type === 'Equipment & assets' ? 'Equipment name' : 'Item name'}><input name="name" required /></Field>
    <ItemTypeField value={type} change={setType} />
    <div className="form-grid">
      {type === 'Livestock' && <><Field label="Species"><input name="species" required /></Field>
        <Field label="Tracking method"><select name="tracking"><option>Individual</option><option>Group</option></select></Field></>}
      <Field label="Priority"><select name="priority" defaultValue="Recommended">{priorities.map(priority => <option key={priority}>{priority}</option>)}</select></Field>
      {type !== 'Livestock' && <Field label="Ownership status"><select name="status">{statuses.map(status => <option key={status}>{status}</option>)}</select></Field>}
      {type === 'Consumables & supplies' && <Field label="Unit of measurement"><select name="unit">{supplyUnits.map(unit => <option key={unit}>{unit}</option>)}</select></Field>}
      <Field label="Quantity owned (optional)"><input name="quantity" type="number" min="0" max="1000000000" step="1" /></Field>
    </div>
    <div className="actions"><button className="primary" disabled={busy}>Add</button><button type="button" className="secondary" onClick={() => { if (allowDiscard()) cancel() }}>Cancel</button></div>
  </form>
}
