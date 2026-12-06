import { LivestockIdentity, QuickAction, WorkspaceAction, ProfileDashboard, ProfileEditorHeader, ProfileHeader, ProfileSection } from './LivestockWorkspaceUI'
import { useState } from 'react'
import { ArrowLeft, Archive, CalendarPlus, ClipboardPlus, Heart, PawPrint, Scale, Tag, Trash2, Truck } from 'lucide-react'
import { EventForm } from './CalendarForms'
import { useInventory } from './context'
import { dateLabel } from './dates'
import { ProfileFinancial } from './ProfileFinancial'
import { GroupDeletion } from './GroupDeletion'
import { MemberManagement } from './GroupWorkspace'
import { LivestockRecords, AnimalRecordForm } from './LivestockDetails'
import { LocationInput } from './Locations'
import { SubcategorySelect } from './InventorySubcategories'
import { acquisitions, intendedPurposes, sexes, species, livestockParent, type LivestockProfile } from './livestock'
import { individualCollection, localDate, type Item } from './model'
import { db } from './storage'
import { Field } from './ui'
import { allowDiscard, useFormDraft } from './unsaved'
import { CareSchedule, Withdrawals } from './LivestockCare'

export function AnimalWorkspace({ item, close, created, recordFocus, fromGroup }: {
  item: Item; close: () => void; created: (item: Item) => void; recordFocus?: string; fromGroup: boolean
}) {
  const { data, run, openItem } = useInventory()
  const [initiallyExisting] = useState(() => data.items.some(row => row.id === item.id))
  const available = data.items.some(row => row.id === item.id)
  const existing = initiallyExisting || available
  const [mode, setMode] = useState<'edit' | 'health' | 'weight' | 'schedule' | 'movement' | 'breeding' | 'delete' | 'membership'>()
  const profile = item.livestock!
  const group = data.items.find(row => row.id === item.collectionId)
  const origin = data.items.find(row => row.id === item.origin?.groupId)
  const weight = data.livestockRecords.filter(row => row.kind === 'weight' && row.itemId === item.id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.modified.localeCompare(a.modified))[0]
  const today = localDate()
  const daysOld = profile.birth ? Math.floor((Date.parse(today) - Date.parse(profile.birth)) / 86_400_000) : null
  const monthNumber = (value: string) => Number(value.slice(0, 4)) * 12 + Number(value.slice(5, 7))
  const monthsOld = monthNumber(today) - monthNumber(profile.birth) - Number(today.slice(8) < profile.birth.slice(8))
  const age = daysOld === null || daysOld < 0 ? undefined : monthsOld < 2 ? daysOld + (daysOld === 1 ? ' day' : ' days') :
    monthsOld < 24 ? monthsOld + ' months' : Math.floor(monthsOld / 12) + ' years'
  const active = !item.archived && profile.lifeStatus === 'Active'
  const closeMode = () => setMode(undefined)
  const show = (next: typeof mode) => { if (allowDiscard()) setMode(mode === next ? undefined : next) }
  if (initiallyExisting && !available) return <div className="animal-workspace">
    <button className="text-button" onClick={close}><ArrowLeft size={18} /> Back to Livestock</button>
    <p role="status">This animal was removed elsewhere.</p>
  </div>
  const leave = () => { if (allowDiscard()) close() }
  const backLabel = fromGroup ? 'Back to group' : 'Back to Livestock'
  const report = (next: typeof mode) => {
    if (!allowDiscard()) return
    setMode(next)
    window.scrollTo(0, 0)
  }
  const acquired = profile.acquired || item.acquiredOn
  const pretty = (date: string) => dateLabel(date, { dateStyle: 'medium' })
  const parentLinks = (['damId', 'sireId'] as const).flatMap(key => {
    const parent = data.items.find(row => row.id === profile[key])
    return parent ? [[key === 'damId' ? 'Dam' : 'Sire', <button className="text-button" onClick={() => openItem(parent)}>{parent.name}</button>] as const] : []
  })
  const movement = [
    ...(profile.birth ? [{ id: 'born', date: profile.birth, title: profile.estimatedBirth ? 'Born (estimated)' : 'Born' }] : []),
    ...(acquired ? [{ id: 'acquired', date: acquired, title: 'Acquired' }] : []),
    ...(item.groupTransfers ?? []).map((move, index) => ({ id: 'transfer-' + index, date: move.at.slice(0, 10),
      title: (data.items.find(row => row.id === move.from)?.name ?? 'No group') + ' → ' + (data.items.find(row => row.id === move.to)?.name ?? 'No group') })),
    ...data.sales.filter(row => !row.batch?.voided && (row.itemId === item.id || row.batch?.members.some(member => member.itemId === item.id)))
      .map(row => ({ id: 'sale-' + row.id, date: row.date, title: row.adjusted ? 'Sold' : 'Sale recorded' })),
  ]
  if (!existing || mode === 'edit') return <div className="animal-workspace livestock-workspace">
    {existing ? <ProfileEditorHeader name={item.name} title="Edit animal" form="animal-edit" backLabel="Back to profile"
      cancel={() => { if (allowDiscard()) closeMode() }} /> :
      <LivestockIdentity name="Add livestock" icon={PawPrint} back={leave} backLabel={backLabel} />}
    <AnimalEditor item={item} existing={existing} cancel={existing ? closeMode : close} membership={existing && active ? () => report('membership') : undefined}
      saved={next => { if (!existing) created(next); closeMode() }} />
  </div>
  if (mode === 'schedule' || mode === 'health' || mode === 'weight' || mode === 'movement' || mode === 'breeding' || mode === 'membership') {
    const title = { schedule: 'Schedule care', health: 'Record care', weight: 'Record weight', movement: 'Record life-cycle event', breeding: 'Record breeding', membership: 'Manage group membership' }[mode]
    return <div className="livestock-workspace livestock-editor">
      <LivestockIdentity name={title} subtitle={item.name} icon={PawPrint} back={() => { if (allowDiscard()) closeMode() }} backLabel="Back to profile" />
      {mode === 'membership' ? <MemberManagement item={item} blocked={false} onEditing={open => { if (!open) closeMode() }} startOpen /> :
        mode === 'schedule' ? <EventForm date={localDate()} animal={item} close={closeMode} standalone /> :
        <AnimalRecordForm key={mode} item={item} kind={mode} close={closeMode} />}
    </div>
  }
  return <div className="animal-workspace livestock-workspace unified-profile">
    <ProfileHeader name={item.name} back={leave} backLabel={backLabel} edit={() => report('edit')}
      status={item.archived ? 'Archived animal' : profile.lifeStatus === 'Active' ? 'Active animal' : profile.lifeStatus} />
    <ProfileDashboard title="Animal details" icon={PawPrint} primary={[
      ['Species', profile.species], ['Breed', profile.breed], ['Sex', profile.sex], ['Purpose', profile.purpose],
      [profile.estimatedBirth ? 'Age (estimated)' : 'Age', age],
      ['Latest weight', weight?.kind === 'weight' ? weight.weight + ' ' + weight.unit : undefined],
    ]} secondary={[
      [profile.estimatedBirth ? 'Born (estimated)' : 'Born', profile.birth && pretty(profile.birth)],
      ['Acquired', acquired && pretty(acquired)], ['Acquisition method', profile.acquisition !== 'Other' || acquired ? profile.acquisition : undefined], ['Identification', profile.tag],
      ['Management group', group && <button className="text-button" onClick={() => openItem(group)}>{group.name}</button>],
      ['Location / pasture', item.location],
      [item.origin?.kind ?? 'Origin', origin && <button className="text-button" onClick={() => openItem(origin)}>{origin.name}</button>],
      ...parentLinks,
    ]} />
    <div className="workspace-quick profile-quick">
      <QuickAction icon={ClipboardPlus} label="Record care" run={() => report('health')} />
      <QuickAction icon={Scale} label="Record weight" run={() => report('weight')} />
      <QuickAction icon={CalendarPlus} label="Schedule care" run={() => report('schedule')} disabled={!active} />
    </div>
    <ProfileSection title="Health & care" action={<button className="text-button" onClick={() => report('health')}>+ Record</button>}>
      <div className="overview-card profile-dashboard"><h3>Upcoming care</h3><CareSchedule itemId={item.id} embedded />
        <h3>Treatment history</h3><LivestockRecords kind="health" item={item} focus={recordFocus} /><Withdrawals itemId={item.id} visible /></div>
    </ProfileSection>
    <ProfileSection title="Weight & growth" action={<button className="text-button" onClick={() => report('weight')}>+ Record</button>}>
      <div className="overview-card profile-dashboard"><LivestockRecords kind="weight" item={item} focus={recordFocus} /></div>
    </ProfileSection>
    {(profile.sex !== 'Male' || parentLinks.length || data.livestockRecords.some(row => row.itemId === item.id && row.kind === 'breeding')) && <ProfileSection title="Breeding & reproduction">
      <div className="overview-card profile-dashboard"><LivestockRecords kind="breeding" item={item} focus={recordFocus} />
        {profile.sex !== 'Male' && <WorkspaceAction icon={Heart} run={() => report('breeding')}>Record breeding</WorkspaceAction>}</div>
    </ProfileSection>}
    <ProfileFinancial item={item} acquired={acquired} allowEntries />
    <ProfileSection title="Lifecycle history"><div className="overview-card profile-dashboard">
      <LivestockRecords kind="movement" item={item} events={movement} focus={recordFocus} />
      <WorkspaceAction icon={Truck} run={() => report('movement')}>Record lifecycle event</WorkspaceAction>
    </div></ProfileSection>
    <ProfileSection title="Notes" action={<button className="text-button" onClick={() => report('edit')}>Edit notes</button>}>
      <p className="overview-card profile-notes">{item.notes || 'No notes recorded.'}</p>
    </ProfileSection>
    <ProfileSection title="Manage animal"><div className="overview-card profile-dashboard">
      {active && (group || data.items.some(row => individualCollection(row) && !row.archived && row.livestock?.species.toLowerCase() === profile.species.toLowerCase())) &&
        <WorkspaceAction icon={Tag} run={() => report('membership')}>Manage group membership</WorkspaceAction>}
      <WorkspaceAction icon={Archive} run={() => { if (allowDiscard() && confirm(item.archived ? 'Restore this animal?' : 'Archive this animal?')) {
        void run(() => db.changeItem(item, 'toggle-archived'), item.archived ? 'Animal restored.' : 'Animal archived.')
      } }}>{item.archived ? 'Restore animal' : 'Archive animal'}</WorkspaceAction>
      <WorkspaceAction icon={Trash2} danger run={() => show('delete')}>Delete animal</WorkspaceAction>
    </div>{mode === 'delete' && <GroupDeletion item={item} close={closeMode} deleted={close} />}</ProfileSection>
  </div>
}

function AnimalEditor({ item, existing, saved, cancel, membership }: { item: Item; existing: boolean; saved: (item: Item) => void; cancel: () => void; membership?: () => void }) {
  const { data, run } = useInventory()
  const [baseline] = useState(item)
  const [next, setNext] = useState(() => existing ? item : { ...item, quantity: 1 })
  const [busy, setBusy] = useState(false)
  const [subcategory, setSubcategory] = useState<string>()
  const protection = useFormDraft(JSON.stringify([next, subcategory]), busy)
  const profile = next.livestock!
  const set = <K extends keyof Item>(key: K, value: Item[K]) => setNext(previous => ({ ...previous, [key]: value }))
  const update = <K extends keyof LivestockProfile>(key: K, value: LivestockProfile[K]) => set('livestock', { ...profile, [key]: value })
  return <form id="animal-edit" className="animal-editor profile-edit-form" ref={protection.form} onSubmit={async event => {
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
    <ProfileSection title="Identification"><div className="overview-card profile-form-card">
      <Field label="Animal name"><input required value={next.name} onChange={event => set('name', event.target.value)} /></Field>
      <div className="profile-fields-pair">
        <Field label="Species"><input list="livestock-species" value={profile.species} required onChange={event => update('species', event.target.value)} /></Field>
        <Field label="Breed"><input value={profile.breed} onChange={event => update('breed', event.target.value)} /></Field>
      </div>
      <datalist id="livestock-species">{species.map(value => <option key={value}>{value}</option>)}</datalist>
      <fieldset className="tracking-choice"><legend>Sex</legend>{['Female', 'Male', 'Unknown'].map(value =>
        <label key={value}><input type="radio" name="sex" checked={profile.sex === value} onChange={() => update('sex', value as typeof sexes[number])} />{value}</label>)}</fieldset>
      <Field label="Ear tag or identification"><input value={profile.tag} onChange={event => update('tag', event.target.value)} /></Field>
    </div></ProfileSection>
    <ProfileSection title="Management"><div className="overview-card profile-form-card">
      <Field label="Intended purpose"><select value={profile.purpose ?? 'Unassigned'} onChange={event => {
        const purpose = event.target.value as NonNullable<LivestockProfile['purpose']>
        update('purpose', purpose === 'Unassigned' ? undefined : purpose)
      }}>{intendedPurposes.map(value => <option key={value}>{value}</option>)}</select></Field>
      {existing && <div><span className="muted">Management group</span><div>{data.items.find(row => row.id === baseline.collectionId)?.name ?? 'Not assigned'}</div>
        {membership && (baseline.collectionId || data.items.some(row => individualCollection(row) && !row.archived && row.livestock?.species.toLowerCase() === baseline.livestock?.species.toLowerCase())) &&
          <button type="button" className="text-button" onClick={membership}>Manage group membership</button>}</div>}
      <LocationInput label="Location / pasture" value={next.location} change={value => set('location', value)} />
      {!existing && <Field label="Current animal quantity"><input type="number" min="0" max="1" required value={next.quantity ?? 1} onChange={event => set('quantity', event.target.valueAsNumber)} /></Field>}
      <SubcategorySelect groups={data.subcategories.filter(row => row.parentId === next.categoryId)} create
        value={subcategory !== undefined ? ':new:' : next.subcategoryId ?? ''} change={value => {
          setSubcategory(value === ':new:' ? '' : undefined)
          set('subcategoryId', value && value !== ':new:' ? value : null)
        }} />
      {subcategory !== undefined && <Field label="Subcategory name"><input required value={subcategory} onChange={event => setSubcategory(event.target.value)} /></Field>}
    </div></ProfileSection>
    <ProfileSection title="Birth & acquisition"><div className="overview-card profile-form-card">
      <Field label="Date of birth or hatch"><input type="date" max={localDate()} value={profile.birth} onChange={event => update('birth', event.target.value)} /></Field>
      <label className="switch"><input type="checkbox" checked={profile.estimatedBirth} onChange={event => update('estimatedBirth', event.target.checked)} /> Estimated birth date</label>
      <Field label="Acquisition date"><input type="date" max={localDate()} value={profile.acquired} onChange={event => update('acquired', event.target.value)} /></Field>
      <Field label="Acquisition method"><select value={profile.acquisition} onChange={event => update('acquisition', event.target.value as LivestockProfile['acquisition'])}>{acquisitions.map(value => <option key={value}>{value}</option>)}</select></Field>
    </div></ProfileSection>
    <ProfileSection title="Parentage"><div className="overview-card profile-form-card">
      {(['damId', 'sireId'] as const).map(key => <Field label={key === 'damId' ? 'Dam (optional)' : 'Sire (optional)'} key={key}>
        <select value={profile[key] ?? ''} onChange={event => set('livestock', { ...profile, [key]: event.target.value || undefined })}>
          <option value="">Unknown</option>{data.items.filter(row => row.id !== item.id && row.livestock?.tracking === 'Individual' &&
            (row.id === profile[key] || row.livestock.species.toLowerCase() === profile.species.toLowerCase())).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></Field>)}
    </div></ProfileSection>
    <ProfileSection title="Notes"><Field label="Animal notes"><textarea value={next.notes} onChange={event => set('notes', event.target.value)} /></Field></ProfileSection>
    <div className="actions"><button className="primary" disabled={busy}>{existing ? 'Save changes' : 'Create animal'}</button>
      <button type="button" className="secondary" onClick={() => { if (allowDiscard()) cancel() }}>Cancel</button></div>
  </form>
}
