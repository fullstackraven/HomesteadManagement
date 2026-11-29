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
  const summary = <span><strong>{name}</strong><small>{owned} of {total} owned</small></span>
  return <div className="category-head">
    <div className="line category-heading">
      {onClick ? <button type="button" aria-expanded={open} onClick={onClick}>{summary}<ChevronDown /></button> : summary}
      {actions}
    </div>
    <Progress percent={percent} label={name + ' coverage'} />
  </div>
}
export function Row({ item, onOpen, onToggle }: { item: Item; onOpen: () => void; onToggle: () => void }) {
  const owned = item.status === 'Owned'
  return <li id={'equipment-' + item.id} className={'equipment-row' + (owned ? ' owned' : '')}>
    <label className="check-hit">
      <input type="checkbox" aria-label={'Own ' + item.name} checked={owned} disabled={item.archived || item.status === 'Not Applicable'} onChange={onToggle} />
      <span className="check-box"><Check size={15} /></span>
    </label>
    <button className="equipment-name" onClick={onOpen}>{item.name}{item.archived && <small>Archived</small>}{item.status === 'Not Applicable' && <small>Not applicable</small>}</button>
    <span className={'priority priority-' + item.priority[0]} aria-label={item.priority} title={item.priority}>{item.priority[0]}</span>
    <button className="icon row-detail" aria-label={'Details for ' + item.name} onClick={onOpen}><ChevronRight size={17} /></button>
  </li>
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>
}
export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>
}
