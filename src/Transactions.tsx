import { allowDiscard } from './unsaved'
import { finance, type Sale } from './sales'
import { SaleDetails, SaleForm, SalesList } from './SalesHistory'
import { useEffect, useState } from 'react'
import { ArrowLeftRight, ChevronRight, Pin, Plus, Receipt, ShoppingCart } from 'lucide-react'
import { ContextMenu } from './ContextMenu'
import { useInventory } from './context'
import { download, plannedCsv, purchaseCsv, salesCsv } from './backup'
import { collectionBalances, currentQuantity, localDate, priorities, unitsNeeded, type Item, type PurchaseTransaction } from './model'
import { moneyCents, plannedCents, matchesPurchasePeriod, spending } from './purchaseLedger'
import { PurchasePlanForm, PurchaseRecordForm } from './PurchaseForms'
import { historySorts, PurchaseHistoryList, PurchaseTransactionDetails, type HistorySort } from './PurchaseHistory'
import { db } from './storage'
import { Empty } from './ui'

export type TransactionFocus = { mode: 'plan' | 'record' | 'history' | 'annual' | 'sale' | 'sales' | 'planned' | 'essentials'; itemId: string }
const plannedSorts = ['Priority', 'Equipment name', 'Estimated remaining cost', 'Category'] as const
type PlannedSort = typeof plannedSorts[number]
type Panel = { mode: 'plan' | 'record' | 'estimate' | 'details' | 'sale' | 'sale-details'; id?: string }

export function Transactions({ focus }: { focus?: TransactionFocus }) {
  const { data, copy, openItem, run } = useInventory()
  const [segment, setSegment] = useState<'planned' | 'history' | 'sales'>(() =>
    focus?.mode === 'sales' || (!focus && history.state?.purchaseSegment === 'sales') ? 'sales' :
    (focus?.mode === 'history' || focus?.mode === 'annual') || (!focus && history.state?.purchaseSegment === 'history') ? 'history' : 'planned')
  const [linked, setLinked] = useState(focus?.mode === 'history' || focus?.mode === 'sales' ? focus.itemId : '')
  const [panel, setPanel] = useState<Panel | undefined>(focus?.mode === 'plan' || focus?.mode === 'record' || focus?.mode === 'sale' ? { mode: focus.mode, id: focus.itemId } : undefined)
  const [adding, setAdding] = useState(false)
  const [menu, setMenu] = useState('')
  const [period, setPeriod] = useState<string>(() => {
    if (focus) return focus.mode === 'history' || (focus.mode === 'sales' && focus.itemId) ? 'all' : 'year'
    const saved: unknown = history.state?.purchasePeriod
    return typeof saved === 'string' && /^(month|year|all|\d{4})$/.test(saved) ? saved : 'year'
  })
  const [plannedSort, setPlannedSort] = useState<PlannedSort>('Priority')
  const [historySort, setHistorySort] = useState<HistorySort>('Newest first')
  const [salesSearch, setSalesSearch] = useState(false)
  const [saleQuery, setSaleQuery] = useState('')
  const [recent, setRecent] = useState('')
  const today = localDate()
  const year = today.slice(0, 4)
  const years = [...new Set([...[...data.purchases, ...data.sales, ...data.services].map(record => record.date.slice(0, 4)), period]
    .filter(value => /^\d{4}$/.test(value) && value < year))].sort().reverse()
  const { purchases: filtered, sales, planned, actual, maintenance, services, estimate, revenue, net, incomplete } = finance(data, period, today)
  const visibleSales = sales.filter(record => (!linked || (record.itemId === linked || record.batch?.members.some(member => member.itemId === linked))) &&
    [record.itemName, record.categoryName, record.buyer].join(' ').toLowerCase().includes(saleQuery.trim().toLowerCase()))
  const visibleHistory = linked ? filtered.filter(record => record.itemId === linked) : filtered
  const categories = new Map(data.categories.map(category => [category.id, category.name]))
  const balances = collectionBalances(data.items)
  const quantity = (item: Item) => currentQuantity(item, balances)
  const grouped = priorities.map(priority => ({ priority, items: planned.filter(item => item.priority === priority).sort((a, b) => {
    const pinned = Number(b.pinned) - Number(a.pinned)
    const byName = a.name.localeCompare(b.name)
    if (pinned) return pinned
    if (plannedSort === 'Category') return (categories.get(a.categoryId) ?? '').localeCompare(categories.get(b.categoryId) ?? '') || byName
    if (plannedSort === 'Estimated remaining cost') {
      const left = plannedCents(a, quantity(a)), right = plannedCents(b, quantity(b))
      return left === right ? byName : left === null ? 1 : right === null || left > right ? -1 : 1
    }
    return plannedSort === 'Equipment name' ? byName : 0
  }) })).filter(group => group.items.length)
  const ordered = grouped.flatMap(group => group.items)
  const item = data.items.find(item => item.id === panel?.id)
  const record = data.purchases.find(record => record.id === panel?.id)
  const sale = data.sales.find(record => record.id === panel?.id)

  useEffect(() => {
    if (focus?.mode === 'essentials') document.getElementById('essential-purchases')?.scrollIntoView({ block: 'start' })
  }, [focus])

  useEffect(() => {
    history.replaceState({ ...history.state, purchaseSegment: segment, purchasePeriod: period }, '')
  }, [segment, period])

  useEffect(() => {
    if (recent && data.purchases.some(record => record.id === recent)) {
      document.getElementById('purchase-' + recent)?.scrollIntoView({ block: 'nearest' })
      setRecent('')
    }
  }, [recent, data.purchases])

  function switchSegment(next: typeof segment) {
    if (!allowDiscard()) return
    setSegment(next)
    setLinked('')
    setPanel(undefined)
    setAdding(false)
    setMenu('')
  }
  function showSaved(saved?: PurchaseTransaction) {
    setPanel(undefined)
    if (!saved) return
    setSegment('history')
    if (linked !== saved.itemId) setLinked('')
    if (!matchesPurchasePeriod(saved.date, period, today)) setPeriod(saved.date.startsWith(year) ? 'year' : saved.date.slice(0, 4))
    setRecent(saved.id)
  }
  function saleSaved(saved?: Sale) {
    setPanel(undefined)
    if (!saved) return
    setSegment('sales')
    setSaleQuery('')
    if (linked !== saved.itemId) setLinked('')
    if (!matchesPurchasePeriod(saved.date, period, today)) setPeriod(saved.date.slice(0, 4) === year ? 'year' : saved.date.slice(0, 4))
  }
  const apply = (item: Item, action: Parameters<typeof db.changeItem>[1]) => void run(() => db.changeItem(item, action))
  const periodLabel = period === 'all' ? 'All time' : period === 'month' ? 'This month' : 'In ' + (period === 'year' ? year : period)
  return <>
    <div className="title-line"><h1>Transactions</h1>
      <div className="inventory-header-actions">
        <ContextMenu label="Transaction actions" open={menu === 'page'} change={open => { setMenu(open ? 'page' : ''); setAdding(false) }}>
          {segment === 'sales' ? <>
            <button role="menuitem" onClick={() => { setSalesSearch(!salesSearch); setSaleQuery('') }}>{salesSearch ? 'Close search' : 'Search sales'}</button>
            <button role="menuitem" onClick={() => void run(() => download(salesCsv(visibleSales), `HomesteadManagement-Sales-${today}.csv`,
              'text/csv;charset=utf-8'), 'Sales CSV download started.')}>Export sales CSV</button>
          </> : <>
            {(segment === 'planned' ? plannedSorts : historySorts).map(sort => <button key={sort} role="menuitemradio"
              aria-checked={sort === (segment === 'planned' ? plannedSort : historySort)} onClick={() => {
                if (segment === 'planned') setPlannedSort(sort as PlannedSort)
                else setHistorySort(sort as HistorySort)
              }}>{sort}</button>)}
            {segment === 'planned' ? <>
              <button role="menuitem" onClick={() => copy(ordered, 'purchases')}>Copy purchasing list</button>
              <button role="menuitem" onClick={() => void run(() => download(plannedCsv(ordered, data), `HomesteadManagement-Planned-${today}.csv`,
                'text/csv;charset=utf-8'), 'Planned CSV download started.')}>Export planned CSV</button>
            </> : <button role="menuitem" onClick={() => void run(() => download(purchaseCsv(visibleHistory), `HomesteadManagement-Purchases-${today}.csv`,
              'text/csv;charset=utf-8'), 'Purchase CSV download started.')}>Export history CSV</button>}
          </>}
        </ContextMenu>
        <button className="primary purchase-add" aria-expanded={adding} onClick={() => { if (!allowDiscard()) return; setAdding(!adding); setPanel(undefined); setMenu('') }}><Plus size={17} /> Add</button>
      </div>
    </div>
    {adding && <div className="inset purchase-add-options">
      <button className="history-row" onClick={() => { setAdding(false); setPanel({ mode: 'plan' }) }}>
        <ShoppingCart size={19} /><span><strong>Plan a purchase</strong><small>Add equipment you intend to buy</small></span><ChevronRight size={16} />
      </button>
      <button className="history-row" onClick={() => { setAdding(false); setPanel({ mode: 'record' }) }}>
        <Receipt size={19} /><span><strong>Record a purchase</strong><small>Log equipment you already bought</small></span><ChevronRight size={16} />
      </button>
      <button className="history-row" onClick={() => { setAdding(false); setPanel({ mode: 'sale' }) }}>
        <ArrowLeftRight size={19} /><span><strong>Record a sale</strong><small>Log proceeds and optionally adjust stock</small></span><ChevronRight size={16} />
      </button>
    </div>}
    {(panel?.mode === 'plan' || panel?.mode === 'estimate') && <PurchasePlanForm key={panel.mode + (panel.id ?? '')}
      item={item} fixed={panel.mode === 'estimate'} close={saved => { setPanel(undefined); if (saved) setSegment('planned') }} />}
    {panel?.mode === 'record' && <PurchaseRecordForm key={panel.id ?? 'new'} item={item} fixed={!!panel.id} close={showSaved} />}
    {panel?.mode === 'details' && record && <PurchaseTransactionDetails key={record.id} record={record} close={showSaved} />}
    {panel?.mode === 'sale' && <SaleForm key={panel.id ?? 'new-sale'} itemId={panel.id} close={saleSaved} />}
    {panel?.mode === 'sale-details' && sale && <SaleDetails key={sale.id} record={sale} close={saleSaved} />}
    <label className="line spending-period"><span>Spending period</span><select value={period} onChange={e => setPeriod(e.target.value)}>
      <option value="month">This month</option><option value="year">This year</option>
      {years.map(value => <option key={value}>{value}</option>)}<option value="all">All time</option>
    </select></label>
    <div className="purchase-summaries">
      <section className="purchase-summary actual-summary" aria-label="Actual spending"><h2>Purchase spending</h2>
        <strong>{moneyCents(actual.total)}</strong><small>{periodLabel} · {filtered.length} {filtered.length === 1 ? 'purchase' : 'purchases'}</small>
        {!!actual.incomplete && <small>{actual.incomplete} incomplete · known totals only</small>}</section>
      <section className="purchase-summary" aria-label="Sales revenue"><h2>Sales revenue</h2>
        <strong className="sale-proceeds">{moneyCents(revenue.total)}</strong><small>{sales.length} {sales.length === 1 ? 'sale' : 'sales'}</small>
        {!!revenue.incomplete && <small>{revenue.incomplete} incomplete · known totals only</small>}</section>
      <section className="purchase-summary" aria-label="Net expenditure"><h2>Purchases less sales</h2>
        <strong>{moneyCents(net)}</strong>{!!incomplete && <small>{incomplete} incomplete transactions</small>}</section>
      <section className="purchase-summary" aria-label="Maintenance spending"><h2>Maintenance spending</h2>
        <strong>{moneyCents(maintenance.total)}</strong><small>{services.length} {services.length === 1 ? 'service record' : 'service records'}</small>
        {!!maintenance.incomplete && <small>{maintenance.incomplete} without a recorded cost</small>}
        <small>Shown separately because service costs may already be included in purchases.</small>
      </section>
      <section className="purchase-summary" aria-label="Planned spending"><h2>Planned spending</h2>
        <strong>{moneyCents(estimate.total)}</strong><small>{planned.length} planned {planned.length === 1 ? 'item' : 'items'}</small>
        {!!estimate.incomplete && <small>{estimate.incomplete} without an estimate</small>}</section>
    </div>
    <div className="segmented purchase-tabs" aria-label="Purchase view" role="group">
      <button aria-pressed={segment === 'planned'} onClick={() => switchSegment('planned')}>Planned ({planned.length})</button>
      <button aria-pressed={segment === 'history'} onClick={() => switchSegment('history')}>Purchases</button>
      <button aria-pressed={segment === 'sales'} onClick={() => switchSegment('sales')}>Sales</button>
    </div>
    {segment === 'sales' && salesSearch && <label className="field">Search sales<input type="search" value={saleQuery} onChange={event => setSaleQuery(event.target.value)} /></label>}
    {segment === 'sales' && linked && <div className="line"><span>{data.items.find(item => item.id === linked)?.name}</span>
      <button className="text-button" onClick={() => setLinked('')}>Show all sales</button></div>}
    {segment === 'planned' ? <>
      {!grouped.length && <Empty>No purchases planned.</Empty>}
      {grouped.map(({ priority, items }) => {
        const subtotal = spending(items, plannedCents)
        return <section className="subsection purchase-group" id={priority === 'Essential' ? 'essential-purchases' : undefined} key={priority}>
          <div className="line purchase-group-head"><h2>{priority} <small className="muted">{items.length} {items.length === 1 ? 'item' : 'items'}</small></h2>
            <div><strong>{subtotal.total === null ? 'Estimate unknown' : moneyCents(subtotal.total)}</strong>
              {subtotal.total !== null && !!subtotal.incomplete && <small className="muted">{subtotal.incomplete} without an estimate</small>}</div></div>
          <ul className="plain-list">{items.map(item => <li key={item.id} className="purchase-row">
            <div><button className="text-button item-link" onClick={() => openItem(item)}>{item.name}
              {item.pinned && <Pin size={14} aria-label="Pinned" />}</button>
              <small className="muted purchase-category">{categories.get(item.categoryId)}</small>
              <small className="muted">{unitsNeeded(item, quantity(item))} remaining</small></div>
            <div className="purchase-row-end"><strong>{moneyCents(plannedCents(item, quantity(item)))}</strong>
              <ContextMenu label={'Actions for ' + item.name} open={menu === item.id} change={open => setMenu(open ? item.id : '')}>
                <button role="menuitem" onClick={() => { setPanel({ mode: 'record', id: item.id }); setAdding(false); window.scrollTo(0, 0) }}>Record purchase</button>
                <button role="menuitem" onClick={() => { setPanel({ mode: 'estimate', id: item.id }); setAdding(false); window.scrollTo(0, 0) }}>Edit estimate</button>
                <button role="menuitem" onClick={() => apply(item, 'toggle-pin')}>{item.pinned ? 'Unpin' : 'Pin'}</button>
                <button role="menuitem" onClick={() => apply(item, 'remove-plan')}>Remove from planned purchases</button>
                <button role="menuitem" onClick={() => { if (confirm('Mark this equipment Not Applicable in inventory and remove its purchase plan?'))
                  apply(item, 'exclude') }}>Not applicable</button>
              </ContextMenu>
            </div>
          </li>)}</ul>
        </section>
      })}
    </> : segment === 'sales' ? <SalesList records={visibleSales} select={record => {
      setPanel({ mode: 'sale-details', id: record.id }); window.scrollTo(0, 0)
    }} /> : <>
      {linked && <div className="line"><span>{data.items.find(item => item.id === linked)?.name}</span>
        <button className="text-button" onClick={() => setLinked('')}>Show all equipment</button></div>}
      <PurchaseHistoryList records={visibleHistory} sort={historySort} select={record => { setPanel({ mode: 'details', id: record.id }); window.scrollTo(0, 0) }} />
    </>}
  </>
}
