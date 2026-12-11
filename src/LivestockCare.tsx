import { useEffect, useRef, useState } from 'react'
import { CalendarClock, Check, ChevronRight } from 'lucide-react'
import { calendarEntries, dateLabel, type CalendarEntry } from './calendar'
import { DeleteEventForm, EventCompletionForm, EventForm } from './CalendarForms'
import { useInventory } from './context'
import { livestockTitle } from './livestock'
import { addDays, localDate } from './model'
import { db } from './storage'
import { allowDiscard } from './unsaved'

export function Withdrawals({ itemId }: { itemId: string }) {
  const { data } = useInventory()
  const today = localDate()
  const rows = data.livestockRecords.filter(record => record.kind === 'health' &&
    (record.meatUntil >= today || record.milkUntil >= today) &&
    (record.itemId === itemId || record.recipients?.some(row => row.itemId === itemId) ||
      record.additionalAnimals?.some(row => row.itemId === itemId)))
  if (!rows.length) return null
  const records = <ul className="plain-list">{rows.map(record => record.kind === 'health' && <li key={record.id}>
      <strong>{record.animalName} · {livestockTitle(record)}</strong>
      {record.meatUntil >= today && <div>Meat until {dateLabel(record.meatUntil, { dateStyle: 'medium' })}</div>}
      {record.milkUntil >= today && <div>Milk or eggs until {dateLabel(record.milkUntil, { dateStyle: 'medium' })}</div>}
    </li>)}</ul>
  return <section><h3>Recorded withdrawal dates</h3>{records}</section>
}

export function CareSchedule({ itemId }: { itemId: string }) {
  const { data, run } = useInventory()
  const today = localDate()
  const [editor, setEditor] = useState<{ entry: Extract<CalendarEntry, { source: 'manual' }>; mode: 'edit' | 'complete' | 'delete' }>()
  const [busy, setBusy] = useState('')
  const [limit, setLimit] = useState(12)
  const editorRef = useRef<HTMLElement>(null)
  useEffect(() => { if (editor) editorRef.current?.scrollIntoView({ block: 'start' }) }, [editor])
  const overdue = calendarEntries(data, { from: '0000-01-01', to: addDays(today, -1) },
    { agenda: 'overdue', type: 'Livestock care', perSeries: limit + 1 }).filter(entry => entry.itemId === itemId)
  const entries = calendarEntries(data, { from: today, to: addDays(today, 30) },
    { agenda: 'upcoming', type: 'Livestock care' }).filter(entry => entry.itemId === itemId)
  const edit = (entry: CalendarEntry, mode: NonNullable<typeof editor>['mode']) => {
    if (entry.source === 'manual' && allowDiscard()) setEditor({ entry, mode })
  }
  async function complete(entry: CalendarEntry) {
    if (entry.source !== 'manual' || busy || !allowDiscard()) return
    const { series, occurrence } = entry
    if (occurrence.event.documentedTreatment) { edit(entry, 'complete'); return }
    setBusy(entry.id)
    try { await run(() => db.completeEvent(series.id, occurrence.index, localDate(), '', false, occurrence.scheduledDate, undefined, series), 'Care completed.') }
    finally { setBusy('') }
  }
  const close = () => setEditor(undefined)
  return <section className="livestock-care" aria-label="Scheduled care">
    {editor && <section className="overview-card" ref={editorRef}>
      {editor.mode === 'complete' ? <><h2>Record treatment</h2><EventCompletionForm series={editor.entry.series} occurrence={editor.entry.occurrence} close={close} /></> :
        editor.mode === 'delete' ? <DeleteEventForm series={editor.entry.series} occurrence={editor.entry.occurrence} close={close} /> :
        <EventForm date={editor.entry.date} series={editor.entry.series} occurrence={editor.entry.occurrence} close={close} />}
      {editor.mode === 'delete' && editor.entry.series.recurrence && <button className="text-button" onClick={async () => {
        const { series, occurrence } = editor.entry
        if (await run(() => db.removeEvent(series.id, occurrence.index, 'one', true, series), 'Occurrence skipped.')) close()
      }}>Skip this occurrence</button>}
    </section>}
    {!overdue.length && !entries.length && <p className="muted">No scheduled care.</p>}
    {([
      ['Overdue care', overdue],
      ['Due today', entries.filter(row => row.date === today)],
      ['Upcoming care', entries.filter(row => row.date > today)],
    ] as const).map(([title, rows]) => rows.length > 0 && <section className="profile-schedule-group" key={title}>
      {title !== 'Upcoming care' && <h3>{title}</h3>}
      <ul className="plain-list livestock-rows">{rows.slice(0, limit).map(entry => <li className="care-entry" key={entry.id}>
        {entry.source === 'manual' && !entry.projected && <button className="secondary care-complete" aria-label={'Complete ' + entry.title} disabled={!!busy} onClick={() => void complete(entry)}><Check size={17} /></button>}
        {entry.source === 'manual' ? <button className="livestock-row" onClick={() => edit(entry, 'edit')}>
          <CalendarClock size={17} /><span><strong>{entry.title}</strong><small>{[entry.equipmentName, dateLabel(entry.date, { dateStyle: 'medium' })].filter(Boolean).join(' · ')}</small></span><ChevronRight size={17} />
        </button> : <span>{entry.title} · {dateLabel(entry.date, { dateStyle: 'medium' })}</span>}
        {entry.source === 'manual' && !entry.projected && <button className="text-button" aria-label={'Remove ' + entry.title} onClick={() => edit(entry, 'delete')}>Remove</button>}
      </li>)}</ul>
      {rows.length > limit && <button className="text-button" onClick={() => setLimit(limit + 12)}>Show more</button>}
    </section>)}
  </section>
}
