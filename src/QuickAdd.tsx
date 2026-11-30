import { useState } from 'react'
import { useInventory } from './context'
import { newItem, priorities, statuses, type Item } from './model'
import { db } from './storage'
import { Field } from './ui'

export function QuickAdd({ categoryId, onAdd, cancel }: {
  categoryId: string; onAdd: (item: Item) => void; cancel: () => void
}) {
  const { run } = useInventory()
  const [busy, setBusy] = useState(false)
  return <form className="inset" onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const quantity = fields.get('quantity')
    const item: Item = {
      ...newItem(categoryId),
      name: String(fields.get('name')).trim(),
      priority: fields.get('priority') as Item['priority'],
      status: fields.get('status') as Item['status'],
      quantity: quantity ? Number(quantity) : null,
    }
    setBusy(true)
    try { if (await run(() => db.saveItem(item), 'Equipment added.')) onAdd(item) }
    finally { setBusy(false) }
  }}>
    <Field label="Equipment name"><input name="name" required /></Field>
    <div className="form-grid">
      <Field label="Priority"><select name="priority" defaultValue="Recommended">{priorities.map(priority => <option key={priority}>{priority}</option>)}</select></Field>
      <Field label="Ownership status"><select name="status">{statuses.map(status => <option key={status}>{status}</option>)}</select></Field>
      <Field label="Quantity owned (optional)"><input name="quantity" type="number" min="0" max="1000000000" step="1" /></Field>
    </div>
    <div className="actions"><button className="primary" disabled={busy}>Add</button><button type="button" className="secondary" onClick={cancel}>Cancel</button></div>
  </form>
}
