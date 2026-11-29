import { useState } from 'react'
import { useInventory } from './context'
import { newItem, priorities, statuses, type Item } from './model'
import { db } from './storage'
import { Field } from './ui'

export function QuickAdd({ categoryId, planned = false, onAdd, cancel }: {
  categoryId?: string; planned?: boolean; onAdd: (item: Item) => void; cancel: () => void
}) {
  const { data, run } = useInventory()
  const [busy, setBusy] = useState(false)
  return <form className="inset" onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const quantity = fields.get('quantity')
    const item: Item = {
      ...newItem(categoryId ?? String(fields.get('category'))),
      name: String(fields.get('name')).trim(),
      priority: fields.get('priority') as Item['priority'],
      status: planned ? 'Unreviewed' : fields.get('status') as Item['status'],
      quantity: planned || !quantity ? null : Number(quantity),
      desired: planned && quantity ? Number(quantity) : null,
      plannedPurchase: planned,
    }
    setBusy(true)
    try { if (await run(() => db.saveItem(item), 'Equipment added.')) onAdd(item) }
    finally { setBusy(false) }
  }}>
    <Field label="Equipment name"><input name="name" required /></Field>
    {!categoryId && <Field label="Inventory list"><select name="category" required defaultValue="">
      <option value="" disabled>Choose a list</option>
      {data.categories.filter(category => !category.archived).map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
    </select></Field>}
    <div className="form-grid">
      <Field label="Priority"><select name="priority" defaultValue="Recommended">{priorities.map(priority => <option key={priority}>{priority}</option>)}</select></Field>
      {!planned && <Field label="Ownership status"><select name="status">{statuses.map(status => <option key={status}>{status}</option>)}</select></Field>}
      <Field label={planned ? 'Desired quantity (optional)' : 'Quantity owned (optional)'}><input name="quantity" type="number" min={planned ? 1 : 0} max="1000000000" step="1" /></Field>
    </div>
    <div className="actions"><button className="primary" disabled={busy}>{planned ? 'Create and add to Purchases' : 'Add'}</button><button type="button" className="secondary" onClick={cancel}>Cancel</button></div>
  </form>
}
