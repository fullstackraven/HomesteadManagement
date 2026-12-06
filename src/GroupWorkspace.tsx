import { ProfileFinancial } from './ProfileFinancial'
import { dateLabel } from './dates'
import { ProfileEditorHeader, QuickAction, WorkspaceAction, ProfileDashboard, ProfileFacts, ProfileHeader, ProfileSection } from './LivestockWorkspaceUI'
import { BatchWeights } from './BatchWeights'
import { CareSchedule } from './LivestockCare'
import { GroupDetails, GroupHistory, GroupService, RenameMembers } from './GroupForms'
import { GroupDeletion } from './GroupDeletion'
import { EventForm } from './CalendarForms'
import { AnimalRecordForm, LivestockRecords } from './LivestockDetails'
import { ServiceCorrection } from './ServiceCorrection'
import { TrackingEditor } from './InventoryTracking'
import { InventoryRowActions } from './InventoryRowActions'
import { DisclosureSummary } from './DisclosureSummary'
import { LocationInput } from './Locations'
import { inventorySearchText } from './inventorySearch'
import { BatchAction } from './BatchAction'
import { useState } from 'react'
import { Archive, ArrowLeft, CalendarPlus, ChevronRight, ClipboardPlus, Layers, Minus, PawPrint, Plus, Scale, Search, Trash2, Truck } from 'lucide-react'
import { useInventory } from './context'
import { MemberNames } from './MemberNames'
import { nextMemberNumber, numberedNames, suggestedMemberName } from './inventoryGroups'
import { activeLivestock, activePurposeCounts, intendedPurposes, type IntendedPurpose } from './livestock'
import { individualCollection, localDate, originKinds, type GroupOrigin, type Item, type Service } from './model'
import { db } from './storage'
import { Field } from './ui'
import { allowDiscard, useFormDraft } from './unsaved'

const normalized = (value = '') => value.trim().toLowerCase()
const compatible = (a: Item, b: Item) => a.type === b.type &&
  (a.type !== 'Livestock' || normalized(a.livestock?.species) === normalized(b.livestock?.species))
const active = (item: Item) => item.type === 'Livestock' ? activeLivestock(item) :
  !item.archived && item.status === 'Owned' && item.quantity === 1

export function GroupWorkspace({ item, back, openMember, recordFocus, returnTo }: {
  item: Item; back: () => void; openMember: (item: Item) => void; recordFocus?: string; returnTo: string
}) {
  const { data, run, openTransactions } = useInventory()
  const [panel, setPanel] = useState<'stock' | 'existing' | 'batch' | 'convert' | 'purpose' | 'lifecycle' | 'move' | 'rename' | 'edit' | 'delete' | 'schedule' | 'record' | 'weight' | 'movement' | 'breeding' | 'group-weight'>()
  const livestock = !!item.livestock
  const [operations, setOperations] = useState(false)
  const [action, setAction] = useState('Sale')
  const [filter, setFilter] = useState<IntendedPurpose>()
  const [service, setService] = useState<Service>()
  const [stockOperation, setStockOperation] = useState<'count' | 'increase' | 'decrease'>('count')
  const [swipedMember, setSwipedMember] = useState('')
  const [search, setSearch] = useState('')
  const [history, showHistory] = useState(false)
  const [selection, setSelection] = useState<Item[]>([])
  const [selecting, setSelecting] = useState(false)
  const [destination, setDestination] = useState('')
  const [busy, setBusy] = useState(false)
  const transferDraft = useFormDraft(undefined, busy)
  const [limit, setLimit] = useState(50)
  const converted = individualCollection(item)
  const managed = data.items.filter(unit => unit.collectionId === item.id)
  const purposes = activePurposeCounts(managed)
  const historical = data.items.filter(unit => unit.collectionId === item.id || unit.origin?.groupId === item.id ||
    unit.groupTransfers?.some(change => change.from === item.id || change.to === item.id))
  const former = historical.filter(unit => unit.collectionId !== item.id || !active(unit))
  const members = (history ? former : managed.filter(unit => active(unit) && (!filter || (unit.livestock?.purpose ?? 'Unassigned') === filter))).filter(unit =>
    (inventorySearchText(unit, data).includes(normalized(search)) || unit.id.toLowerCase() === normalized(search))).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }) || a.id.localeCompare(b.id))
  const activeCount = converted ? managed.filter(active).length : item.quantity
  const eligible = members.filter(unit => unit.collectionId === item.id && active(unit))
  const destinations = data.items.filter(group =>
    group.id !== item.id && !group.archived && group.status !== 'Not Applicable' && individualCollection(group) && compatible(item, group))
  const groupServices = data.services.filter(record => record.itemId === item.id)
  const editable = !item.archived && item.status !== 'Not Applicable' && (!item.livestock || item.livestock.lifeStatus === 'Active')
  const adjustStock = (operation: typeof stockOperation) => {
    setStockOperation(operation)
    selectPanel('stock')
  }
  const closePanel = () => setPanel(undefined)
  const selectPanel = (next: typeof panel) => { if (allowDiscard()) setPanel(panel === next ? undefined : next) }
  const done = () => { setSelection([]); setSelecting(false); setDestination(''); closePanel() }
  const batch = (next: string) => {
    if (!allowDiscard()) return
    setAction(next)
    setPanel('lifecycle')
  }
  const choosePurpose = (purpose: IntendedPurpose) => {
    if (!allowDiscard()) return
    closePanel()
    showHistory(false)
    setFilter(filter === purpose ? undefined : purpose)
    setSelection([])
    setLimit(50)
  }
  const leave = () => { if (allowDiscard()) back() }
  const add = () => {
    if (!allowDiscard()) return
    showHistory(false); setSelecting(false); setSelection([]); setOperations(false)
    setPanel(converted ? 'batch' : 'stock')
    requestAnimationFrame(() => document.querySelector('.members-heading, .group-count-editor')?.scrollIntoView({ block: 'start' }))
  }
  const purposeRows = intendedPurposes.filter(purpose => purposes.has(purpose))
  const memberIds = historical.map(member => member.id)
  const groupSales = livestock ? data.sales.filter(row => !row.batch?.voided && (row.itemId === item.id ||
    (row.itemId && memberIds.includes(row.itemId)) || row.batch?.members.some(member => memberIds.includes(member.itemId))))
    .map(row => ({ id: 'sale-' + row.id, date: row.date,
      title: (row.batch ? 'Batch sale' : row.adjusted ? 'Sold' : 'Sale recorded') + ' · ' + row.itemName })) : []
  const breeds = new Set(managed.filter(active).map(member => member.livestock?.breed).filter(Boolean))
  const focusMembers = () => {
    if (!allowDiscard()) return
    closePanel(); showHistory(false); setSelecting(true); setOperations(true); setLimit(50)
    requestAnimationFrame(() => document.querySelector('.members-heading')?.scrollIntoView({ block: 'start' }))
  }
  const careForm = (next: 'record' | 'schedule') => {
    if (!allowDiscard()) return
    setPanel(next)
    requestAnimationFrame(() => document.querySelector('[aria-label="Health & care"]')?.scrollIntoView({ block: 'start' }))
  }
  const archived = () => { if (allowDiscard() && confirm(item.archived ? 'Restore this group?' : 'Archive this group? Member records stay in inventory.')) void run(() => db.changeItem(item, 'toggle-archived'), item.archived ? 'Group restored.' : 'Group archived.').then(ok => { if (ok) closePanel() }) }
  const deleteGroup = () => { selectPanel('delete'); requestAnimationFrame(() => document.querySelector('[aria-label="Review deletion"]')?.scrollIntoView({ block: 'nearest' })) }
  if (livestock && panel === 'edit') return <div className="livestock-workspace">
    <ProfileEditorHeader title="Edit group" name={item.name} form="group-edit" cancel={() => { if (allowDiscard()) closePanel() }} backLabel="Back to group" />
    <GroupDetails item={item} close={closePanel} />
  </div>
  return <>
    {!livestock && <><button className="text-button" onClick={leave}><ArrowLeft size={18} /> Back to {returnTo}</button>
      <div className="title-line"><h1>{item.name}</h1><button className="secondary" onClick={() => selectPanel('edit')}>Edit</button></div>
      {panel === 'edit' && <GroupDetails item={item} close={closePanel} />}</>}
    <section className={livestock ? 'group-workspace livestock-workspace unified-profile' : 'panel group-workspace'}>
      {livestock ? <>
        <ProfileHeader name={item.name} back={leave} backLabel={'Back to ' + returnTo} edit={() => selectPanel('edit')}
          status={item.archived ? 'Archived livestock group' : item.livestock?.lifeStatus === 'Active' ? 'Active livestock group' : item.livestock?.lifeStatus ?? 'Livestock group'} />
        <ProfileDashboard title="Group details" icon={Layers}
          primary={[
            ['Species', item.livestock?.species], ['Breed', breeds.size > 1 ? 'Mixed' : item.livestock?.breed || [...breeds][0]],
            ['Active animals', <strong className="group-quantity">{activeCount ?? 'Unknown'}</strong>],
            ['Purpose', purposeRows.length === 1 && purposeRows[0] !== 'Unassigned' ? <button className="text-button"
              aria-label={purposeRows[0] + ' ' + purposes.get(purposeRows[0])} aria-pressed={filter === purposeRows[0]} onClick={() => choosePurpose(purposeRows[0])}>{purposeRows[0]}</button> : undefined],
          ]} secondary={[
            ['Tracking method', converted ? 'Individual' : 'Quantity'], ['Former members', former.length],
            ['Location', item.location],
            ['Born', item.livestock?.birth && dateLabel(item.livestock.birth, { dateStyle: 'medium' })],
            ['Acquired', item.livestock?.acquired && dateLabel(item.livestock.acquired, { dateStyle: 'medium' })],
          ]}>
          {purposeRows.length > 1 && <div className="profile-purpose">
            <h3>Purpose distribution</h3><div className="profile-purpose-bar" aria-hidden="true">{purposeRows.map(purpose =>
              <span key={purpose} style={{ flexGrow: purposes.get(purpose) }} />)}</div>
            <ProfileFacts rows={purposeRows.map(purpose => [purpose,
              <button className="text-button" aria-label={purpose + ' ' + purposes.get(purpose)} aria-pressed={filter === purpose} onClick={() => choosePurpose(purpose)}>{purposes.get(purpose)}</button>])} />
          </div>}
        </ProfileDashboard>
        <div className="workspace-quick profile-quick">
          <QuickAction icon={Plus} label={converted ? 'Add members' : 'Adjust quantity'} run={add} disabled={!editable} />
          <QuickAction icon={ClipboardPlus} label="Record care" name="Record group care" run={() => careForm('record')} />
          <QuickAction icon={CalendarPlus} label="Schedule care" name="Schedule group care" disabled={!editable} run={() => careForm('schedule')} />
        </div>
      </> : <p className="muted">{converted ? `${activeCount} active ${activeCount === 1 ? 'member' : 'members'}` : 'Quantity tracking'}</p>}
      {!livestock && panel === 'delete' && <GroupDeletion item={item} close={closePanel} deleted={back} />}
        {!converted && <>
          {!livestock && <div className="overview-card quantity-overview">
            <small>{livestock ? 'Current population · Quantity tracking' : 'Quantity owned'}</small>
            <div className="quantity-balance">
              {editable && item.type !== 'Livestock' && activeCount !== null && <button className="secondary member-add" aria-label="Decrease stock"
                disabled={activeCount <= 0} onClick={() => adjustStock('decrease')}><Minus size={18} /></button>}
              <strong className="group-quantity">{activeCount ?? 'Unknown'}</strong>
              {editable && item.type !== 'Livestock' && activeCount !== null && <button className="secondary member-add" aria-label="Increase stock"
                onClick={() => adjustStock('increase')}><Plus size={18} /></button>}
            </div>
            {editable && !livestock && <button className="text-button" onClick={() => adjustStock('count')}>Adjust quantity</button>}
            {!livestock && item.location && <div className="line quantity-location"><strong>Location</strong><span>{item.location}</span></div>}
          </div>}
          {panel === 'stock' && (item.livestock ? <div className="group-count-editor"><GroupDetails item={item} countOnly close={closePanel} /></div> :
            <div className="overview-card"><TrackingEditor item={item} editor="stock" initialOperation={stockOperation} close={closePanel} /></div>)}
          {!livestock && !!item.stockAdjustments?.length && <details className="overview-card quantity-history"><DisclosureSummary>Quantity history</DisclosureSummary><ul className="plain-list">
            {[...item.stockAdjustments].reverse().map(row => <li key={row.id}>{row.reason} · {row.before ?? 'Unknown'} → {row.after}</li>)}
          </ul></details>}
        </>}
        {converted && !livestock && item.location && <p>{item.location}</p>}
        {!converted && !livestock && panel !== 'convert' && editable && item.quantity !== null && item.quantity <= 100 &&
          <button className="text-button" onClick={() => selectPanel('convert')}>Track individually <ChevronRight size={17} /></button>}
        {!converted && editable && item.type !== 'Livestock' && item.quantity === null && item.status !== 'Owned' &&
          <button className="text-button" onClick={() => void run(() => db.enableEmptyEquipmentGroup(item), 'Equipment group enabled.')}>Track individually</button>}
        {!converted && (item.quantity === null || item.quantity > 100) && <p className="muted">Individual tracking requires a recorded count of up to 100.</p>}
        {panel === 'convert' && <section className="group-inline"><h2>Track individually</h2><BatchEditor item={item} convert close={closePanel} /></section>}
        {converted && <>
          <div className="title-line members-heading"><h2>{livestock ? 'Members · ' + (history ? former.length : activeCount) : 'Members'}</h2><div className="actions">
            {editable && !livestock && <button className="primary member-add" aria-label="Add members" disabled={busy} onClick={() => { if (allowDiscard()) { setSelecting(false); setSelection([]); showHistory(false); setPanel(panel === 'batch' || panel === 'existing' ? undefined : 'batch') } }}><Plus size={18} aria-hidden="true" /></button>}
            {editable && !history && <button className="secondary" disabled={busy} onClick={() => { if (allowDiscard()) { closePanel(); setSelecting(!selecting); setSelection([]); setDestination(''); setOperations(false) } }}>{selecting ? 'Done' : 'Select'}</button>}
          </div></div>
          {(panel === 'batch' || panel === 'existing') && <section className={livestock ? "overview-card group-inline workspace-members-editor" : "group-inline"}>
            {livestock && <h3>Add members</h3>}<div className="tracking-choice"><button aria-pressed={panel === 'batch'} onClick={() => { if (panel !== 'batch') selectPanel('batch') }}>Create new</button>
              <button aria-pressed={panel === 'existing'} onClick={() => { if (panel !== 'existing') selectPanel('existing') }}>Add existing</button></div>
            {panel === 'batch' ? <BatchEditor item={item} convert={false} close={closePanel} /> : <AddExisting item={item} close={closePanel} />}
          </section>}
          {(!livestock || former.length > 0) && <div className="tracking-choice" aria-label="Member view">
            {[false, true].map(value => <button key={String(value)} type="button" aria-pressed={history === value} disabled={busy}
              onClick={() => { if (allowDiscard()) { closePanel(); showHistory(value); setSelection([]); setSelecting(false); setLimit(50) } }}>{value ? `History (${former.length})` : 'Active'}</button>)}
          </div>}
          <label className="search"><Search size={18} aria-hidden="true" /><input type="search" aria-label="Search members" placeholder="Search members" disabled={busy} value={search} onChange={event => { if (allowDiscard()) { closePanel(); setSearch(event.target.value); setSelection([]); setLimit(50) } }} /></label>
          {selecting && <>
            <p aria-live="polite">{selection.length} selected</p>
            <div className="actions">
              <button className="secondary" aria-label="Select all active matching members" disabled={busy || !!panel || !eligible.length} onClick={() => setSelection(eligible)}>Select all</button>
              <button className="secondary" disabled={busy || !!panel || !selection.length} onClick={() => setSelection([])}>Deselect all</button>
            </div>
          </>}
          {livestock && !!selection.length && <button className="secondary" aria-expanded={operations} onClick={() => setOperations(!operations)}>Batch actions</button>}
          {!!selection.length && (!livestock || operations) && <div className={livestock ? 'overview-card workspace-batch-menu' : 'group-toolbar'} role="group" aria-label="Selected member actions">
            {item.livestock && <>
              <button aria-label="Assign intended purpose" onClick={() => selectPanel('purpose')}>Purpose</button>
              <button aria-label="Record sale" onClick={() => batch('Sale')}>Sale</button>
              <button aria-label="Record departure" onClick={() => batch('Butchering')}>Departure</button>
              <button aria-label="Record treatment" onClick={() => batch('Treatment')}>Treatment</button>
              <button aria-label="Record member weights" onClick={() => selectPanel('weight')}>Weight</button>
            </>}
            <button aria-label="Move members" onClick={() => selectPanel('move')}>Move</button>
            <button aria-label="Assign location" onClick={() => batch('Location')}>Location</button>
            <button aria-label="Rename members" onClick={() => selectPanel('rename')}>Rename</button>
            {!item.livestock && <button aria-label="Update equipment" onClick={() => batch('Service')}>Equipment</button>}
          </div>}
          {!!selection.length && panel === 'lifecycle' && <BatchAction key={action} initialAction={action} group={item} members={selection} close={done} />}
          {!!selection.length && panel === 'weight' && <BatchWeights members={selection} cancel={closePanel} done={done} />}
          {!!selection.length && panel === 'purpose' && <PurposeEditor members={selection} close={closePanel} done={done} />}
          {!!selection.length && panel === 'rename' && <RenameMembers group={item} members={selection} close={closePanel} done={done} />}
          {!!selection.length && panel === 'move' &&
          <form ref={transferDraft.form} onSubmit={async event => {
            event.preventDefault()
            if (busy || !destination) return
            const target = destinations.find(group => group.id === destination)
            if (!target && destination !== ':none:') return
            setBusy(true)
            try {
              if (await run(() => db.transferGroupMembers(selection, target ?? null), 'Management group updated.')) {
                transferDraft.commit()
                setSelection([]); setSelecting(false); setDestination('')
              }
            } finally { setBusy(false) }
          }}>
            <Field label="Destination management group"><select value={destination} onChange={event => setDestination(event.target.value)}>
              <option value="">Choose a group</option><option value=":none:">No management group</option>
              {destinations.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
            </select></Field>
            <button className="primary" disabled={busy || !destination}>Move selected members</button>
          </form>}
          {!members.length && <p className="muted">No members match.</p>}
          <ul className="plain-list overview-card member-list">{members.slice(0, limit).map(member => <li key={member.id}><InventoryRowActions item={member} open={swipedMember === member.id} setOpen={open => setSwipedMember(open ? member.id : '')}><div className="line group-member-row">
            <button className="group-member-link" aria-label={member.name} onClick={() => openMember(member)}>
              {member.type === 'Livestock' ? <PawPrint size={18} aria-hidden="true" /> : <Layers size={18} aria-hidden="true" />}
              <span>{member.name}{(history || member.livestock?.tag || (member.livestock?.purpose && member.livestock.purpose !== 'Unassigned')) && <small>{[history && (member.archived ? 'Archived' : member.collectionId !== item.id ? 'Former member' : member.livestock?.lifeStatus ?? member.status), member.livestock?.tag, member.livestock?.purpose !== 'Unassigned' && member.livestock?.purpose].filter(Boolean).join(' · ')}</small>}</span>{(!selecting || !livestock) && <ChevronRight size={16} aria-hidden="true" />}
            </button>
            {selecting && <input type="checkbox" aria-label={'Select ' + member.name}
              checked={selection.some(unit => unit.id === member.id)} disabled={busy || !!panel || member.collectionId !== item.id || !active(member)}
              onChange={event => setSelection(event.target.checked ? [...selection, member] : selection.filter(unit => unit.id !== member.id))} />}
          </div></InventoryRowActions></li>)}</ul>
          {members.length > limit && <button className="secondary" onClick={() => setLimit(limit + 50)}>Show more members</button>}

        </>}
        {livestock && <>
          <ProfileSection title="Health & care" action={<button className="text-button" onClick={() => careForm('record')}>+ Record</button>}>
            {panel === 'schedule' && <section className="overview-card livestock-editor"><h3>Schedule care</h3><EventForm date={localDate()} animal={item} close={closePanel} standalone /></section>}
            {panel === 'record' && <AnimalRecordForm item={item} kind="health" close={closePanel} />}
            <div className="overview-card profile-dashboard"><h3>Upcoming care</h3><CareSchedule itemId={item.id} embedded />
              <h3>Treatment history</h3><LivestockRecords item={item} kind="health" focus={recordFocus} members={memberIds} /></div>
          </ProfileSection>
          <ProfileSection title="Weight & growth"><div className="overview-card profile-dashboard">
            {panel === 'group-weight' && <AnimalRecordForm item={item} kind="weight" close={closePanel} />}
            <LivestockRecords item={item} kind="weight" focus={recordFocus} members={memberIds} />
            {editable && converted && <WorkspaceAction icon={Scale} run={focusMembers}>Select members to weigh</WorkspaceAction>}
            <WorkspaceAction icon={Scale} run={() => selectPanel('group-weight')}>Record group weight</WorkspaceAction>
          </div></ProfileSection>
          <ProfileSection title="Breeding & reproduction"><div className="overview-card profile-dashboard">
            {panel === 'breeding' && <AnimalRecordForm item={item} kind="breeding" close={closePanel} />}
            <LivestockRecords item={item} kind="breeding" focus={recordFocus} />
            <WorkspaceAction icon={ClipboardPlus} run={() => selectPanel('breeding')}>Record breeding</WorkspaceAction>
          </div></ProfileSection>
          <ProfileFinancial item={item} members={historical} acquired={item.livestock?.acquired} allowEntries={editable && !converted} />
          <ProfileSection title="Group history"><div className="overview-card profile-dashboard">
            <ProfileFacts rows={[[ 'Former members', former.length ]]} />
            {panel === 'movement' && <AnimalRecordForm item={item} kind="movement" close={closePanel} />}
            <LivestockRecords item={item} kind="movement" focus={recordFocus} events={groupSales} />
            <GroupHistory item={item} members={historical} visible />
            <WorkspaceAction icon={Truck} run={() => selectPanel('movement')}>Record lifecycle event</WorkspaceAction>
          </div></ProfileSection>
          <ProfileSection title="Notes" action={<button className="text-button" onClick={() => selectPanel('edit')}>Edit notes</button>}>
            <p className="overview-card profile-notes">{item.notes || 'No notes recorded.'}</p>
          </ProfileSection>
          <ProfileSection title="Manage group"><div className="overview-card profile-dashboard">
            {editable && converted && <WorkspaceAction icon={Plus} run={add}>Manage membership</WorkspaceAction>}
            {editable && !converted && item.quantity !== null && item.quantity <= 100 && panel !== 'convert' &&
              <WorkspaceAction icon={Layers} run={() => { selectPanel('convert'); requestAnimationFrame(() => document.querySelector('.group-inline')?.scrollIntoView({ block: 'start' })) }}>Track individually</WorkspaceAction>}
            <WorkspaceAction icon={Archive} run={archived}>{item.archived ? 'Restore group' : 'Archive group'}</WorkspaceAction>
            <WorkspaceAction icon={Trash2} danger run={deleteGroup}>Delete group</WorkspaceAction>
          </div>{panel === 'delete' && <GroupDeletion item={item} close={closePanel} deleted={back} />}</ProfileSection>
        </>}
        {!livestock && <section className="overview-card group-inline">
          <h2>Group activity</h2>
          <div className="group-toolbar">
            {(item.livestock || item.type === 'Equipment & assets') && <button onClick={() => selectPanel('record')}>Record</button>}
            {editable && <button onClick={() => selectPanel('schedule')}>Schedule</button>}
            {editable && !converted && <>
              <button onClick={() => openTransactions({ mode: 'record', itemId: item.id })}>Record a completed purchase</button>
              <button onClick={() => openTransactions({ mode: 'sale', itemId: item.id })}>Record a sale</button>
            </>}
            <button onClick={() => openTransactions({ mode: 'history', itemId: item.id })}>Purchases</button>
            <button onClick={() => openTransactions({ mode: 'sales', itemId: item.id })}>Sales</button>
          </div>
          {panel === 'schedule' && <EventForm date={localDate()} animal={item.livestock ? item : undefined}
            initial={item.livestock ? undefined : { itemId: item.id, type: item.type === 'Equipment & assets' ? 'Maintenance' : 'Other' }} close={closePanel} />}
          {panel === 'record' && item.type === 'Equipment & assets' && <GroupService item={item} close={closePanel} />}
          {!!groupServices.length && <details><DisclosureSummary>Service history · {groupServices.length}</DisclosureSummary>
            <ul className="plain-list">{groupServices.map(row => <li key={row.id}><button className="text-button" onClick={() => { if (allowDiscard()) setService(row) }}>{row.date} · {row.notes || 'Equipment service'}</button></li>)}</ul>
          </details>}
          {service && <ServiceCorrection item={item} record={service} close={() => setService(undefined)} />}
          <GroupHistory item={item} members={historical} />
        </section>}
        {!livestock && <div className="group-toolbar">
          <button onClick={() => { if (allowDiscard() && confirm(item.archived ? 'Restore this group?' : 'Archive this group? Member records stay in inventory.')) void run(() => db.changeItem(item, 'toggle-archived'), item.archived ? 'Group restored.' : 'Group archived.') }}>{item.archived ? 'Restore' : 'Archive'}</button>
          <button className="danger" onClick={() => { selectPanel('delete'); requestAnimationFrame(() => document.querySelector('[aria-label="Review deletion"]')?.scrollIntoView({ block: 'nearest' })) }}>Delete</button>
        </div>}
      </section>
  </>
}

function AddExisting({ item, close }: { item: Item; close: () => void }) {
  const { data, run } = useInventory()
  const [destination] = useState(item)
  const [selected, setSelected] = useState<Item[]>([])
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(undefined, busy, selected.length > 0)
  const matches = data.items.filter(row => row.id !== item.id && row.collectionId !== item.id && !row.catalog &&
    !row.trackingMode && active(row) && row.quantity === 1 && compatible(row, item) &&
    (row.type !== 'Livestock' || row.livestock?.tracking === 'Individual') && inventorySearchText(row, data).includes(normalized(search)))
  return <form className="overview-card" ref={draft.form} onSubmit={async event => {
    event.preventDefault()
    if (busy || !selected.length) return
    if (selected.some(row => row.collectionId) && !window.confirm('Move selected members from their current groups? Their origin and history will be preserved.')) return
    setBusy(true)
    try {
      if (await run(() => db.transferGroupMembers(selected, destination), 'Members added.')) { draft.commit(); close() }
    } finally { setBusy(false) }
  }}>
    <input type="search" aria-label="Find compatible members" placeholder="Find compatible members" value={search} onChange={event => setSearch(event.target.value)} />
    {!matches.length && <p className="muted">No compatible members found.</p>}
    <ul className="plain-list">{matches.slice(0, 50).map(row => <li key={row.id}><label className="switch">
      <input type="checkbox" checked={selected.some(member => member.id === row.id)} onChange={event =>
        setSelected(event.target.checked ? [...selected, row] : selected.filter(member => member.id !== row.id))} />
      {row.name}{row.collectionId && ' · ' + (data.items.find(group => group.id === row.collectionId)?.name ?? 'Another group')}
    </label></li>)}</ul>
    {matches.length > 50 && <p className="muted">Search to narrow the list.</p>}
    <button className="primary" disabled={busy || !selected.length}>Add selected ({selected.length})</button>
  </form>
}

function PurposeEditor({ members, close, done }: { members: Item[]; close: () => void; done: () => void }) {
  const { run } = useInventory()
  const [purpose, setPurpose] = useState<IntendedPurpose | ''>(() => {
    const first = members[0]?.livestock?.purpose ?? 'Unassigned'
    return members.every(member => (member.livestock?.purpose ?? 'Unassigned') === first) ? first : ''
  })
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(undefined, busy)
  return <form className="panel" ref={draft.form} onSubmit={async event => {
    event.preventDefault()
    if (busy || !purpose) return
    setBusy(true)
    try {
      if (await run(() => db.assignLivestockPurpose(members, purpose), 'Intended purpose updated.')) {
        draft.commit()
        done()
      }
    } finally { setBusy(false) }
  }}>
    <p>{members.length} selected {members.length === 1 ? 'animal' : 'animals'}. Each animal stays active.</p>
    <details><DisclosureSummary>Review selected animals</DisclosureSummary><ul className="plain-list">
      {members.map(member => <li key={member.id}>{member.name}</li>)}
    </ul></details>
    <Field label="Intended purpose"><select value={purpose} onChange={event => setPurpose(event.target.value as IntendedPurpose | '')}>
      <option value="" disabled>Choose a purpose</option>
      {intendedPurposes.map(value => <option key={value}>{value}</option>)}
    </select></Field>
    <div className="actions">
      <button className="primary" disabled={busy || !members.length || !purpose}>Save intended purpose</button>
      <button className="secondary" type="button" onClick={() => { if (allowDiscard()) close() }}>Cancel</button>
    </div>
  </form>
}

export function MemberManagement({ item, blocked, onEditing, startOpen = false }: { item: Item; blocked: boolean; onEditing: (open: boolean) => void; startOpen?: boolean }) {
  const { data, run } = useInventory()
  const [expected, setExpected] = useState<Item | undefined>(startOpen ? item : undefined)
  const [destination, setDestination] = useState('')
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(undefined, busy)
  const groups = data.items.filter(group => group.id !== item.collectionId && individualCollection(group) &&
    !group.archived && group.status !== 'Not Applicable' && compatible(item, group))
  if (!expected && (!active(item) || item.catalog || item.trackingMode ||
      (!item.collectionId && !groups.length) || (item.type === 'Livestock' && item.livestock?.tracking !== 'Individual'))) return null
  const close = () => { setExpected(undefined); setDestination(''); onEditing(false) }
  return expected ? <form className="panel" ref={draft.form} onSubmit={async event => {
    event.preventDefault()
    if (busy || !destination) return
    const target = groups.find(group => group.id === destination)
    if (!target && destination !== ':none:') return
    setBusy(true)
    try {
      if (await run(() => db.transferGroupMembers([expected], target ?? null), 'Management group updated.')) {
        draft.commit(); close()
      }
    } finally { setBusy(false) }
  }}>
    <Field label="Management destination"><select value={destination} onChange={event => setDestination(event.target.value)} required>
      <option value="">Choose a group</option>
      {item.collectionId && <option value=":none:">No management group</option>}
      {groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
    </select></Field>
    <div className="actions">
      <button className="primary" disabled={busy}>Save management group</button>
      <button className="secondary" type="button" onClick={() => { if (allowDiscard()) close() }}>Cancel</button>
    </div>
  </form> : <button className="secondary" disabled={blocked} onClick={() => {
    if (allowDiscard()) { setExpected(item); onEditing(true) }
  }}>Change management group</button>
}

function BatchEditor({ item, convert, close }: { item: Item; convert: boolean; close: () => void }) {
  const { data, run } = useInventory()
  const [group] = useState(item)
  const [base, setBase] = useState(suggestedMemberName(item.livestock?.species))
  const [count, setCount] = useState(convert ? item.quantity ?? 0 : 1)
  const [originId, setOrigin] = useState('')
  const [kind, setKind] = useState<GroupOrigin['kind']>('Acquisition batch')
  const [categoryId, setCategory] = useState(group.categoryId)
  const [subcategoryId, setSubcategory] = useState(group.subcategoryId ?? '')
  const [breed, setBreed] = useState(group.livestock?.breed ?? '')
  const [location, setLocation] = useState(item.location)
  const [notes, setNotes] = useState('')
  const [birth, setBirth] = useState('')
  const [acquired, setAcquired] = useState('')
  const [overrides, setOverrides] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(JSON.stringify(overrides), busy)
  const related = data.items.filter(unit => unit.collectionId === group.id || unit.origin?.groupId === group.id ||
    unit.groupTransfers?.some(change => change.from === group.id || change.to === group.id))
  const names = numberedNames(base, count, convert ? 1 : Math.max(related.length + 1, nextMemberNumber(base, related.map(unit => unit.name))), 2)
  return <form ref={draft.form} className="panel group-create" onSubmit={async event => {
    event.preventDefault()
    if (busy || (!names.length && !(convert && count === 0))) return
    const members = names.map((name, index) => ({ id: crypto.randomUUID(), name: overrides[index] ?? name }))
    setBusy(true)
    try {
      if (await run(() => convert ? (group.type === 'Livestock' ? db.convertLivestockGroup(group, members) :
        count === 0 ? db.enableEmptyEquipmentGroup(group) : db.changeTracking(group, 'Individual', count, members)) : db.addInventoryUnits({
        group, members, origin: originId ? { groupId: originId, kind } : undefined, birth, acquired, location, notes, categoryId, subcategoryId: subcategoryId || null, breed,
      }), convert ? 'Group converted.' : 'Individuals added.')) { draft.commit(); close() }
    } finally { setBusy(false) }
  }}>
    {convert && <p>{count} new identities. Earlier records stay with {group.name}.</p>}
    <p>{[group.type, group.livestock?.species, group.livestock?.breed,
      data.categories.find(category => category.id === group.categoryId)?.name,
      data.subcategories.find(category => category.id === group.subcategoryId)?.name].filter(Boolean).join(' · ')}</p>
    <div className="form-grid">
      <Field label="Quantity"><input type="number" required min={convert ? 0 : 1} max={100} value={count || (convert ? 0 : '')} readOnly={convert}
        onChange={event => setCount(event.target.valueAsNumber)} /></Field>
    </div>
    {(!convert || count > 0) && <MemberNames base={base} change={setBase} names={names} overrides={overrides} customize={setOverrides} />}
    {!convert && <details><DisclosureSummary>Additional details</DisclosureSummary>
      <Field label="Shared category"><select value={categoryId} onChange={event => { setCategory(event.target.value); setSubcategory('') }}>
        {data.categories.filter(category => !category.archived).map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
      </select></Field>
      <Field label="Shared subcategory"><select value={subcategoryId} onChange={event => setSubcategory(event.target.value)}>
        <option value="">No subcategory</option>{data.subcategories.filter(group => group.parentId === categoryId)
          .map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
      </select></Field>
      {group.type === 'Livestock' && <Field label="Shared breed"><input value={breed} onChange={event => setBreed(event.target.value)} /></Field>}
      <LocationInput label="Location" value={location} change={setLocation} />
      <Field label="Shared notes"><textarea value={notes} onChange={event => setNotes(event.target.value)} /></Field>
      {group.type === 'Livestock' && <Field label="Shared birth or hatch date"><input type="date" max={localDate()} value={birth} onChange={event => setBirth(event.target.value)} /></Field>}
      <Field label="Shared acquisition date"><input type="date" max={localDate()} value={acquired} onChange={event => setAcquired(event.target.value)} /></Field>
      <Field label="Permanent origin group"><select value={originId} onChange={event => setOrigin(event.target.value)}>
        <option value="">Unknown or none</option>{data.items.filter(source => individualCollection(source) && compatible(group, source) && !source.archived)
          .map(source => <option key={source.id} value={source.id}>{source.name}</option>)}
      </select></Field>
      {originId && group.type === 'Livestock' && <Field label="Origin type"><select value={kind} onChange={event => setKind(event.target.value as GroupOrigin['kind'])}>
        {originKinds.map(value => <option key={value}>{value}</option>)}
      </select></Field>}
    </details>}
    <div className="actions">
      <button className="primary" disabled={busy || (!names.length && !(convert && count === 0))}>{convert ? 'Track individually' : 'Create members'}</button>
      <button type="button" className="secondary" onClick={() => { if (allowDiscard()) close() }}>Cancel</button>
    </div>
  </form>
}
