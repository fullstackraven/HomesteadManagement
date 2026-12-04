import { useState } from 'react'
import { useInventory } from './context'
import { localDate, type Item, type Service } from './model'
import { db } from './storage'
import { allowDiscard, useFormDraft } from './unsaved'
import { Field } from './ui'

export function ServiceCorrection({ item, record, close }: { item: Item; record: Service; close: () => void }) {
  const { run } = useInventory()
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(undefined, busy)
  const cancel = () => { if (allowDiscard()) close() }
  return <><button className="text-button" onClick={cancel}>Back to equipment</button><h1>Correct service record</h1>
    <form className="panel" ref={draft.form} onSubmit={async event => {
      event.preventDefault()
      if (busy) return
      const fields = new FormData(event.currentTarget)
      const number = (name: string) => fields.get(name) === '' ? null : Number(fields.get(name))
      setBusy(true)
      try {
        if (await run(() => db.correctService(record, item, { date: String(fields.get('date')), notes: String(fields.get('notes')),
          cost: number('cost'), hours: number('hours') }), 'Service record corrected.')) { draft.commit(); close() }
      } finally { setBusy(false) }
    }}>
      <p>{item.name}. This corrects the existing record without creating another service or financial transaction.</p>
      <Field label="Service date"><input name="date" type="date" required max={localDate()} defaultValue={record.date} /></Field>
      <Field label="Service cost (USD)"><input name="cost" type="number" min="0" max="1000000000" step="0.01" defaultValue={record.cost ?? ''} /></Field>
      <Field label="Operating hours"><input name="hours" type="number" min="0" max="1000000000" step="0.1" defaultValue={record.hours ?? ''} /></Field>
      <Field label="Service entry notes"><textarea name="notes" defaultValue={record.notes} /></Field>
      <div className="actions"><button className="primary" disabled={busy}>Save correction</button>
        <button className="secondary" type="button" onClick={cancel}>Cancel</button></div>
    </form></>
}
