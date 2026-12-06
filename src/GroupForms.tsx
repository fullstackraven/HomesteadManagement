import { ProfileSection } from './LivestockWorkspaceUI'
import { dateLabel } from './dates'
import { SubcategorySelect } from './InventorySubcategories'
import { useState } from 'react'
import { DisclosureSummary } from './DisclosureSummary'
import { LocationInput } from './Locations'
import { useInventory } from './context'
import { localDate, type Item } from './model'
import { livestockTitle } from './livestock'
import { actualCents, moneyCents } from './purchaseLedger'
import { saleCents } from './sales'
import { db } from './storage'
import { Field } from './ui'
import { allowDiscard, useFormDraft } from './unsaved'

export function GroupDetails({ item, close, countOnly = false }: { item: Item; close: () => void; countOnly?: boolean }) {
  const { data, run } = useInventory()
  const [expected] = useState(item)
  const [location, setLocation] = useState(expected.location)
  const [category, setCategory] = useState(expected.categoryId)
  const [subcategory, setSubcategory] = useState(expected.subcategoryId ?? '')
  const newSubcategory = !countOnly && subcategory === ':new:'
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(undefined, busy)
  const livestock = expected.livestock
  return <form id={livestock && !countOnly ? "group-edit" : undefined} className={livestock && !countOnly ? "profile-edit-form animal-editor" : "overview-card group-inline"} ref={draft.form} onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const text = (name: string) => String(fields.get(name) ?? '').trim()
    const quantity = Number(fields.get('quantity'))
    const next: Item = countOnly ? {
      ...expected, quantity, status: quantity > 0 ? 'Owned' : 'Unreviewed',
    } : {
      ...expected, name: text('name'), categoryId: category, subcategoryId: newSubcategory ? undefined : subcategory || undefined,
      location: text('location'), notes: text('notes'),
      livestock: livestock ? { ...livestock, species: text('species'), breed: text('breed'),
        birth: text('birth'), acquired: text('acquired') } : null,
      ...(!livestock && { acquiredOn: text('acquired') || undefined }),
    }
    setBusy(true)
    try {
      if (await run(() => db.editItem(next, expected, undefined, false, newSubcategory ? text('subcategory') : undefined), countOnly ? 'Population count corrected.' : 'Group updated.')) {
        draft.commit()
        close()
      }
    } finally { setBusy(false) }
  }}>
    {(!livestock || countOnly) && <h2>{countOnly ? 'Correct population count' : 'Group details'}</h2>}
    {countOnly ? <>
      <Field label="Current animal quantity"><input name="quantity" type="number" min="0" max="1000000000" step="1" required defaultValue={expected.quantity ?? ''} /></Field>
      <p className="muted">Use Record for births, sales or departures.</p>
    </> : livestock ? <>
      <ProfileSection title="Identification"><div className="overview-card profile-form-card">
        <Field label="Group name"><input name="name" required defaultValue={expected.name} /></Field>
        <div className="profile-fields-pair"><Field label="Species"><input name="species" defaultValue={livestock.species} /></Field>
          <Field label="Breed"><input name="breed" defaultValue={livestock.breed} /></Field></div>
      </div></ProfileSection>
      <ProfileSection title="Management"><div className="overview-card profile-form-card">
        <LocationInput name="location" label="Location" value={location} change={setLocation} />
        <Field label="Category"><select value={category} onChange={event => { setCategory(event.target.value); setSubcategory('') }}>
          {data.categories.filter(row => row.id === category || !row.archived).map(row => <option value={row.id} key={row.id}>{row.name}</option>)}
        </select></Field>
        <SubcategorySelect groups={data.subcategories.filter(row => row.parentId === category)} value={subcategory} change={setSubcategory} create />
        {newSubcategory && <Field label="Subcategory name"><input name="subcategory" required /></Field>}
      </div></ProfileSection>
      <ProfileSection title="Birth & acquisition"><div className="overview-card profile-form-card">
        <Field label="Birth date"><input name="birth" type="date" max={localDate()} defaultValue={livestock.birth} /></Field>
        <Field label="Acquisition date"><input name="acquired" type="date" max={localDate()} defaultValue={livestock.acquired} /></Field>
      </div></ProfileSection>
      <ProfileSection title="Notes"><Field label="Group notes"><textarea name="notes" defaultValue={expected.notes} /></Field></ProfileSection>
    </> : <>
      <div className="form-grid">
        <Field label="Group name"><input name="name" required defaultValue={expected.name} /></Field>
        <Field label="Acquisition date"><input name="acquired" type="date" max={localDate()} defaultValue={expected.acquiredOn} /></Field>
        <Field label="Category"><select value={category} onChange={event => { setCategory(event.target.value); setSubcategory('') }}>
          {data.categories.filter(row => row.id === category || !row.archived).map(row => <option value={row.id} key={row.id}>{row.name}</option>)}
        </select></Field>
        <SubcategorySelect groups={data.subcategories.filter(row => row.parentId === category)}
          value={subcategory} change={setSubcategory} create />
        {newSubcategory && <Field label="Subcategory name"><input name="subcategory" required /></Field>}
      </div>
      <LocationInput name="location" label="Location" value={location} change={setLocation} />
      <Field label="Notes"><textarea name="notes" defaultValue={expected.notes} /></Field>
      <p className="muted">Changes apply to this group.</p>
    </>}
    <div className="actions"><button className="primary" disabled={busy}>{countOnly ? 'Save count' : 'Save group'}</button>
      <button type="button" className="secondary" onClick={() => { if (allowDiscard()) close() }}>Cancel</button></div>
  </form>
}

export function RenameMembers({ group, members, close, done }: { group: Item; members: Item[]; close: () => void; done: () => void }) {
  const { run } = useInventory()
  const [expected] = useState(group)
  const [names, setNames] = useState(members.map(member => member.name))
  const [prefix, setPrefix] = useState('')
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(undefined, busy)
  const keys = names.map(name => name.trim().toLowerCase())
  const collision = keys.length !== new Set(keys).size
  const nameFields = members.map((item, index) => <Field key={item.id} label={'Name for ' + item.name}>
    <input value={names[index]} onChange={event =>
      setNames(names.map((name, at) => at === index ? event.target.value : name))} />
  </Field>)
  return <form className="overview-card group-inline" ref={draft.form} onSubmit={async event => {
    event.preventDefault()
    if (busy || collision) return
    setBusy(true)
    try {
      if (await run(() => db.renameGroupMembers(expected, members.map((item, index) => ({ item, name: names[index] }))), 'Members renamed.')) {
        draft.commit()
        done()
      }
    } finally { setBusy(false) }
  }}>
    <h2>Rename members</h2>
    {members.length > 2 && <>
      <div className="actions"><Field label="Name prefix"><input value={prefix} onChange={event => setPrefix(event.target.value)} /></Field>
        <button type="button" className="secondary" disabled={!prefix.trim()} onClick={() =>
          setNames(members.map((_, index) => prefix.trim() + ' ' + String(index + 1).padStart(2, '0')))}>Preview numbered names</button></div>
      <p className="member-preview" aria-live="polite">{names[0]} – {names.at(-1)}</p>
    </>}
    {members.length > 5 ? <details><DisclosureSummary>Review names</DisclosureSummary>{nameFields}</details> : nameFields}
    {collision && <p role="status">Use a different name for each member.</p>}
    <div className="actions"><button className="primary" disabled={busy || collision || keys.some(key => !key)}>Save names</button>
      <button type="button" className="secondary" onClick={() => { if (allowDiscard()) close() }}>Cancel</button></div>
  </form>
}

export function GroupService({ item, close }: { item: Item; close: () => void }) {
  const { run } = useInventory()
  const [expected] = useState(item)
  const [id] = useState(() => crypto.randomUUID())
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(undefined, busy)
  return <form className="group-inline" ref={draft.form} onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    try {
      if (await run(() => db.editItem(expected, expected, { id, itemId: expected.id, date: String(fields.get('date')),
        notes: String(fields.get('notes')), cost: fields.get('cost') === '' ? null : Number(fields.get('cost')),
        hours: fields.get('hours') === '' ? null : Number(fields.get('hours')) }), 'Service recorded.')) {
        draft.commit()
        close()
      }
    } finally { setBusy(false) }
  }}>
    <h3>Record service</h3>
    <Field label="Service date"><input name="date" type="date" required defaultValue={localDate()} max={localDate()} /></Field>
    <Field label="Service cost (USD)"><input name="cost" type="number" min="0" step="0.01" /></Field>
    <Field label="Operating hours"><input name="hours" type="number" min="0" step="0.1" /></Field>
    <Field label="Service notes"><textarea name="notes" /></Field>
    <div className="actions"><button className="primary" disabled={busy}>Save service</button>
      <button className="secondary" type="button" onClick={() => { if (allowDiscard()) close() }}>Cancel</button></div>
  </form>
}

export function GroupHistory({ item, members, visible }: { item: Item; members: Item[]; visible?: boolean }) {
  const { data } = useInventory()
  const byId = new Map(members.map(member => [member.id, member]))
  const belongs = (id: string | null) => id !== null && byId.has(id)
  const financial = (id: string | null) => belongs(id) || (!item.livestock && id === item.id)
  const history = [
    ...(visible ? (item.stockAdjustments ?? []).map(row => ({ id: row.id, date: row.at.slice(0, 10),
      text: row.reason + ' · ' + (row.before ?? 'Unknown') + ' → ' + row.after })) : []),
    ...members.flatMap(member => (member.groupTransfers ?? []).flatMap(move => move.from === item.id || move.to === item.id ?
      [{ id: member.id + move.at, date: move.at.slice(0, 10), text: member.name + (move.to === item.id ? ' joined' : ' moved out') }] : [])),
    ...data.purchases.filter(row => !visible && financial(row.itemId)).map(row => ({ id: row.id, date: row.date, text: 'Purchase · ' + row.equipmentName + ' · ' + moneyCents(actualCents(row)) })),
    ...data.sales.filter(row => !visible && (row.itemId !== item.id && (financial(row.itemId) || !!row.batch?.members.some(member => belongs(member.itemId))) ||
      row.itemId === item.id && !item.livestock)).map(row => ({ id: row.id, date: row.date, text: 'Sale · ' + row.itemName + ' · ' + moneyCents(saleCents(row)) })),
    ...data.livestockRecords.filter(row => belongs(row.itemId) && (!visible || row.kind === 'movement' || row.kind === 'breeding')).map(row => ({ id: row.id, date: row.date, text: row.animalName + ' · ' + livestockTitle(row) })),
    ...data.services.filter(row => belongs(row.itemId)).map(row => ({ id: row.id, date: row.date, text: (byId.get(row.itemId ?? '')?.name ?? '') + ' · Service' })),
    ...data.events.filter(row => row.itemId === item.id).map(row => ({ id: row.id, date: row.date, text: row.title })),
  ].sort((a, b) => b.date.localeCompare(a.date))
  if (visible) return history.length > 0 && <ul className="plain-list profile-linked-history">{history.map(row =>
    <li className="profile-record" key={row.id}><strong>{row.text}</strong><small>{dateLabel(row.date, { dateStyle: 'medium' })}</small></li>)}</ul>
  return history.length > 0 && <details><DisclosureSummary>Linked history · {history.length}</DisclosureSummary>
    <ul className="plain-list">{history.map(row => <li key={row.id}>{row.date} · {row.text}</li>)}</ul>
  </details>
}
