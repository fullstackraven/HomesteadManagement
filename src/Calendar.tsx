import { DisclosureSummary } from './DisclosureSummary'
import { CalendarEventRow } from './CalendarEventRow'
import { saleCents } from './sales'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowLeftRight, CalendarDays, ChevronLeft, ChevronRight, ClipboardCheck, Droplets, Hammer, HeartPulse, Plus, RefreshCw, ShoppingCart, Wrench } from 'lucide-react'
import { calendarAttention, calendarEntries, dateLabel, monthCells, monthDate, type CalendarEntry, type AgendaMode } from './calendar'
import { CompleteServiceForm, DeleteEventForm, EventCompletionForm, EventForm, ScheduleForm } from './CalendarForms'
import { useInventory } from './context'
import { addDays, eventTypes, localDate, money, type EventType } from './model'
import { validDate } from './backup'
import { CalendarAgenda, agendaRange } from './CalendarAgenda'
import { db } from './storage'
import { actualCents, moneyCents } from './purchaseLedger'
import { allowDiscard } from './unsaved'
import { Empty } from './ui'
import { occurrences, recurrenceLabel } from './recurrence'

const icons = { Purchase: ShoppingCart, Sale: ArrowLeftRight, 'Livestock care': HeartPulse, Maintenance: Wrench, Cleaning: Droplets, Repair: Hammer,
  Replacement: RefreshCw, Inspection: ClipboardCheck, Other: CalendarDays }
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const typeClass = (type: EventType) => 'event-' + type.toLowerCase().replaceAll(' ', '-')

type Panel = { mode: 'new' } | { mode: 'edit' | 'treatment' | 'service'; id: string; snapshot: CalendarEntry } | { mode: 'details' | 'complete' | 'complete-event' | 'delete-event'; id: string } | { mode: 'schedule'; id?: string }

export function Calendar({ agendaMode, navigateAgenda, active, date, select, eventId }: { agendaMode?: AgendaMode; navigateAgenda: (mode?: AgendaMode) => void; active: boolean; date: string; select: (date: string) => void; eventId?: string }) {
  const { data, openItem, run, errorNotice } = useInventory()
  const [filter, setFilter] = useState<EventType | ''>('')
  const [panel, setPanel] = useState<Panel | undefined>(eventId ? { mode: 'details', id: eventId } : undefined)
  const panelRef = useRef<HTMLDialogElement>(null)
  const busy = useRef(new Set<string>())
  const [pending, setPending] = useState<string[]>([])
  const [swipe, setSwipe] = useState('')
  const [recent, setRecent] = useState<CalendarEntry>()
  const recentTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(recentTimer.current), [])
  const editing = panel?.mode === 'edit' || panel?.mode === 'treatment' || panel?.mode === 'service'
  const modal = !!panel && !editing
  useEffect(() => { if (!active) setPanel(undefined) }, [active])
  const calendarScroll = useRef<number | undefined>(undefined)
  const editorTrigger = useRef<HTMLElement | null>(null)
  const editorHeading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    if (editing) {
      editorHeading.current?.focus({ preventScroll: true })
      window.scrollTo({ top: 0, behavior: 'instant' })
    } else if (!panel && calendarScroll.current !== undefined) {
      const trigger = editorTrigger.current
      if (active) {
        if (trigger?.isConnected) trigger.focus({ preventScroll: true })
        window.scrollTo({ top: calendarScroll.current, behavior: 'instant' })
      }
      calendarScroll.current = undefined
      editorTrigger.current = null
    }
  }, [active, editing, panel])
  useLayoutEffect(() => {
    const dialog = panelRef.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => dialog?.close()
  }, [modal])
  useEffect(() => {
    if (!swipe) return
    function outside(event: PointerEvent) {
      if (event.target instanceof Element && !event.target.closest('[data-open-swipe="true"]')) setSwipe('')
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [swipe])
  const today = localDate()
  const [agendaDates, setAgendaDates] = useState(() => agendaRange(today, 30))
  const [agendaError, setAgendaError] = useState('')
  const [limit, setLimit] = useState(40)
  const priorAgenda = useRef(agendaMode)
  useEffect(() => {
    if (agendaMode) {
      setAgendaError('')
      setLimit(40)
      setAgendaDates(agendaMode === 'upcoming' ? agendaRange(today, 30) : { from: addDays(today, -90), to: addDays(today, -1) })
      window.scrollTo(0, 0)
    }
    if (priorAgenda.current !== agendaMode) setPanel(undefined)
    priorAgenda.current = agendaMode
  }, [agendaMode])
  const attention = useMemo(() => calendarAttention(data, today), [data, today])
  const agendaRows = useMemo(() => agendaMode ? calendarEntries(data, agendaDates, { agenda: agendaMode }) : [],
    [data, agendaDates, agendaMode])
  function changeAgendaRange(next: typeof agendaDates) {
    if (!validDate(next.from) || !validDate(next.to) || next.from > next.to || Date.parse(next.to) - Date.parse(next.from) > 89 * 86_400_000 ||
        (agendaMode === 'overdue' && next.to >= today) || (agendaMode === 'upcoming' && next.from < today)) {
      setAgendaError('Choose a date range of up to 90 days within this agenda.')
      return
    }
    setLimit(40)
    setAgendaError('')
    setAgendaDates(next)
  }
  const range = { from: monthDate(date, 0, 1), to: monthDate(date, 0, 31) }
  const entries = useMemo(() => calendarEntries(data, { from: range.from, to: range.to }), [data, range.from, range.to])
  const upcomingEntries = useMemo(() => calendarEntries(data, { from: addDays(today, 1), to: '9999-12-31' },
    { upcoming: true, type: filter }), [data, today, filter])
  const entry = panel && 'id' in panel ? 'snapshot' in panel ? panel.snapshot :
    agendaRows.find(value => value.id === panel.id) ?? attention.overduePreview.find(value => value.id === panel.id) ??
    entries.find(value => value.id === panel.id) ?? upcomingEntries.find(value => value.id === panel.id) : undefined
  const visible = filter ? entries.filter(value => value.type === filter) : entries
  const agenda = visible.filter(value => value.date === date)
  const upcoming = recent && !upcomingEntries.some(value => value.id === recent.id) && (!filter || recent.type === filter)
    ? [...upcomingEntries, recent].sort((a, b) => a.date.localeCompare(b.date)) : upcomingEntries
  const status = (value: CalendarEntry) => value.done ? 'Completed' : value.projected ? 'Projected' :
    value.source === 'manual' && value.occurrence.status === 'skipped' ? 'Skipped' : value.date < today ? 'Overdue' : ''
  const dates = new Map<string, CalendarEntry[]>()
  for (const value of visible) {
    const group = dates.get(value.date)
    if (group) group.push(value)
    else dates.set(value.date, [value])
  }
  const monthTypes = eventTypes.filter(type => visible.some(value => value.type === type && value.date.slice(0, 7) === date.slice(0, 7)))
  const choose = (value: string) => { select(value); setPanel(undefined) }
  const close = (value?: string) => { if (value && !agendaMode) select(value); setPanel(undefined) }
  async function toggleTask(value: CalendarEntry, showDate: boolean) {
    if (value.source !== 'manual' || busy.current.has(value.id)) return
    if (!value.done && value.occurrence.event.documentedService) { editEvent(value, 'service'); return }
    if (!value.done && value.occurrence.event.documentedTreatment) { editEvent(value, 'treatment'); return }
    busy.current.add(value.id)
    setPending([...busy.current])
    try {
      const { series, occurrence } = value
      const detach = value.done && !!occurrence.event.documentedTreatment
      if (detach && !confirm('Reopen this reminder and keep the existing treatment in livestock history?')) return
      const saved = value.done
        ? await run(() => db.reopenEvent(series.id, occurrence.index, occurrence.scheduledDate, series, detach), 'Task reopened.')
        : await run(() => db.completeEvent(series.id, occurrence.index, localDate(), '', false, occurrence.scheduledDate, undefined, series), 'Task completed.')
      if (!saved) return
      clearTimeout(recentTimer.current)
      setRecent(!value.done && showDate ? { ...value, done: true } : undefined)
      if (showDate && !value.done) recentTimer.current = setTimeout(() => setRecent(undefined), 8000)
    } finally {
      busy.current.delete(value.id)
      setPending([...busy.current])
    }
  }
  function editEvent(value: CalendarEntry, mode: 'edit' | 'treatment' | 'service' = 'edit') {
    calendarScroll.current = window.scrollY
    editorTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setSwipe('')
    setPanel({ mode, id: value.id, snapshot: value })
  }
  function skipEvent(value: Extract<CalendarEntry, { source: 'manual' }>) {
    setSwipe('')
    return run(() => db.removeEvent(value.series.id, value.occurrence.index, 'one', true, value.series), 'Occurrence skipped.')
  }
  async function deleteEvent(value: Extract<CalendarEntry, { source: 'manual' }>) {
    setSwipe('')
    if (value.series.recurrence) setPanel({ mode: 'delete-event', id: value.id })
    else if (confirm('Delete this event?') &&
      await run(() => db.removeEvent(value.series.id, value.occurrence.index, 'one', false, value.series), 'Event deleted.')) close()
  }
  function row(value: CalendarEntry, showDate = false) {
    const Icon = icons[value.type]
    const key = (showDate ? 'upcoming:' : 'agenda:') + value.id
    const manual = value.source === 'manual' ? value : undefined
    const actionable = manual?.occurrence.status === 'scheduled' || value.done && !!manual && !manual.occurrence.event.documentedService
    const show = (mode: 'details' | 'complete' | 'delete-event' | 'schedule') => {
      setSwipe('')
      setPanel({ mode, id: value.id })
    }
    const skip = manual?.series.recurrence && !value.done && manual.occurrence.status !== 'skipped'
      ? () => void skipEvent(manual) : undefined
    const remove = manual && !value.done ? () => void deleteEvent(manual) : undefined
    const originalDate = status(value) === 'Overdue' && manual && manual.occurrence.scheduledDate !== value.date
      ? ' · Originally ' + dateLabel(manual.occurrence.scheduledDate, { month: 'short', day: 'numeric', year: 'numeric' }) : ''
    return <CalendarEventRow key={key} entry={value} showDate={showDate} status={status(value) + originalDate}
      icon={<span className={'event-icon ' + typeClass(value.type)}><Icon size={16} aria-hidden="true" /></span>}
      busy={pending.includes(value.id)} edit={() => {
        if (manual && !value.done && manual.occurrence.status !== 'skipped') editEvent(value)
        else show(value.source === 'scheduled' && !value.projected ? 'schedule' : 'details')
      }}
      skip={skip} remove={remove}
      toggle={actionable ? () => void toggleTask(value, showDate) : value.source === 'scheduled' && !value.projected ? () => show('complete') : undefined}
      open={swipe === key} setOpen={open => setSwipe(open ? key : '')} />
  }
  const equipment = entry && data.items.find(item => item.id === entry.itemId)
  const next = entry?.source === 'manual' && entry.series.recurrence
    ? occurrences(entry.series, { from: addDays(entry.date, 1), to: '9999-12-31' }, 1, true)[0] : undefined
  const livestockLink = entry?.source === 'livestock' && entry.record.kind === 'health'
    ? entry.record.additionalAnimals?.map(link => data.items.find(item => item.id === link.itemId)).find(Boolean) : undefined
  const animal = equipment ?? livestockLink
  const documentedRecord = entry?.source === 'manual' && entry.done && entry.occurrence.event.documentedTreatment
    ? data.livestockRecords.find(record => record.kind === 'health' && record.occurrenceKey === entry.series.id + ':' + entry.occurrence.index)
    : undefined
  const service = entry?.source === 'service' ? entry.service :
    entry?.source === 'manual' && entry.occurrence.serviceId ? data.services.find(record => record.id === entry.occurrence.serviceId) : undefined
  return <>
    {editing && <section className="calendar-edit-page" aria-labelledby="calendar-edit-title">
      <button className="text-button" onClick={() => { if (allowDiscard()) close() }}><ArrowLeft size={17} aria-hidden="true" /> Back to Calendar</button>
      <h1 id="calendar-edit-title" ref={editorHeading} tabIndex={-1}>{panel.mode === 'treatment' ? 'Record treatment' : panel.mode === 'service' ? 'Record service' : 'Edit event'}</h1>
      {panel.mode === 'treatment' && !entry && <p>This occurrence is no longer available.</p>}
      {panel.mode === 'treatment' && entry?.source === 'manual' && <EventCompletionForm series={entry.series} occurrence={entry.occurrence} close={() => close()} />}
      {panel.mode === 'service' && equipment && entry?.source === 'manual' &&
        <CompleteServiceForm item={equipment} linked={entry} standalone close={() => close()} />}
      {panel.mode === 'service' && !equipment && <p>The linked equipment is no longer available.</p>}
      {panel.mode === 'edit' && (entry?.source === 'manual' ? <>
        <EventForm date={entry.date} series={entry.series} occurrence={entry.occurrence} close={() => close()} standalone />
        <details className="subsection">
          <DisclosureSummary>Event actions</DisclosureSummary>
          <div className="actions">
            {entry.occurrence.status === 'scheduled' && <button className="secondary" onClick={() => {
              if (!allowDiscard()) return
              if (entry.occurrence.event.documentedTreatment) editEvent(entry, 'treatment')
              else if (entry.occurrence.event.documentedService) editEvent(entry, 'service')
              else setPanel({ mode: 'complete-event', id: entry.id })
            }}>Record completion details</button>}
            <button className="secondary" onClick={() => { if (allowDiscard()) setPanel({ mode: 'details', id: entry.id }) }}>View event details</button>
            {entry.series.recurrence && <button className="secondary" onClick={async () => {
              if (allowDiscard() && await skipEvent(entry)) close()
            }}>Skip occurrence</button>}
            <button className="danger" onClick={() => { if (allowDiscard()) void deleteEvent(entry) }}>Delete event</button>
          </div>
        </details>
      </> : <p>This event is no longer available.</p>)}
    </section>}
    {modal && <dialog ref={panelRef} className="calendar-dialog calendar-panel" aria-label="Calendar event panel"
      onCancel={event => { event.preventDefault(); if (allowDiscard()) close() }}>
      {errorNotice && <p className="calendar-error" role="alert">{errorNotice}</p>}
      {panel.mode === 'new' && <EventForm date={date} close={close} />}
      {panel.mode === 'complete-event' && entry?.source === 'manual' && <EventCompletionForm series={entry.series} occurrence={entry.occurrence} close={() => close()} />}
      {panel.mode === 'delete-event' && entry?.source === 'manual' && <DeleteEventForm series={entry.series} occurrence={entry.occurrence} close={() => close()} />}
      {panel.mode === 'schedule' && <ScheduleForm date={entry?.date ?? date} item={entry?.source === 'scheduled' ? entry.item : undefined} close={entry ? () => close() : close} />}
      {panel.mode === 'complete' && entry?.source === 'scheduled' && <CompleteServiceForm item={entry.item} close={close} />}
      {panel.mode === 'details' && entry && <div className="panel">
        <button className="text-button" onClick={() => close()}><ArrowLeft size={17} /> Back to calendar</button>
        <h2>{entry.title}</h2>
        <p>{dateLabel(entry.date)}</p>
        <p className="muted">{[entry.type, entry.equipmentName, status(entry)].filter(Boolean).join(' · ')}</p>
        {entry.source === 'purchase' && <>
          {entry.purchase.price !== null && <p>Unit price {money(entry.purchase.price)}</p>}
          {entry.purchase.quantity !== null && <p>Quantity purchased {entry.purchase.quantity}</p>}
          <p>Transaction total {actualCents(entry.purchase) === null ? 'unknown' : moneyCents(actualCents(entry.purchase))}</p>
        </>}
        {entry.source === 'sale' && <p>{entry.sale.quantity} sold · {moneyCents(saleCents(entry.sale))}</p>}
        {entry.source === 'livestock' && <>
          {entry.record.kind === 'health' && entry.record.dose && <p>Recorded dose {entry.record.dose} {entry.record.doseUnit}</p>}
          {entry.record.kind === 'weight' && <p>{entry.record.weight} {entry.record.unit}</p>}
          {entry.record.kind === 'movement' && <p>{entry.record.quantity} affected</p>}
          {entry.record.notes && <p className="event-notes">{entry.record.notes}</p>}
          {animal && <button className="secondary" onClick={() => { close(); openItem(animal, undefined, entry.record.id) }}>
            {entry.delivery ? 'Update breeding record' : 'Open livestock record'}
          </button>}
        </>}
        {service && <>{service.cost !== null && <p>Service cost {money(service.cost)}</p>}
          {service.hours !== null && <p>Operating hours {service.hours}</p>}{service.notes && <p className="event-notes">{service.notes}</p>}</>}
        {entry.source === 'manual' && <>
          {entry.series.recurrence && <p className="muted"><RefreshCw size={15} aria-hidden="true" /> {recurrenceLabel(entry.series.recurrence)}
            {entry.series.recurrence.basis === 'completion' ? ' · Based on completion' : ''}</p>}
          {next && <p>{next.status === 'projected' ? 'Next projected occurrence' : 'Next occurrence'} {dateLabel(next.event.date)}</p>}
          {entry.projected && <p className="muted">This projection can shift after the current occurrence is completed.</p>}
          {entry.occurrence.completedDate && <p>Completed {dateLabel(entry.occurrence.completedDate)}</p>}
          {entry.occurrence.scheduledDate !== entry.date && <p>Originally scheduled {dateLabel(entry.occurrence.scheduledDate)}</p>}
          {entry.occurrence.event.notes && <p className="event-notes">{entry.occurrence.event.notes}</p>}
          {entry.occurrence.completionNotes && !service && <p className="event-notes">{entry.occurrence.completionNotes}</p>}
          {entry.done && documentedRecord && equipment ? <button className="secondary" onClick={() => openItem(equipment, undefined, documentedRecord.id)}>Open treatment record</button> :
            entry.done && entry.occurrence.event.documentedService ? <p>Service recorded in equipment history.</p> : entry.done ? <button className="secondary" onClick={() => {
              if (!allowDiscard()) return
              if (entry.occurrence.event.documentedTreatment) editEvent(entry, 'treatment')
              else if (entry.occurrence.event.documentedService) editEvent(entry, 'service')
              else setPanel({ mode: 'complete-event', id: entry.id })
            }}>Correct completion</button> : <div className="actions">
            {entry.occurrence.status === 'scheduled' && <button className="primary" onClick={() => {
              if (!allowDiscard()) return
              if (entry.occurrence.event.documentedTreatment) editEvent(entry, 'treatment')
              else if (entry.occurrence.event.documentedService) editEvent(entry, 'service')
              else setPanel({ mode: 'complete-event', id: entry.id })
            }}>Mark complete</button>}
            {entry.occurrence.status !== 'skipped' && <button className="secondary" onClick={() => editEvent(entry)}>Edit event</button>}
            {entry.occurrence.status === 'skipped' ? <button className="secondary" onClick={async () => {
              if (await run(() => db.reopenEvent(entry.series.id, entry.occurrence.index, entry.occurrence.scheduledDate, entry.series), 'Occurrence restored.')) close()
            }}>Undo skip</button> : entry.series.recurrence && <button className="secondary" onClick={async () => {
              if (await skipEvent(entry)) close()
            }}>Skip occurrence</button>}
            <button className="danger" onClick={() => void deleteEvent(entry)}>Delete event</button>
          </div>}
        </>}
        {entry.source === 'scheduled' && entry.projected && <p className="muted">This date is projected from the equipment service interval.</p>}
        {entry.source === 'scheduled' && !entry.projected && <div className="actions">
          <button className="primary" onClick={() => setPanel({ mode: 'complete', id: entry.id })}>Mark complete</button>
          <button className="secondary" onClick={() => setPanel({ mode: 'schedule', id: entry.id })}>Reschedule</button>
          <button className="danger" onClick={async () => {
            if (confirm('Cancel this scheduled maintenance?') && await run(() => db.scheduleService(entry.item.id, '', entry.item), 'Schedule canceled.')) close()
          }}>Cancel schedule</button>
        </div>}
        {equipment && entry.source !== 'livestock' && <button className="secondary" onClick={() => { close(); openItem(equipment) }}>{equipment.type === 'Livestock' ? 'Open livestock' : 'Open equipment'}</button>}
      </div>}
    </dialog>}
    <div hidden={editing} inert={modal}>
      {agendaMode && <div>
        {agendaError && <p role="alert">{agendaError}</p>}
        <CalendarAgenda mode={agendaMode} today={today} earliest={attention.overduePreview[0]?.date} range={agendaDates} change={changeAgendaRange}
          entries={agendaRows} limit={limit} more={() => setLimit(limit + 40)} close={() => navigateAgenda()} render={value => row(value)} />
      </div>}
      <div hidden={!!agendaMode}>
      <div className="actions calendar-actions"><button className="primary calendar-new" onClick={() => setPanel({ mode: 'new' })}><Plus size={17} /> New Event</button></div>
      <div className="calendar-month line">
        <h2>{dateLabel(date, { month: 'long', year: 'numeric' })}</h2>
        <div className="calendar-controls">
          <button className="text-button" onClick={() => choose(today)}>Today</button>
          <button className="icon" aria-label="Previous month" onClick={() => choose(monthDate(date, -1))}><ChevronLeft size={19} /></button>
          <button className="icon" aria-label="Next month" onClick={() => choose(monthDate(date, 1))}><ChevronRight size={19} /></button>
        </div>
      </div>
      <div className="calendar-grid" aria-label="Dates in selected month">
        {weekdays.map(day => <abbr key={day} title={day}>{day[0]}</abbr>)}
        {monthCells(date).map((value, index) => {
          if (!value) return <span key={'blank-' + index} aria-hidden="true" />
          const events = dates.get(value) ?? []
          const types = [...new Set(events.map(event => event.type))]
          return <button key={value} aria-label={dateLabel(value) + (events.length ? ', ' + events.length + (events.length === 1 ? ' event: ' : ' events: ') + types.join(', ') : '')}
            aria-current={value === today ? 'date' : undefined} aria-pressed={value === date} onClick={() => choose(value)}>
            <span>{Number(value.slice(8))}</span>
            <span className="calendar-dots" aria-hidden="true">{types.map(type => <i key={type} className={typeClass(type)} />)}</span>
          </button>
        })}
      </div>
      {!!monthTypes.length && <ul className="calendar-legend" aria-label="Event types this month">{monthTypes.map(type => <li key={type}><i className={typeClass(type)} />{type}</li>)}</ul>}
      <section className="panel calendar-agenda">
        <div className="line"><h2>{dateLabel(date, { weekday: 'long', month: 'long', day: 'numeric' })}</h2>
          <select aria-label="Filter event types" value={filter} onChange={event => setFilter(event.target.value as EventType | '')}>
            <option value="">All types</option>{eventTypes.map(type => <option key={type}>{type}</option>)}
          </select></div>
        {agenda.length ? <ul className="plain-list">{agenda.map(value => row(value))}</ul> : <Empty>No events on this date.</Empty>}
      </section>
      {!!attention.overdue && <details className="panel">
        <DisclosureSummary>Overdue · {attention.overdue}</DisclosureSummary>
        <ul className="plain-list">{attention.overduePreview.map(value => row(value, true))}</ul>
        <button className="secondary" onClick={() => navigateAgenda('overdue')}>View overdue agenda</button>
      </details>}
      <section className="panel"><h2>Upcoming</h2>
        {upcoming.length ? <ul className="plain-list">{upcoming.slice(0, 5).map(value => row(value, true))}</ul> : <Empty>No upcoming events.</Empty>}
        {upcoming.length > 5 && <details><DisclosureSummary>Show {upcoming.length - 5} more upcoming events</DisclosureSummary>
          <ul className="plain-list">{upcoming.slice(5).map(value => row(value, true))}</ul></details>}
        <button className="secondary" onClick={() => navigateAgenda('upcoming')}>View all upcoming</button>
      </section>
      <button className="secondary calendar-schedule" onClick={() => setPanel({ mode: 'schedule' })}><Wrench size={16} /> Schedule maintenance</button>
      </div>
    </div>
  </>
}
