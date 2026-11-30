import { inventoryMetrics, ownedInventoryEntry } from './inventoryMetrics'
import { livestockDefaults } from './livestock'
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Plus, Search, X } from 'lucide-react'
import { useInventory } from './context'
import { newItem, priorities, shopping, sortItems, sorts, type Item, type Priority, type Sort, type Status } from './model'
import { CategoryHead, Empty, LivestockSummary, Progress, Row } from './ui'
import { CategoryNameForm, CategoryRemoval } from './CategoryForms'
import { QuickAdd } from './QuickAdd'
import { db } from './storage'
import { ContextMenu } from './ContextMenu'
import { SwipeHeader } from './SwipeHeader'
import { CategoryOrder } from './CategoryOrder'

export type InventoryFocus = { review?: boolean; status?: Status | 'Active'; livestock?: boolean }
export function Inventory({ focus }: { focus: InventoryFocus }) {
  const { data, preferences, run, toggleOwnership, openItem, openTransactions, copy, exportCsv } = useInventory()
  const { prefs, items, categories } = data
  const [editing, setEditing] = useState(false)
  const editButton = useRef<HTMLButtonElement>(null)
  const [query, setQuery] = useState('')
  const [collapsedResults, setCollapsedResults] = useState<string[]>([])
  const search = (value: string) => { setQuery(value); setCollapsedResults([]); setRevealItem('') }
  const [ownership, setOwnership] = useState('All')
  const [priority, setPriority] = useState<Priority | 'All'>(focus.review ? 'Essential' : focus.status || focus.livestock ? 'All' : prefs.priority)
  const [animalsOnly, setAnimalsOnly] = useState(!!focus.livestock)
  const [status, setStatus] = useState<InventoryFocus['status']>(focus.review ? 'Unreviewed' : focus.status)
  const statusFilterLabel = status === 'Active' ? 'active' : status?.toLowerCase()
  const [sort, setSort] = useState(prefs.sort)
  const [menu, setMenu] = useState(false)
  const [sorting, setSorting] = useState(false)
  const [expanded, setExpanded] = useState(() => new Set(prefs.rememberExpanded ? prefs.expanded : ['category-1']))
  const [newList, setNewList] = useState(false)
  const [listMenu, setListMenu] = useState('')
  const [itemMenu, setItemMenu] = useState('')
  const [swipe, setSwipe] = useState('')
  useEffect(() => {
    if (!swipe) return
    const close = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Element && !target.closest('.swipe-header')?.closest('.category')?.matches('[data-swiped="true"]')) setSwipe('')
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [swipe])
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
  }
  function matchesFilters(item: Item, category: string) {
    return (!animalsOnly || (item.type === 'Livestock' && !item.archived)) &&
      (status ? !item.archived && item.status !== 'Not Applicable' :
        (!item.archived || prefs.showArchived) && (item.status !== 'Not Applicable' || prefs.showExcluded)) &&
      (!status || status === 'Active' || (status === 'Owned' ? ownedInventoryEntry(item) : item.status === status)) &&
      ((status !== 'Unreviewed' && status !== 'Needed') || item.type !== 'Livestock') &&
      (ownership === 'All' || ownedInventoryEntry(item) === (ownership === 'Owned')) &&
      (priority === 'All' || item.priority === priority) &&
      [item.name, category, item.brand, item.model, item.location, item.notes, item.livestock?.species, item.livestock?.breed, item.livestock?.tag].join(' ').toLowerCase().includes(query.trim().toLowerCase())
  }
  const filtered = !!query.trim() || ownership !== 'All' || priority !== 'All' || !!status || animalsOnly
  const { activeEntries, ownedEntries, equipment, livestock } = inventoryMetrics(items)
  const visible = sortItems(items, sort, categories)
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
    const matches = visible.filter(item => item.categoryId === category.id && (item.id === revealItem || matchesFilters(item, category.name)))
    return matches.length || (!filtered && (!all.length || category.archived))
      ? [{ category, all, matches }] : []
  })
  if (editing) return <CategoryOrder close={() => {
    setEditing(false)
    requestAnimationFrame(() => editButton.current?.focus({ preventScroll: true }))
  }} />
  return <>
    <div className="title-line inventory-title"><h1>Inventory</h1><div className="inventory-header-actions"><button className="secondary" aria-expanded={newList} onClick={() => setNewList(!newList)}><Plus size={16} /> New List</button><button ref={editButton} className="secondary" disabled={!categories.some(category => !category.archived)} onClick={() => {
      setMenu(false)
      setListMenu('')
      setSwipe('')
      setEditing(true)
    }}>Edit</button><ContextMenu label="Inventory actions" open={menu} change={open => { setMenu(open); setListMenu(''); setSwipe('') }}>
        {[
          ['Add custom equipment', add], ['Add livestock', () => {
            const category = categories.find(category => !category.archived)
            if (category) openItem({ ...newItem(category.id), type: 'Livestock', quantity: 0, livestock: { ...livestockDefaults } })
            else setNewList(true)
          }], ['Sort equipment', () => setSorting(!sorting)],
          ['Expand all categories', () => { setCollapsedResults([]); expand(categories.map(c => c.id)) }], ['Collapse all categories', () => { setCollapsedResults(categories.map(c => c.id)); expand([]) }],
          ['Copy remaining shopping list', () => copy(shopping(items), 'purchases')], ['Copy complete inventory', () => copy()],
          ['Export inventory', () => exportCsv()],
        ].map(([label, action]) => <button role="menuitem" key={label as string} onClick={() => { setMenu(false); (action as () => void)() }}>{label as string}</button>)}
    </ContextMenu></div></div>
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
      <div className="search"><Search size={19} /><input aria-label="Search inventory" placeholder="Search inventory…" value={query} onChange={e => search(e.target.value)} />
        {query && <button className="icon" aria-label="Clear search" onClick={() => search('')}><X size={18} /></button>}</div>
      <div className="segmented" role="group" aria-label="Ownership filter">{['All', 'Not owned', 'Owned'].map(label =>
        <button key={label} aria-pressed={label === ownership} onClick={() => { setRevealItem(''); setStatus(undefined); setOwnership(label) }}>{label}</button>)}</div>
      <div className="select-wrap"><select aria-label="Priority filter" value={priority} onChange={e => { setRevealItem(''); setPriority(e.target.value as typeof priority) }}>
        <option value="All">All priority levels</option>{priorities.map((level, index) =>
          <option key={level} value={level}>{['Essential only', 'Recommended only', 'Future purchases'][index]}</option>)}
      </select><ChevronDown size={17} /></div>
      {sorting && <label className="field"><span>Sort equipment</span><select value={sort} onChange={e => setSort(e.target.value as Sort)}>{sorts.map(value => <option key={value}>{value}</option>)}</select></label>}
      {animalsOnly && <button className="secondary" onClick={() => setAnimalsOnly(false)}>Clear livestock filter</button>}
      {status && <button className="secondary" onClick={() => setStatus(undefined)}>Clear {statusFilterLabel} filter</button>}
    </div>
    <div className="categories">{groups.map(({ category, all, matches }) => {
      const revealing = !!query.trim() || !!status || animalsOnly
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
      return <section className="category" id={category.id} key={category.id} data-swiped={swipe === category.id}>
        <SwipeHeader open={swipe === category.id} setOpen={value => {
          setSwipe(value ? category.id : '')
          setListMenu('')
          setMenu(false)
        }} archive={archive} remove={remove} archived={category.archived}>
        <CategoryHead name={category.name + (category.archived ? ' (archived)' : '')} items={all} open={open}
          onClick={() => {
            if (revealing) setCollapsedResults(previous => open ? [...previous, category.id] : previous.filter(id => id !== category.id))
            void expand(open ? [...expanded].filter(id => id !== category.id) : [...expanded, category.id])
          }} actions={<ContextMenu label={'List actions for ' + category.name} open={listMenu === category.id}
            change={value => { setListMenu(value ? category.id : ''); setMenu(false); setSwipe('') }}>
            {!category.archived && <button role="menuitem" onClick={() => begin('add')}>Add item</button>}
            <button role="menuitem" onClick={() => begin('rename')}>Rename list</button>
            <button role="menuitem" onClick={archive}>{category.archived ? 'Restore list' : 'Archive list'}</button>
            <button role="menuitem" disabled={!!all.length && !categories.some(c => c.id !== category.id && !c.archived)} onClick={remove}>Remove list</button>
          </ContextMenu>} />
        </SwipeHeader>
        {action === 'rename' && <CategoryNameForm category={category} label="List name" submit="Save name" onSave={() => setListAction(undefined)} cancel={() => setListAction(undefined)} />}
        {action === 'remove' && <CategoryRemoval category={category} cancel={() => setListAction(undefined)} />}
        {open && <>
          {matches.length ? <ul className="equipment-list">{matches.map(item => <Row key={item.id} item={item}
            onOpen={() => openItem(item)} onToggle={() => void toggleOwnership(item)}
            actions={(item.status === 'Owned' || item.type === 'Livestock') && <ContextMenu label={'Item actions for ' + item.name}
              open={itemMenu === item.id} change={value => { setItemMenu(value ? item.id : ''); setListMenu(''); setSwipe(''); setMenu(false) }}>
              <button role="menuitem" onClick={() => openItem(item)}>Open details</button>
              <button role="menuitem" onClick={() => openTransactions({ mode: 'sale', itemId: item.id })}>Record a sale</button>
            </ContextMenu>} />)}</ul> : <Empty>{all.length ? 'No equipment matches the current filters.' : 'No equipment in this category yet.'}</Empty>}
          {!category.archived && (action === 'add' ? <QuickAdd categoryId={category.id} cancel={() => setListAction(undefined)} onAdd={item => {
            setListAction(undefined)
            setScrollTarget('equipment-' + item.id)
            if (!matchesFilters(item, category.name)) {
              clearFilters()
              setRevealItem(item.id)
            }
            if (!expanded.has(category.id)) void expand([...expanded, category.id])
          }} /> : <button className="text-button" onClick={() => begin('add')}><Plus size={16} /> Add Item</button>)}
        </>}
      </section>
    })}</div>
    {!groups.length && <Empty>No equipment matches. Try changing the search or filters.</Empty>}
    <footer className="actions"><button className="secondary" onClick={() => copy()}>Copy inventory</button><button className="secondary" onClick={() => exportCsv()}>Export CSV</button></footer>
  </>
}
