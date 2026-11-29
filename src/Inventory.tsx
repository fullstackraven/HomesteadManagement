import { useEffect, useState } from 'react'
import { ChevronDown, Ellipsis, Plus, Search, X } from 'lucide-react'
import { useInventory } from './context'
import { coverage, newItem, priorities, shopping, sortItems, sorts, type Item, type Priority, type Sort } from './model'
import { CategoryHead, Empty, Progress, Row } from './ui'
import { CategoryNameForm, CategoryRemoval } from './CategoryForms'
import { QuickAdd } from './QuickAdd'
import { db } from './storage'

export type InventoryFocus = { review?: boolean }
export function Inventory({ focus, manage }: { focus: InventoryFocus; manage: () => void }) {
  const { data, preferences, run, toggleOwnership, openItem, copy, exportCsv } = useInventory()
  const { prefs, items, categories } = data
  const [query, setQuery] = useState('')
  const [collapsedResults, setCollapsedResults] = useState<string[]>([])
  const search = (value: string) => { setQuery(value); setCollapsedResults([]); setRevealItem('') }
  const [ownership, setOwnership] = useState('All')
  const [priority, setPriority] = useState<Priority | 'All'>(focus.review ? 'Essential' : prefs.priority)
  const [review, setReview] = useState(!!focus.review)
  const [sort, setSort] = useState(prefs.sort)
  const [menu, setMenu] = useState(false)
  const [sorting, setSorting] = useState(false)
  const [expanded, setExpanded] = useState(() => new Set(prefs.rememberExpanded ? prefs.expanded : ['category-1']))
  const [newList, setNewList] = useState(false)
  const [listMenu, setListMenu] = useState('')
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
    setReview(false)
  }
  function matchesFilters(item: Item, category: string) {
    return (!item.archived || prefs.showArchived) && (item.status !== 'Not Applicable' || prefs.showExcluded) &&
      (ownership === 'All' || (item.status === 'Owned') === (ownership === 'Owned')) &&
      (priority === 'All' || item.priority === priority) && (!review || item.status === 'Unreviewed') &&
      [item.name, category, item.brand, item.model, item.location, item.notes].join(' ').toLowerCase().includes(query.trim().toLowerCase())
  }
  const filtered = !!query.trim() || ownership !== 'All' || priority !== 'All' || review
  const stats = coverage(items)
  const visible = sortItems(items, sort, categories)
  async function expand(ids: string[]) {
    if (!prefs.rememberExpanded || await preferences({ expanded: ids })) setExpanded(new Set(ids))
  }
  function add() {
    const category = categories.find(category => !category.archived)
    if (category) openItem(newItem(category.id))
    else manage()
  }
  const groups = categories.flatMap(category => {
    if (category.archived && !prefs.showArchived) return []
    const all = items.filter(item => item.categoryId === category.id)
    const matches = visible.filter(item => item.categoryId === category.id && (item.id === revealItem || matchesFilters(item, category.name)))
    return matches.length || (!filtered && (!all.length || category.archived))
      ? [{ category, all, matches }] : []
  })
  return <>
    <div className="title-line"><h1>Homestead Inventory</h1><div className="inventory-header-actions"><button className="secondary" aria-expanded={newList} onClick={() => setNewList(!newList)}><Plus size={16} /> New List</button><div className="menu-wrap">
      <button className="icon" aria-label="Inventory actions" aria-expanded={menu} onClick={() => setMenu(!menu)}><Ellipsis /></button>
      {menu && <div className="action-menu" onKeyDown={event => { if (event.key === 'Escape') setMenu(false) }}>
        {[
          ['Add custom equipment', add], ['Manage categories', manage], ['Sort equipment', () => setSorting(!sorting)],
          ['Expand all categories', () => { setCollapsedResults([]); expand(categories.map(c => c.id)) }], ['Collapse all categories', () => { setCollapsedResults(categories.map(c => c.id)); expand([]) }],
          ['Copy remaining shopping list', () => copy(shopping(items), 'purchases')], ['Copy complete inventory', () => copy()],
          ['Export inventory', () => exportCsv()],
        ].map(([label, action]) => <button key={label as string} onClick={() => { setMenu(false); (action as () => void)() }}>{label as string}</button>)}
      </div>}
    </div></div></div>
    {newList && <div className="inset"><CategoryNameForm label="List name" submit="Create" expand
      cancel={() => setNewList(false)} onSave={category => {
        clearFilters()
        setExpanded(previous => new Set([...previous, category.id]))
        setScrollTarget(category.id)
        setNewList(false)
        setListAction(undefined)
      }} /></div>}
    <div className="metrics"><div><strong>{stats.owned} / {stats.total}</strong><span>Items owned</span></div>
      <div><strong>{stats.percent}%</strong><span>Inventory coverage</span></div></div>
    <Progress percent={stats.percent} label="Inventory coverage" />
    <div className="filters">
      <div className="search"><Search size={19} /><input aria-label="Search equipment" placeholder="Search equipment…" value={query} onChange={e => search(e.target.value)} />
        {query && <button className="icon" aria-label="Clear search" onClick={() => search('')}><X size={18} /></button>}</div>
      <div className="segmented" role="group" aria-label="Ownership filter">{['All', 'Not owned', 'Owned'].map(label =>
        <button key={label} aria-pressed={label === ownership} onClick={() => { setRevealItem(''); setOwnership(label) }}>{label}</button>)}</div>
      <div className="select-wrap"><select aria-label="Priority filter" value={priority} onChange={e => { setRevealItem(''); setPriority(e.target.value as typeof priority) }}>
        <option value="All">All priority levels</option>{priorities.map((level, index) =>
          <option key={level} value={level}>{['Essential only', 'Recommended only', 'Future purchases'][index]}</option>)}
      </select><ChevronDown size={17} /></div>
      {sorting && <label className="field"><span>Sort equipment</span><select value={sort} onChange={e => setSort(e.target.value as Sort)}>{sorts.map(value => <option key={value}>{value}</option>)}</select></label>}
      {review && <button className="secondary" onClick={() => setReview(false)}>Clear unreviewed filter</button>}
    </div>
    <div className="categories">{groups.map(({ category, all, matches }) => {
      const revealing = !!query.trim() || review
      const open = revealing ? !collapsedResults.includes(category.id) : expanded.has(category.id)
      const index = categories.indexOf(category)
      const action = listAction?.id === category.id ? listAction.action : undefined
      const begin = (next: 'add' | 'rename' | 'remove') => {
        setListMenu('')
        setListAction({ id: category.id, action: next })
        if (next === 'add' && !open) {
          setCollapsedResults(previous => previous.filter(id => id !== category.id))
          void expand([...expanded, category.id])
        }
      }
      return <section className="category" id={category.id} key={category.id}>
        <CategoryHead name={category.name + (category.archived ? ' (archived)' : '')} items={all} open={open}
          onClick={() => {
            if (revealing) setCollapsedResults(previous => open ? [...previous, category.id] : previous.filter(id => id !== category.id))
            void expand(open ? [...expanded].filter(id => id !== category.id) : [...expanded, category.id])
          }} actions={<div className="menu-wrap" onKeyDown={event => { if (event.key === 'Escape') setListMenu('') }}>
            <button className="icon" aria-label={'List actions for ' + category.name} aria-expanded={listMenu === category.id}
              onClick={() => setListMenu(listMenu === category.id ? '' : category.id)}><Ellipsis /></button>
            {listMenu === category.id && <div className="action-menu">
              {!category.archived && <button onClick={() => begin('add')}>Add item</button>}
              <button onClick={() => begin('rename')}>Rename list</button>
              <button disabled={index === 0} onClick={() => { setListMenu(''); void run(() => db.moveCategory(category.id, -1)) }}>Move list up</button>
              <button disabled={index === categories.length - 1} onClick={() => { setListMenu(''); void run(() => db.moveCategory(category.id, 1)) }}>Move list down</button>
              <button onClick={() => { setListMenu(''); void run(() => db.categories.update(category.id, { archived: !category.archived })) }}>
                {category.archived ? 'Restore list' : 'Archive list'}
              </button>
              <button disabled={!categories.some(c => c.id !== category.id && !c.archived)} onClick={() => begin('remove')}>Remove list</button>
            </div>}
          </div>} />
        {action === 'rename' && <CategoryNameForm category={category} label="List name" submit="Save name" onSave={() => setListAction(undefined)} cancel={() => setListAction(undefined)} />}
        {action === 'remove' && <CategoryRemoval category={category} cancel={() => setListAction(undefined)} />}
        {open && <>
          {matches.length ? <ul className="equipment-list">{matches.map(item => <Row key={item.id} item={item}
            onOpen={() => openItem(item)} onToggle={() => void toggleOwnership(item)} />)}</ul> : <Empty>{all.length ? 'No equipment matches the current filters.' : 'No equipment in this category yet.'}</Empty>}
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
