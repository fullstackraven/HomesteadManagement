import { AnimalWorkspace } from './AnimalWorkspace'
import { LivestockDashboard } from './LivestockDashboard'
import { GroupWorkspace } from './GroupWorkspace'
import { managedGroup } from './model'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { liveQuery } from 'dexie'
import { useOffline } from './offline'
import { CalendarDays, ClipboardList, House, LayoutGrid, Settings as SettingsIcon, ArrowLeftRight } from 'lucide-react'
import { AppContext } from './context'
import { Inventory, type InventoryFocus } from './Inventory'
import { Details } from './Details'
import { Overview } from './Overview'
import type { AgendaMode } from './calendar'
import { Calendar } from './Calendar'
import type { TransactionFocus } from './Transactions'
import { Settings } from './Settings'
import { csv, download, validatedBackup, listText } from './backup'
import { localDate, pages, type Data, type Item, type Page, type Preferences } from './model'
import { db } from './storage'
import './style.css'
import { allowDiscard, protectUnload } from './unsaved'

const SeasonalPlanner = lazy(() => import('./seasonal/Planner').then(module => ({ default: module.SeasonalPlanner })))
const Transactions = lazy(() => import('./Transactions').then(module => ({ default: module.Transactions })))
const icons = [LayoutGrid, ClipboardList, ArrowLeftRight, CalendarDays, SettingsIcon]
const plannerHash = '#seasonal-planner'
const agendaHashes = { upcoming: '#calendar-agenda', overdue: '#calendar-overdue' }
const agendaRoute = (): AgendaMode | undefined => {
  const hash = location.hash.toLowerCase()
  if (hash === agendaHashes.upcoming) return 'upcoming'
  if (hash === agendaHashes.overdue) return 'overdue'
}
const livestockHash = '#livestock'
const route = () => location.hash.toLowerCase() === livestockHash ? 'Inventory' : (location.hash.toLowerCase() === plannerHash || agendaRoute()) ? 'Calendar' : location.hash.toLowerCase() === '#purchases' ? 'Transactions' : pages.find(page => '#' + page.toLowerCase() === location.hash.toLowerCase())

function App() {
  const acceptedHash = useRef(location.hash)
  const routePosition = useRef<number>(history.state?.homesteadRoute ?? 0)
  const [seasonal, setSeasonal] = useState(() => location.hash.toLowerCase() === plannerHash)
  const [plannerVisited, setPlannerVisited] = useState(seasonal)
  const [calendarDate, selectCalendarDate] = useState(localDate)
  const [agendaMode, setAgendaMode] = useState(agendaRoute)
  const [calendarEvent, setCalendarEvent] = useState<string>()
  const [stored, setData] = useState<Data>()
  const pendingOwnership = useRef(new Set<string>())
  const [ownershipUpdates, setOwnershipUpdates] = useState<Record<string, Item['status']>>({})
  const data = stored && { ...stored, items: Object.keys(ownershipUpdates).length ? stored.items.map(item =>
    ownershipUpdates[item.id] === undefined ? item : { ...item, status: ownershipUpdates[item.id] }) : stored.items }
  const [page, setPage] = useState<Page>()
  const [transactionFocus, setTransactionFocus] = useState<TransactionFocus>()
  const [livestockView, setLivestockView] = useState(() => location.hash.toLowerCase() === livestockHash)
  const [livestockVisited, setLivestockVisited] = useState(livestockView)
  const [focus, setFocus] = useState<InventoryFocus>({})
  const [returnGroup, setReturnGroup] = useState<{ item: Item; scroll: number }>()
  const [item, setItem] = useState<Item>()
  const [recordFocus, setRecordFocus] = useState<string>()
  const [notice, setNotice] = useState({ text: '', error: false })
  const [copyText, setCopyText] = useState<string>()
  const [loadingError, setLoadingError] = useState('')
  const { updateReady, offlineReady, applyUpdate } = useOffline(() => setNotice({
    text: 'Offline setup failed. Reload while online to try again.', error: true,
  }))
  useEffect(() => {
    let active = true
    const fail = (error: unknown) => { if (active) setLoadingError(error instanceof Error ? error.message : String(error)) }
    let unsubscribe: (() => void) | undefined
    void db.initialize().then(() => {
      if (!active) return
      const subscription = liveQuery(() => db.read()).subscribe({
        next: value => {
          setData(value)
          setPage(current => current ?? route() ?? value.prefs.page)
        },
        error: fail,
      })
      unsubscribe = () => subscription.unsubscribe()
    }).catch(fail)
    history.replaceState({ ...history.state, homesteadRoute: routePosition.current }, '')
    const hashChanged = () => {
      if (location.hash === acceptedHash.current) return
      const nextPosition: number | undefined = history.state?.homesteadRoute
      if (!allowDiscard()) {
        const delta = nextPosition === undefined ? -1 : routePosition.current - nextPosition
        if (delta) history.go(delta)
        else history.replaceState(history.state, '', acceptedHash.current || location.pathname + location.search)
        return
      }
      routePosition.current = nextPosition ?? routePosition.current + 1
      if (nextPosition === undefined) history.replaceState({ ...history.state, homesteadRoute: routePosition.current }, '')
      acceptedHash.current = location.hash
      setReturnGroup(undefined)
      setItem(undefined)
      setAgendaMode(agendaRoute())
      const next = route()
      if (next === 'Inventory') {
        const livestock = location.hash.toLowerCase() === livestockHash
        setLivestockView(livestock)
        if (livestock) setLivestockVisited(true)
      }
      if (next) { setSeasonal(location.hash.toLowerCase() === plannerHash); if (location.hash.toLowerCase() === plannerHash) setPlannerVisited(true); setPage(next); setFocus({}); setTransactionFocus(undefined); setCalendarEvent(undefined) }
    }
    const unload = (event: BeforeUnloadEvent) => {
      if (!protectUnload()) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', unload)
    window.addEventListener('hashchange', hashChanged)
    return () => { active = false; unsubscribe?.(); window.removeEventListener('hashchange', hashChanged); window.removeEventListener('beforeunload', unload) }
  }, [])
  useEffect(() => {
    const appearance = data?.prefs.appearance ?? 'System'
    const media = matchMedia('(prefers-color-scheme: dark)')
    const sync = () => {
      const theme = appearance === 'System' ? media.matches ? 'dark' : 'light' : appearance.toLowerCase()
      document.documentElement.dataset.theme = theme
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'dark' ? '#1c1c1c' : '#f7f8f3')
    }
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [data?.prefs.appearance])
  useEffect(() => {
    if (!notice.text || notice.error) return
    const timeout = window.setTimeout(() => setNotice({ text: '', error: false }), 3500)
    return () => window.clearTimeout(timeout)
  }, [notice])
  useEffect(() => {
    if (page) void run(() => db.preferences({ page }))
  }, [page])
  useEffect(() => {
    if (!data) return
    try {
      if (localStorage.getItem('homestead-storage-requested')) return
      localStorage.setItem('homestead-storage-requested', 'yes')
      void navigator.storage?.persist?.().catch(() => undefined)
    } catch { /* Preferences remain available through IndexedDB. */ }
  }, [data])
  async function run(action: () => unknown | Promise<unknown>, message?: string) {
    try {
      await action()
      if (message) setNotice({ text: message, error: false })
      return true
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : String(error), error: true })
      return false
    }
  }
  function navigate(next: Page, nextFocus: InventoryFocus = {}, planner = false, agenda?: AgendaMode) {
    if (!allowDiscard()) return false
    setReturnGroup(undefined)
    setItem(undefined)
    setSeasonal(planner)
    if (planner) setPlannerVisited(true)
    const livestock = next === 'Inventory' && !!nextFocus.livestock
    if (next === 'Inventory') setLivestockView(livestock)
    if (livestock) setLivestockVisited(true)
    const hash = livestock ? livestockHash : agenda ? agendaHashes[agenda] : planner ? plannerHash : '#' + next.toLowerCase()
    if (location.hash !== hash) history.pushState({ homesteadRoute: ++routePosition.current }, '', hash)
    acceptedHash.current = hash
    if (!livestock) setFocus(nextFocus)
    setAgendaMode(agenda)
    setCalendarEvent(undefined)
    setTransactionFocus(undefined)
    setPage(next)
    window.scrollTo(0, 0)
    return true
  }
  function openItem(next: Item, returnTo?: TransactionFocus, focus?: string) {
    const goToLivestock = next.type === 'Livestock' && (page !== 'Inventory' || !livestockView)
    if (goToLivestock ? !navigate('Inventory', { livestock: true }) : !allowDiscard()) return
    if (page === 'Calendar') setCalendarEvent(undefined)
    if (returnTo) setTransactionFocus(returnTo)
    setReturnGroup(undefined)
    setRecordFocus(focus)
    scrollBeforeDetails = goToLivestock ? 0 : window.scrollY
    setItem(next)
    window.scrollTo(0, 0)
  }
  const closeDetails = () => {
    if (returnGroup) {
      setItem(returnGroup.item)
      setReturnGroup(undefined)
      requestAnimationFrame(() => window.scrollTo(0, returnGroup.scroll))
      return
    }
    setItem(undefined)
    requestAnimationFrame(() => window.scrollTo(0, scrollBeforeDetails))
  }
  async function toggleOwnership(current: Item) {
    if (pendingOwnership.current.has(current.id)) return
    pendingOwnership.current.add(current.id)
    const status = current.status === 'Owned' ? 'Needed' : 'Owned'
    setOwnershipUpdates(previous => ({ ...previous, [current.id]: status }))
    try {
      await run(async () => {
        const updated = await db.changeItem(current, 'toggle-owned')
        setData(previous => previous && { ...previous, items: previous.items.map(value =>
          value === current ? updated : value) })
      })
    } finally {
      pendingOwnership.current.delete(current.id)
      setOwnershipUpdates(previous => {
        const next = { ...previous }
        delete next[current.id]
        return next
      })
    }
  }
  if (loadingError) return <main><h1>Unable to open inventory</h1><p role="alert">{loadingError}</p><button className="primary" onClick={() => location.reload()}>Try again</button></main>
  if (!data || !page) return <main><p role="status">Opening inventory…</p></main>
  const shownItem = item ? data.items.find(value => value.id === item.id) ?? item : item
  const group = returnGroup ? data.items.find(row => row.id === returnGroup.item.id) : shownItem && managedGroup(shownItem) ? shownItem : undefined

  const reminderDate = data.prefs.lastBackup ? Date.parse(data.prefs.lastBackup) : 0
  const remind = data.prefs.reminder > 0 && Date.now() - reminderDate >= data.prefs.reminder * 86400000
  const exportBackup = () => void run(async () => {
    const committed = await db.read()
    const lastBackup = new Date().toISOString()
    const source = validatedBackup({ ...committed, prefs: { ...committed.prefs, lastBackup } })
    download(source, `HomesteadManagement-Backup-${localDate()}.json`, 'application/json')
    await db.preferences({ lastBackup })
  }, 'Backup download started.')
  return <AppContext.Provider value={{
    data, run, openItem, toggleOwnership, ownershipPending: id => ownershipUpdates[id] !== undefined, errorNotice: notice.error ? notice.text : undefined,
    openTransactions: (focus: TransactionFocus) => {
      if (navigate('Transactions')) setTransactionFocus(focus)
    },
    preferences: (patch: Partial<Preferences>) => run(() => db.preferences(patch)),
    exportCsv: (items?: Item[]) => void run(() => download(csv(items ?? data.items, data), `HomesteadManagement-${items ? 'Transactions' : 'Inventory'}-${localDate()}.csv`, 'text/csv;charset=utf-8'), 'CSV download started.'),
    copy: (items?: Item[], format?: 'purchases') => {
      const text = listText(items ?? data.items, data, format)
      if (!text) { setNotice({ text: 'There are no items to copy.', error: false }); return }
      if (!navigator.clipboard) { setCopyText(text); return }
      void navigator.clipboard.writeText(text).then(() => setNotice({ text: 'Copied to clipboard.', error: false })).catch(() => setCopyText(text))
    },
    exportBackup,
  }}>
    <a className="skip-link" href="#main-content" onClick={e => { e.preventDefault(); document.getElementById('main-content')?.focus() }}>Skip to content</a>
    <div className="app">
      <header className="masthead"><House className="brand-icon" size={26} /><div><strong>Homestead Management</strong><span>Property &amp; farm management</span></div>
        {!item && <button className="icon masthead-settings" aria-label="Open settings" onClick={() => navigate('Settings')}><SettingsIcon size={22} /></button>}
      </header>
      <main id="main-content" tabIndex={-1}>
        {updateReady && !item && <div className="banner"><span>An app update is ready.</span><button className="secondary" onClick={() => { if (allowDiscard()) void run(applyUpdate) }}>Update now</button></div>}
        {remind && !item && <div className="banner"><span>It’s time to back up your inventory.</span><button className="secondary" onClick={exportBackup}>Back up now</button></div>}
        {copyText !== undefined && <div className="panel"><label className="field">Copy this text<textarea readOnly value={copyText} rows={5} onFocus={e => e.currentTarget.select()} /></label><button className="secondary" onClick={() => setCopyText(undefined)}>Close copy panel</button></div>}
        {page === 'Inventory' && <>
          {!shownItem && <div className="segmented domain-tabs" role="group" aria-label="Inventory and livestock">
            <button aria-pressed={!livestockView} onClick={() => { if (livestockView) navigate('Inventory', focus) }}>Inventory</button>
            <button aria-pressed={livestockView} onClick={() => { if (!livestockView) navigate('Inventory', { livestock: true }) }}>Livestock</button>
          </div>}
          <div hidden={!!shownItem || livestockView}><Inventory active={!livestockView} key={JSON.stringify(focus)} focus={focus} /></div>
          <div hidden={!!shownItem || !livestockView}>{livestockVisited && <LivestockDashboard active={livestockView} openEvent={entry => {
            if (!navigate('Calendar')) return
            selectCalendarDate(entry.date)
            setCalendarEvent(entry.id)
          }} />}</div>
        </>}
        {group && <div key={group.id} hidden={!!returnGroup}>
          <GroupWorkspace returnTo={page === 'Inventory' && livestockView && group.type === 'Livestock' ? 'Livestock' : page} recordFocus={recordFocus} item={group} back={closeDetails} openMember={member => {
            if (!allowDiscard()) return
            setReturnGroup({ item: group, scroll: window.scrollY })
            setRecordFocus(undefined)
            setItem(member)
            window.scrollTo(0, 0)
          }} />
        </div>}
        {shownItem ? (!group || returnGroup) && (shownItem.type === 'Livestock' && shownItem.livestock ? <AnimalWorkspace key={shownItem.id} item={shownItem} close={closeDetails} created={setItem} fromGroup={!!returnGroup} recordFocus={recordFocus} /> : <Details key={shownItem.id}
          item={shownItem} close={closeDetails} replace={setItem} />) :
          page === 'Inventory' ? null :
          page === 'Overview' ? <Overview seasonal={() => navigate('Calendar', {}, true)} inventory={focus => navigate('Inventory', focus)} purchase={mode => {
            if (!navigate('Transactions')) return
            if (mode) setTransactionFocus({ mode, itemId: '' })
          }} calendar={(date, eventId, agenda) => {
            if (!navigate('Calendar', {}, false, agenda)) return
            if (date) selectCalendarDate(date)
            setCalendarEvent(eventId)
          }} /> :
          page === 'Transactions' ? <Suspense fallback={<p role="status">Opening transactions…</p>}><Transactions key={JSON.stringify(transactionFocus)} focus={transactionFocus} /></Suspense> : page === 'Calendar' ? <>
            <div className="segmented domain-tabs" aria-label="Calendar views" role="group">
              <button aria-pressed={!seasonal} onClick={() => navigate('Calendar')}>Calendar</button>
              <button aria-pressed={seasonal} onClick={() => navigate('Calendar', {}, true)}>Seasonal Planner</button>
            </div>
            <h1>{seasonal ? 'Seasonal Planner' : 'Calendar'}</h1>
            <div hidden={seasonal}><Calendar agendaMode={agendaMode} navigateAgenda={mode => navigate('Calendar', {}, false, mode)} active={!seasonal} key={calendarEvent ?? 'calendar'} date={calendarDate} select={selectCalendarDate} eventId={calendarEvent} /></div>
            <div hidden={!seasonal}>{plannerVisited && <Suspense fallback={<p role="status">Opening Seasonal Planner…</p>}><SeasonalPlanner active={seasonal} openEvent={(date, eventId) => {
              if (!navigate('Calendar')) return
              selectCalendarDate(date)
              setCalendarEvent(eventId)
            }} /></Suspense>}</div>
          </> : <Settings offlineReady={offlineReady} updateReady={updateReady} applyUpdate={applyUpdate} />}
      </main>
      {!item && <nav className="bottom-nav" aria-label="Main navigation"><div>{pages.map((name, index) => {
        const Icon = icons[index]
        return <a key={name} href={'#' + name.toLowerCase()} aria-current={page === name ? 'page' : undefined} onClick={event => {
          if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); navigate(name, name === 'Inventory' && livestockView ? { livestock: true } : {}) }
        }}><Icon size={23} /><span>{name}</span></a>
      })}</div></nav>}
    </div>
    {notice.text && <div className="toast" role={notice.error ? 'alert' : 'status'}><span>{notice.text}</span><button className="icon" aria-label="Dismiss message" onClick={() => setNotice({ text: '', error: false })}>×</button></div>}
  </AppContext.Provider>
}
let scrollBeforeDetails = 0
createRoot(document.getElementById('root')!).render(<App />)
