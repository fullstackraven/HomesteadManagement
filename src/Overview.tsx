import { useInventory } from './context'
import { Empty, Progress } from './ui'
import { applicable, coverage, dueStatus, knownTotal, localDate, money, shopping, unitsNeeded, initialData } from './model'
import { recommendations } from './recommendations'

const defaultIds = new Map(initialData().items.map(item => [item.name, item.id]))
export function Overview({ review, purchase }: { review: () => void; purchase: () => void }) {
  const { data, openItem, exportBackup } = useInventory()
  const active = applicable(data.items)
  const owned = active.filter(item => item.status === 'Owned')
  const needs = active.filter(item => item.status === 'Needed')
  const planned = shopping(data.items)
  const essential = planned.filter(item => item.priority === 'Essential')
  const unreviewed = active.filter(item => item.status === 'Unreviewed')
  const coverageStats = coverage(active)
  const replacement = knownTotal(owned, item => item.replacementCost, item => item.quantity)
  const estimate = knownTotal(planned, item => item.estimatedCost, unitsNeeded)
  const upcoming = active.filter(item => item.nextService).sort((a, b) => a.nextService.localeCompare(b.nextService))
  const overdue = upcoming.find(item => item.nextService < localDate())
  const labels = [
    ['Active inventory', data.items.filter(item => !item.archived).length], ['Owned', owned.length], ['Confirmed needed', needs.length],
    ['Unreviewed', unreviewed.length], ['Future purchases', planned.filter(item => item.priority === 'Future').length], ['Essential purchases planned', essential.length],
  ] as const
  function maintenanceList(items: typeof upcoming) {
    return <ul className="plain-list">{items.map(item => <li key={item.id}>
      <button className="text-button item-link" onClick={() => openItem(item)}>{item.name}</button>
      <div className="muted">{dueStatus(item.nextService)} · {item.nextService}</div>
    </li>)}</ul>
  }
  return <>
    <h1>Overview</h1>
    <div className="metrics"><div><strong>{coverageStats.percent}%</strong><span>Inventory coverage</span></div></div>
    <Progress percent={coverageStats.percent} label="Inventory coverage" />
    <dl className="stats">{labels.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <dl className="stats values">
      <div><dt>Estimated replacement value</dt><dd>{owned.some(item => item.replacementCost !== null && !!item.quantity) ? money(replacement.amount) : '—'}</dd><small>{replacement.unknown} missing cost or quantity</small></div>
      <div><dt>Estimated outstanding purchase cost</dt><dd>{planned.some(item => item.estimatedCost !== null && unitsNeeded(item) > 0) ? money(estimate.amount) : '—'}</dd><small>{estimate.unknown} without prices</small></div>
    </dl>
    <section className="panel"><h2>Next actions</h2><ul className="plain-list">
      <li><button className="text-button" onClick={review}>Review unreviewed essential equipment ({unreviewed.filter(i => i.priority === 'Essential').length})</button></li>
      <li><button className="text-button" onClick={purchase}>Review planned essential purchases ({essential.length})</button></li>
      {overdue && <li><button className="text-button" onClick={() => openItem(overdue)}>Complete overdue maintenance</button></li>}
      <li><button className="text-button" onClick={exportBackup}>Back up inventory data</button></li>
    </ul></section>
    <section className="panel"><h2>Equipment maintenance</h2>
      {upcoming.length ? maintenanceList(upcoming.slice(0, 5)) : <Empty>No service dates scheduled.</Empty>}
      {upcoming.length > 5 && <details><summary>Show {upcoming.length - 5} more maintenance records</summary>{maintenanceList(upcoming.slice(5))}</details>}
    </section>
    {data.prefs.spotlight && <details className="panel"><summary>Recommended Equipment</summary><ul className="plain-list">
      {recommendations.map(([name, explanation]) => {
        const item = active.find(i => i.id === defaultIds.get(name) && i.status !== 'Owned')
        return item && <li key={item.id}><button className="text-button item-link" onClick={() => openItem(item)}>{item.name}</button><div className="muted">{explanation}</div></li>
      })}
    </ul></details>}
  </>
}
