import { useState } from 'react'
import { ArrowLeft, CalendarPlus, ClipboardPlus, PawPrint, Scale } from 'lucide-react'
import { EventForm } from './CalendarForms'
import { useInventory } from './context'
import { DisclosureSummary } from './DisclosureSummary'
import { GroupDeletion } from './GroupDeletion'
import { MemberManagement } from './GroupWorkspace'
import { LivestockFields, LivestockDetails, AnimalRecordForm } from './LivestockDetails'
import { LocationInput } from './Locations'
import { SubcategorySelect } from './InventorySubcategories'
import { livestockParent } from './livestock'
import { localDate, type Item } from './model'
import { db } from './storage'
import { Field } from './ui'
import { allowDiscard, useFormDraft } from './unsaved'
import { CareSchedule, Withdrawals } from './LivestockCare'

export function AnimalWorkspace({ item, close, created, recordFocus, fromGroup }: {
  item: Item; close: () => void; created: (item: Item) => void; recordFocus?: string; fromGroup: boolean
}) {
  const { data, run, openItem, openTransactions } = useInventory()
  const [initiallyExisting] = useState(() => data.items.some(row => row.id === item.id))
  const available = data.items.some(row => row.id === item.id)
  const existing = initiallyExisting || available
  const [mode, setMode] = useState<'edit' | 'health' | 'weight' | 'schedule' | 'movement' | 'breeding' | 'delete'>()
  const [moving, setMoving] = useState(false)
  const profile = item.livestock!
  const group = data.items.find(row => row.id === item.collectionId)
  const origin = data.items.find(row => row.id === item.origin?.groupId)
  const weight = data.livestockRecords.filter(row => row.kind === 'weight' && row.itemId === item.id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.modified.localeCompare(a.modified))[0]
  const age = profile.birth ? Math.floor((Date.parse(localDate()) - Date.parse(profile.birth)) / 86_400_000) : null
  const active = !item.archived && profile.lifeStatus === 'Active'
  const closeMode = () => setMode(undefined)
  const show = (next: typeof mode) => { if (allowDiscard()) setMode(mode === next ? undefined : next) }
  if (initiallyExisting && !available) return <div className="animal-workspace">
    <button className="text-button" onClick={close}><ArrowLeft size={18} /> Back to Livestock</button>
    <p role="status">This animal was removed elsewhere.</p>
  </div>
  return <div className="animal-workspace">
    <button className="text-button" onClick={() => { if (allowDiscard()) close() }}><ArrowLeft size={18} /> {fromGroup ? 'Back to group' : 'Back to Livestock'}</button>
    <div className="title-line"><h1>{existing ? item.name : 'Add livestock'}</h1>
      {existing && mode !== 'edit' && <button className="secondary" disabled={moving} onClick={() => show('edit')}>Edit</button>}
    </div>
    {(!existing || mode === 'edit') && <AnimalEditor item={item} existing={existing}
      cancel={existing ? closeMode : close} saved={next => { if (!existing) created(next); closeMode() }} />}
    {existing && mode !== 'edit' && <>
      <p className="animal-description"><PawPrint size={20} />{[profile.species, profile.breed, profile.sex !== 'Unknown' && profile.sex, item.archived ? 'Archived' : profile.lifeStatus, profile.purpose].filter(Boolean).join(' · ')}</p>
      <dl className="overview-card animal-facts">
        {weight?.kind === 'weight' && <div><dt>Latest weight</dt><dd>{weight.weight} {weight.unit}</dd></div>}
        {age !== null && age >= 0 && <div><dt>Age{profile.estimatedBirth ? ' (estimated)' : ''}</dt><dd>{age < 60 ? age + ' days' : age < 730 ? Math.floor(age / 30.4375) + ' months' : Math.floor(age / 365.25) + ' years'}</dd></div>}
        {profile.tag && <div><dt>Identification</dt><dd>{profile.tag}</dd></div>}
        {item.location && <div><dt>Location</dt><dd>{item.location}</dd></div>}
        {group && <div><dt>Management group</dt><dd><button className="text-button" onClick={() => openItem(group)}>{group.name}</button></dd></div>}
        {origin && <div><dt>{item.origin?.kind}</dt><dd><button className="text-button" onClick={() => openItem(origin)}>{origin.name}</button></dd></div>}
      </dl>
      <Withdrawals itemId={item.id} />
      <div className="livestock-shortcuts animal-shortcuts">
        <button disabled={moving} onClick={() => show('health')}><ClipboardPlus />Record care</button>
        <button disabled={moving} onClick={() => show('weight')}><Scale />Record weight</button>
        {active && <button disabled={moving} onClick={() => show('schedule')}><CalendarPlus />Schedule care</button>}
      </div>
      {mode === 'schedule' && <EventForm date={localDate()} animal={item} close={closeMode} />}
      {(mode === 'health' || mode === 'weight' || mode === 'movement' || mode === 'breeding') &&
        <AnimalRecordForm key={mode} item={item} kind={mode} close={closeMode} />}
      {mode === 'delete' && <GroupDeletion item={item} close={closeMode} deleted={close} />}
      <LivestockDetails item={item} group focus={recordFocus} />
      <CareSchedule itemId={item.id} />
      <details className="overview-card"><DisclosureSummary>Animal details</DisclosureSummary>
        {item.notes && <p>{item.notes}</p>}
        {profile.birth && <p>Born {profile.birth}{profile.estimatedBirth ? ' (estimated)' : ''}</p>}
        {(profile.acquired || item.acquiredOn) && <p>Acquired {profile.acquired || item.acquiredOn}</p>}
        {(['damId', 'sireId'] as const).map(key => {
          const parent = data.items.find(row => row.id === profile[key])
          return parent && <p key={key}>{key === 'damId' ? 'Dam' : 'Sire'} <button className="text-button" onClick={() => openItem(parent)}>{parent.name}</button></p>
        })}
        {!!item.groupTransfers?.length && <ul className="plain-list">{item.groupTransfers.map((move, index) => <li key={index}>
          {move.at.slice(0, 10)} · {data.items.find(row => row.id === move.from)?.name ?? 'No group'} → {data.items.find(row => row.id === move.to)?.name ?? 'No group'}
        </li>)}</ul>}
        <MemberManagement item={item} blocked={!!mode} onEditing={setMoving} />
      </details>
      <details className="overview-card"><DisclosureSummary>More actions</DisclosureSummary><div className="group-toolbar">
        <button onClick={() => show('movement')}>Record life-cycle event</button>
        {profile.sex !== 'Male' && <button onClick={() => show('breeding')}>Record breeding</button>}
        <button onClick={() => openTransactions({ mode: 'record', itemId: item.id })}>Record a completed purchase</button>
        <button onClick={() => openTransactions({ mode: 'sale', itemId: item.id })}>Record a sale</button>
        <button onClick={() => openTransactions({ mode: 'history', itemId: item.id })}>Purchases</button>
        <button onClick={() => openTransactions({ mode: 'sales', itemId: item.id })}>Sales</button>
        <button onClick={() => { if (allowDiscard()) void run(() => db.changeItem(item, 'toggle-archived'), item.archived ? 'Animal restored.' : 'Animal archived.') }}>{item.archived ? 'Restore' : 'Archive'}</button>
        <button className="danger" onClick={() => show('delete')}>Delete</button>
      </div></details>
    </>}
  </div>
}

function AnimalEditor({ item, existing, saved, cancel }: { item: Item; existing: boolean; saved: (item: Item) => void; cancel: () => void }) {
  const { data, run } = useInventory()
  const [baseline] = useState(item)
  const [next, setNext] = useState(() => existing ? item : { ...item, quantity: 1 })
  const [busy, setBusy] = useState(false)
  const [subcategory, setSubcategory] = useState<string>()
  const protection = useFormDraft(JSON.stringify([next, subcategory]), busy)
  const profile = next.livestock!
  const set = <K extends keyof Item>(key: K, value: Item[K]) => setNext(previous => ({ ...previous, [key]: value }))
  return <form className="overview-card animal-editor" ref={protection.form} onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    const candidate = { ...next, name: next.name.trim(), livestock: { ...profile, species: profile.species.trim(), breed: profile.breed.trim() },
      status: existing ? next.status : (next.quantity ? 'Owned' : 'Unreviewed') as Item['status'] }
    try {
      if (await run(async () => {
        if (!candidate.name || !candidate.livestock.species) throw new Error('Enter an animal name and species.')
        if (existing) await db.editItem(candidate, baseline, undefined, false, subcategory)
        else await db.createItem(candidate, undefined, !data.categories.some(category => category.id === candidate.categoryId && !category.archived && livestockParent(category)) && !candidate.subcategoryId, subcategory)
      }, 'Animal saved.')) { protection.commit(); saved(candidate) }
    } finally { setBusy(false) }
  }}>
    <Field label="Item name"><input required value={next.name} onChange={event => set('name', event.target.value)} /></Field>
    <div className="form-grid"><LivestockFields value={profile} current compact change={value => set('livestock', value)} />
      <LocationInput value={next.location} change={value => set('location', value)} />
    </div>
    <details><DisclosureSummary>Additional details</DisclosureSummary><div className="form-grid">
      {!existing && <Field label="Current animal quantity"><input type="number" min="0" max="1" required value={next.quantity ?? 1} onChange={event => set('quantity', event.target.valueAsNumber)} /></Field>}
      {(['damId', 'sireId'] as const).map(key => <Field label={key === 'damId' ? 'Dam (optional)' : 'Sire (optional)'} key={key}>
        <select value={profile[key] ?? ''} onChange={event => set('livestock', { ...profile, [key]: event.target.value || undefined })}>
          <option value="">Unknown</option>{data.items.filter(row => row.id !== item.id && row.livestock?.tracking === 'Individual' &&
            (row.id === profile[key] || row.livestock.species.toLowerCase() === profile.species.toLowerCase())).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></Field>)}
      <SubcategorySelect groups={data.subcategories.filter(row => row.parentId === next.categoryId)} create
        value={subcategory !== undefined ? ':new:' : next.subcategoryId ?? ''} change={value => {
          setSubcategory(value === ':new:' ? '' : undefined)
          set('subcategoryId', value && value !== ':new:' ? value : null)
        }} />
      {subcategory !== undefined && <Field label="Subcategory name"><input required value={subcategory} onChange={event => setSubcategory(event.target.value)} /></Field>}
      <Field label="Animal notes"><textarea value={next.notes} onChange={event => set('notes', event.target.value)} /></Field>
    </div></details>
    <div className="actions"><button className="primary" disabled={busy}>{existing ? 'Save changes' : 'Create animal'}</button>
      <button type="button" className="secondary" onClick={() => { if (allowDiscard()) cancel() }}>Cancel</button></div>
  </form>
}
