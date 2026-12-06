import { LivestockIdentity, QuickAction, WorkspaceAction, WorkspaceRows, WorkspaceViews } from './LivestockWorkspaceUI'
import { useState } from 'react'
import { ArrowLeft, Archive, CalendarPlus, ClipboardPlus, Ellipsis, Heart, PawPrint, Scale, ShoppingBag, Tag, Trash2, Truck } from 'lucide-react'
import { EventForm } from './CalendarForms'
import { useInventory } from './context'
import { DisclosureSummary } from './DisclosureSummary'
import { GroupDeletion } from './GroupDeletion'
import { MemberManagement } from './GroupWorkspace'
import { LivestockFields, LivestockDetails, AnimalRecordForm } from './LivestockDetails'
import { LocationInput } from './Locations'
import { SubcategorySelect } from './InventorySubcategories'
import { livestockParent } from './livestock'
import { individualCollection, localDate, type Item } from './model'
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
  const [mode, setMode] = useState<'edit' | 'health' | 'weight' | 'schedule' | 'movement' | 'breeding' | 'delete' | 'more' | 'membership'>()
  const focusedKind = data.livestockRecords.find(row => row.id === recordFocus)?.kind
  const [view, setView] = useState<'Overview' | 'Care' | 'Growth' | 'History'>(focusedKind === 'health' ? 'Care' : focusedKind === 'weight' ? 'Growth' : focusedKind ? 'History' : 'Overview')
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
  const leave = () => { if (allowDiscard()) close() }
  const backLabel = fromGroup ? 'Back to group' : 'Back to Livestock'
  const choose = (next: typeof view) => {
    if (allowDiscard()) { closeMode(); setView(next) }
  }
  const more = mode === 'more'
  const groupLink = group && <button className="text-button" onClick={() => openItem(group)}>{group.name}</button>
  const report = (next: 'health' | 'weight' | 'schedule' | 'movement' | 'breeding') => {
    if (!allowDiscard()) return
    setView(next === 'weight' ? 'Growth' : next === 'health' || next === 'schedule' ? 'Care' : 'History')
    setMode(next)
  }
  if (!existing || mode === 'edit') return <div className="animal-workspace livestock-workspace">
    <LivestockIdentity name={existing ? 'Edit animal' : 'Add livestock'} subtitle={existing ? item.name : undefined}
      icon={PawPrint} back={existing ? () => { if (allowDiscard()) closeMode() } : leave} backLabel={existing ? 'Back to profile' : backLabel} />
    <AnimalEditor item={item} existing={existing} cancel={existing ? closeMode : close}
      saved={next => { if (!existing) created(next); closeMode() }} />
  </div>
  if (mode === 'schedule' || mode === 'health' || mode === 'weight' || mode === 'movement' || mode === 'breeding' || mode === 'membership') {
    const title = { schedule: 'Schedule care', health: 'Record care', weight: 'Record weight', movement: 'Record life-cycle event', breeding: 'Record breeding', membership: 'Manage group membership' }[mode]
    return <div className="livestock-workspace livestock-editor">
      <LivestockIdentity name={title} subtitle={item.name} icon={PawPrint} back={() => { if (allowDiscard()) closeMode() }} backLabel="Back to profile" />
      {mode === 'membership' ? <MemberManagement item={item} blocked={false} onEditing={open => { setMoving(open); if (!open) closeMode() }} startOpen /> :
        mode === 'schedule' ? <EventForm date={localDate()} animal={item} close={closeMode} standalone /> :
        <AnimalRecordForm key={mode} item={item} kind={mode} close={closeMode} />}
    </div>
  }
  return <div className="animal-workspace livestock-workspace">
    <LivestockIdentity name={item.name} back={leave} backLabel={backLabel} icon={PawPrint} edit={() => show('edit')} disabled={moving}
      subtitle={[profile.species, profile.breed, profile.sex !== 'Unknown' && profile.sex].filter(Boolean).join(' · ')}
      status={<><span>{item.archived ? 'Archived' : profile.lifeStatus}</span>{profile.purpose && <span>{profile.purpose}</span>}</>} />
    <dl className="workspace-metrics">
      <div><dt>Latest weight</dt><dd>{weight?.kind === 'weight' ? weight.weight + ' ' + weight.unit : 'Not recorded'}</dd></div>
      {age !== null && age >= 0 && <div><dt>Age{profile.estimatedBirth ? ' (estimated)' : ''}</dt>
        <dd>{age < 60 ? age + ' days' : age < 730 ? Math.floor(age / 30.4375) + ' months' : Math.floor(age / 365.25) + ' years'}</dd></div>}
    </dl>
    <div className="workspace-quick">
      <QuickAction icon={ClipboardPlus} label="Care" name="Record care" run={() => report('health')} disabled={moving} />
      <QuickAction icon={Scale} label="Weight" name="Record weight" run={() => report('weight')} disabled={moving} />
      <QuickAction icon={CalendarPlus} label="Schedule" name="Schedule care" run={() => report('schedule')} disabled={moving || !active} />
      <QuickAction icon={Ellipsis} label="More" name="More actions" expanded={more} run={() => show('more')} />
    </div>
    {more && <section className="workspace-menu" aria-label="More actions">
      <h2>Animal management</h2><div className="overview-card">
        {profile.sex !== 'Male' && <WorkspaceAction icon={Heart} run={() => report('breeding')}>Record breeding</WorkspaceAction>}
        <WorkspaceAction icon={Truck} run={() => report('movement')}>Record life-cycle event</WorkspaceAction>
        {active && (group || data.items.some(row => individualCollection(row) && !row.archived && row.livestock?.species.toLowerCase() === profile.species.toLowerCase())) &&
          <WorkspaceAction icon={Tag} run={() => show('membership')}>Manage group membership</WorkspaceAction>}
      </div><h2>Financial</h2><div className="overview-card">
        <WorkspaceAction icon={ShoppingBag} run={() => openTransactions({ mode: 'record', itemId: item.id })}>Record a completed purchase</WorkspaceAction>
        <WorkspaceAction icon={Tag} run={() => openTransactions({ mode: 'sale', itemId: item.id })}>Record a sale</WorkspaceAction>
      </div><h2>Record management</h2><div className="overview-card">
        <WorkspaceAction icon={Archive} run={() => { if (allowDiscard() && confirm(item.archived ? 'Restore this animal?' : 'Archive this animal?')) {
          void run(() => db.changeItem(item, 'toggle-archived'), item.archived ? 'Animal restored.' : 'Animal archived.').then(ok => { if (ok) closeMode() })
        } }}>{item.archived ? 'Restore animal' : 'Archive animal'}</WorkspaceAction>
        <WorkspaceAction icon={Trash2} danger run={() => show('delete')}>Delete animal</WorkspaceAction>
      </div>
    </section>}
    {mode === 'delete' && <GroupDeletion item={item} close={closeMode} deleted={close} />}
    <WorkspaceViews views={['Overview', 'Care', 'Growth', 'History']} selected={view} choose={choose} label="Animal views" />
    {view === 'Overview' && <section className="workspace-section"><h2>Animal details</h2>
      <WorkspaceRows rows={[
        ...(profile.tag ? [['Identification', profile.tag] as [string, string]] : []),
        ...(item.location ? [['Location', item.location] as [string, string]] : []),
        ...(groupLink ? [['Management group', groupLink] as const] : []),
        ...(profile.birth ? [['Born', profile.birth] as [string, string]] : []),
        ...(profile.acquired || item.acquiredOn ? [['Acquired', profile.acquired || item.acquiredOn] as [string, string]] : []),
        ...(origin ? [[item.origin?.kind ?? 'Origin', <button className="text-button" onClick={() => openItem(origin)}>{origin.name}</button>] as const] : []),
        ...(['damId', 'sireId'] as const).flatMap(key => {
          const parent = data.items.find(row => row.id === profile[key])
          return parent ? [[key === 'damId' ? 'Dam' : 'Sire', <button className="text-button" onClick={() => openItem(parent)}>{parent.name}</button>] as const] : []
        }),
        ...(item.notes ? [['Notes', item.notes] as [string, string]] : []),
      ]} />
    </section>}
    {view === 'Care' && <><CareSchedule itemId={item.id} /><Withdrawals itemId={item.id} /></>}
    {view !== 'Overview' && <LivestockDetails key={view} item={item} view={view} focus={recordFocus} />}
    {view === 'History' && <>
      {!!item.groupTransfers?.length && <section className="overview-card"><h2>Group membership</h2>
        <ul className="plain-list">{item.groupTransfers.map((move, index) => <li key={index}>
          {move.at.slice(0, 10)} · {data.items.find(row => row.id === move.from)?.name ?? 'No group'} → {data.items.find(row => row.id === move.to)?.name ?? 'No group'}
        </li>)}</ul></section>}
      <div className="overview-card"><WorkspaceAction icon={ShoppingBag} run={() => openTransactions({ mode: 'history', itemId: item.id })}>Purchase history</WorkspaceAction>
        <WorkspaceAction icon={Tag} run={() => openTransactions({ mode: 'sales', itemId: item.id })}>Sales history</WorkspaceAction></div>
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
    <h2>Identification</h2><Field label="Item name"><input required value={next.name} onChange={event => set('name', event.target.value)} /></Field>
    <div className="form-grid"><LivestockFields value={profile} change={value => set('livestock', value)} />
      <LocationInput value={next.location} change={value => set('location', value)} />
    </div>
    <details><DisclosureSummary>Additional details</DisclosureSummary><h3>Origin and parentage</h3><div className="form-grid">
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
    </div></details>
    <Field label="Animal notes"><textarea value={next.notes} onChange={event => set('notes', event.target.value)} /></Field>
    <div className="actions"><button className="primary" disabled={busy}>{existing ? 'Save changes' : 'Create animal'}</button>
      <button type="button" className="secondary" onClick={() => { if (allowDiscard()) cancel() }}>Cancel</button></div>
  </form>
}
