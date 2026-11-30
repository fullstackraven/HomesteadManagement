import { livestockTotals } from './livestock'
import { useEffect, useState, type ReactNode } from 'react'
import { CalendarDays, Check, ChevronRight, ClipboardList, ListChecks, ArrowLeftRight, type LucideIcon } from 'lucide-react'
import { useInventory } from './context'
import { calendarAttention, dateLabel } from './calendar'
import { applicable, coverage, localDate } from './model'
import { moneyCents } from './purchaseLedger'
import { finance } from './sales'
import type { InventoryFocus } from './Inventory'
import type { TransactionFocus } from './Transactions'

type Props = {
  inventory: (focus?: InventoryFocus) => void
  purchase: (mode?: TransactionFocus['mode']) => void
  calendar: (date?: string, eventId?: string) => void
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

export function Overview({ inventory, purchase, calendar }: Props) {
  const { data } = useInventory()
  const [today, setToday] = useState(localDate)
  useEffect(() => {
    const sync = () => setToday(localDate())
    const timer = window.setInterval(sync, 30_000)
    document.addEventListener('visibilitychange', sync)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', sync) }
  }, [])
  const active = data.items.filter(item => !item.archived)
  const applicableItems = applicable(active)
  const stats = coverage(active)
  const animals = livestockTotals(active)
  const ownedEntries = applicableItems.filter(item => item.status === 'Owned').length
  const checklist = applicableItems.filter(item => item.type !== 'Livestock')
  const needed = checklist.filter(item => item.status === 'Needed').length
  const unreviewed = checklist.filter(item => item.status === 'Unreviewed')
  const essentialReview = unreviewed.filter(item => item.priority === 'Essential').length
  const { planned, actual, estimate, revenue, net, incomplete } = finance(data, 'year', today)
  const essential = planned.filter(item => item.priority === 'Essential').length
  const calendarStats = calendarAttention(data, today)
  return <div className="overview">
    <header className="overview-heading"><h1>Overview</h1>
      <time dateTime={today}>{dateLabel(today, { weekday: 'long', month: 'long', day: 'numeric' })}</time>
    </header>
    <Section title="Inventory" icon={ClipboardList} view={() => inventory()}>
      <div className="overview-coverage">
        <div><strong>{stats.percent}%</strong><div>Inventory coverage</div>
          {active.length !== stats.total && <small>{stats.owned} of {stats.total} applicable entries{active.some(item => item.type === 'Livestock') && ' outside livestock'}</small>}
        </div>
        <CoverageRing percent={stats.percent} />
      </div>
      <div className="overview-metrics inventory-metrics">
        <Metric label="Active" value={active.length} action={() => inventory({ status: 'Active' })} />
        <Metric label="Owned" value={ownedEntries} action={() => inventory({ status: 'Owned' })} />
        <Metric label="Needed" value={needed} action={() => inventory({ status: 'Needed' })} />
        <Metric label="Unreviewed" value={unreviewed.length} action={() => inventory({ status: 'Unreviewed' })} />
      </div>
      {essentialReview > 0 && <button className="overview-link overview-review" onClick={() => inventory({ review: true })}>
        <ListChecks size={17} aria-hidden="true" />{essentialReview} essential {essentialReview === 1 ? 'item' : 'items'} to review
        <ChevronRight size={16} aria-hidden="true" />
      </button>}
      {animals.animals > 0 && <button className="overview-link overview-review" onClick={() => inventory({ livestock: true })}>
        Livestock · {animals.animals} {animals.animals === 1 ? 'animal' : 'animals'} · {animals.species} species
        <ChevronRight size={16} aria-hidden="true" />
      </button>}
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
        <Metric label="Overdue" value={calendarStats.overdue} warning={calendarStats.overdue > 0} />
        <Metric label="Today" value={calendarStats.today} action={() => calendar(today)} />
        <Metric label="Next 30 days" value={calendarStats.next} />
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
    </Section>
  </div>
}
