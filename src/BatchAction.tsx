import { DisclosureSummary } from './DisclosureSummary'
import { LocationInput } from './Locations'
import { useState } from 'react'
import { useInventory } from './context'
import { batchDepartures, parseCents, type BatchDeparture } from './batchLifecycle'
import { healthTypes, type HealthRecord } from './livestock'
import { localDate, type Item } from './model'
import { db } from './storage'
import { Field } from './ui'
import { allowDiscard, useFormDraft } from './unsaved'

export function BatchAction({ group, members, close, initialAction }: { group: Item; members: Item[]; initialAction?: string; close: () => void }) {
  const { run } = useInventory()
  const [id] = useState(() => crypto.randomUUID())
  const [action, setAction] = useState(initialAction ?? (group.type === 'Livestock' ? 'Sale' : 'Location'))
  const [allocation, setAllocation] = useState('Unknown')
  const [recipients, setRecipients] = useState(members.map(item => ({ item, dose: '', doseUnit: '', notes: '' })))
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(undefined, busy)
  return <form ref={draft.form} className="panel" onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const date = String(fields.get('date'))
    const notes = String(fields.get('notes'))
    if (!confirm('Record this action for all ' + members.length + ' selected individuals?')) return
    setBusy(true)
    try {
      if (await run(async () => {
        if (action === 'Location') return db.assignLocationBatch(members, String(fields.get('value') ?? ''))
        if (group.type !== 'Livestock') return db.equipmentBatch(id, members, action as 'Location' | 'Condition' | 'Disposal' | 'Service' | 'Acquisition',
          { date, notes, value: String(fields.get('value') ?? ''), cost: parseCents(String(fields.get('cost') ?? '')) === null ? null : Number(fields.get('cost')) })
        if (action === 'Treatment') {
          const record: HealthRecord = { id, kind: 'health', itemId: group.id, animalName: group.name, date, notes,
            modified: new Date().toISOString(), name: String(fields.get('name')), treatment: fields.get('treatment') as HealthRecord['treatment'],
            dose: '', doseUnit: '', method: String(fields.get('method')), provider: '', followUp: '',
            meatUntil: String(fields.get('meatUntil')), milkUntil: String(fields.get('milkUntil')) }
          return db.recordBatchTreatment(group, record, recipients.map(row => ({
            ...row, dose: row.dose || String(fields.get('sharedDose') ?? ''),
            doseUnit: row.dose ? row.doseUnit : String(fields.get('sharedUnit') ?? ''),
          })))
        }
        const total = parseCents(String(fields.get('total') ?? ''))
        let allocations: number[] | undefined
        if (action === 'Sale' && allocation === 'Equal') {
          if (total === null || total % members.length) throw new Error('Equal allocation requires a total divisible into whole cents.')
          allocations = members.map(() => total / members.length)
        }
        if (action === 'Sale' && allocation === 'Explicit') allocations = members.map(member => {
          const cents = parseCents(String(fields.get('price:' + member.id)))
          if (cents === null) throw new Error('Enter each allocated amount.')
          return cents
        })
        return action === 'Sale'
        ? db.sellLivestockBatch(id, group, members, { date, notes, buyer: String(fields.get('buyer')), totalCents: total, allocations })
        : db.departLivestockBatch(id, members, action as BatchDeparture, date, notes)
      }, 'Batch recorded.')) {
        draft.commit(); close()
      }
    } finally { setBusy(false) }
  }}>
    <p>{members.length} selected individuals</p>
    <Field label="Batch action"><select value={action} onChange={event => setAction(event.target.value)}>
      {(group.type === 'Livestock' ? ['Sale', ...batchDepartures, 'Treatment', 'Location'] : ['Location', 'Condition', 'Acquisition', 'Disposal', 'Service']).map(value => <option key={value}>{value}</option>)}
    </select></Field>
    {action !== 'Location' && <Field label="Actual date"><input name="date" type="date" required max={localDate()} defaultValue={localDate()} /></Field>}
    {action === 'Sale' && <>
      <Field label="Total sale amount (USD)"><input name="total" inputMode="decimal" /></Field>
      <Field label="Price allocation"><select value={allocation} onChange={event => setAllocation(event.target.value)}>
        <option>Unknown</option><option>Equal</option><option>Explicit</option>
      </select></Field>
      {allocation === 'Explicit' && members.map(member => <Field key={member.id} label={member.name + ' allocation (USD)'}>
        <input name={'price:' + member.id} inputMode="decimal" required />
      </Field>)}
      <Field label="Buyer"><input name="buyer" /></Field>
    </>}
    {action === 'Location' && <LocationInput name="value" label="Location" />}
    {group.type !== 'Livestock' && action === 'Condition' && <Field label="Condition"><input name="value" required /></Field>}
    {group.type !== 'Livestock' && action === 'Service' && <Field label="Cost per serviced unit (USD)"><input name="cost" type="number" min="0" step="0.01" /></Field>}
    {action === 'Treatment' && <>
      <Field label="Treatment name"><input name="name" required /></Field>
      <Field label="Health activity"><select name="treatment">{healthTypes.map(type => <option key={type}>{type}</option>)}</select></Field>
      <Field label="Administration method"><input name="method" /></Field>
      <Field label="Meat withdrawal end date"><input type="date" name="meatUntil" /></Field>
      <Field label="Milk withdrawal end date"><input type="date" name="milkUntil" /></Field>
      <Field label="Shared amount"><input name="sharedDose" /></Field>
      <Field label="Shared amount unit"><input name="sharedUnit" /></Field>
      <details><DisclosureSummary>Individual amounts and notes</DisclosureSummary>
      {recipients.map((row, index) => <fieldset key={row.item.id}><legend>{row.item.name}</legend>
        {(['dose', 'doseUnit', 'notes'] as const).map(key => <Field key={key} label={key === 'dose' ? 'Administered amount' : key === 'doseUnit' ? 'Amount unit' : 'Individual notes'}>
          <input value={row[key]} onChange={event => setRecipients(recipients.map((value, at) => at === index ? { ...value, [key]: event.target.value } : value))} />
        </Field>)}
      </fieldset>)}</details>
    </>}
    {action !== 'Location' && <Field label="Notes"><textarea name="notes" /></Field>}
    <div className="actions"><button className="primary" disabled={busy}>Record batch</button>
      <button type="button" className="secondary" onClick={() => { if (allowDiscard()) close() }}>Cancel</button></div>
  </form>
}
