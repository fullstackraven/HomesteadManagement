import type { ReactNode } from 'react'
import { ArrowLeft, ChevronRight, type LucideIcon } from 'lucide-react'

export function LivestockIdentity({ name, subtitle, status, icon: Icon, back, backLabel, edit, disabled }: {
  name: string; subtitle?: ReactNode; status?: ReactNode; icon: LucideIcon; back: () => void; backLabel: string; edit?: () => void; disabled?: boolean
}) {
  return <header className="livestock-identity">
    <button className="text-button workspace-back" onClick={back}><ArrowLeft size={17} />{backLabel}</button>
    <div className="workspace-identity-row"><span className="workspace-symbol"><Icon size={23} aria-hidden="true" /></span>
      <div><h1>{name}</h1>{subtitle && <div className="workspace-subtitle">{subtitle}</div>}
        {status && <div className="workspace-status">{status}</div>}</div>
      {edit && <button className="secondary" disabled={disabled} onClick={edit}>Edit</button>}
    </div>
  </header>
}

export function WorkspaceViews<T extends string>({ views, selected, choose, label }: { views: readonly T[]; selected: T; choose: (view: T) => void; label: string }) {
  return <div className="workspace-views" role="group" aria-label={label}>{views.map(view =>
    <button type="button" key={view} aria-pressed={selected === view} onClick={() => choose(view)}>{view}</button>)}</div>
}

export function QuickAction({ icon: Icon, label, name, run, disabled, expanded }: {
  icon: LucideIcon; label: string; name?: string; run: () => void; disabled?: boolean; expanded?: boolean
}) {
  return <button type="button" aria-label={name} aria-expanded={expanded} disabled={disabled} onClick={run}>
    <span className="workspace-symbol"><Icon size={19} aria-hidden="true" /></span>{label}
  </button>
}

export function WorkspaceAction({ icon: Icon, children, run, danger }: {
  icon: LucideIcon; children: ReactNode; run: () => void; danger?: boolean
}) {
  return <button type="button" className={'workspace-action' + (danger ? ' workspace-danger' : '')} onClick={run}>
    <Icon size={18} aria-hidden="true" /><span>{children}</span><ChevronRight size={15} aria-hidden="true" />
  </button>
}

export function WorkspaceRows({ rows }: { rows: ReadonlyArray<readonly [string, ReactNode]> }) {
  if (!rows.length) return <p className="muted">No additional details recorded.</p>
  return <dl className="overview-card workspace-info">{rows.map(([name, value]) =>
    <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
}
