import { useState } from 'react'
import { ChevronDown, Ellipsis, Search, X } from 'lucide-react'
import { useInventory } from './context'
import { coverage, newItem, priorities, shopping, sortItems, sorts, type Priority, type Sort } from './model'
import { CategoryHead, Empty, Progress, Row } from './ui'

export type InventoryFocus = { category?: string; review?: boolean }
export function Inventory({ focus, manage }: { focus: InventoryFocus; manage: () => void }) {
  const { data, preferences, toggleOwnership, openItem, copy, exportCsv } = useInventory()
  const { prefs, items, categories } = data
  const [query, setQuery] = useState('')
  const [collapsedResults, setCollapsedResults] = useState<string[]>([])
  const search = (value: string) => { setQuery(value); setCollapsedResults([]) }
  const [ownership, setOwnership] = useState('All')
  const [priority, setPriority] = useState<Priority | 'All'>(focus.review ? 'Essential' : focus.category ? 'All' : prefs.priority)
  const [review, setReview] = useState(!!focus.review)
  const [sort, setSort] = useState(prefs.sort)
  const [menu, setMenu] = useState(false)
  const [sorting, setSorting] = useState(false)
  const [expanded, setExpanded] = useState(() => new Set([...(prefs.rememberExpanded ? prefs.expanded : ['category-1']), ...(focus.category ? [focus.category] : [])]))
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
    const matches = visible.filter(item => item.categoryId === category.id &&
      (!item.archived || prefs.showArchived) && (item.status !== 'Not Applicable' || prefs.showExcluded) &&
      (ownership === 'All' || (item.status === 'Owned') === (ownership === 'Owned')) &&
      (priority === 'All' || item.priority === priority) && (!review || item.status === 'Unreviewed') &&
      [item.name, category.name, item.brand, item.model, item.location, item.notes].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
    return matches.length || (!filtered && !all.length) ? [{ category, all, matches }] : []
  })
  return <>
    <div className="title-line"><h1>Homestead Inventory</h1><div className="menu-wrap">
      <button className="icon" aria-label="Inventory actions" aria-expanded={menu} onClick={() => setMenu(!menu)}><Ellipsis /></button>
      {menu && <div className="action-menu" onKeyDown={event => { if (event.key === 'Escape') setMenu(false) }}>
        {[
          ['Add custom equipment', add], ['Manage categories', manage], ['Sort equipment', () => setSorting(!sorting)],
          ['Expand all categories', () => { setCollapsedResults([]); expand(categories.map(c => c.id)) }], ['Collapse all categories', () => { setCollapsedResults(categories.map(c => c.id)); expand([]) }],
          ['Copy remaining shopping list', () => copy(shopping(items))], ['Copy complete inventory', () => copy()],
          ['Export inventory', () => exportCsv()],
        ].map(([label, action]) => <button key={label as string} onClick={() => { setMenu(false); (action as () => void)() }}>{label as string}</button>)}
      </div>}
    </div></div>
    <div className="metrics"><div><strong>{stats.owned} / {stats.total}</strong><span>Items owned</span></div>
      <div><strong>{stats.percent}%</strong><span>Inventory coverage</span></div></div>
    <Progress percent={stats.percent} label="Inventory coverage" />
    <div className="filters">
      <div className="search"><Search size={19} /><input aria-label="Search equipment" placeholder="Search equipment…" value={query} onChange={e => search(e.target.value)} />
        {query && <button className="icon" aria-label="Clear search" onClick={() => search('')}><X size={18} /></button>}</div>
      <div className="segmented" role="group" aria-label="Ownership filter">{['All', 'Not owned', 'Owned'].map(label =>
        <button key={label} aria-pressed={label === ownership} onClick={() => setOwnership(label)}>{label}</button>)}</div>
      <div className="select-wrap"><select aria-label="Priority filter" value={priority} onChange={e => setPriority(e.target.value as typeof priority)}>
        <option value="All">All priority levels</option>{priorities.map((level, index) =>
          <option key={level} value={level}>{['Essential only', 'Recommended only', 'Future purchases'][index]}</option>)}
      </select><ChevronDown size={17} /></div>
      {sorting && <label className="field"><span>Sort equipment</span><select value={sort} onChange={e => setSort(e.target.value as Sort)}>{sorts.map(value => <option key={value}>{value}</option>)}</select></label>}
      {review && <button className="secondary" onClick={() => setReview(false)}>Clear unreviewed filter</button>}
    </div>
    <div className="categories">{groups.map(({ category, all, matches }) => {
      const revealing = !!query.trim() || review
      const open = revealing ? !collapsedResults.includes(category.id) : expanded.has(category.id)
      return <section className="category" id={category.id} key={category.id}>
        <CategoryHead name={category.name + (category.archived ? ' (archived)' : '')} items={all} open={open}
          onClick={() => {
            if (revealing) setCollapsedResults(previous => open ? [...previous, category.id] : previous.filter(id => id !== category.id))
            expand(open ? [...expanded].filter(id => id !== category.id) : [...expanded, category.id])
          }} />
        {open && (matches.length ? <ul className="equipment-list">{matches.map(item => <Row key={item.id} item={item}
          onOpen={() => openItem(item)} onToggle={() => void toggleOwnership(item)} />)}</ul> : <Empty>No equipment in this category yet.</Empty>)}
      </section>
    })}</div>
    {!groups.length && <Empty>No equipment matches. Try changing the search or filters.</Empty>}
    <footer className="actions"><button className="secondary" onClick={() => copy()}>Copy inventory</button><button className="secondary" onClick={() => exportCsv()}>Export CSV</button></footer>
  </>
}
