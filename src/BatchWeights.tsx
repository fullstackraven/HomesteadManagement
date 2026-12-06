import { useState } from 'react'
import { useInventory } from './context'
import { localDate, type Item } from './model'
import { db } from './storage'
import { Field } from './ui'
import { allowDiscard, useFormDraft } from './unsaved'

export function BatchWeights({ members, done, cancel }: { members: Item[]; done: () => void; cancel: () => void }) {
  const { run } = useInventory()
  const [operation] = useState(() => crypto.randomUUID())
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(undefined, busy)
  return <form className="overview-card animal-editor" ref={draft.form} onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    try {
      if (await run(() => db.recordBatchWeights(operation, members, String(fields.get('date')), fields.get('unit') === 'kg' ? 'kg' : 'lb',
        members.map(member => Number(fields.get(member.id)))), 'Weights recorded.')) { draft.commit(); done() }
    } finally { setBusy(false) }
  }}>
    <h3>Record member weights</h3>
    <div className="form-grid">
      <Field label="Record date"><input name="date" type="date" required max={localDate()} defaultValue={localDate()} /></Field>
      <Field label="Weight unit"><select name="unit"><option>lb</option><option>kg</option></select></Field>
    </div>
    <div className="form-grid">{members.map(member => <Field key={member.id} label={member.name}>
      <input name={member.id} type="number" inputMode="decimal" min=".001" max="1000000000" step="any" required />
    </Field>)}</div>
    <div className="actions"><button className="primary" disabled={busy}>Save weights</button>
      <button type="button" className="secondary" onClick={() => { if (allowDiscard()) cancel() }}>Cancel</button></div>
  </form>
}
