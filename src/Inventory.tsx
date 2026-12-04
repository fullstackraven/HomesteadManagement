import { InventoryRowActions } from './InventoryRowActions'
import { NewGroup } from './NewGroup'
import { DuplicateReview } from './CatalogReview'
import { inventorySearchText, refinedMatch, emptyRefinements, type InventoryRefinements } from './inventorySearch'
import { InventorySubcategories, MoveInventoryForm } from './InventorySubcategories'
import { inventoryMetrics, ownedInventoryEntry } from './inventoryMetrics'
import { intendedPurposes, lifeStatuses, livestockDefaults, livestockParent } from './livestock'
import { Fragment, useEffect, useRef, useState } from 'react'
import { SlidersHorizontal, Plus, Search, X, Layers, PackagePlus, ListPlus } from 'lucide-react'
import { useInventory } from './context'
import { collectionBalances, equipmentStatus, individualCollection, itemTypes, trackingModes, newItem, priorities, shopping, sortItems, sorts, type Item, type Priority, type Sort, type Status } from './model'
import { CategoryHead, Field, Empty, LivestockSummary, Progress, Row } from './ui'
import { CategoryNameForm, CategoryRemoval } from './CategoryForms'
import { QuickAdd } from './QuickAdd'
import { db } from './storage'
import { ContextMenu } from './ContextMenu'
import { SwipeHeader } from './SwipeHeader'
import { CategoryOrder } from './CategoryOrder'

export type InventoryFocus = { review?: boolean; status?: Status | 'Active'; livestock?: boolean }
export function Inventory({ focus }: { focus: InventoryFocus }) {
  const { data, preferences, run, toggleOwnership, ownershipPending, openItem, openGroup, openTransactions, copy, exportCsv } = useInventory()
  const { prefs, items, categories, subcategories } = data
  const balances = collectionBalances(items)
  const [editing, setEditing] = useState(false)
  const [reviewDuplicates, setReviewDuplicates] = useState(false)
  const [refinements, refine] = useState<InventoryRefinements>({ ...emptyRefinements })
  const refinementCount = Object.values(refinements).filter(Boolean).length
  const [memberLimit, setMemberLimit] = useState(30)
  const editButton = useRef<HTMLButtonElement>(null)
  const [query, setQuery] = useState('')
  const [collapsedResults, setCollapsedResults] = useState<string[]>([])
  const [collapsedSearchGroups, setCollapsedSearchGroups] = useState<string[]>([])
  const search = (value: string) => { setQuery(value); setCollapsedResults([]); setCollapsedSearchGroups([]); setRevealItem('') }
  const [ownership, setOwnership] = useState('All')
  const [priority, setPriority] = useState<Priority | 'All'>(focus.review ? 'Essential' : focus.status || focus.livestock ? 'All' : prefs.priority)
  const [animalsOnly, setAnimalsOnly] = useState(!!focus.livestock)
  const [status, setStatus] = useState<InventoryFocus['status']>(focus.review ? 'Unreviewed' : focus.status)
  const statusFilterLabel = status === 'Active' ? 'active' : status?.toLowerCase()
  const [sort, setSort] = useState(prefs.sort)
  const [menu, setMenu] = useState(false)
  const [sorting, setSorting] = useState(false)
  const [expanded, setExpanded] = useState(() => new Set(prefs.rememberExpanded ? prefs.expanded : ['category-1']))
  const [expandedGroups, setExpandedGroups] = useState(prefs.rememberExpanded ? prefs.expandedSubcategories : [])
  const [movingItem, setMovingItem] = useState('')
  const [adding, setAdding] = useState(false)
  const [itemKind, setItemKind] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [groupDraft, setGroupDraft] = useState<{ categoryId: string; subcategoryId?: string }>()
  const [itemSwipe, setItemSwipe] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [newList, setNewList] = useState(false)
  const [listMenu, setListMenu] = useState('')
  const [itemMenu, setItemMenu] = useState('')
  const [swipe, setSwipe] = useState('')
  useEffect(() => {
    if (!swipe && !itemSwipe) return
    const close = (event: PointerEvent) => {
      const target = event.target
      if (itemSwipe && target instanceof Element && !target.closest('#equipment-' + CSS.escape(itemSwipe))) setItemSwipe('')
      if (target instanceof Element && !target.closest('.swipe-header')?.closest('.category')?.matches('[data-swiped="true"]')) setSwipe('')
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [swipe, itemSwipe])
  const [listAction, setListAction] = useState<{ id: string; action: 'add' | 'rename' | 'remove' }>()
  const [revealItem, setRevealItem] = useState('')
  const [scrollTarget, setScrollTarget] = useState('')
  useEffect(() => {
    const element = scrollTarget && document.getElementById(scrollTarget)
    if (element) {
      element.scrollIntoView({ block: 'nearest' })
      setScrollTarget('')
    }
  }, [scrollTarget, categories, items])
  function clearFilters() {
    search('')
    setOwnership('All')
    setPriority('All')
    setStatus(undefined)
    setAnimalsOnly(false)
    refine({ ...emptyRefinements })
    setCategoryFilter('')
  }
  const queryTerm = query.trim().toLowerCase()
  const subcategoryNames = new Map(subcategories.map(group => [group.id, group.name]))
  const groupExists = (key: string) => subcategoryNames.has(key)
  function expandGroups(keys: string[]) {
    const clean = keys.filter(groupExists)
    setExpandedGroups(clean)
    if (prefs.rememberExpanded) void preferences({ expandedSubcategories: clean })
  }
  function matchesFilters(item: Item, category: string, grouped: boolean, includeInactive = false) {
    return (includeInactive || !grouped || item.type !== 'Livestock' || prefs.showInactiveLivestock || refinements.lifecycle || item.livestock?.lifeStatus === 'Active') &&
      (!animalsOnly || (item.type === 'Livestock' && !item.archived)) &&
      (status ? !item.archived && item.status !== 'Not Applicable' :
        (!item.archived || prefs.showArchived) && (item.status !== 'Not Applicable' || prefs.showExcluded)) &&
      (!status || status === 'Active' || (status === 'Owned' ? ownedInventoryEntry(item, balances) : equipmentStatus(item, balances) === status)) &&
      ((status !== 'Unreviewed' && status !== 'Needed') || item.type !== 'Livestock') &&
      (ownership === 'All' || ownedInventoryEntry(item, balances) === (ownership === 'Owned')) &&
      (priority === 'All' || item.priority === priority) &&
      (!categoryFilter || item.categoryId === categoryFilter) && refinedMatch(item, refinements, data, balances) && ((category + ' ' + inventorySearchText(item, data)).toLowerCase().includes(queryTerm) || item.id.toLowerCase() === queryTerm)
  }
  const filtered = !!query.trim() || ownership !== 'All' || priority !== 'All' || !!status || animalsOnly || refinementCount > 0 || !!categoryFilter
  const { activeEntries, ownedEntries, equipment, livestock } = inventoryMetrics(items)
  const visible = sortItems(items.filter(item => !item.collectionId), sort, categories)
  async function expand(ids: string[]) {
    if (!prefs.rememberExpanded || await preferences({ expanded: ids })) setExpanded(new Set(ids))
  }
  function add() {
    const category = categories.find(category => !category.archived)
    if (category) openItem(newItem(category.id))
    else setNewList(true)
  }
  const groups = categories.flatMap(category => {
    if (category.archived && !prefs.showArchived && !status && !animalsOnly) return []
    const all = items.filter(item => item.categoryId === category.id)
    const children = subcategories.filter(group => group.parentId === category.id)
    const grouped = livestockParent(category)
    const matches = visible.filter(item => item.categoryId === category.id &&
      (item.id === revealItem || matchesFilters(item, category.name, grouped)))
    const showEmpty = (grouped && !queryTerm && (!filtered || animalsOnly)) ||
      (!!queryTerm && children.some(group => group.name.toLowerCase().includes(queryTerm)))
    const hidden = grouped && !prefs.showInactiveLivestock && !!queryTerm &&
      all.some(item => item.type === 'Livestock' && item.livestock?.lifeStatus !== 'Active' && matchesFilters(item, category.name, grouped, true))
    return matches.length || showEmpty || hidden || (!filtered && (!all.length || category.archived))
      ? [{ category, all, matches, grouped, children, hidden }] : []
  })
  const memberMatches = (queryTerm || refinementCount > 0 || !!categoryFilter) ? sortItems(items.filter(item => item.collectionId && matchesFilters(item, categories.find(row => row.id === item.categoryId)?.name ?? '', true)), sort, categories) : []
  if (reviewDuplicates) return <DuplicateReview close={() => setReviewDuplicates(false)} />
  if (groupDraft) return <NewGroup {...groupDraft} close={() => setGroupDraft(undefined)} />
  if (filtersOpen) return <><div className="title-line"><h1>Filters</h1><button className="primary" onClick={() => setFiltersOpen(false)}>Done</button></div>
    <section className="panel">
      <Field label="Category"><select value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)}><option value="">All</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      <div className="select-wrap"><select aria-label="Priority filter" value={priority} onChange={e => { setRevealItem(''); setPriority(e.target.value as typeof priority) }}>
        <option value="All">All priority levels</option>{priorities.map((level, index) =>
          <option key={level} value={level}>{['Essential only', 'Recommended only', 'Future purchases'][index]}</option>)}
      </select></div>
        <div className="form-grid">
          {([['type', 'Item type', itemTypes], ['mode', 'Tracking method', trackingModes],
            ['location', 'Location filter', [...new Set([...(data.locations ?? []).map(row => row.name), ...items.map(item => item.location).filter(Boolean)])]]] as const).map(([key, label, options]) =>
            <Field key={key} label={label}><select value={refinements[key]} onChange={event => { refine({ ...refinements, ...(key === 'type' && event.target.value !== 'Livestock' ? { purpose: '', lifecycle: '', species: '', breed: '' } : {}), [key]: event.target.value }); setCollapsedResults([]); setMemberLimit(30) }}>
              <option value="">All</option>{options.map(option => <option key={option}>{option}</option>)}
            </select></Field>)}
          <Field label="Minimum current quantity"><input type="number" min="0" step="1" value={refinements.minimum} onChange={event => refine({ ...refinements, minimum: event.target.value })} /></Field>
          {(['group', 'origin'] as const).map(key => <Field key={key} label={key === 'group' ? 'Current management group' : 'Origin group'}><select value={refinements[key]} onChange={event => refine({ ...refinements, [key]: event.target.value })}>
            <option value="">All</option>{items.filter(individualCollection).map(group => <option value={group.id} key={group.id}>{group.name}</option>)}
          </select></Field>)}
          {(animalsOnly || refinements.type === 'Livestock') && <>
            {([['purpose', 'Intended purpose', intendedPurposes], ['lifecycle', 'Lifecycle status', lifeStatuses]] as const).map(([key, label, options]) => <Field key={key} label={label}><select value={refinements[key]} onChange={event => refine({ ...refinements, [key]: event.target.value })}><option value="">All</option>{options.map(option => <option key={option}>{option}</option>)}</select></Field>)}
            {(['species', 'breed'] as const).map(key => <Field key={key} label={key === 'species' ? 'Species filter' : 'Breed filter'}><input value={refinements[key]} onChange={event => refine({ ...refinements, [key]: event.target.value })} /></Field>)}
          </>}
        </div>
    </section><button className="secondary" onClick={clearFilters}>Reset</button></>
  if (editing) return <CategoryOrder close={() => {
    setEditing(false)
    requestAnimationFrame(() => editButton.current?.focus({ preventScroll: true }))
  }} />
  return <>
    <div className="title-line inventory-title"><h1>Inventory</h1><div className="inventory-header-actions"><button className="primary" aria-expanded={adding} onClick={() => setAdding(!adding)}><Plus size={16} /> Add</button><button ref={editButton} className="secondary" disabled={!categories.some(category => !category.archived)} onClick={() => {
      setMenu(false)
      setListMenu('')
      setSwipe('')
      setEditing(true)
    }}>Edit</button><ContextMenu label="Inventory actions" open={menu} change={open => { setMenu(open); setListMenu(''); setSwipe('') }}>
        {[
          ['Sort equipment', () => setSorting(!sorting)],
          ['Expand all categories', () => { setCollapsedResults([]); expand(categories.map(c => c.id)) }], ['Collapse all categories', () => { setCollapsedResults(categories.map(c => c.id)); expand([]) }],
          ['Copy remaining shopping list', () => copy(shopping(items), 'purchases')], ['Copy complete inventory', () => copy()],
          ['Export inventory', () => exportCsv()], ['Review possible duplicates', () => setReviewDuplicates(true)],
        ].map(([label, action]) => <button role="menuitem" key={label as string} onClick={() => { setMenu(false); (action as () => void)() }}>{label as string}</button>)}
    </ContextMenu></div></div>
    {adding && <div className="actions add-options">
      <button className="secondary" onClick={() => { setAdding(false); setItemKind(true) }}><PackagePlus size={17} /> New Item</button>
      <button className="secondary" onClick={() => { setAdding(false); setGroupDraft({ categoryId: categories.find(c => !c.archived)?.id ?? '' }) }}><Layers size={17} /> New Group</button>
      <button className="secondary" onClick={() => { setAdding(false); setNewList(true) }}><ListPlus size={17} /> New List</button>
    </div>}
    {itemKind && <div className="actions add-options" aria-label="New item type">
      <button className="secondary" onClick={() => { setItemKind(false); add() }}>Equipment or supplies</button>
      <button className="secondary" onClick={() => {
        setItemKind(false)
        const category = categories.find(row => !row.archived && livestockParent(row)) ?? categories.find(row => !row.archived)
        if (category) openItem({ ...newItem(category.id), type: 'Livestock', quantity: 0, livestock: { ...livestockDefaults } })
        else setNewList(true)
      }}>Livestock</button>
    </div>}
    {newList && <div className="inset"><CategoryNameForm label="List name" submit="Create" expand
      cancel={() => setNewList(false)} onSave={category => {
        clearFilters()
        setExpanded(previous => new Set([...previous, category.id]))
        setScrollTarget(category.id)
        setNewList(false)
        setListAction(undefined)
      }} /></div>}
    <div className="metrics"><div><strong>{ownedEntries} / {activeEntries}</strong><span>Owned inventory entries</span></div>
      <div><strong>{equipment.percent}%</strong><span>Equipment coverage</span></div></div>
    <Progress percent={equipment.percent} label="Equipment coverage" />
    <p className="inventory-coverage-note muted">{equipment.owned} of {equipment.total} non-livestock entries owned</p>
    <LivestockSummary totals={livestock} onOpen={() => { clearFilters(); setAnimalsOnly(true) }} />
    <div className="filters">
      <div className="inventory-search-line"><div className="search"><Search size={19} /><input aria-label="Search inventory" placeholder="Search inventory…" value={query} onChange={e => search(e.target.value)} />
        {query && <button className="icon" aria-label="Clear search" onClick={() => search('')}><X size={18} /></button>}</div>
      <button className="secondary filter-trigger" aria-label="Inventory filters" aria-pressed={!!(refinementCount || categoryFilter || animalsOnly || status || priority !== 'All')} onClick={() => setFiltersOpen(true)}><SlidersHorizontal size={20} /></button></div>
      <div className="segmented" role="group" aria-label="Ownership filter">{['All', 'Not owned', 'Owned'].map(label =>
        <button key={label} aria-pressed={label === ownership} onClick={() => { setRevealItem(''); setStatus(undefined); setOwnership(label) }}>{label}</button>)}</div>
      {sorting && <Field label="Sort equipment"><select value={sort} onChange={e => setSort(e.target.value as Sort)}>{sorts.map(value => <option key={value}>{value}</option>)}</select></Field>}
      <div className="filter-chips">
        {priority !== 'All' && <button onClick={() => setPriority('All')}>{priority} ×</button>}
        {animalsOnly && <button onClick={() => setAnimalsOnly(false)}>Livestock ×</button>}
        {status && <button onClick={() => setStatus(undefined)}>{statusFilterLabel} ×</button>}
        {categoryFilter && <button onClick={() => setCategoryFilter('')}>{categories.find(c => c.id === categoryFilter)?.name} ×</button>}
        {Object.entries(refinements).filter(([, value]) => value).map(([key, value]) => <button key={key} onClick={() => refine({ ...refinements, [key]: '' })}>{items.find(i => i.id === value)?.name ?? value} ×</button>)}
      </div>
    </div>
    {!!memberMatches.length && <section className="subsection"><h2>Matching individual records ({memberMatches.length})</h2>
      <ul className="plain-list">{memberMatches.slice(0, memberLimit).map(item => <li key={item.id} id={'equipment-' + item.id}><InventoryRowActions item={item} open={itemSwipe === item.id} setOpen={open => setItemSwipe(open ? item.id : '')}><button className="history-row" onClick={() => openItem(item)}><span><strong>{item.name}</strong><small>{items.find(group => group.id === item.collectionId)?.name} · {item.location} · {item.livestock?.lifeStatus ?? item.status}</small></span></button></InventoryRowActions></li>)}</ul>
      {memberMatches.length > memberLimit && <button className="secondary" onClick={() => setMemberLimit(memberLimit + 30)}>Show more matching individuals</button>}
    </section>}
    <div className="categories">{groups.map(({ category, all, matches, grouped, children, hidden }) => {
      const revealing = !!query.trim() || !!status || animalsOnly || refinementCount > 0 || !!categoryFilter
      const open = revealing ? !collapsedResults.includes(category.id) : expanded.has(category.id)
      const action = listAction?.id === category.id ? listAction.action : undefined
      const begin = (next: 'add' | 'rename' | 'remove') => {
        setListMenu('')
        setListAction({ id: category.id, action: next })
        if (next === 'add' && !open) {
          setCollapsedResults(previous => previous.filter(id => id !== category.id))
          void expand([...expanded, category.id])
        }
      }
      const archive = () => {
        setSwipe('')
        void run(() => db.categories.update(category.id, { archived: !category.archived }))
      }
      const remove = () => {
        setSwipe('')
        if (all.length) begin('remove')
        else if (confirm('Delete this empty list?')) void run(() => db.removeCategory(category.id), 'List removed.')
      }
      const renderRows = (rows: Item[]) => rows.length > 0 && <ul className="equipment-list">{rows.map(item => <Fragment key={item.id}>
        <Row swipe={{ open: itemSwipe === item.id, setOpen: open => { setSwipe(''); setItemSwipe(open ? item.id : '') } }} item={item} owned={ownedInventoryEntry(item, balances)} quantityLocked={item.trackingMode === 'Quantity' && item.quantity !== null} units={individualCollection(item) ? balances.get(item.id) ?? 0 : undefined} pending={ownershipPending(item.id)} onOpen={() => individualCollection(item) || item.livestock?.tracking === 'Group' || (!item.catalog && item.trackingMode === 'Quantity') ? openGroup(item) : openItem(item)} onToggle={() => void toggleOwnership(item)}
          actions={(children.length > 0 || item.status === 'Owned' || item.type === 'Livestock') && <ContextMenu label={'Item actions for ' + item.name}
            open={itemMenu === item.id} change={value => { setItemMenu(value ? item.id : ''); setListMenu(''); setSwipe(''); setMenu(false) }}>
            <button role="menuitem" onClick={() => openItem(item)}>Open details</button>
            <button role="menuitem" onClick={() => openTransactions({ mode: 'sale', itemId: item.id })}>Record a sale</button>
            {children.length > 0 &&
              <button role="menuitem" onClick={() => setMovingItem(item.id)}>Move to subcategory</button>}
          </ContextMenu>} />
        {movingItem === item.id && <li><MoveInventoryForm item={item} groups={children} close={() => setMovingItem('')} /></li>}
      </Fragment>)}</ul>
      return <section className="category overview-card" id={category.id} key={category.id} data-swiped={swipe === category.id}>
        <SwipeHeader open={swipe === category.id} setOpen={value => {
          setSwipe(value ? category.id : ''); if (value) setItemSwipe('')
          setListMenu('')
          setMenu(false)
        }} archive={archive} remove={remove} archived={category.archived}>
        <CategoryHead name={category.name + (category.archived ? ' (archived)' : '')} items={all} balances={balances} open={open} livestockRoot={grouped}
          onClick={() => {
            if (revealing) setCollapsedResults(previous => open ? [...previous, category.id] : previous.filter(id => id !== category.id))
            else void expand(open ? [...expanded].filter(id => id !== category.id) : [...expanded, category.id])
          }} actions={<ContextMenu label={'List actions for ' + category.name} open={listMenu === category.id}
            change={value => { setListMenu(value ? category.id : ''); setMenu(false); setSwipe('') }}>
            {!category.archived && <><button role="menuitem" onClick={() => begin('add')}>Add item</button><button role="menuitem" onClick={() => { setListMenu(''); setGroupDraft({ categoryId: category.id }) }}><Layers size={17} /> New Group</button></>}
            <button role="menuitem" onClick={() => begin('rename')}>Rename list</button>
            <button role="menuitem" onClick={archive}>{category.archived ? 'Restore list' : 'Archive list'}</button>
            <button role="menuitem" disabled={!!all.length && !categories.some(c => c.id !== category.id && !c.archived)} onClick={remove}>Remove list</button>
          </ContextMenu>} />
        </SwipeHeader>
        {action === 'rename' && <CategoryNameForm category={category} label="List name" submit="Save name" onSave={() => setListAction(undefined)} cancel={() => setListAction(undefined)} />}
        {action === 'remove' && <CategoryRemoval category={category} cancel={() => setListAction(undefined)} />}
        {open && <>
          {hidden && <p className="muted">Inactive livestock match this search.</p>}
          {(grouped || children.length > 0 || !category.archived) ? <InventorySubcategories category={category} newGroup={subcategoryId => setGroupDraft({ categoryId: category.id, subcategoryId })} livestock={grouped} groups={children} all={all} matches={matches}
            query={queryTerm} filtering={!!queryTerm || ownership !== 'All' || priority !== 'All' || !!status || refinementCount > 0 || !!categoryFilter}
            renderRows={renderRows} balances={balances}
            expanded={key => (queryTerm || refinementCount > 0 || !!categoryFilter) ? !collapsedSearchGroups.includes(key) : expandedGroups.includes(key)}
            toggle={key => {
              if (queryTerm || refinementCount > 0 || !!categoryFilter) setCollapsedSearchGroups(previous => previous.includes(key) ? previous.filter(id => id !== key) : [...previous, key])
              else expandGroups(expandedGroups.includes(key) ? expandedGroups.filter(id => id !== key) : [...expandedGroups, key])
            }}
            expandNew={key => {
              const keys = [...new Set([...expandedGroups.filter(groupExists), key])]
              setExpandedGroups(keys)
              if (prefs.rememberExpanded) void preferences({ expandedSubcategories: keys })
            }} />
            : matches.length ? renderRows(matches) : <Empty>{all.length ? 'No equipment matches the current filters.' : 'No equipment in this category yet.'}</Empty>}
          {!category.archived && (action === 'add' ? <QuickAdd categoryId={category.id} cancel={() => setListAction(undefined)} onAdd={item => {
            setListAction(undefined)
            setScrollTarget('equipment-' + item.id)
            if (!matchesFilters(item, category.name, grouped)) {
              clearFilters()
              setRevealItem(item.id)
            }
            if (!expanded.has(category.id)) void expand([...expanded, category.id])
          }} /> : !grouped && <button className="text-button" onClick={() => begin('add')}><Plus size={16} /> Add Item</button>)}
        </>}
      </section>
    })}</div>
    {!groups.length && !memberMatches.length && <Empty>No equipment matches. Try changing the search or filters.</Empty>}
    <footer className="actions"><button className="secondary" onClick={() => copy()}>Copy inventory</button><button className="secondary" onClick={() => exportCsv()}>Export CSV</button></footer>
  </>
}
