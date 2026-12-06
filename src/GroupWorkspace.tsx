import { BatchWeights } from './BatchWeights'
import { CareSchedule } from './LivestockCare'
import { GroupDetails, GroupHistory, GroupService, RenameMembers } from './GroupForms'
import { GroupDeletion } from './GroupDeletion'
import { EventForm } from './CalendarForms'
import { LivestockDetails } from './LivestockDetails'
import { ServiceCorrection } from './ServiceCorrection'
import { TrackingEditor } from './InventoryTracking'
import { InventoryRowActions } from './InventoryRowActions'
import { DisclosureSummary } from './DisclosureSummary'
import { LocationInput } from './Locations'
import { inventorySearchText } from './inventorySearch'
import { BatchAction } from './BatchAction'
import { useState } from 'react'
import { ArrowLeft, ChevronRight, Layers, Minus, PawPrint, Plus, Search } from 'lucide-react'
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
  const [panel, setPanel] = useState<'stock' | 'existing' | 'batch' | 'convert' | 'purpose' | 'lifecycle' | 'move' | 'rename' | 'edit' | 'delete' | 'schedule' | 'record' | 'weight'>()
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
  return <>
    <button className="text-button" onClick={() => { if (allowDiscard()) back() }}><ArrowLeft size={18} /> Back to {returnTo}</button>
    <div className="title-line"><h1>{item.name}</h1><button className="secondary" onClick={() => selectPanel('edit')}>Edit</button></div>
    {panel === 'edit' && <GroupDetails item={item} close={closePanel} />}
    {panel === 'delete' && <GroupDeletion item={item} close={closePanel} deleted={back} />}
      <section className="panel group-workspace">
        <p className="muted">{[item.livestock?.breed, converted ? `${activeCount} active ${item.type === 'Livestock' ? (activeCount === 1 ? 'animal' : 'animals') : (activeCount === 1 ? 'member' : 'members')}` : 'Quantity tracking'].filter(Boolean).join(' · ')}</p>
        {converted && item.type === 'Livestock' && <div className="overview-card group-counts">
          {intendedPurposes.filter(purpose => purpose !== 'Unassigned' &&
            (purposes.has(purpose) || purpose === 'For sale' || purpose === 'Breeding' || purpose === 'Processing')).map(purpose =>
            <button className="text-button purpose-filter" key={purpose} aria-pressed={filter === purpose} onClick={() => choosePurpose(purpose)}>
              <strong>{purposes.get(purpose) ?? 0}</strong><small>{purpose}</small><span className="sr-only">{purpose} {purposes.get(purpose) ?? 0}</span>
            </button>)}
          {!!purposes.get('Unassigned') && <button className="text-button purpose-unassigned" aria-pressed={filter === 'Unassigned'} onClick={() => choosePurpose('Unassigned')}>{purposes.get('Unassigned')} unassigned</button>}
        </div>}
        {!converted && <>
          <div className="overview-card quantity-overview">
            <small>{item.type === 'Livestock' ? 'Current population' : 'Quantity owned'}</small>
            <div className="quantity-balance">
              {editable && item.type !== 'Livestock' && activeCount !== null && <button className="secondary member-add" aria-label="Decrease stock"
                disabled={activeCount <= 0} onClick={() => adjustStock('decrease')}><Minus size={18} /></button>}
              <strong className="group-quantity">{activeCount ?? 'Unknown'}</strong>
              {editable && item.type !== 'Livestock' && activeCount !== null && <button className="secondary member-add" aria-label="Increase stock"
                onClick={() => adjustStock('increase')}><Plus size={18} /></button>}
            </div>
            {editable && <button className="text-button" onClick={() => adjustStock('count')}>Adjust quantity</button>}
            {item.location && <div className="line quantity-location"><strong>Location</strong><span>{item.location}</span></div>}
          </div>
          {panel === 'stock' && (item.livestock ? <GroupDetails item={item} countOnly close={closePanel} /> :
            <div className="overview-card"><TrackingEditor item={item} editor="stock" initialOperation={stockOperation} close={closePanel} /></div>)}
          {!!item.stockAdjustments?.length && <details className="overview-card quantity-history"><DisclosureSummary>Quantity history</DisclosureSummary><ul className="plain-list">
            {[...item.stockAdjustments].reverse().map(row => <li key={row.id}>{row.reason} · {row.before ?? 'Unknown'} → {row.after}</li>)}
          </ul></details>}
        </>}
        {converted && item.location && <p>{item.location}</p>}
        {!converted && panel !== 'convert' && editable && item.quantity !== null && item.quantity <= 100 &&
          <button className="text-button" onClick={() => selectPanel('convert')}>Track individually <ChevronRight size={17} /></button>}
        {!converted && editable && item.type !== 'Livestock' && item.quantity === null && item.status !== 'Owned' &&
          <button className="text-button" onClick={() => void run(() => db.enableEmptyEquipmentGroup(item), 'Equipment group enabled.')}>Track individually</button>}
        {!converted && (item.quantity === null || item.quantity > 100) && <p className="muted">Individual tracking requires a recorded count of up to 100.</p>}
        {panel === 'convert' && <section className="group-inline"><h2>Track individually</h2><BatchEditor item={item} convert close={closePanel} /></section>}
        {converted && <>
          <div className="title-line members-heading"><h2>Members</h2><div className="actions">
            {editable && <button className="primary member-add" aria-label="Add members" disabled={busy} onClick={() => { if (allowDiscard()) { setSelecting(false); setSelection([]); showHistory(false); setPanel(panel === 'batch' || panel === 'existing' ? undefined : 'batch') } }}><Plus size={18} aria-hidden="true" /></button>}
            {editable && !history && <button className="secondary" disabled={busy} onClick={() => { if (allowDiscard()) { closePanel(); setSelecting(!selecting); setSelection([]); setDestination('') } }}>{selecting ? 'Done' : 'Select'}</button>}
          </div></div>
          {(panel === 'batch' || panel === 'existing') && <section className="group-inline">
            <div className="tracking-choice"><button aria-pressed={panel === 'batch'} onClick={() => { if (panel !== 'batch') selectPanel('batch') }}>Create new</button>
              <button aria-pressed={panel === 'existing'} onClick={() => { if (panel !== 'existing') selectPanel('existing') }}>Add existing</button></div>
            {panel === 'batch' ? <BatchEditor item={item} convert={false} close={closePanel} /> : <AddExisting item={item} close={closePanel} />}
          </section>}
          <div className="tracking-choice" aria-label="Member view">
            {[false, true].map(value => <button key={String(value)} type="button" aria-pressed={history === value} disabled={busy}
              onClick={() => { if (allowDiscard()) { closePanel(); showHistory(value); setSelection([]); setSelecting(false); setLimit(50) } }}>{value ? `History (${former.length})` : 'Active'}</button>)}
          </div>
          <label className="search"><Search size={18} aria-hidden="true" /><input type="search" aria-label="Search members" placeholder="Search members" disabled={busy} value={search} onChange={event => { if (allowDiscard()) { closePanel(); setSearch(event.target.value); setSelection([]); setLimit(50) } }} /></label>
          {selecting && <>
            <p aria-live="polite">{selection.length} selected</p>
            <div className="actions">
              <button className="secondary" aria-label="Select all active matching members" disabled={busy || !!panel || !eligible.length} onClick={() => setSelection(eligible)}>Select all</button>
              <button className="secondary" disabled={busy || !!panel || !selection.length} onClick={() => setSelection([])}>Deselect all</button>
            </div>
          </>}
          {!!selection.length && <div className="group-toolbar" role="group" aria-label="Selected member actions">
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
              <span>{member.name}{(history || member.livestock?.tag || (member.livestock?.purpose && member.livestock.purpose !== 'Unassigned')) && <small>{[history && (member.archived ? 'Archived' : member.collectionId !== item.id ? 'Former member' : member.livestock?.lifeStatus ?? member.status), member.livestock?.tag, member.livestock?.purpose !== 'Unassigned' && member.livestock?.purpose].filter(Boolean).join(' · ')}</small>}</span><ChevronRight size={16} aria-hidden="true" />
            </button>
            {selecting && <input type="checkbox" aria-label={'Select ' + member.name}
              checked={selection.some(unit => unit.id === member.id)} disabled={busy || !!panel || member.collectionId !== item.id || !active(member)}
              onChange={event => setSelection(event.target.checked ? [...selection, member] : selection.filter(unit => unit.id !== member.id))} />}
          </div></InventoryRowActions></li>)}</ul>
          {members.length > limit && <button className="secondary" onClick={() => setLimit(limit + 50)}>Show more members</button>}

        </>}
        <section className="overview-card group-inline">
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
          {item.livestock && <CareSchedule itemId={item.id} />}
          {item.livestock && <LivestockDetails item={item} focus={recordFocus} group showEntry={panel === 'record'} />}
          {panel === 'record' && item.type === 'Equipment & assets' && <GroupService item={item} close={closePanel} />}
          {!!groupServices.length && <details><DisclosureSummary>Service history · {groupServices.length}</DisclosureSummary>
            <ul className="plain-list">{groupServices.map(row => <li key={row.id}><button className="text-button" onClick={() => { if (allowDiscard()) setService(row) }}>{row.date} · {row.notes || 'Equipment service'}</button></li>)}</ul>
          </details>}
          {service && <ServiceCorrection item={item} record={service} close={() => setService(undefined)} />}
          <GroupHistory item={item} members={historical} />
        </section>
        <div className="group-toolbar">
          <button onClick={() => { if (allowDiscard() && confirm(item.archived ? 'Restore this group?' : 'Archive this group? Member records stay in inventory.')) void run(() => db.changeItem(item, 'toggle-archived'), item.archived ? 'Group restored.' : 'Group archived.') }}>{item.archived ? 'Restore' : 'Archive'}</button>
          <button className="danger" onClick={() => { selectPanel('delete'); requestAnimationFrame(() => document.querySelector('[aria-label="Review deletion"]')?.scrollIntoView({ block: 'nearest' })) }}>Delete</button>
        </div>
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

export function MemberManagement({ item, blocked, onEditing }: { item: Item; blocked: boolean; onEditing: (open: boolean) => void }) {
  const { data, run } = useInventory()
  const [expected, setExpected] = useState<Item>()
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
