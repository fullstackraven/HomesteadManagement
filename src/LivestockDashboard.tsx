import { DisclosureSummary } from './DisclosureSummary'
import { useEffect, useState } from 'react'
import { Bird, CalendarClock, CalendarPlus, ChevronDown, ChevronRight, ClipboardPlus, Layers, PawPrint, Plus, Scale, Search, SlidersHorizontal } from 'lucide-react'
import { useInventory } from './context'
import { activeLivestock, lifeStatuses, livestockDefaults, livestockParent, livestockTotals } from './livestock'
import { addDays, collectionBalances, individualCollection, localDate, newItem, type Item } from './model'
import { calendarEntries, dateLabel, type CalendarEntry } from './calendar'
import { inventorySearchText } from './inventorySearch'
import { InventoryRowActions } from './InventoryRowActions'
import { InventorySubcategories } from './InventorySubcategories'
import { NewGroup } from './NewGroup'
import { AnimalRecordForm } from './LivestockDetails'
import { EventForm } from './CalendarForms'
import { Field } from './ui'
import { allowDiscard } from './unsaved'

const speciesKey = (item: Item) => item.livestock?.species.trim().toLowerCase() || ''
const speciesLabel = (name: string) => ({ Pig: 'Pigs', Chicken: 'Chickens', Turkey: 'Turkeys', Goat: 'Goats', Duck: 'Ducks' })[name] ?? name
const colors = ['var(--fill)', '#a4b59c', '#b69d7d', '#819dab', '#b09ab0']

export function LivestockDashboard({ openEvent, active }: { openEvent: (entry: CalendarEntry) => void; active: boolean }) {
  const { data, openItem, preferences } = useInventory()
  const animals = data.items.filter(item => item.type === 'Livestock')
  const byId = new Map(animals.map(item => [item.id, item]))
  const balances = collectionBalances(animals)
  const root = data.categories.find(category => !category.archived && livestockParent(category))
  const [tab, setTab] = useState<'Animals' | 'History'>('Animals')
  const [showAllCare, setShowAllCare] = useState(false)
  const [query, setQuery] = useState('')
  const [location, setLocation] = useState('')
  const [status, setStatus] = useState('')
  const [filters, setFilters] = useState(false)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [swiped, setSwiped] = useState('')
  const [adding, setAdding] = useState<{ categoryId: string; subcategoryId?: string; speciesName?: string }>()
  const [group, setGroup] = useState<typeof adding>()
  const [tool, setTool] = useState<'record' | 'weight' | 'schedule'>()
  const [target, setTarget] = useState('')
  const [organize, setOrganize] = useState(false)
  const [openLists, setOpenLists] = useState<string[]>(data.prefs.expandedSubcategories)
  useEffect(() => {
    if (active) return
    setGroup(undefined)
    setTool(undefined)
    setAdding(undefined)
    setOrganize(false)
  }, [active])
  const species = new Map<string, { name: string; count: number; items: Item[] }>()
  for (const item of animals) {
    const key = speciesKey(item)
    const entry = species.get(key) ?? { name: item.livestock?.species.trim() || 'Unspecified species', count: 0, items: [] }
    if (activeLivestock(item) && !individualCollection(item)) entry.count += item.quantity ?? 0
    entry.items.push(item)
    species.set(key, entry)
  }
  const buckets = [...species.entries()]
  const activeSpecies = buckets.filter(([, entry]) => entry.count > 0)
  const { animals: population, species: speciesCount } = livestockTotals(animals)
  const today = localDate()
  const upcoming = active && tab === 'Animals' ? calendarEntries(data, { from: today, to: addDays(today, 30) }, { agenda: 'upcoming', type: 'Livestock care' }) : []
  const selected = animals.find(item => item.id === target)
  const activeEntry = (item: Item) => !item.archived && item.status !== 'Not Applicable' && item.livestock?.lifeStatus === 'Active'
  const search = query.trim().toLowerCase()
  const matches = (item: Item) => (!search || inventorySearchText(item, data).includes(search) || item.id.toLowerCase() === search) &&
    (!location || item.location === location) && (!status || (status === 'Archived' ? item.archived : item.livestock?.lifeStatus === status))
  const addAnimal = (context: NonNullable<typeof adding>) => {
    setAdding(undefined)
    openItem({ ...newItem(context.categoryId), type: 'Livestock', quantity: 0, subcategoryId: context.subcategoryId,
      livestock: { ...livestockDefaults, species: context.speciesName ?? '' } })
  }
  const defaultContext = { categoryId: root?.id ?? data.categories.find(category => !category.archived)?.id ?? 'livestock-default' }
  const newGroup = (context: NonNullable<typeof adding>) => { setAdding(undefined); setGroup({ ...context, categoryId: root || context.speciesName ? context.categoryId : '' }) }
  const careList = (entries: CalendarEntry[]) => <div className="overview-card livestock-rows">{entries.length ? entries.map(entry =>
    <button className="livestock-row" key={entry.id} onClick={() => openEvent(entry)}>
      <CalendarClock size={19} /><span><strong>{entry.title}</strong><small>{[entry.equipmentName, dateLabel(entry.date, { dateStyle: 'medium' })].filter(Boolean).join(' · ')}</small></span><ChevronRight size={17} />
    </button>) : <p className="muted">No livestock care scheduled in the next 30 days.</p>}</div>
  const renderRows = (items: Item[]) => <ul className="plain-list livestock-rows">{items.map(item => {
    const groupEntry = item.livestock?.tracking === 'Group'
    const Icon = groupEntry ? Layers : PawPrint
    return <li key={item.id}><InventoryRowActions item={item} open={swiped === item.id} setOpen={open => setSwiped(open ? item.id : '')}>
      <button className="livestock-row" aria-label={item.name} onClick={() => openItem(item)}>
        <Icon size={19} /><span><strong>{item.name}</strong><small>{groupEntry
          ? [(individualCollection(item) ? balances.get(item.id) ?? 0 : item.quantity ?? 0) + ' members', individualCollection(item) ? 'Individually tracked' : 'Quantity tracked', item.archived && 'Archived'].filter(Boolean).join(' · ')
          : [item.livestock?.breed, item.livestock?.sex === 'Unknown' ? '' : item.livestock?.sex, item.archived ? 'Archived' : !activeEntry(item) && item.livestock?.lifeStatus].filter(Boolean).join(' · ')}</small></span><ChevronRight size={17} />
      </button>
    </InventoryRowActions></li>
  })}</ul>
  if (group) return <NewGroup {...group} domain="livestock" close={() => setGroup(undefined)} />
  return <div className="livestock-dashboard">
    <div className="title-line"><h1>Livestock</h1><div className="actions">
      <button className="primary" aria-expanded={!!adding} onClick={() => setAdding(adding ? undefined : defaultContext)}><Plus size={17} /> Add</button>
      <button className="icon" aria-label="Organize livestock lists" aria-pressed={organize} onClick={() => { if (allowDiscard()) setOrganize(!organize) }}><SlidersHorizontal size={19} /></button>
    </div></div>
    {adding && <div className="actions" aria-label="Add livestock">
      <button className="secondary" onClick={() => addAnimal(adding)}>Add animal</button>
      <button className="secondary" onClick={() => newGroup(adding)}>New group</button>
    </div>}
    {organize && <section className="overview-card"><h2>Livestock lists</h2>
      {data.categories.filter(category => livestockParent(category) || animals.some(item => item.categoryId === category.id)).map(category => {
        const items = animals.filter(item => item.categoryId === category.id && !item.collectionId)
        return <details key={category.id}><DisclosureSummary>{category.name}</DisclosureSummary>
          <InventorySubcategories category={category} newGroup={id => newGroup({ categoryId: category.id, subcategoryId: id,
            speciesName: items.find(item => item.subcategoryId === id)?.livestock?.species ?? '' })}
            livestock groups={data.subcategories.filter(row => row.parentId === category.id)} all={items} matches={items}
            query="" filtering={false} renderRows={renderRows} balances={balances}
            expanded={id => openLists.includes(id)} toggle={id => {
              const next = openLists.includes(id) ? openLists.filter(key => key !== id) : [...openLists, id]
              setOpenLists(next); void preferences({ expandedSubcategories: next })
            }} expandNew={id => setOpenLists([...openLists, id])} />
        </details>
      })}
    </section>}
    {tab === 'Animals' && <section className="overview-card livestock-population" aria-label="Livestock population">
      <div className="metrics"><div><strong>{population}</strong><span>Active animals</span></div><div><strong>{speciesCount}</strong><span>Active species</span></div></div>
      {!!population && <><div className="livestock-breakdown" aria-hidden="true">{activeSpecies.map(([key, entry], index) =>
        <span key={key} style={{ flexGrow: entry.count, background: colors[index % colors.length] }} />)}</div>
        <div className="livestock-legend">{activeSpecies.map(([key, entry], index) => <span key={key}>
          <i style={{ background: colors[index % colors.length] }} />{speciesLabel(entry.name)} {entry.count}</span>)}</div></>}
    </section>}
    {!adding && tab === 'Animals' && <div className="livestock-shortcuts animal-dashboard-shortcuts">
      <button onClick={() => addAnimal(defaultContext)}><PawPrint />Add animal</button>
      <button onClick={() => newGroup(defaultContext)}><Layers />New group</button>
      <button onClick={() => { if (allowDiscard()) { setTarget(''); setTool(tool === 'record' ? undefined : 'record') } }}><ClipboardPlus />Record care</button>
      <button onClick={() => { if (allowDiscard()) { setTarget(''); setTool(tool === 'weight' ? undefined : 'weight') } }}><Scale />Record weight</button>
      <button onClick={() => { if (allowDiscard()) { setTarget(''); setTool(tool === 'schedule' ? undefined : 'schedule') } }}><CalendarPlus />Schedule</button>
    </div>}
    {tool && <section className="overview-card"><h2>{tool === 'record' ? 'Record care' : tool === 'weight' ? 'Record weight' : 'Schedule livestock care'}</h2>
      <Field label="Animal or group"><select value={target} onChange={event => { if (allowDiscard()) setTarget(event.target.value) }}>
        <option value="">Choose livestock</option>{animals.filter(activeEntry).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></Field>
      {!selected && tool === 'schedule' && <button className="text-button" onClick={() => setTarget(':general:')}>Schedule general care</button>}
      {selected && tool !== 'schedule' && <AnimalRecordForm key={selected.id + tool} item={selected} kind={tool === 'weight' ? 'weight' : 'health'} close={() => setTool(undefined)} />}
      {tool === 'schedule' && (selected || target === ':general:') && <EventForm key={target} date={today} animal={selected} initial={{ type: 'Livestock care' }} close={() => setTool(undefined)} />}
    </section>}
    {tab === 'Animals' && <section aria-labelledby="livestock-upcoming-care">
      <div className="title-line livestock-section-title"><h2 id="livestock-upcoming-care">Upcoming care</h2>
        {upcoming.length > 2 && <button className="text-button" aria-expanded={showAllCare} aria-controls="livestock-care-preview"
          onClick={() => setShowAllCare(!showAllCare)}>{showAllCare ? 'Show less' : 'View all'}</button>}
      </div>
      <div id="livestock-care-preview">{careList(showAllCare ? upcoming : upcoming.slice(0, 2))}</div>
    </section>}
    <div className="tracking-choice" role="group" aria-label="Livestock views">{(['Animals', 'History'] as const).map(value =>
      <button key={value} aria-pressed={tab === value} onClick={() => setTab(value)}>{value}</button>)}</div>
    <div className="inventory-search-line"><label className="search"><Search size={18} /><input type="search" placeholder="Search livestock…" aria-label="Search livestock" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <button className="secondary filter-trigger" aria-label="Livestock filters" aria-expanded={filters} onClick={() => setFilters(!filters)}><SlidersHorizontal size={20} /></button></div>
    {filters && <section className="overview-card">
      <Field label="Location filter"><select value={location} onChange={event => setLocation(event.target.value)}><option value="">All</option>{[...new Set(animals.map(item => item.location).filter(Boolean))].sort().map(value => <option key={value}>{value}</option>)}</select></Field>
      <Field label="Lifecycle status"><select value={status} onChange={event => { setStatus(event.target.value); if (event.target.value) setTab(event.target.value === 'Active' ? 'Animals' : 'History') }}>
        <option value="">All</option>{[...lifeStatuses, 'Archived'].map(value => <option key={value}>{value}</option>)}</select></Field>
      <button className="text-button" onClick={() => { setLocation(''); setStatus('') }}>Reset</button>
    </section>}
    <div className="livestock-species">{buckets.map(([key, entry]) => {
      const rows = entry.items.filter(item => {
        const parent = item.collectionId ? byId.get(item.collectionId) : undefined
        const nested = parent && activeEntry(parent) && speciesKey(parent) === key
        return (tab === 'History' ? !activeEntry(item) : activeEntry(item) && (!nested || !!search || !!location)) && matches(item)
      })
      if (!rows.length && (tab === 'History' || search || location || status)) return null
      const expansionKey = search ? 'search:' + key : key
      const open = expanded[expansionKey] ?? !!search
      const Icon = ['chicken', 'turkey', 'duck', 'goose'].includes(key) ? Bird : PawPrint
      const owner = entry.items.find(item => !item.archived && data.subcategories.some(subcategory =>
        subcategory.id === item.subcategoryId && subcategory.name.trim().toLowerCase() === key))
      const creation = { ...defaultContext, categoryId: owner?.categoryId ?? defaultContext.categoryId, subcategoryId: owner?.subcategoryId || undefined,
        speciesName: key ? entry.name : '' }
      return <section key={key} className="overview-card livestock-species-card">
        <button className="livestock-row species-heading" aria-expanded={open} onClick={() => setExpanded({ ...expanded, [expansionKey]: !open })}>
          <Icon size={23} /><span><strong>{speciesLabel(entry.name)}</strong><small>{entry.count} active {entry.count === 1 ? 'animal' : 'animals'}</small></span><ChevronDown size={18} />
        </button>
        {open && <>{renderRows(rows)}
          {tab === 'Animals' && <div className="actions"><button className="text-button" onClick={() => addAnimal(creation)}><Plus size={15} /> Add animal</button>
            <button className="text-button" onClick={() => newGroup(creation)}>New group</button></div>}
        </>}
      </section>
    })}</div>
    {tab === 'History' && <History />}
    {!buckets.length && <p className="muted">Add an animal or group to begin.</p>}
  </div>
}

function History() {
  const { data, openItem } = useInventory()
  const animals = new Map(data.items.filter(item => item.type === 'Livestock').map(item => [item.id, item]))
  const movements = data.livestockRecords.filter(record => record.kind === 'movement')
  const seen = new Set<string>()
  const sales = data.sales.filter(record => record.itemId && animals.has(record.itemId)).map(record => ({
    id: record.id, itemId: record.itemId, date: record.date, title: 'Sale', name: record.itemName,
  }))
  const purchases = data.purchases.filter(record => record.itemId && animals.has(record.itemId)).map(record => ({
    id: record.id, itemId: record.itemId, date: record.date, title: 'Purchase', name: record.equipmentName,
  }))
  const transfers = [...animals.values()].flatMap(animal => (animal.groupTransfers ?? []).map((move, index) => ({
    id: animal.id + '-transfer-' + index, itemId: animal.id, date: move.at.slice(0, 10),
    title: 'Management transfer', name: animal.name,
  })))
  const activity = [...sales, ...purchases, ...transfers, ...movements.flatMap(record => {
    if (record.kind !== 'movement' || (record.batchId && seen.has(record.batchId))) return []
    if (record.batchId) seen.add(record.batchId)
    return [{ id: record.id, itemId: record.itemId, date: record.date, title: record.movement,
      name: record.batchId ? 'Batch departure' : record.animalName }]
  })].sort((a, b) => b.date.localeCompare(a.date))
  const [limit, setLimit] = useState(20)
  if (!activity.length) return null
  return <section className="overview-card"><h2>Livestock activity</h2><ul className="plain-list livestock-rows">
    {activity.slice(0, limit).map(row => {
      const animal = animals.get(row.itemId ?? '')
      const content = <><span><strong>{row.title}</strong><small>{row.name} · {row.date}</small></span>{animal && <ChevronRight size={17} />}</>
      return <li key={row.id}>{animal ? <button className="livestock-row history-link" onClick={() => openItem(animal)}>{content}</button> : <div className="livestock-row history-link">{content}</div>}</li>
    })}
  </ul>{limit < activity.length && <button className="text-button" onClick={() => setLimit(limit + 20)}>Show more activity</button>}</section>
}
