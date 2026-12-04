import { allowDiscard, useFormDraft } from './unsaved'
import { SubcategorySelect } from './InventorySubcategories'
import { LivestockDetails, LivestockFields } from './LivestockDetails'
import { livestockDefaults, livestockParent } from './livestock'
import { GroupWorkspace, MemberManagement } from './GroupWorkspace'
import { InventoryTracking } from './InventoryTracking'
import { ServiceCorrection } from './ServiceCorrection'
import { ItemTypeField } from './ItemTypeField'
import { useEffect, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { validItem } from './backup'
import { useInventory } from './context'
import { individualCollection, localDate, money, priorities, statuses, supplyUnits, type Item, type Service } from './model'
import { db } from './storage'
import { Empty, Field } from './ui'

type TextKey = 'name' | 'location' | 'brand' | 'model' | 'serial' | 'purchaseDate' | 'condition' | 'lastService' | 'nextService' | 'notes' | 'serviceNotes' | 'warrantyUntil'
type NumberKey = 'quantity' | 'desired' | 'purchasePrice' | 'replacementCost' | 'estimatedCost' | 'interval' | 'reorderAt'
export function Details({ item, close, replace, recordFocus }: { item: Item; close: () => void; replace: (item: Item) => void; recordFocus?: string }) {
  const { data, run, openItem, openTransactions } = useInventory()
  const [draft, setDraft] = useState(item)
  const [defaultLivestockCategory, setDefaultLivestockCategory] = useState(item.type === 'Livestock' && !data.categories.some(category => category.id === item.categoryId && livestockParent(category)))
  const [newSubcategory, setNewSubcategory] = useState<string>()
  const [service, setService] = useState<Service | null>(null)
  const [correctingService, correctService] = useState<Service | null>(null)
  const [busy, setBusy] = useState(false)
  const [groupOpen, showGroup] = useState(false)
  const [trackingEditing, setTrackingEditing] = useState(false)
  const [mergeOpen, setMergeOpen] = useState(false)
  const [mergeTarget, setMergeTarget] = useState('')
  const [existing] = useState(() => data.items.some(value => value.id === item.id))
  const [baseline, setBaseline] = useState(item)
  const equipment = draft.type === 'Equipment & assets'
  const animal = draft.type === 'Livestock'
  const supplies = draft.type === 'Consumables & supplies'
  const useDefaultCategory = animal && defaultLivestockCategory && !existing
  const parent = useDefaultCategory ? (data.categories.find(category => category.name.trim().toLowerCase() === 'livestock') ??
    data.categories.find(category => livestockParent(category))) :
    data.categories.find(category => category.id === draft.categoryId)
  const groups = data.subcategories.filter(group => group.parentId === parent?.id)
  const showSubcategory = useDefaultCategory || !!parent
  const dirty = newSubcategory !== undefined || JSON.stringify(baseline) !== JSON.stringify(draft) || !!service
  useEffect(() => {
    if (!dirty && item !== baseline) {
      setBaseline(item)
      setDraft(item)
    }
  }, [item, baseline, dirty])
  const set = <K extends keyof Item>(key: K, value: Item[K]) => setDraft(previous => ({ ...previous, [key]: value }))
  const protection = useFormDraft(JSON.stringify([draft, service, newSubcategory, defaultLivestockCategory]), busy, dirty)
  const leave = () => { if (allowDiscard()) close() }
  const text = (key: TextKey, label: string, type = 'text') => <Field label={label}>
    {key === 'notes' || key === 'serviceNotes' ? <textarea value={draft[key]} onChange={event => set(key, event.target.value)} rows={3} /> :
      <input type={type} required={key === 'name'} value={draft[key]} onChange={event => set(key, event.target.value)} />}
  </Field>
  const number = (key: NumberKey, label: string, step = '1') => <Field label={label}><input type="number" min={key === 'interval' ? 1 : 0}
    max={key === 'interval' ? 36525 : key === 'quantity' && animal && draft.livestock?.tracking === 'Individual' ? 1 : 1000000000} value={draft[key] ?? ''} step={step}
    onChange={event => set(key, event.target.value === '' ? null : event.target.valueAsNumber)} /></Field>
  const history = data.services.filter(value => value.itemId === item.id).sort((a, b) => b.date.localeCompare(a.date))
  async function save() {
    setBusy(true)
    try {
      const saved = await run(async () => {
        const next = { ...draft, name: draft.name.trim() }
        if (animal && next.livestock) {
          next.livestock = { ...next.livestock, species: next.livestock.species.trim(), breed: next.livestock.breed.trim() }
          if (next.livestock.lifeStatus !== 'Active') {
            next.quantity = 0
            next.plannedPurchase = false
          }
          next.status = (next.quantity ?? 0) > 0 ? 'Owned' : 'Unreviewed'
        }
        if (!validItem(next)) throw new Error('Check the equipment name, dates and numeric fields.')
        if (draft.purchaseDate > localDate() || draft.lastService > localDate()) throw new Error('Purchase and last service dates must be today or earlier.')
        const group = showSubcategory ? newSubcategory : undefined
        if (existing) await db.editItem(next, baseline, service ?? undefined, useDefaultCategory, group)
        else await db.createItem(next, service ?? undefined, useDefaultCategory, group)
      }, service ? 'Service recorded.' : 'Equipment saved.')
      if (saved) { protection.commit(); close() }
    } finally { setBusy(false) }
  }
  if (groupOpen) return <GroupWorkspace item={item} back={() => showGroup(false)} />
  if (correctingService) return <ServiceCorrection item={baseline} record={correctingService} close={() => correctService(null)} />
  const management = data.items.find(record => record.id === item.collectionId)
  const origin = data.items.find(record => record.id === item.origin?.groupId)
  const related = item.collectionId || item.origin || item.groupTransfers
  return <>
    <button className="text-button" onClick={leave}><ArrowLeft size={18} /> Back</button>
    <h1>{existing ? item.name : animal ? 'Add livestock' : 'Add equipment'}</h1>
    {existing && (individualCollection(item) || item.livestock?.tracking === 'Group' ||
      (item.type !== 'Livestock' && !related && item.status !== 'Owned' && (item.quantity === null || item.quantity === 0))) &&
      <button className="secondary" disabled={trackingEditing} onClick={() => { if (allowDiscard()) showGroup(true) }}>Manage group</button>}
    {related && <section className="panel">
      <h2>Group relationships</h2>
      {management && <p>Management group <button className="text-button" onClick={() => openItem(management)}>{management.name}</button></p>}
      {origin && <p>{item.origin?.kind} <button className="text-button" onClick={() => openItem(origin)}>{origin.name}</button></p>}
      {item.acquiredOn && <p>Acquired {item.acquiredOn}</p>}
      {!!item.groupTransfers?.length && <details><summary>Management history</summary><ul className="plain-list">{item.groupTransfers.map((move, index) => <li key={index}>
        {move.at.slice(0, 10)} · {data.items.find(row => row.id === move.from)?.name ?? 'No group'} → {data.items.find(row => row.id === move.to)?.name ?? 'No group'}
      </li>)}</ul></details>}
    </section>}
    {existing && (item.type === 'Livestock' || related) &&
      <MemberManagement item={item} blocked={dirty || busy || trackingEditing} onEditing={setTrackingEditing} />}
    {existing && item.type === 'Livestock' && item.livestock && <LivestockDetails item={item} focus={recordFocus} />}
    {existing && item.type !== 'Livestock' && <InventoryTracking item={item} blocked={dirty || busy} onEditing={setTrackingEditing} />}
    <form ref={protection.form} inert={trackingEditing} onSubmit={event => { event.preventDefault(); if (!busy) void save() }}>
      <section className="panel"><h2>{draft.type}</h2><div className="form-grid">
        {text('name', equipment ? 'Equipment name' : 'Item name')}
        {!draft.trackingMode && !related && <ItemTypeField value={draft.type} change={type => {
          setNewSubcategory(undefined)
          setDraft(previous => ({ ...previous, type, livestock: type === 'Livestock'
            ? previous.livestock ?? { ...livestockDefaults, tracking: (previous.quantity ?? 0) > 1 ? 'Group' : 'Individual' } : previous.livestock,
            quantity: type === 'Livestock' && !existing ? previous.quantity ?? 0 : previous.quantity }))
          if (!existing && !draft.subcategoryId) setDefaultLivestockCategory(type === 'Livestock')
        }} />}
        <Field label="Category"><select value={animal && defaultLivestockCategory && !existing ? 'livestock-default' : draft.categoryId} onChange={event => {
          const categoryId = event.target.value
          setDefaultLivestockCategory(categoryId === 'livestock-default')
          setNewSubcategory(undefined)
          setDraft(previous => ({ ...previous, subcategoryId: null,
            categoryId: categoryId === 'livestock-default' ? previous.categoryId : categoryId }))
        }}>
          {animal && !existing && <option value="livestock-default">Livestock (default)</option>}
          {data.categories.filter(c => !c.archived || c.id === draft.categoryId).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select></Field>
        {showSubcategory && <div className="subcategory-editor">
          <SubcategorySelect groups={groups} value={newSubcategory !== undefined ? ':new:' : draft.subcategoryId ?? ''} create
            change={value => { setNewSubcategory(value === ':new:' ? '' : undefined); set('subcategoryId', value && value !== ':new:' ? value : null) }} />
          {newSubcategory !== undefined && <Field label="Subcategory name">
            <input required value={newSubcategory} onChange={event => setNewSubcategory(event.target.value)} />
          </Field>}
        </div>}
        {!animal && !individualCollection(draft) && !draft.collectionId && <Field label="Ownership status"><select value={draft.status} onChange={event => set('status', event.target.value as Item['status'])}>{statuses.filter(value => draft.trackingMode !== 'Quantity' || draft.quantity === null ||
            value === 'Not Applicable' || value === draft.status || (draft.quantity > 0 ? value === 'Owned' : value !== 'Owned'))
            .map(value => <option key={value}>{value}</option>)}</select></Field>}
        <Field label="Priority"><select value={draft.priority} onChange={event => set('priority', event.target.value as Item['priority'])}>{priorities.map(value => <option key={value}>{value}</option>)}</select></Field>
        {animal && draft.livestock ? <>
          <LivestockFields value={draft.livestock} fixedTracking={!!related || individualCollection(draft)} current={existing && item.type === 'Livestock'} change={value => {
            set('livestock', value)
          }} />
          {draft.livestock.tracking === 'Individual' && (['damId', 'sireId'] as const).map(key =>
            <Field label={key === 'damId' ? 'Dam (optional)' : 'Sire (optional)'} key={key}>
              <select value={draft.livestock?.[key] ?? ''} onChange={event => {
                if (draft.livestock) set('livestock', { ...draft.livestock, [key]: event.target.value || undefined })
              }}>
                <option value="">Unknown</option>
                {data.items.filter(record => record.id !== item.id && record.type === 'Livestock' && record.livestock?.tracking === 'Individual' &&
                  (record.id === draft.livestock?.[key] || record.livestock.species.toLowerCase() === draft.livestock?.species.toLowerCase()))
                  .map(record => <option key={record.id} value={record.id}>{record.name}</option>)}
              </select>
            </Field>)}
          {draft.livestock.lifeStatus === 'Active' && !individualCollection(draft) && !related && number('quantity', 'Current animal quantity')}
        </> : !draft.trackingMode && !related && number('quantity', 'Quantity owned')}
        {number('desired', 'Desired quantity')}
        {text('location', animal ? 'Pasture, pen or housing' : 'Storage location')}
        {equipment && <>{related && <Field label="Acquisition date"><input type="date" max={localDate()} value={draft.acquiredOn ?? ''}
          onChange={event => set('acquiredOn', event.target.value || undefined)} /></Field>}{text('condition', 'Condition')}{text('brand', 'Brand')}{text('model', 'Model')}
          {text('serial', 'Serial number')}{text('warrantyUntil', 'Warranty expiration', 'date')}</>}
        {supplies && <><Field label="Unit of measurement"><select value={draft.unit} onChange={event => set('unit', event.target.value)}>
          {[...new Set([...supplyUnits, draft.unit])].map(unit => <option key={unit}>{unit}</option>)}</select></Field>
          {number('reorderAt', 'Replenishment threshold')}</>}
        <label className="switch"><input type="checkbox" checked={draft.pinned} onChange={event => set('pinned', event.target.checked)} /> Pin equipment</label>
      </div>{text('notes', animal ? 'Animal notes' : 'Equipment notes')}</section>
      <section className="panel"><h2>Purchase information</h2><div className="form-grid">
        {text('purchaseDate', 'Purchase date', 'date')}{number('purchasePrice', 'Actual unit price (USD)', '0.01')}
        {number('estimatedCost', 'Estimated purchase unit cost (USD)', '0.01')}{equipment && number('replacementCost', 'Replacement unit cost (USD)', '0.01')}
      </div>
        {!existing && <button type="button" className="secondary" disabled={!draft.plannedPurchase && (draft.archived || draft.status === 'Not Applicable')}
          onClick={() => set('plannedPurchase', !draft.plannedPurchase)}>{draft.plannedPurchase ? 'Remove from Purchases' : 'Add to Purchases'}</button>}
        {existing && <div className="actions compact">
          <button type="button" className="secondary" disabled={item.archived || item.status === 'Not Applicable' || (item.type === 'Livestock' && item.livestock?.lifeStatus !== 'Active')}
            onClick={() => { if (!dirty || confirm('Discard unsaved equipment changes?')) openTransactions({ mode: 'plan', itemId: item.id }) }}>Plan an additional purchase</button>
          <button type="button" className="secondary"
            onClick={() => { if (!dirty || confirm('Discard unsaved equipment changes?')) openTransactions({ mode: 'record', itemId: item.id }) }}>Record a completed purchase</button>
          <button type="button" className="secondary"
            onClick={() => { if (!dirty || confirm('Discard unsaved equipment changes?')) openTransactions({ mode: 'history', itemId: item.id }) }}>View purchase history</button>
          <button type="button" className="secondary" onClick={() => { if (!dirty || confirm('Discard unsaved equipment changes?')) openTransactions({ mode: 'sale', itemId: item.id }) }}>Record a sale</button>
        </div>}
      </section>
      {equipment && <section className="panel" id="maintenance"><h2>Maintenance</h2><div className="form-grid">
        {text('lastService', 'Last service date', 'date')}{text('nextService', 'Next service date', 'date')}{number('interval', 'Recurring interval (days)')}
      </div>{text('serviceNotes', 'Maintenance notes')}
        {service ? <fieldset><legend>Complete maintenance</legend><div className="form-grid">
          <Field label="Service date"><input type="date" required max={localDate()} value={service.date} onChange={e => setService({ ...service, date: e.target.value })} /></Field>
          <Field label="Service cost (USD)"><input type="number" min="0" max="1000000000" step="0.01" value={service.cost ?? ''} onChange={e => setService({ ...service, cost: e.target.value === '' ? null : e.target.valueAsNumber })} /></Field>
          <Field label="Operating hours"><input type="number" min="0" max="1000000000" step="0.1" value={service.hours ?? ''} onChange={e => setService({ ...service, hours: e.target.value === '' ? null : e.target.valueAsNumber })} /></Field>
        </div><Field label="Service entry notes"><textarea value={service.notes} onChange={e => setService({ ...service, notes: e.target.value })} /></Field>
        <button type="button" className="secondary" onClick={() => setService(null)}>Remove pending service entry</button></fieldset> :
          <button type="button" className="secondary" onClick={() => setService({ id: crypto.randomUUID(), itemId: item.id, date: localDate(), notes: '', cost: null, hours: null })}>Mark maintenance completed</button>}
        <h3>Service history</h3>{history.length ? <ul className="plain-list">{history.map(record => <li key={record.id}><strong>{record.date}</strong>
          <div className="muted">{[record.cost === null ? '' : money(record.cost), record.hours === null ? '' : record.hours + ' hours', record.notes].filter(Boolean).join(' · ')}</div>
          <button type="button" className="text-button" onClick={() => { if (allowDiscard()) {
            setDraft(baseline); setService(null); setNewSubcategory(undefined); correctService(record)
          } }}>Correct service record</button></li>)}</ul> : <Empty>No service records yet.</Empty>}
      </section>}
      <div className="actions"><button className="primary" disabled={busy}>Save changes</button><button type="button" className="secondary" onClick={leave}>Cancel</button></div>
    </form>
    {existing && <section className="panel actions" inert={trackingEditing}>
      <button className="secondary" onClick={() => { if (allowDiscard()) void run(() => db.changeItem(baseline, 'toggle-archived'), item.archived ? 'Equipment restored.' : 'Equipment archived.').then(ok => { if (ok) close() }) }}>{item.archived ? 'Restore archived item' : 'Archive item'}</button>
      {!item.trackingMode && !related && <button className="secondary" onClick={() => { if (allowDiscard()) replace({
        ...item, ...(item.type === 'Livestock' ? { quantity: 0, status: 'Unreviewed' as const,
          livestock: item.livestock && { ...item.livestock, lifeStatus: 'Active' as const, tag: '', damId: undefined, sireId: undefined } } : {}),
        id: crypto.randomUUID(), name: item.name + ' (copy)', catalog: false, archived: false, plannedPurchase: false, purchaseDate: '', purchasePrice: null, lastService: '', nextService: '',
        created: new Date().toISOString(), modified: new Date().toISOString(),
      }) }}>Duplicate item</button>}
      {!item.archived && !item.trackingMode && !item.collectionId && item.type !== 'Livestock' && item.status !== 'Not Applicable' && <button className="secondary" onClick={() => setMergeOpen(!mergeOpen)}>Merge equipment</button>}
      {!individualCollection(item) && !related && <button className="danger" onClick={() => { if (allowDiscard() && confirm('Delete this equipment? Calendar history stays available and manual events keep their dates without an equipment link.')) void run(() => db.removeItem(baseline), 'Equipment deleted.').then(ok => { if (ok) close() }) }}>Delete item</button>}
    </section>}
    {mergeOpen && <section className="inset">
      <h2>Merge into another record</h2>
      <p>The destination keeps its existing values and receives missing information, notes and service history. This record is archived. Check the destination quantity after merging.</p>
      <Field label="Destination equipment"><select value={mergeTarget} onChange={e => setMergeTarget(e.target.value)}>
        <option value="">Choose equipment</option>
        {data.items.filter(value => value.id !== item.id && value.type === item.type && !value.trackingMode && !value.collectionId && !value.archived && value.status !== 'Not Applicable').map(value =>
          <option value={value.id} key={value.id}>{value.name} · {data.categories.find(category => category.id === value.categoryId)?.name}</option>)}
      </select></Field>
      <div className="actions"><button className="primary" disabled={!mergeTarget || dirty || busy} onClick={async () => {
        setBusy(true)
        try { if (await run(() => db.mergeItems(item.id, mergeTarget), 'Equipment merged.')) close() }
        finally { setBusy(false) }
      }}>Merge and archive</button><button className="secondary" onClick={() => setMergeOpen(false)}>Cancel merge</button></div>
      {dirty && <p className="muted">Save pending changes before merging.</p>}
    </section>}
  </>
}
