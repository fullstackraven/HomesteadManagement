import { livestockTotals } from './livestock'
import { ChevronDown, ChevronRight, Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { coverage, type Item } from './model'

export function Progress({ percent, label }: { percent: number; label: string }) {
  return <div className="progress" role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
    <span style={{ width: percent + '%' }} />
  </div>
}
export function CategoryHead({ name, items, open, onClick, actions }: {
  name: string; items: Item[]; open?: boolean; onClick?: () => void; actions: ReactNode
}) {
  const { owned, total, percent } = coverage(items)
  const animals = items.filter(item => item.type === 'Livestock' && !item.archived)
  const livestockOnly = (animals.length > 0 && !total) || (!items.length && name.toLowerCase() === 'livestock')
  const summary = <span><strong>{name}</strong><small>{livestockOnly ? `${livestockTotals(animals).animals} animals · ${animals.length} records` : `${owned} of ${total} owned`}</small></span>
  return <div className="category-head">
    <div className="line category-heading">
      {onClick ? <button type="button" aria-expanded={open} onClick={onClick}>{summary}<ChevronDown /></button> : summary}
      {actions}
    </div>
    {!livestockOnly && <Progress percent={percent} label={name + ' coverage'} />}
  </div>
}
export function Row({ item, onOpen, onToggle, actions }: { item: Item; onOpen: () => void; onToggle: () => void; actions?: ReactNode }) {
  if (item.type === 'Livestock') return <li id={'equipment-' + item.id} className="equipment-row livestock-row">
    <button className="equipment-name" aria-label={item.name} aria-describedby={'animal-summary-' + item.id} onClick={onOpen}>{item.name}
      <small id={'animal-summary-' + item.id}>{[item.livestock?.species, item.livestock?.tracking === 'Group' ? (item.quantity ?? 'Unknown') + ' animals' : item.livestock?.sex,
        item.archived ? 'Archived' : item.livestock?.lifeStatus].filter(Boolean).join(' · ')}</small>
    </button>
    {actions ?? <button className="icon row-detail" aria-label={'Details for ' + item.name} onClick={onOpen}><ChevronRight size={17} /></button>}
  </li>
  const owned = item.status === 'Owned'
  return <li id={'equipment-' + item.id} className={'equipment-row' + (owned ? ' owned' : '')}>
    <label className="check-hit">
      <input type="checkbox" aria-label={'Own ' + item.name} checked={owned} disabled={item.archived || item.status === 'Not Applicable'} onChange={onToggle} />
      <span className="check-box"><Check size={15} /></span>
    </label>
    <button className="equipment-name" onClick={onOpen}>{item.name}{item.archived && <small>Archived</small>}{item.status === 'Not Applicable' && <small>Not applicable</small>}</button>
    <span className={'priority priority-' + item.priority[0]} aria-label={item.priority} title={item.priority}>{item.priority[0]}</span>
    {actions ?? <button className="icon row-detail" aria-label={'Details for ' + item.name} onClick={onOpen}><ChevronRight size={17} /></button>}
  </li>
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>
}
export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>
}
