import { useState } from 'react'
import { useInventory } from './context'
import { applicable, eventTypes, localDate, type Item, type ManualEvent, type Recurrence } from './model'
import { db } from './storage'
import { Field } from './ui'

const rules: Record<string, Recurrence> = {
  Weekly: { unit: 'days', step: 7 }, Monthly: { unit: 'months', step: 1 },
  'Every three months': { unit: 'months', step: 3 }, 'Every six months': { unit: 'months', step: 6 },
  Annually: { unit: 'months', step: 12 },
}

export function EquipmentPicker({ label, selected, select }: {
  label: string; selected?: Item; select: (item?: Item) => void
}) {
  const { data } = useInventory()
  const [query, setQuery] = useState('')
  const term = query.trim().toLowerCase()
  const results = term ? applicable(data.items).filter(item => item.name.toLowerCase().includes(term)).slice(0, 10) : []
  return selected ? <div className="line"><span>{selected.name}</span><button type="button" className="secondary" onClick={() => select()}>Change equipment</button></div> :
    <><Field label={label}><input type="search" value={query} onChange={event => setQuery(event.target.value)} /></Field>
      {term && <ul className="plain-list equipment-results">{results.length ? results.map(item => <li key={item.id}>
        <button type="button" className="text-button" onClick={() => { select(item); setQuery('') }}>{item.name}</button>
      </li>) : <li className="muted">No equipment matches.</li>}</ul>}</>
}

export function EventForm({ date, event, close }: { date: string; event?: ManualEvent; close: (savedDate?: string) => void }) {
  const { data, run } = useInventory()
  const [itemId, setItemId] = useState(event?.itemId ?? null)
  const [type, setType] = useState(event?.type ?? 'Other')
  const [repeat, setRepeat] = useState(() => !event?.recurrence ? 'Never' : Object.keys(rules).find(key =>
    rules[key].step === event.recurrence?.step && rules[key].unit === event.recurrence.unit) ?? 'Custom interval')
  const [busy, setBusy] = useState(false)
  const item = data.items.find(record => record.id === itemId)
  return <form className="panel" onSubmit={async e => {
    e.preventDefault()
    if (busy) return
    const fields = new FormData(e.currentTarget)
    const nextDate = String(fields.get('date'))
    const recurrence = repeat === 'Custom interval'
      ? { unit: fields.get('unit') as Recurrence['unit'], step: Number(fields.get('step')) }
      : rules[repeat] ?? null
    const next: ManualEvent = {
      id: event?.id ?? crypto.randomUUID(), title: String(fields.get('title')).trim(), type, date: nextDate,
      notes: String(fields.get('notes')), itemId, equipmentName: item?.name ?? (event?.itemId === null ? event.equipmentName : ''),
      completedDate: '', recurrence, anchorDay: nextDate === event?.date ? event.anchorDay : Number(nextDate.slice(8)),
    }
    setBusy(true)
    try { if (await run(() => db.saveEvent(next), 'Event saved.')) close(nextDate) }
    finally { setBusy(false) }
  }}>
    <h2>{event ? 'Edit event' : 'New event'}</h2>
    <Field label="Event name"><input required name="title" defaultValue={event?.title} /></Field>
    <div className="form-grid">
      <Field label="Event type"><select value={type} onChange={e => setType(e.target.value as ManualEvent['type'])}>{eventTypes.map(value => <option key={value}>{value}</option>)}</select></Field>
      <Field label="Event date"><input required name="date" type="date" defaultValue={event?.date ?? date} /></Field>
    </div>
    <EquipmentPicker label="Find equipment (optional)" selected={item} select={next => setItemId(next?.id ?? null)} />
    {item && <button className="text-button" type="button" onClick={() => setItemId(null)}>Remove equipment link</button>}
    <Field label="Repeat"><select value={repeat} onChange={e => setRepeat(e.target.value)}>
      {['Never', ...Object.keys(rules), 'Custom interval'].map(value => <option key={value}>{value}</option>)}
    </select></Field>
    {repeat === 'Custom interval' && <div className="form-grid">
      <Field label="Repeat every"><input type="number" required min="1" max="365" name="step" defaultValue={event?.recurrence?.step ?? 1} /></Field>
      <Field label="Interval unit"><select name="unit" defaultValue={event?.recurrence?.unit ?? 'days'}><option value="days">Days</option><option value="months">Months</option></select></Field>
    </div>}
    <Field label="Event notes (optional)"><textarea name="notes" rows={3} defaultValue={event?.notes} /></Field>
    <div className="actions"><button className="primary" disabled={busy}>Save event</button><button className="secondary" type="button" onClick={() => close()}>Cancel</button></div>
  </form>
}

export function ScheduleForm({ date, item: initial, close }: { date: string; item?: Item; close: (date?: string) => void }) {
  const { run } = useInventory()
  const [item, setItem] = useState(initial)
  const [busy, setBusy] = useState(false)
  return <form className="panel" onSubmit={async e => {
    e.preventDefault()
    if (busy || !item) return
    const next = String(new FormData(e.currentTarget).get('date'))
    setBusy(true)
    try { if (await run(() => db.scheduleService(item.id, next), 'Maintenance scheduled.')) close(next) }
    finally { setBusy(false) }
  }}>
    <h2>{initial ? 'Reschedule maintenance' : 'Schedule equipment maintenance'}</h2>
    {initial ? <p>{initial.name}</p> : <EquipmentPicker label="Find equipment to schedule" selected={item} select={setItem} />}
    {item?.nextService && !initial && <p className="muted">Replaces the existing schedule for {item.nextService}.</p>}
    <Field label="Next service date"><input name="date" type="date" defaultValue={date} required /></Field>
    <div className="actions"><button className="primary" disabled={!item || busy}>Save schedule</button><button className="secondary" type="button" onClick={() => close()}>Cancel</button></div>
  </form>
}

export function CompleteServiceForm({ item, close }: { item: Item; close: (date?: string) => void }) {
  const { run } = useInventory()
  const [busy, setBusy] = useState(false)
  return <form className="panel" onSubmit={async e => {
    e.preventDefault()
    if (busy) return
    const fields = new FormData(e.currentTarget)
    const date = String(fields.get('date'))
    const cost = fields.get('cost')
    const hours = fields.get('hours')
    setBusy(true)
    try {
      if (await run(() => db.completeService(item.id, item.nextService, {
        id: crypto.randomUUID(), itemId: item.id, date, cost: cost ? Number(cost) : null,
        hours: hours ? Number(hours) : null, notes: String(fields.get('notes')),
      }), 'Service recorded.')) close(date)
    } finally { setBusy(false) }
  }}>
    <h2>Complete maintenance</h2>
    <p>{item.name}</p>
    <Field label="Service date"><input name="date" type="date" required min={item.lastService || undefined} max={localDate()} defaultValue={localDate()} /></Field>
    <div className="form-grid">
      <Field label="Service cost (USD)"><input name="cost" type="number" min="0" max="1000000000" step="0.01" /></Field>
      <Field label="Operating hours"><input name="hours" type="number" min="0" max="1000000000" step="0.1" /></Field>
    </div>
    <Field label="Service entry notes"><textarea name="notes" rows={3} /></Field>
    <div className="actions"><button className="primary" disabled={busy}>Save service</button><button type="button" className="secondary" onClick={() => close()}>Cancel</button></div>
  </form>
}
