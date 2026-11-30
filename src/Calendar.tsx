import { saleCents } from './sales'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowLeftRight, CalendarDays, ChevronLeft, ChevronRight, ClipboardCheck, Droplets, Hammer, HeartPulse, Plus, RefreshCw, ShoppingCart, Wrench } from 'lucide-react'
import { calendarEntries, dateLabel, monthCells, monthDate, type CalendarEntry } from './calendar'
import { CompleteServiceForm, DeleteEventForm, EventCompletionForm, EventForm, ScheduleForm } from './CalendarForms'
import { useInventory } from './context'
import { addDays, eventTypes, localDate, money, type EventType } from './model'
import { db } from './storage'
import { actualCents, moneyCents } from './purchaseLedger'
import { Empty } from './ui'
import { occurrences, recurrenceLabel } from './recurrence'

const icons = { Purchase: ShoppingCart, Sale: ArrowLeftRight, 'Livestock care': HeartPulse, Maintenance: Wrench, Cleaning: Droplets, Repair: Hammer,
  Replacement: RefreshCw, Inspection: ClipboardCheck, Other: CalendarDays }
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const typeClass = (type: EventType) => 'event-' + type.toLowerCase().replaceAll(' ', '-')

type Panel = { mode: 'new' } | { mode: 'details' | 'edit' | 'complete' | 'complete-event' | 'delete-event'; id: string } | { mode: 'schedule'; id?: string }

export function Calendar({ date, select, eventId }: { date: string; select: (date: string) => void; eventId?: string }) {
  const { data, openItem, run } = useInventory()
  const [filter, setFilter] = useState<EventType | ''>('')
  const [panel, setPanel] = useState<Panel | undefined>(eventId ? { mode: 'details', id: eventId } : undefined)
  const panelRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (panel) panelRef.current?.focus()
  }, [panel])
  const today = localDate()
  const range = { from: monthDate(date, 0, 1), to: monthDate(date, 0, 31) }
  const entries = useMemo(() => calendarEntries(data, { from: range.from, to: range.to }), [data, range.from, range.to])
  const entry = panel && 'id' in panel ? entries.find(value => value.id === panel.id) : undefined
  const visible = filter ? entries.filter(value => value.type === filter) : entries
  const agenda = visible.filter(value => value.date === date)
  const upcoming = useMemo(() => calendarEntries(data, { from: addDays(today, 1), to: '9999-12-31' },
    { upcoming: true, type: filter }), [data, today, filter])
  const status = (value: CalendarEntry) => value.done ? 'Completed' : value.projected ? 'Projected' :
    value.source === 'manual' && value.occurrence.status === 'skipped' ? 'Skipped' : value.date < today ? 'Overdue' : 'Scheduled'
  const dates = new Map<string, CalendarEntry[]>()
  for (const value of visible) {
    const group = dates.get(value.date)
    if (group) group.push(value)
    else dates.set(value.date, [value])
  }
  const monthTypes = eventTypes.filter(type => visible.some(value => value.type === type && value.date.slice(0, 7) === date.slice(0, 7)))
  const choose = (value: string) => { select(value); setPanel(undefined) }
  const close = (value?: string) => { if (value) select(value); setPanel(undefined) }
  function row(value: CalendarEntry, showDate = false) {
    const Icon = icons[value.type]
    return <li key={value.id}><button className="calendar-event" onClick={() => { select(value.date); setPanel({ mode: 'details', id: value.id }) }}>
      {showDate && <time dateTime={value.date}>{dateLabel(value.date, { month: 'short', day: 'numeric' })}</time>}
      <span className={'event-icon ' + typeClass(value.type)}><Icon size={18} aria-hidden="true" /></span>
      <span><strong>{value.title}</strong><small>{[value.type, value.equipmentName, status(value)].filter(Boolean).join(' · ')}</small></span>
      <ChevronRight size={16} aria-hidden="true" />
    </button></li>
  }
  const equipment = entry && data.items.find(item => item.id === entry.itemId)
  const next = entry?.source === 'manual' && entry.series.recurrence
    ? occurrences(entry.series, { from: addDays(entry.date, 1), to: '9999-12-31' }, 1, true)[0] : undefined
  const livestockLink = entry?.source === 'livestock' && entry.record.kind === 'health'
    ? entry.record.additionalAnimals?.map(link => data.items.find(item => item.id === link.itemId)).find(Boolean) : undefined
  const animal = equipment ?? livestockLink
  const service = entry?.source === 'service' ? entry.service : undefined
  return <>
    <div className="title-line"><h1>Calendar</h1><button className="primary calendar-new" onClick={() => setPanel({ mode: 'new' })}><Plus size={17} /> New Event</button></div>
    {panel && <section ref={panelRef} tabIndex={-1} className="calendar-panel" aria-label="Calendar event panel">
      {panel.mode === 'new' && <EventForm date={date} close={close} />}
      {panel.mode === 'edit' && entry?.source === 'manual' && <EventForm date={date} series={entry.series} occurrence={entry.occurrence} close={close} />}
      {panel.mode === 'complete-event' && entry?.source === 'manual' && <EventCompletionForm series={entry.series} occurrence={entry.occurrence} close={() => close()} />}
      {panel.mode === 'delete-event' && entry?.source === 'manual' && <DeleteEventForm series={entry.series} occurrence={entry.occurrence} close={() => close()} />}
      {panel.mode === 'schedule' && <ScheduleForm date={entry?.date ?? date} item={entry?.source === 'scheduled' ? entry.item : undefined} close={close} />}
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
          {animal && <button className="secondary" onClick={() => openItem(animal, undefined, entry.record.id)}>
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
          {entry.occurrence.completionNotes && <p className="event-notes">{entry.occurrence.completionNotes}</p>}
          {entry.done ? <button className="secondary" onClick={() => setPanel({ mode: 'complete-event', id: entry.id })}>Correct completion</button> : <div className="actions">
            {entry.occurrence.status === 'scheduled' && <button className="primary" onClick={() => setPanel({ mode: 'complete-event', id: entry.id })}>Mark complete</button>}
            {entry.occurrence.status !== 'skipped' && <button className="secondary" onClick={() => setPanel({ mode: 'edit', id: entry.id })}>Edit event</button>}
            {entry.series.recurrence && entry.occurrence.status !== 'skipped' && <button className="secondary" onClick={async () => {
              if (await run(() => db.removeEvent(entry.series.id, entry.occurrence.index, 'one', true), 'Occurrence skipped.')) close()
            }}>Skip occurrence</button>}
            <button className="danger" onClick={async () => {
              if (entry.series.recurrence) setPanel({ mode: 'delete-event', id: entry.id })
              else if (confirm('Delete this event?') && await run(() => db.removeEvent(entry.series.id, entry.occurrence.index, 'one'), 'Event deleted.')) close()
            }}>Delete event</button>
          </div>}
        </>}
        {entry.source === 'scheduled' && entry.projected && <p className="muted">This date is projected from the equipment service interval.</p>}
        {entry.source === 'scheduled' && !entry.projected && <div className="actions">
          <button className="primary" onClick={() => setPanel({ mode: 'complete', id: entry.id })}>Mark complete</button>
          <button className="secondary" onClick={() => setPanel({ mode: 'schedule', id: entry.id })}>Reschedule</button>
          <button className="danger" onClick={async () => {
            if (confirm('Cancel this scheduled maintenance?') && await run(() => db.scheduleService(entry.item.id, ''), 'Schedule canceled.')) close()
          }}>Cancel schedule</button>
        </div>}
        {equipment && entry.source !== 'livestock' && <button className="secondary" onClick={() => openItem(equipment)}>{equipment.type === 'Livestock' ? 'Open livestock' : 'Open equipment'}</button>}
      </div>}
    </section>}
    {!panel && <>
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
      <section className="panel"><h2>Upcoming</h2>
        {upcoming.length ? <ul className="plain-list">{upcoming.slice(0, 5).map(value => row(value, true))}</ul> : <Empty>No upcoming events.</Empty>}
        {upcoming.length > 5 && <details><summary>Show {upcoming.length - 5} more upcoming events</summary>
          <ul className="plain-list">{upcoming.slice(5).map(value => row(value, true))}</ul></details>}
      </section>
      <button className="secondary calendar-schedule" onClick={() => setPanel({ mode: 'schedule' })}><Wrench size={16} /> Schedule maintenance</button>
    </>}
  </>
}
