import { DisclosureSummary } from './DisclosureSummary'
import { allowDiscard, useFormDraft } from './unsaved'
import { EventForm } from './CalendarForms'
import { useState } from 'react'
import { useInventory } from './context'
import { dateLabel } from './dates'
import { acquisitions, healthTypes, intendedPurposes, type IntendedPurpose, lifeStatuses, livestockTitle, movements, pregnancyStatuses, sexes, species, weightUnits,
  type WeightRecord, type BirthDestination, type LivestockProfile, type LivestockRecord, type HealthRecord } from './livestock'
import { localDate, type Item } from './model'
import { moneyCents, actualCents } from './purchaseLedger'
import { saleCents } from './sales'
import { db } from './storage'
import { Field } from './ui'

const options = (values: readonly string[]) => values.map(value => <option key={value}>{value}</option>)

export function LivestockFields({ value, change, current, fixedTracking, compact }: {
  value: LivestockProfile; change: (value: LivestockProfile) => void; current?: boolean; fixedTracking?: boolean; compact?: boolean
}) {
  const set = <K extends keyof LivestockProfile>(key: K, field: LivestockProfile[K]) => change({ ...value, [key]: field })
  return <>
    {!compact && <Field label="Tracking method"><select value={value.tracking} disabled={fixedTracking} onChange={event => {
      const tracking = event.target.value as LivestockProfile['tracking']
      change({ ...value, tracking, ...(tracking === 'Group' && { purpose: undefined }) })
    }}>
      {options(['Individual', 'Group'])}</select></Field>}
    <Field label="Species"><input list="livestock-species" value={value.species} required onChange={event => set('species', event.target.value)} /></Field>
    <datalist id="livestock-species">{options(species)}</datalist>
    {value.tracking === 'Individual' && <Field label="Intended purpose"><select value={value.purpose ?? 'Unassigned'} onChange={event => {
      const purpose = event.target.value as IntendedPurpose
      set('purpose', purpose === 'Unassigned' ? undefined : purpose)
    }}>{options(intendedPurposes)}</select></Field>}
    <Field label="Breed"><input value={value.breed} onChange={event => set('breed', event.target.value)} /></Field>
    <Field label="Sex"><select value={value.sex} onChange={event => set('sex', event.target.value as LivestockProfile['sex'])}>{options(sexes)}</select></Field>
    <Field label="Date of birth or hatch"><input type="date" max={localDate()} value={value.birth} onChange={event => set('birth', event.target.value)} /></Field>
    <Field label="Acquisition date"><input type="date" max={localDate()} value={value.acquired} onChange={event => set('acquired', event.target.value)} /></Field>
    <Field label="Acquisition method"><select value={value.acquisition} onChange={event => set('acquisition', event.target.value as LivestockProfile['acquisition'])}>{options(acquisitions)}</select></Field>
    <Field label="Ear tag or identification"><input value={value.tag} onChange={event => set('tag', event.target.value)} /></Field>
    <label className="switch"><input type="checkbox" checked={value.estimatedBirth} onChange={event => set('estimatedBirth', event.target.checked)} /> Estimated birth date</label>
    {current ? !compact && <p className="muted">Life-cycle status · {value.lifeStatus}</p> :
      <Field label="Life-cycle status"><select value={value.lifeStatus} onChange={event => set('lifeStatus', event.target.value as LivestockProfile['lifeStatus'])}>{options(lifeStatuses)}</select></Field>}
  </>
}

const kinds = { health: 'Health', breeding: 'Breeding', weight: 'Weight', movement: 'Life-cycle' } as const

export function LivestockDetails({ item, focus, group = false, showEntry = false }: { item: Item; focus?: string; group?: boolean; showEntry?: boolean }) {
  const { data, run, openTransactions } = useInventory()
  const [scheduling, setScheduling] = useState(false)
  const [kind, setKind] = useState<LivestockRecord['kind']>('health')
  const focused = data.livestockRecords.find(value => value.id === focus)
  const [editing, edit] = useState<{ kind: LivestockRecord['kind']; record?: LivestockRecord } | undefined>(
    focused ? { kind: focused.kind, record: focused } : undefined)
  const records = data.livestockRecords.filter(record => record.itemId === item.id || (record.kind === 'health' && record.recipients?.some(row => row.itemId === item.id)) || (record.kind === 'health' && record.additionalAnimals?.some(link => link.itemId === item.id)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.modified.localeCompare(a.modified))
  const weight = records.find(record => record.kind === 'weight')
  const financial = [
    ...data.purchases.filter(record => record.itemId === item.id).map(record => ({
      id: record.id, date: record.date, label: 'Purchase', amount: actualCents(record), quantity: record.quantity,
    })),
    ...data.sales.filter(record => record.itemId === item.id || record.batch?.members.some(member => member.itemId === item.id)).map(record => ({
      id: record.id, date: record.date, label: record.batch ? 'Batch sale total' : 'Sale', amount: saleCents(record), quantity: record.quantity,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date))
  const livestock = item.livestock!
  const pending = data.events.filter(event => event.itemId === item.id && event.type === 'Livestock care' && event.cutoff !== 0)
  const showBreeding = livestock.sex !== 'Male' || records.some(record => record.kind === 'breeding')
  return <section className={group ? undefined : "panel"}>
    {!group && <h2>Livestock records</h2>}
    {!group && <p className="muted">{[livestock.species, livestock.breed, livestock.sex, livestock.lifeStatus].filter(Boolean).join(' · ')}</p>}
    {!group && weight?.kind === 'weight' && <p><strong>{weight.weight} {weight.unit}</strong> · {dateLabel(weight.date, { dateStyle: 'medium' })}</p>}
    {!editing && (!group || showEntry) && <div className="actions">
      <Field label="Record type"><select value={kind} onChange={event => setKind(event.target.value as typeof kind)}>
        {Object.entries(kinds).filter(([key]) => showBreeding || key !== 'breeding').map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></Field>
      <button className="secondary" onClick={() => edit({ kind })}>Add record</button>
      {!group && !item.archived && livestock.lifeStatus === 'Active' && <button className="secondary" onClick={() => setScheduling(true)}>Schedule care</button>}
    </div>}
    {scheduling && <EventForm date={localDate()} animal={item} close={() => setScheduling(false)} />}
    {editing && <AnimalRecordForm key={editing.record?.id ?? editing.kind} item={item} kind={editing.kind} record={editing.record} close={() => edit(undefined)} />}
    {(Object.keys(kinds) as LivestockRecord['kind'][]).map(key => {
      const group = records.filter(record => record.kind === key)
      return group.length > 0 && <details key={key} className="livestock-history">
        <DisclosureSummary>{kinds[key]} history · {group.length}</DisclosureSummary>
        {key === 'weight' && <WeightTrend records={group} />}
        <ul className="plain-list">{group.map(record => <li key={record.id}>
          <button className="text-button" onClick={() => edit({ kind: key, record })}>
            {record.kind === 'weight' ? record.weight + ' ' + record.unit : livestockTitle(record)} · {dateLabel(record.date, { dateStyle: 'medium' })}
          </button>
          {record.kind === 'movement' && record.batchId && record.adjusted && <button className="secondary" onClick={() => {
            if (confirm('Reverse every departure in this batch?')) void run(() => db.reverseBatchDeparture(record), 'Departure batch reversed.')
          }}>Reverse departure batch</button>}
          {record.kind === 'movement' && <small className="muted">{record.quantity} · {record.adjusted ? 'Inventory adjusted' : 'History only'}</small>}
          {record.kind === 'breeding' && record.expected && !record.delivered && <small className="muted">Expected {dateLabel(record.expected, { dateStyle: 'medium' })}</small>}
        </li>)}</ul>
      </details>
    })}
    {financial.length > 0 && <details className="livestock-history"><DisclosureSummary>Financial history · {financial.length}</DisclosureSummary>
      <ul className="plain-list">{financial.map(record => <li key={record.id}>
        <strong>{record.label} · {moneyCents(record.amount)}</strong><small className="muted">{dateLabel(record.date, { dateStyle: 'medium' })}{record.quantity && ' · ' + record.quantity}</small>
      </li>)}</ul>
      <div className="actions"><button className="text-button" onClick={() => openTransactions({ mode: 'history', itemId: item.id })}>Open purchase history</button>
        <button className="text-button" onClick={() => openTransactions({ mode: 'sales', itemId: item.id })}>Open sales history</button></div>
    </details>}
    {livestock.lifeStatus !== 'Active' && pending.length > 0 && <details className="livestock-history">
      <DisclosureSummary>Review livestock schedules</DisclosureSummary>
      <ul className="plain-list">{pending.map(event => <li key={event.id}>
        <span>{event.title}</span> <button className="text-button" onClick={() => {
          if (confirm('Cancel future occurrences of this schedule and keep completed history?')) void run(() => db.cancelAnimalSchedule(item.id, event.id), 'Schedule canceled.')
        }}>Cancel schedule</button>
      </li>)}</ul>
    </details>}
  </section>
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
  const breeding = record?.kind === 'breeding' ? record : undefined
  const weight = record?.kind === 'weight' ? record : undefined
  const movement = record?.kind === 'movement' ? record : undefined
  const groups = data.items.filter(value => value.type === 'Livestock' && !value.archived && value.livestock?.tracking === 'Group' &&
    value.livestock.species.toLowerCase() === item.livestock?.species.toLowerCase())
  const partners = data.items.filter(value => value.type === 'Livestock' && value.id !== item.id && (!value.archived || value.id === breeding?.partnerId))
  const input = (label: string, name: string, value = '', type = 'text') => <Field label={label}><input name={name} type={type} defaultValue={value} /></Field>
  const numeric = (label: string, name: string, value: number | null = null, min = 0, step = '1') => <Field label={label}>
    <input name={name} type="number" min={min} step={step} max={1_000_000_000} defaultValue={value ?? ''} required={name === 'quantity' || name === 'weight'} />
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
  return <form ref={draft.form} className="inset" onSubmit={async event => {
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
        <Field label="Health activity"><select name="treatment" defaultValue={health?.treatment ?? 'Health observation'}>{options(healthTypes)}</select></Field>
        {input('Treatment or medication name', 'treatmentName', health?.name)}
        {input('Dose administered', 'dose', health?.dose)}{input('Dose unit', 'doseUnit', health?.doseUnit)}
        {input('Administration method', 'method', health?.method)}{input('Veterinarian or provider', 'provider', health?.provider)}
        {input('Meat withdrawal ends', 'meatUntil', health?.meatUntil, 'date')}{input('Milk or egg withdrawal ends', 'milkUntil', health?.milkUntil, 'date')}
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
