import { PawPrint } from 'lucide-react'
import { currentSeason } from './seasonal/timing'
import { periods, seasonDescriptions } from './seasonal/model'
import { inventoryMetrics } from './inventoryMetrics'
import { useEffect, useState, type ReactNode } from 'react'
import { CalendarDays, Check, ChevronRight, ClipboardList, ListChecks, ArrowLeftRight, type LucideIcon } from 'lucide-react'
import { useInventory } from './context'
import { calendarAttention, dateLabel, type AgendaMode } from './calendar'
import { localDate } from './model'
import { moneyCents } from './purchaseLedger'
import { finance } from './sales'
import { LivestockSummary } from './ui'
import type { InventoryFocus } from './Inventory'
import type { TransactionFocus } from './Transactions'

type Props = {
  seasonal: () => void
  inventory: (focus?: InventoryFocus) => void
  purchase: (mode?: TransactionFocus['mode']) => void
  calendar: (date?: string, eventId?: string, agenda?: AgendaMode) => void
}

function Section({ title, icon: Icon, view, children }: {
  title: string; icon: LucideIcon; view: () => void; children: ReactNode
}) {
  const heading = 'overview-' + title.toLowerCase()
  return <section className="overview-card" aria-labelledby={heading}>
    <header className="overview-section-head">
      <h2 id={heading}><Icon size={21} aria-hidden="true" />{title}</h2>
      <button className="overview-link" aria-label={'View ' + title} onClick={view}>View <ChevronRight size={16} aria-hidden="true" /></button>
    </header>
    {children}
  </section>
}

function Metric({ label, value, detail, action, warning }: {
  label: string; value: ReactNode; detail?: string; action?: () => void; warning?: boolean
}) {
  const content = <><strong>{value}</strong><span>{label}</span>{detail && <small>{detail}</small>}</>
  const className = 'overview-metric' + (warning ? ' overdue' : '')
  return action ? <button className={className} onClick={action}>{content}</button> : <div className={className}>{content}</div>
}

function CoverageRing({ percent }: { percent: number }) {
  return <svg className="coverage-ring" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="27" fill="none" stroke="var(--track)" strokeWidth="6" />
    {percent > 0 && <circle cx="32" cy="32" r="27" fill="none" stroke="var(--fill)" strokeWidth="6"
      strokeLinecap="round" pathLength="100" strokeDasharray={percent + ' 100'} transform="rotate(-90 32 32)" />}
    <Check x="20" y="20" width="24" height="24" />
  </svg>
}

export function Overview({ inventory, purchase, calendar, seasonal }: Props) {
  const { data } = useInventory()
  const [today, setToday] = useState(localDate)
  useEffect(() => {
    const sync = () => setToday(localDate())
    const timer = window.setInterval(sync, 30_000)
    document.addEventListener('visibilitychange', sync)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', sync) }
  }, [])
  const { activeEntries, ownedEntries, equipment, livestock, neededEntries, unreviewedEntries, essentialReview } = inventoryMetrics(data.items)
  const { planned, actual, estimate, revenue, net, incomplete } = finance(data, 'year', today)
  const essential = planned.filter(item => item.priority === 'Essential').length
  const season = currentSeason(today, data.planner.preferences)
  const calendarStats = calendarAttention(data, today)
  return <div className="overview">
    <header className="overview-heading"><h1>Overview</h1>
      <time dateTime={today}>{dateLabel(today, { weekday: 'long', month: 'long', day: 'numeric' })}</time>
    </header>
    <Section title="Inventory" icon={ClipboardList} view={() => inventory()}>
      <div className="overview-coverage">
        <div><strong>{equipment.percent}%</strong><div>Equipment coverage</div>
          <small>{equipment.owned} of {equipment.total} non-livestock entries owned</small>
        </div>
        <CoverageRing percent={equipment.percent} />
      </div>
      <div className="overview-metrics inventory-metrics">
        <Metric label="Active" value={activeEntries} action={() => inventory({ status: 'Active' })} />
        <Metric label="Owned" value={ownedEntries} action={() => inventory({ status: 'Owned' })} />
        <Metric label="Needed" value={neededEntries} action={() => inventory({ status: 'Needed' })} />
        <Metric label="Unreviewed" value={unreviewedEntries} action={() => inventory({ status: 'Unreviewed' })} />
      </div>
      {essentialReview > 0 && <button className="overview-link overview-review" onClick={() => inventory({ review: true })}>
        <ListChecks size={17} aria-hidden="true" />{essentialReview} essential {essentialReview === 1 ? 'item' : 'items'} to review
        <ChevronRight size={16} aria-hidden="true" />
      </button>}
    </Section>
    <Section title="Livestock" icon={PawPrint} view={() => inventory({ livestock: true })}>
      <LivestockSummary totals={livestock} onOpen={() => inventory({ livestock: true })} />
    </Section>
    <Section title="Transactions" icon={ArrowLeftRight} view={() => purchase()}>
      <div className="overview-metrics purchase-metrics">
        <Metric label="Spent this year" value={moneyCents(actual.total)} action={() => purchase('annual')}
          detail={actual.incomplete ? `${actual.incomplete} incomplete ${actual.incomplete === 1 ? 'purchase' : 'purchases'}` : today.slice(0, 4) + ' expenditure'} />
        <Metric label="Sales revenue" value={moneyCents(revenue.total)} action={() => purchase('sales')}
          detail={revenue.incomplete ? revenue.incomplete + ' incomplete' : today.slice(0, 4) + ' revenue'} />
        <Metric label="Net expenditure" value={moneyCents(net)} detail={incomplete ? 'Incomplete records' : undefined} />
        <Metric label="Planned spending" value={moneyCents(estimate.total)} action={() => purchase('planned')}
          detail={estimate.incomplete ? `${estimate.incomplete} without an estimate` : undefined} />
      </div>
      <div className="overview-metrics purchase-counts">
        <Metric label="Planned purchases" value={planned.length} action={() => purchase('planned')} />
        <Metric label="Essential purchases" value={essential} action={essential ? () => purchase('essentials') : undefined} />
      </div>
    </Section>
    <Section title="Calendar" icon={CalendarDays} view={() => calendar()}>
      <div className="overview-metrics calendar-metrics">
        <Metric label="Overdue" value={calendarStats.overdue} warning={calendarStats.overdue > 0} action={() => calendar(undefined, undefined, 'overdue')} />
        <Metric label="Today" value={calendarStats.today} action={() => calendar(today)} />
        <Metric label="Next 30 days" value={calendarStats.next} action={() => calendar(undefined, undefined, 'upcoming')} />
      </div>
      {calendarStats.preview.length ? <ul className="overview-events">{calendarStats.preview.map(event => <li key={event.id}>
        <button onClick={() => calendar(event.date, event.id)}>
          <time dateTime={event.date} className="overview-date-tile">
            <small>{dateLabel(event.date, { month: 'short' })}</small><strong>{Number(event.date.slice(8))}</strong>
          </time>
          <span><strong>{event.source === 'scheduled' ? event.equipmentName : event.source === 'livestock' ? event.title + ' · ' + event.equipmentName : event.title}</strong>
            <small>{event.source === 'scheduled' ? 'Equipment maintenance' : event.type}
              {event.date <= today && <> · <span className={event.date < today ? 'overdue' : undefined}>{event.date < today ? 'Overdue' : 'Today'}</span></>}
            </small></span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </li>)}</ul> : <p className="overview-empty">Nothing scheduled in the next 30 days.</p>}
      <div className="overview-season">
        <small>{data.planner.preferences.automatic ? 'Estimated current season' : 'Current season · Manual'}</small>
        <strong>{season.period}</strong>
        <p className="muted">{seasonDescriptions[periods.indexOf(season.period)]}</p>
        <button className="overview-link" onClick={seasonal}>View seasonal planner <ChevronRight size={16} aria-hidden="true" /></button>
      </div>
    </Section>
  </div>
}
