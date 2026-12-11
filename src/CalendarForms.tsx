import { healthTypes, type HealthRecord } from './livestock'
import { useState } from 'react'
import { useInventory } from './context'
import { addDays, applicable, eventTypes, localDate, type Item, type ManualEvent, type Recurrence, type RecurrenceInterval, type EventScope, type MonthlyWeekday } from './model'
import { validDate } from './backup'
import { dateLabel, ordinalWeekdayDate, suggestedMonthlyWeekday } from './dates'
import { occurrences, ordinalNames, recurrenceLabel, reviseSeries, weekdayNames, type Occurrence } from './recurrence'
import { db } from './storage'
import { Field } from './ui'
import { allowDiscard, useFormDraft } from './unsaved'

const rules: Record<string, RecurrenceInterval> = {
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

const scopes: Record<EventScope, string> = {
  one: 'This event only', future: 'This and future events', series: 'Entire series',
}

type EventFormProps = { standalone?: boolean; date: string; animal?: Item; initial?: Partial<ManualEvent>; series?: ManualEvent; occurrence?: Occurrence; close: (savedDate?: string) => void }

export function EventForm(current: EventFormProps) {
  const [props] = useState(current)
  const [scope, setScope] = useState<EventScope>(props.series?.recurrence ? 'one' : 'series')
  return <div className={props.standalone ? undefined : 'panel'}>
    {!props.standalone && <h2>{props.series ? 'Edit event' : 'New event'}</h2>}
    {props.series?.recurrence && <Field label="Apply changes to"><select value={scope} onChange={e => { if (allowDiscard()) setScope(e.target.value as EventScope) }}>
      {Object.entries(scopes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></Field>}
    <EventEditor key={scope} {...props} scope={scope} />
  </div>
}

function EventEditor({ date, animal, initial, series, occurrence, scope, close }: EventFormProps & { scope: EventScope }) {
  const { data, run } = useInventory()
  const event = (scope === 'series' ? series : occurrence?.event) ?? initial
  const rule = series?.recurrence
  const [itemId, setItemId] = useState(event?.itemId ?? animal?.id ?? null)
  const [type, setType] = useState(event?.type ?? (animal ? 'Livestock care' : 'Other'))
  const [documentedService, setDocumentedService] = useState(!!event?.documentedService)
  const [documented, setDocumented] = useState(!!event?.documentedTreatment)
  const [start, setStart] = useState(event?.date ?? date)
  const [repeat, setRepeat] = useState(() => !rule ? 'Never' : rule.monthlyWeekday ? 'Custom interval' : Object.keys(rules).find(key =>
    rules[key].step === rule.step && rules[key].unit === rule.unit) ?? 'Custom interval')
  const [unit, setUnit] = useState<RecurrenceInterval['unit']>(rule?.unit ?? 'days')
  const [step, setStep] = useState(rule?.step ?? 1)
  const [onWeekday, setOnWeekday] = useState(!!rule?.monthlyWeekday)
  const [chosenWeekday, setChosenWeekday] = useState(rule?.monthlyWeekday)
  const weekdayPattern = chosenWeekday ?? suggestedMonthlyWeekday(start)
  const [basis, setBasis] = useState<Recurrence['basis']>(rule?.basis ?? 'scheduled')
  const [end, setEnd] = useState(rule?.until ? 'date' : rule?.count ? 'count' : 'never')
  const [until, setUntil] = useState(rule?.until ?? '')
  const [count, setCount] = useState(rule?.count ? Math.max(1, rule.count - (scope === 'future' ? occurrence?.index ?? 0 : 0)) : 5)
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(itemId ?? '', busy)
  const item = data.items.find(record => record.id === itemId)
  const interval = repeat === 'Custom interval' ? { unit, step } : rules[repeat]
  const customMonth = scope !== 'one' && repeat === 'Custom interval' && unit === 'months'
  const monthlyWeekday = customMonth && onWeekday ? weekdayPattern : undefined
  const matchingDate = monthlyWeekday && validDate(start) ? ordinalWeekdayDate(start, 0, monthlyWeekday) : start
  const firstDate = monthlyWeekday && matchingDate < start ? ordinalWeekdayDate(start, 1, monthlyWeekday) : matchingDate
  const requiresAlignment = !!monthlyWeekday && firstDate !== start
  const [confirmedAlignment, setConfirmedAlignment] = useState('')
  const alignment = JSON.stringify([start, firstDate, monthlyWeekday])
  const recurrence: Recurrence | null = interval && scope !== 'one' ? {
    ...interval, basis: monthlyWeekday ? 'scheduled' : basis, ...(monthlyWeekday && { monthlyWeekday }), until: end === 'date' ? until : '', count: end === 'count' ? count : null,
  } : null
  const anchorDay = series && start === event?.date && (scope === 'series' || (rule?.basis === 'scheduled' && rule.unit === 'months'))
    ? series.anchorDay : Number(firstDate.slice(8))
  const previewDraft: ManualEvent = {
    id: 'preview', title: '', date: firstDate, type, itemId, equipmentName: '', notes: '',
    recurrence, anchorDay, cutoff: null, exceptions: [],
  }
  const previewSeries = series && occurrence ? reviseSeries(previewDraft, series, occurrence.index, scope) : previewDraft
  const preview = recurrence && validDate(firstDate) && (end !== 'date' || (validDate(until) && until >= firstDate)) &&
      (end !== 'count' || count >= 1) && interval.step >= 1 && interval.step <= 365
    ? occurrences(previewSeries, { from: monthlyWeekday ? firstDate : addDays(start, 1), to: '9999-12-31' }, monthlyWeekday ? 6 : 4, true)
    : []
  return <form ref={draft.form} onSubmit={async e => {
    e.preventDefault()
    if (busy || (requiresAlignment && confirmedAlignment !== alignment)) return
    const fields = new FormData(e.currentTarget)
    const next: ManualEvent = {
      id: series?.id ?? crypto.randomUUID(), title: String(fields.get('title')).trim(), type, date: firstDate,
      notes: String(fields.get('notes')), itemId, equipmentName: item?.name ?? (event?.itemId === null ? (event.equipmentName ?? '') : ''),
      ...(documentedService && type === 'Maintenance' && { documentedService: true as const }),
      ...(documented && type === 'Livestock care' && { documentedTreatment: true as const }),
      recurrence, anchorDay, cutoff: null, exceptions: [], ...((series?.seasonal ?? initial?.seasonal) && { seasonal: series?.seasonal ?? initial?.seasonal }),
    }
    setBusy(true)
    try {
      if (await run(() => series && occurrence ? db.editEvent(series.id, occurrence.index, scope, next, series) : db.saveEvent(next), 'Event saved.')) { draft.commit(); close(firstDate) }
    } finally { setBusy(false) }
  }}>
    <Field label="Event name"><input required name="title" defaultValue={event?.title} /></Field>
    <div className="form-grid">
      <Field label="Event type"><select value={type} onChange={e => setType(e.target.value as ManualEvent['type'])}>{eventTypes.filter(value => value !== 'Sale' || type === 'Sale').map(value => <option key={value}>{value}</option>)}</select></Field>
      <Field label="Event date"><input required type="date" value={start} onChange={e => setStart(e.target.value)} /></Field>
    </div>
    {type === 'Maintenance' && <label className="switch"><input type="checkbox" checked={documentedService} onChange={e => setDocumentedService(e.target.checked)} /> Require a service record</label>}
    {type === 'Livestock care' && <label className="switch"><input type="checkbox" checked={documented} onChange={e => setDocumented(e.target.checked)} /> Require a documented treatment</label>}
    <EquipmentPicker label={documented && type === 'Livestock care' ? 'Find animal or group' : 'Find equipment (optional)'} selected={item} select={next => setItemId(next?.id ?? null)} />
    {item && <button className="text-button" type="button" onClick={() => setItemId(null)}>Remove equipment link</button>}
    {scope !== 'one' && <Field label="Repeat"><select value={repeat} onChange={e => setRepeat(e.target.value)}>
      {['Never', ...Object.keys(rules), 'Custom interval'].map(value => <option key={value}>{value}</option>)}
    </select></Field>}
    {scope !== 'one' && repeat === 'Custom interval' && <div className="form-grid">
      <Field label="Repeat every"><input type="number" required min="1" max="365" value={Number.isFinite(step) ? step : ''} onChange={e => setStep(e.target.valueAsNumber)} /></Field>
      <Field label="Interval unit"><select value={unit} onChange={e => setUnit(e.target.value as typeof unit)}><option value="days">Days</option><option value="months">Months</option></select></Field>
    </div>}
    {customMonth && <fieldset className="repeat-basis"><legend>Repeat on</legend>
      <label className="switch"><input type="radio" name="monthly-pattern" checked={!onWeekday} onChange={() => setOnWeekday(false)} />Day of the month</label>
      <label className="switch"><input type="radio" name="monthly-pattern" checked={onWeekday} onChange={() => setOnWeekday(true)} />Weekday of the month</label>
    </fieldset>}
    {monthlyWeekday && <>
      <div className="form-grid">
        <Field label="Ordinal position"><select value={weekdayPattern.ordinal} onChange={e =>
          setChosenWeekday({ ...weekdayPattern, ordinal: Number(e.target.value) as MonthlyWeekday['ordinal'] })}>
          {ordinalNames.map(([ordinal, label]) => <option key={ordinal} value={ordinal}>{label}</option>)}
        </select></Field>
        <Field label="Weekday"><select value={weekdayPattern.weekday} onChange={e =>
          setChosenWeekday({ ...weekdayPattern, weekday: Number(e.target.value) as MonthlyWeekday['weekday'] })}>
          {weekdayNames.map((label, index) => <option key={label} value={index}>{label}</option>)}
        </select></Field>
      </div>
      <p>{recurrenceLabel(recurrence)}</p>
      <p className="muted">Repeats on scheduled dates, regardless of when you complete it.</p>
      {requiresAlignment && validDate(firstDate) && <label className="switch">
        <input type="checkbox" required checked={confirmedAlignment === alignment}
          onChange={e => setConfirmedAlignment(e.target.checked ? alignment : '')} />
        Use {dateLabel(firstDate, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })} as the first occurrence
      </label>}
    </>}
    {recurrence && <>
      {!monthlyWeekday && <fieldset className="repeat-basis"><legend>Repeat based on</legend>
        <label className="switch"><input type="radio" name="basis" checked={basis === 'scheduled'} onChange={() => setBasis('scheduled')} />Scheduled date</label>
        <label className="switch"><input type="radio" name="basis" checked={basis === 'completion'} onChange={() => setBasis('completion')} />Actual completion date</label>
      </fieldset>}
      <Field label="End repeat"><select value={end} onChange={e => setEnd(e.target.value)}>
        <option value="never">Never</option><option value="date">On a date</option><option value="count">After a number of occurrences</option>
      </select></Field>
      {end === 'date' && <Field label="Repeat through"><input type="date" min={firstDate} required value={until} onChange={e => setUntil(e.target.value)} /></Field>}
      {end === 'count' && <Field label="Number of occurrences"><input type="number" required min="1" max="10000000" value={Number.isFinite(count) ? count : ''} onChange={e => setCount(e.target.valueAsNumber)} /></Field>}
      {!!preview.length && <div className="panel"><h3>Next occurrences</h3><ul className="plain-list">{preview.map(value =>
        <li className="line" key={value.index}><span>{dateLabel(value.event.date, monthlyWeekday
          ? { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' } : { dateStyle: 'medium' })}</span>
          <small className="muted">{value.status === 'projected' ? 'Projected' : 'Scheduled'}</small></li>)}</ul></div>}
    </>}
    <Field label="Event notes (optional)"><textarea name="notes" rows={3} defaultValue={event?.notes} /></Field>
    <div className="actions"><button className="primary" disabled={busy}>Save event</button><button className="secondary" type="button" onClick={() => { if (allowDiscard()) close() }}>Cancel</button></div>
  </form>
}

export function EventCompletionForm({ series: currentSeries, occurrence: currentOccurrence, close }: { series: ManualEvent; occurrence: Occurrence; close: () => void }) {
  const { run, data } = useInventory()
  const [{ series, occurrence }] = useState({ series: currentSeries, occurrence: currentOccurrence })
  const [busy, setBusy] = useState(false)
  const animal = data.items.find(item => item.id === occurrence.event.itemId && item.type === 'Livestock')
  const [selectedRecipients, setRecipients] = useState<import('./batchLifecycle').SelectedRecipient[]>([])
  const [individualTreatment, setIndividualTreatment] = useState(false)
  const members = data.items.filter(item => item.collectionId === animal?.id && item.type === 'Livestock' &&
    item.quantity === 1 && item.status === 'Owned' && !item.archived)
  const documented = !!occurrence.event.documentedTreatment
  const [associate, selectRecord] = useState<HealthRecord>()
  const candidates = documented ? data.livestockRecords.filter((record): record is HealthRecord =>
    record.kind === 'health' && record.itemId === animal?.id && !!animal && !record.occurrenceKey &&
    record.treatment !== 'Health observation' && !!record.name.trim()) : []
  const draft = useFormDraft(undefined, busy)
  return <form ref={draft.form} className={documented ? undefined : 'panel'} onSubmit={async e => {
    e.preventDefault()
    if (busy) return
    const fields = new FormData(e.currentTarget)
    const value = (name: string) => String(fields.get(name) ?? '').trim()
    setBusy(true)
    try {
      if (await run(() => db.completeEvent(series.id, occurrence.index, associate?.date ?? value('date'), value('notes'),
        occurrence.status === 'completed', occurrence.scheduledDate, animal && !associate && (documented || fields.has('logCare')) ? {
          name: value('name'), treatment: fields.get('treatment') as HealthRecord['treatment'],
          dose: value('dose'), doseUnit: value('doseUnit'),
          ...(documented && { method: value('method'), meatUntil: value('meatUntil'), milkUntil: value('milkUntil') }),
        } : undefined, series, associate, undefined, individualTreatment ? selectedRecipients : undefined), 'Completion saved.')) { draft.commit(); close() }
    } finally { setBusy(false) }
  }}>
    {!documented && <h2>{occurrence.status === 'completed' ? 'Correct completion' : 'Complete event'}</h2>}
    <p>{occurrence.event.title}{documented && animal && <> · {animal.name}</>}</p>
    {(!!candidates.length || associate) && <Field label="Treatment record"><select value={associate?.id ?? ''} onChange={e => selectRecord(candidates.find(record => record.id === e.target.value))}>
      <option value="">Record new treatment</option>
      {associate && !candidates.some(record => record.id === associate.id) && <option value={associate.id}>{associate.name} (changed)</option>}
      {candidates.map(record => <option key={record.id} value={record.id}>{record.date} · {record.name} · {record.treatment}</option>)}
    </select></Field>}
    {associate ? <p>Recorded on {associate.date}</p> :
      <Field label="Actual completion date"><input name="date" type="date" required max={localDate()} defaultValue={occurrence.completedDate ?? localDate()} /></Field>}
    <Field label="Completion notes (optional)"><textarea name="notes" defaultValue={occurrence.completionNotes} rows={3} /></Field>
    {documented && members.length > 0 && !associate && <>
      <label className="switch"><input type="checkbox" checked={individualTreatment} onChange={event => setIndividualTreatment(event.target.checked)} /> Record selected individual recipients</label>
      {individualTreatment && members.map(item => {
        const selected = selectedRecipients.find(row => row.item.id === item.id)
        return <fieldset key={item.id}><legend><label><input type="checkbox" checked={!!selected} onChange={event =>
          setRecipients(event.target.checked ? [...selectedRecipients, { item, dose: '', doseUnit: '', notes: '' }] :
            selectedRecipients.filter(row => row.item.id !== item.id))} /> {item.name}</label></legend>
          {selected && (['dose', 'doseUnit', 'notes'] as const).map(key => <Field key={key} label={item.name + ' ' + key}>
            <input value={selected[key]} onChange={event => setRecipients(selectedRecipients.map(row =>
              row.item.id === item.id ? { ...row, [key]: event.target.value } : row))} />
          </Field>)}
        </fieldset>
      })}
    </>}
    {animal && !associate && <fieldset><legend>Treatment details</legend>
      {!documented && <label className="switch"><input type="checkbox" name="logCare" /> Save to livestock health history</label>}
      <Field label="Health activity"><select name="treatment">{healthTypes.filter(type => !documented || type !== 'Health observation').map(type => <option key={type}>{type}</option>)}</select></Field>
      <Field label="Treatment name"><input name="name" required={documented} /></Field>
      <div className="form-grid"><Field label="Recorded dose"><input name="dose" /></Field><Field label="Dose unit"><input name="doseUnit" /></Field></div>
      {documented && <>
        <Field label="Administration method (optional)"><input name="method" /></Field>
        <div className="form-grid">
          <Field label="Meat withdrawal end date (optional)"><input type="date" name="meatUntil" /></Field>
          <Field label="Milk withdrawal end date (optional)"><input type="date" name="milkUntil" /></Field>
        </div>
      </>}
    </fieldset>}
    <div className="actions"><button className="primary" disabled={busy}>Save completion</button><button className="secondary" type="button" onClick={() => { if (allowDiscard()) close() }}>Cancel</button></div>
  </form>
}

export function DeleteEventForm({ series, occurrence, close }: { series: ManualEvent; occurrence: Occurrence; close: () => void }) {
  const { run } = useInventory()
  const [busy, setBusy] = useState(false)
  const [expected] = useState(series)
  async function remove(scope: EventScope) {
    if (busy || (scope === 'series' && !confirm('Delete the entire series schedule? Completed history will be kept.'))) return
    setBusy(true)
    try { if (await run(() => db.removeEvent(series.id, occurrence.index, scope, false, expected), 'Event schedule updated.')) close() }
    finally { setBusy(false) }
  }
  return <div className="panel">
    <h2>Delete recurring event</h2>
    <p className="muted">Completed history is kept.</p>
    <div className="actions">
      <button className="danger" disabled={busy} onClick={() => void remove('one')}>Delete this event only</button>
      <button className="danger" disabled={busy} onClick={() => void remove('future')}>Delete this and future events</button>
      <button className="danger" disabled={busy} onClick={() => void remove('series')}>Delete entire series</button>
      <button className="secondary" onClick={close}>Cancel</button>
    </div>
  </div>
}

export function ScheduleForm({ date, item: initial, close }: { date: string; item?: Item; close: (date?: string) => void }) {
  const { run } = useInventory()
  const [item, setItem] = useState(initial)
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(item?.id, busy)
  return <form ref={draft.form} className="panel" onSubmit={async e => {
    e.preventDefault()
    if (busy || !item) return
    const next = String(new FormData(e.currentTarget).get('date'))
    setBusy(true)
    try { if (await run(() => db.scheduleService(item.id, next, item), 'Maintenance scheduled.')) { draft.commit(); close(next) } }
    finally { setBusy(false) }
  }}>
    <h2>{initial ? 'Reschedule maintenance' : 'Schedule equipment maintenance'}</h2>
    {initial ? <p>{initial.name}</p> : <EquipmentPicker label="Find equipment to schedule" selected={item} select={setItem} />}
    {item?.nextService && !initial && <p className="muted">Replaces the existing schedule for {item.nextService}.</p>}
    <Field label="Next service date"><input name="date" type="date" defaultValue={date} required /></Field>
    <div className="actions"><button className="primary" disabled={!item || busy}>Save schedule</button><button className="secondary" type="button" onClick={() => { if (allowDiscard()) close() }}>Cancel</button></div>
  </form>
}

export function CompleteServiceForm({ item: currentItem, close, linked, standalone }: {
  item: Item; close: (date?: string) => void; linked?: { series: ManualEvent; occurrence: Occurrence }; standalone?: boolean
}) {
  const { run } = useInventory()
  const [item] = useState(currentItem)
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(undefined, busy)
  return <form ref={draft.form} className={standalone ? undefined : 'panel'} onSubmit={async e => {
    e.preventDefault()
    if (busy) return
    const fields = new FormData(e.currentTarget)
    const date = String(fields.get('date'))
    const cost = fields.get('cost')
    const hours = fields.get('hours')
    setBusy(true)
    try {
      const service = {
        id: crypto.randomUUID(), itemId: item.id, date, cost: cost ? Number(cost) : null,
        hours: hours ? Number(hours) : null, notes: String(fields.get('notes')),
      }
      if (await run(() => linked
        ? db.completeEvent(linked.series.id, linked.occurrence.index, date, service.notes, false,
          linked.occurrence.scheduledDate, undefined, linked.series, undefined, { item, service })
        : db.completeService(item.id, item.nextService, service, item), 'Service recorded.')) { draft.commit(); close(date) }
    } finally { setBusy(false) }
  }}>
    {!standalone && <h2>Complete maintenance</h2>}
    <p>{item.name}</p>
    <Field label="Service date"><input name="date" type="date" required min={linked ? undefined : item.lastService || undefined} max={localDate()} defaultValue={localDate()} /></Field>
    <div className="form-grid">
      <Field label="Service cost (USD)"><input name="cost" type="number" min="0" max="1000000000" step="0.01" /></Field>
      <Field label="Operating hours"><input name="hours" type="number" min="0" max="1000000000" step="0.1" /></Field>
    </div>
    <Field label="Service entry notes"><textarea name="notes" rows={3} /></Field>
    <div className="actions"><button className="primary" disabled={busy}>Save service</button><button type="button" className="secondary" onClick={() => { if (allowDiscard()) close() }}>Cancel</button></div>
  </form>
}
