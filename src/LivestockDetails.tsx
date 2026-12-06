import { DisclosureSummary } from './DisclosureSummary'
import { allowDiscard, useFormDraft } from './unsaved'
import { useState } from 'react'
import { useInventory } from './context'
import { dateLabel } from './dates'
import { healthTypes, livestockTitle, movements, pregnancyStatuses, weightUnits,
  type WeightRecord, type BirthDestination, type LivestockRecord, type HealthRecord } from './livestock'
import { localDate, type Item } from './model'
import { db } from './storage'
import { Field } from './ui'

const options = (values: readonly string[]) => values.map(value => <option key={value}>{value}</option>)

const kinds = { health: 'Health', breeding: 'Breeding', weight: 'Weight', movement: 'Life-cycle' } as const

export function LivestockRecords({ item, kind, focus, members = [], events = [] }: {
  item: Item; kind: LivestockRecord['kind']; focus?: string; members?: string[];
  events?: { id: string; date: string; title: string }[];
}) {
  const { data, run } = useInventory()
  const records = data.livestockRecords.filter(record => record.kind === kind && (
    record.itemId === item.id || (record.itemId && members.includes(record.itemId)) ||
    (record.kind === 'health' && (record.recipients?.some(row => row.itemId === item.id) ||
      record.additionalAnimals?.some(row => row.itemId === item.id)))))
    .sort((a, b) => b.date.localeCompare(a.date) || b.modified.localeCompare(a.modified))
  const [editing, edit] = useState(() => records.find(record => record.id === focus))
  const rows = [...events.map(event => ({ ...event, record: undefined as LivestockRecord | undefined })),
    ...records.map(record => ({ id: record.id, date: record.date, record, title: record.kind === 'weight' ? record.weight + ' ' + record.unit : livestockTitle(record) })),
  ].sort((a, b) => b.date.localeCompare(a.date))
  const pending = kind === 'health' && item.livestock?.lifeStatus !== 'Active'
    ? data.events.filter(event => event.itemId === item.id && event.type === 'Livestock care' && event.cutoff !== 0) : []
  const weights = records.filter((record): record is WeightRecord => record.kind === 'weight')
  const latest = weights[0]
  const previous = weights[1]
  const change = latest && previous && latest.unit === previous.unit ? Number((latest.weight - previous.weight).toFixed(3)) : null
  return <div className="profile-records">
    {editing && <AnimalRecordForm key={editing.id} item={item} kind={editing.kind} record={editing} close={() => edit(undefined)} />}
    {latest && !members.length && <><WeightTrend records={weights} />
      {change !== null && <p className="muted">Change from previous measurement: {change > 0 ? '+' : ''}{change} {latest.unit}</p>}</>}
    {rows.length ? <ul className="plain-list">{rows.map(({ id, record, date, title }) => <li className="profile-record" key={id}>
      {record ? <button className="text-button profile-record-link" onClick={() => { if (allowDiscard()) edit(record) }}>
        <strong>{title}</strong><small>{dateLabel(date, { dateStyle: 'medium' })}{item.livestock?.tracking === 'Group' ?
          ' · ' + (record.itemId === item.id ? 'Group record' : record.animalName) : record.itemId !== item.id ? ' · ' + record.animalName : ''}</small>
      </button> : <div><strong>{title}</strong><small>{dateLabel(date, { dateStyle: 'medium' })}</small></div>}
      {record?.kind === 'health' && <small>{[record.treatment, record.dose && [record.dose, record.doseUnit].filter(Boolean).join(' '), record.method].filter(Boolean).join(' · ')}</small>}
      {record?.kind === 'movement' && <small>{record.quantity} · {record.adjusted ? 'Inventory adjusted' : 'History only'}</small>}
      {record?.kind === 'movement' && record.batchId && record.adjusted && <button className="secondary" onClick={() => {
        if (allowDiscard() && confirm('Reverse every departure in this batch?')) void run(() => db.reverseBatchDeparture(record), 'Departure batch reversed.')
      }}>Reverse departure batch</button>}
      {record?.kind === 'breeding' && record.expected && !record.delivered && <small>Expected {dateLabel(record.expected, { dateStyle: 'medium' })}</small>}
    </li>)}</ul> : <p className="muted">{kind === 'weight' ? 'No weight recorded.' : 'No ' + kinds[kind].toLowerCase() + ' records yet.'}</p>}
    {!!pending.length && <div><h3>Review livestock schedules</h3>
      <ul className="plain-list">{pending.map(event => <li key={event.id}>
        {event.title} <button className="text-button" onClick={() => {
          if (allowDiscard() && confirm('Cancel future occurrences of this schedule and keep completed history?')) void run(() => db.cancelAnimalSchedule(item.id, event.id), 'Schedule canceled.')
        }}>Cancel schedule</button>
      </li>)}</ul></div>}
  </div>
}

function WeightTrend({ records }: { records: LivestockRecord[] }) {
  const latest = records[0]
  if (latest?.kind !== 'weight') return null
  const weights = records.filter((record): record is WeightRecord => record.kind === 'weight' && record.unit === latest.unit).slice(0, 8).reverse()
  if (weights.length < 2) return null
  const maximum = Math.max(...weights.map(record => record.weight))
  return <figure className="weight-trend">
    <figcaption>Recent weights ({latest.unit})</figcaption>
    <div className="weight-columns">{weights.map(record => <div key={record.id} className="weight-column">
      <div className="weight-bar" style={{ height: 56 * record.weight / maximum }} />
      <small title={record.date}>{record.weight}</small>
    </div>)}</div>
  </figure>
}

export function AnimalRecordForm({ item, kind, record, close }: {
  item: Item; kind: LivestockRecord['kind']; record?: LivestockRecord; close: () => void
}) {
  const { data, run } = useInventory()
  const [id] = useState(() => record?.id ?? crypto.randomUUID())
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [reverse, setReverse] = useState(false)
  const [additional, setAdditional] = useState(record?.kind === 'health' ? record.additionalAnimals ?? [] : [])
  const [search, setSearch] = useState('')
  const [birth, setBirth] = useState<BirthDestination['kind']>('none')
  const draft = useFormDraft(JSON.stringify(additional), busy)
  const [recipientDraft, setRecipientDraft] = useState(record?.kind === 'health' ? record.recipients : undefined)
  const ownRecipient = record?.kind === 'health' ? record.recipients?.find(row => row.itemId === item.id) : undefined
  const health = record?.kind === 'health' ? record : undefined
  const [activity, setActivity] = useState<HealthRecord['treatment']>(health?.treatment ?? 'Health observation')
  const medicalDetails = !['Health observation', 'Hoof trimming'].includes(activity) ||
    !!(health?.dose || health?.doseUnit || health?.method || health?.meatUntil || health?.milkUntil)
  const breeding = record?.kind === 'breeding' ? record : undefined
  const weight = record?.kind === 'weight' ? record : undefined
  const movement = record?.kind === 'movement' ? record : undefined
  const groups = data.items.filter(value => value.type === 'Livestock' && !value.archived && value.livestock?.tracking === 'Group' &&
    value.livestock.species.toLowerCase() === item.livestock?.species.toLowerCase())
  const partners = data.items.filter(value => value.type === 'Livestock' && value.id !== item.id && (!value.archived || value.id === breeding?.partnerId))
  const input = (label: string, name: string, value = '', type = 'text') => <Field label={label}><input name={name} type={type} defaultValue={value} /></Field>
  const numeric = (label: string, name: string, value: number | null = null, min = 0, step = '1') => <Field label={label}>
    <input name={name} inputMode="decimal" type="number" min={min} step={step} max={1_000_000_000} defaultValue={value ?? ''} required={name === 'quantity' || name === 'weight'} />
  </Field>
  if (deleting && record) return <div className="inset">
    <p>Delete this {kinds[kind].toLowerCase()} record?{breeding?.offspringRecorded && ' Previously added offspring stay in inventory.'}</p>
    {movement?.adjusted && <label className="switch"><input type="checkbox" checked={reverse} onChange={event => setReverse(event.target.checked)} /> Reverse its inventory adjustment</label>}
    <div className="actions"><button className="danger" disabled={busy} onClick={async () => {
      setBusy(true)
      if (await run(() => db.removeLivestockRecord(record, reverse), 'Livestock record deleted.')) close()
      else setBusy(false)
    }}>Confirm delete record</button><button className="secondary" onClick={() => setDeleting(false)}>Cancel deletion</button></div>
  </div>
  return <form ref={draft.form} className="inset livestock-record-form" onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const text = (key: string) => String(fields.get(key) ?? '').trim()
    const count = (key: string) => text(key) === '' ? null : Number(text(key))
    const base = { id, itemId: record ? record.itemId : item.id, animalName: record?.animalName ?? item.name,
      date: text('date'), notes: text('notes'), modified: new Date().toISOString() }
    let next: LivestockRecord
    if (kind === 'health') next = { ...base, kind, treatment: text('treatment') as HealthRecord['treatment'],
      name: text('treatmentName'), dose: text('dose'), doseUnit: text('doseUnit'), method: text('method'), provider: text('provider'),
      meatUntil: text('meatUntil'), milkUntil: text('milkUntil'), followUp: text('followUp'), occurrenceKey: health?.occurrenceKey, recipients: recipientDraft, additionalAnimals: additional }
    else if (kind === 'weight') next = { ...base, kind, weight: Number(text('weight')), unit: text('unit') as 'lb' | 'kg' }
    else if (kind === 'movement') next = { ...base, kind, movement: text('movement') as typeof movements[number],
      quantity: Number(text('quantity')), adjusted: fields.has('adjusted') }
    else next = { ...base, kind, partnerId: text('partnerId') || null,
      partner: partners.find(value => value.id === text('partnerId'))?.name ?? text('partner'),
      pregnancy: text('pregnancy') as typeof pregnancyStatuses[number], expected: text('expected'),
      delivered: text('delivered'), born: count('born'), surviving: count('surviving') }
    const destination: BirthDestination = birth === 'none' ? { kind: birth } :
      birth === 'existing' ? { kind: birth, id: text('offspringGroup') } : { kind: birth, name: text('offspringName') }
    setBusy(true)
    if (await run(() => db.saveLivestockRecord(next, record?.modified, destination), 'Livestock record saved.')) { draft.commit(); close() }
    else setBusy(false)
  }}>
    {recipientDraft && <details><DisclosureSummary>Recorded recipients</DisclosureSummary><ul className="plain-list">{recipientDraft.map((row, index) =>
      <li key={row.itemId}>{row.name}
        {(['dose', 'doseUnit', 'notes'] as const).map(key => <Field key={key} label={row.name + ' ' + key}>
          <input value={row[key]} onChange={event => setRecipientDraft(recipientDraft.map((recipient, at) => at === index ? { ...recipient, [key]: event.target.value } : recipient))} />
        </Field>)}
      </li>)}</ul></details>}
    {ownRecipient && <p>This animal received {ownRecipient.dose || 'an unknown amount'} {ownRecipient.doseUnit}.</p>}
    <h3>{record ? 'Edit' : 'Add'} {kinds[kind].toLowerCase()} record</h3>
    <Field label={kind === 'breeding' ? 'Breeding date' : 'Record date'}><input name="date" type="date" required max={localDate()} defaultValue={record?.date ?? localDate()} /></Field>
    <div className="form-grid">
      {kind === 'health' && <>
        <Field label="Health activity"><select name="treatment" value={activity} onChange={event => setActivity(event.target.value as HealthRecord['treatment'])}>{options(healthTypes)}</select></Field>
        {input('Treatment or medication name', 'treatmentName', health?.name)}
        {medicalDetails && <>
          {input('Dose administered', 'dose', health?.dose)}{input('Dose unit', 'doseUnit', health?.doseUnit)}
          {input('Administration method', 'method', health?.method)}
          {input('Meat withdrawal ends', 'meatUntil', health?.meatUntil, 'date')}{input('Milk or egg withdrawal ends', 'milkUntil', health?.milkUntil, 'date')}
        </>}
        {input('Veterinarian or provider', 'provider', health?.provider)}
        {input('Schedule Calendar follow-up date', 'followUp', health?.followUp, 'date')}
      </>}
      {kind === 'health' && <details className="livestock-history"><DisclosureSummary>Additional animals{additional.length ? ' · ' + additional.length : ''}</DisclosureSummary>
        <Field label="Search livestock"><input type="search" value={search} onChange={event => setSearch(event.target.value)} /></Field>
        {search.trim() && data.items.filter(value => value.type === 'Livestock' && !value.archived &&
          value.id !== (record ? record.itemId : item.id) && !additional.some(link => link.itemId === value.id) &&
          value.name.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 6).map(value =>
          <button key={value.id} type="button" className="text-button" onClick={() => {
            setAdditional(previous => [...previous, { itemId: value.id, name: value.name }])
            setSearch('')
          }}>Add {value.name}</button>)}
        <ul className="plain-list">{additional.map((link, index) => <li key={link.itemId ?? index}>{link.name}
          <button type="button" className="text-button" aria-label={'Remove ' + link.name} onClick={() => setAdditional(previous => previous.filter((_, i) => i !== index))}>Remove</button>
        </li>)}</ul>
      </details>}
      {kind === 'weight' && <>{numeric('Measured weight', 'weight', weight?.weight ?? null, .001, 'any')}
        <Field label="Weight unit"><select name="unit" defaultValue={weight?.unit ?? 'lb'}>{options(weightUnits)}</select></Field></>}
      {kind === 'movement' && <>
        <Field label="Life-cycle event"><select name="movement" defaultValue={movement?.movement}>{options(movements)}</select></Field>
        {numeric('Quantity affected', 'quantity', movement?.quantity ?? 1, 1)}
        <label className="switch"><input type="checkbox" name="adjusted" defaultChecked={movement?.adjusted ?? false} /> Adjust current inventory</label>
      </>}
      {kind === 'breeding' && <>
        <Field label="Breeding partner in inventory"><select name="partnerId" defaultValue={breeding?.partnerId ?? ''}>
          <option value="">None or external</option>{partners.map(value => <option key={value.id} value={value.id}>{value.name}</option>)}</select></Field>
        {input('External partner name', 'partner', breeding?.partner)}
        <Field label="Pregnancy status"><select name="pregnancy" defaultValue={breeding?.pregnancy}>{options(pregnancyStatuses)}</select></Field>
        {input('Expected delivery', 'expected', breeding?.expected, 'date')}{input('Actual delivery', 'delivered', breeding?.delivered, 'date')}
        {numeric('Offspring born', 'born', breeding?.born ?? null)}{numeric('Offspring surviving', 'surviving', breeding?.surviving ?? null)}
        {breeding?.offspringRecorded ? <small>Offspring already added</small> : <Field label="Offspring inventory"><select value={birth} onChange={event => setBirth(event.target.value as typeof birth)}>
          <option value="none">Record only</option><option value="existing">Add to existing group</option>
          <option value="group">Create a new group</option><option value="individual">Create individual animals</option></select></Field>}
        {birth === 'existing' && <Field label="Offspring group"><select name="offspringGroup" required><option value="">Choose a group</option>
          {groups.map(value => <option key={value.id} value={value.id}>{value.name}</option>)}</select></Field>}
        {(birth === 'group' || birth === 'individual') && <Field label="Offspring name"><input name="offspringName" required /></Field>}
      </>}
    </div>
    <Field label="Record notes"><textarea name="notes" defaultValue={record?.notes} /></Field>
    <div className="actions"><button className="primary" disabled={busy}>Save record</button>
      <button type="button" className="secondary" onClick={() => { if (allowDiscard()) close() }}>Cancel</button>
      {record && <button type="button" className="secondary" onClick={() => setDeleting(true)}>Delete record</button>}</div>
  </form>
}
