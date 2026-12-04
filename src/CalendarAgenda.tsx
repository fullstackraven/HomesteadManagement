import { DisclosureSummary } from './DisclosureSummary'
import { ArrowLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { dateLabel, type AgendaMode, type CalendarEntry } from './calendar'
import { addDays } from './model'
import type { DateRange } from './recurrence'

export const agendaRange = (today: string, days: number): DateRange => ({
  from: addDays(today, 1), to: addDays(today, days),
})

export function CalendarAgenda({ mode, today, earliest, range, change, entries, limit, more, close, render }: {
  mode: AgendaMode; today: string; earliest?: string; range: DateRange; change: (range: DateRange) => void
  entries: CalendarEntry[]; limit: number; more: () => void; close: () => void; render: (entry: CalendarEntry) => ReactNode
}) {
  const groups = new Map<string, CalendarEntry[]>()
  for (const entry of entries.slice(0, limit)) {
    const group = groups.get(entry.date)
    if (group) group.push(entry)
    else groups.set(entry.date, [entry])
  }
  const yesterday = addDays(today, -1)
  return <section aria-labelledby="agenda-title">
    <button className="text-button" onClick={close}><ArrowLeft size={17} /> Back to Calendar</button>
    <h2 id="agenda-title">{mode === 'overdue' ? 'Overdue agenda' : 'Upcoming agenda'}</h2>
    {mode === 'upcoming' ? <div className="actions">
      {[7, 30, 90].map(days => <button key={days} className="secondary" onClick={() => change(agendaRange(today, days))}>Next {days} days</button>)}
    </div> : earliest && (earliest < range.from || range.to < yesterday) && <div className="actions">
      <button className="secondary" onClick={() => change({ from: earliest, to: [addDays(earliest, 89), yesterday].sort()[0] })}>Oldest overdue</button>
      <button className="secondary" disabled={range.from <= earliest} onClick={() => change({ from: addDays(range.from, -90), to: addDays(range.from, -1) })}>Previous 90 days</button>
      <button className="secondary" disabled={range.to >= yesterday} onClick={() => change({ from: addDays(range.to, 1), to: [addDays(range.to, 90), yesterday].sort()[0] })}>Next 90 days</button>
    </div>}
    <p className="muted">{dateLabel(range.from, { dateStyle: 'medium' })} – {dateLabel(range.to, { dateStyle: 'medium' })}</p>
    <details className="subsection" key={range.from + range.to}>
      <DisclosureSummary>Custom date range</DisclosureSummary>
      <form onSubmit={event => {
        event.preventDefault()
        const fields = new FormData(event.currentTarget)
        change({ from: String(fields.get('from')), to: String(fields.get('to')) })
      }}>
        <div className="form-grid">
          <label className="field">Start date<input name="from" type="date" required defaultValue={range.from} /></label>
          <label className="field">End date<input name="to" type="date" required defaultValue={range.to} /></label>
        </div>
        <button className="secondary">Apply date range</button>
      </form>
    </details>
    {!groups.size && <p className="muted">No tasks in this date range.</p>}
    {[...groups].map(([date, group]) => <section key={date} className="panel">
      <h3>{dateLabel(date)}</h3>
      <ul className="plain-list">{group.map(render)}</ul>
    </section>)}
    {entries.length > limit && <button className="secondary" onClick={more}>Show more tasks</button>}
  </section>
}
