import { InventoryRowActions } from './InventoryRowActions'
import { Layers } from 'lucide-react'
import { livestockTotals } from './livestock'
import { ChevronDown, ChevronRight, Check, PawPrint } from 'lucide-react'
import type { ReactNode } from 'react'
import { coverage, managedGroup, type Item } from './model'

export function Progress({ percent, label }: { percent: number; label: string }) {
  return <div className="progress" role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
    <span style={{ width: percent + '%' }} />
  </div>
}
export function LivestockSummary({ totals, onOpen }: {
  totals: ReturnType<typeof livestockTotals>; onOpen: () => void
}) {
  if (!totals.records) return null
  return <button className="overview-link overview-review livestock-summary" onClick={onOpen}>
    <PawPrint size={17} aria-hidden="true" />
    Livestock · {totals.animals} {totals.animals === 1 ? 'animal' : 'animals'} · {totals.species} species
    <ChevronRight size={16} aria-hidden="true" />
  </button>
}

export function CategoryHead({ name, items, open, onClick, actions, livestockRoot, balances }: {
  name: string; items: Item[]; open?: boolean; onClick?: () => void; actions: ReactNode; livestockRoot?: boolean; balances?: Map<string, number>
}) {
  const { owned, total, percent } = coverage(items, balances)
  const livestockOnly = livestockRoot ?? (/^livestock(?: \(archived\))?$/i.test(name.trim()) ||
    (items.length > 0 && items.every(item => item.type === 'Livestock')))
  const livestock = livestockOnly ? livestockTotals(items) : undefined
  const summary = <span><strong>{name}</strong><small>{livestock
    ? `${livestock.animals} ${livestock.animals === 1 ? 'animal' : 'animals'} · ${livestock.species} species`
    : `${owned} of ${total} owned`}</small></span>
  return <div className="category-head">
    <div className="line category-heading">
      {onClick ? <button type="button" aria-expanded={open} onClick={onClick}>{summary}<ChevronDown /></button> : summary}
      {actions}
    </div>
    {!livestockOnly && <Progress percent={percent} label={name + ' coverage'} />}
  </div>
}
export function Row({ item, onOpen, onToggle, actions, pending, owned = item.status === 'Owned', units, quantityLocked, swipe }: { item: Item; quantityLocked?: boolean; pending: boolean; owned?: boolean; units?: number; onOpen: () => void; onToggle: () => void; actions?: ReactNode; swipe?: { open: boolean; setOpen: (open: boolean) => void } }) {
  const group = managedGroup(item)
  const wrap = (body: ReactNode) => <li id={'equipment-' + item.id}>{swipe ?
    <InventoryRowActions item={item} {...swipe}>{body}</InventoryRowActions> : body}</li>
  if (item.type === 'Livestock' || group) return wrap(<div className={'equipment-row livestock-row' + (group ? ' inventory-group-row' : '')}>
    {group && <Layers className="group-row-icon" size={18} aria-hidden="true" />}
    <button className="equipment-name" aria-label={item.name} aria-describedby={'animal-summary-' + item.id} onClick={onOpen}>{item.name}
      <small id={'animal-summary-' + item.id}>{[group ? 'Group' : item.livestock?.species, group ? (units ?? item.quantity ?? 'Unknown') + (item.trackingMode === 'Quantity' ? ' in stock' : ' active members') : item.livestock?.sex,
        item.archived ? 'Archived' : group && item.livestock?.lifeStatus === 'Active' ? undefined : item.livestock?.lifeStatus].filter(Boolean).join(' · ')}</small>
    </button>
    {actions ?? <button className="icon row-detail" aria-label={'Details for ' + item.name} onClick={onOpen}><ChevronRight size={17} /></button>}
  </div>)
  return wrap(<div className={'equipment-row' + (owned ? ' owned' : '')}>
    <label className="check-hit">
      <input type="checkbox" aria-label={'Own ' + item.name} checked={owned} disabled={quantityLocked || units !== undefined || pending || item.archived || item.status === 'Not Applicable'} onChange={onToggle} />
      <span className="check-box"><Check size={15} /></span>
    </label>
    <button className="equipment-name" onClick={onOpen}>{item.name}{units !== undefined && <small>{units} individual units</small>}{item.archived && <small>Archived</small>}{item.status === 'Not Applicable' && <small>Not applicable</small>}</button>
    <span className={'priority priority-' + item.priority[0]} aria-label={item.priority} title={item.priority}>{item.priority[0]}</span>
    {actions ?? <button className="icon row-detail" aria-label={'Details for ' + item.name} onClick={onOpen}><ChevronRight size={17} /></button>}
  </div>)
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>
}
export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>
}
