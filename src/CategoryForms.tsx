import { allowDiscard, useFormDraft } from './unsaved'
import { useState } from 'react'
import { useInventory } from './context'
import { type Category } from './model'
import { db } from './storage'
import { Field } from './ui'

export function CategoryNameForm({ category, label, submit, expand = false, onSave, cancel }: {
  category?: Category; label: string; submit: string; expand?: boolean; onSave: (category: Category) => void; cancel?: () => void
}) {
  const { run } = useInventory()
  const [expectedName] = useState(category?.name)
  const [name, setName] = useState(category?.name ?? '')
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(undefined, busy)
  return <form ref={draft.form} className="actions compact" onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      let saved: Category | undefined
      if (await run(async () => { saved = await db.saveCategory(name, category?.id, expand, expectedName) }, category ? 'List renamed.' : 'List created.') && saved) {
        draft.commit(); onSave(saved)
      }
    } finally { setBusy(false) }
  }}>
    <Field label={label}><input required value={name} onChange={event => setName(event.target.value)} /></Field>
    <button className={category ? 'secondary' : 'primary'} disabled={busy}>{submit}</button>
    {cancel && <button className="secondary" type="button" onClick={() => { if (allowDiscard()) cancel() }}>Cancel</button>}
  </form>
}

export function CategoryRemoval({ category, cancel }: { category: Category; cancel: () => void }) {
  const { data, run } = useInventory()
  const destinations = data.categories.filter(c => c.id !== category.id && !c.archived)
  const [target, setTarget] = useState(destinations[0]?.id ?? '')
  return <form className="inset" onSubmit={async event => {
    event.preventDefault()
    if (await run(() => db.removeCategory(category.id, target, { equipmentOnly: true }), 'Equipment moved and list removed.')) cancel()
  }}>
    <Field label="Move all equipment to"><select value={target} onChange={e => setTarget(e.target.value)} required>
      {destinations.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select></Field>
    <div className="actions"><button className="danger" disabled={!destinations.some(c => c.id === target)}>Reassign and remove</button><button type="button" className="secondary" onClick={cancel}>Cancel</button></div>
  </form>
}
