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

type Facts = ReadonlyArray<readonly [string, ReactNode]>

export function ProfileHeader({ name, status, back, backLabel, edit }: {
  name: string; status: string; back: () => void; backLabel: string; edit: () => void
}) {
  return <header className="profile-header">
    <button className="text-button workspace-back" onClick={back}><ArrowLeft size={17} />{backLabel}</button>
    <div><h1>{name}</h1><button className="secondary" onClick={edit}>Edit</button></div>
    <p className="profile-status">{status}</p>
  </header>
}

export function ProfileFacts({ rows, grid = false }: { rows: Facts; grid?: boolean }) {
  return <dl className={grid ? 'profile-facts-grid' : 'profile-facts-rows'}>{rows.filter(([, value]) => value !== '' && value !== null && value !== undefined && value !== false).map(([key, value]) =>
    <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
}

export function ProfileDashboard({ title, icon: Icon, primary, secondary, children }: {
  title: string; icon: LucideIcon; primary: Facts; secondary: Facts; children?: ReactNode
}) {
  return <section aria-label={title} className="overview-card profile-dashboard">
    <h2><Icon size={21} aria-hidden="true" />{title}</h2><ProfileFacts rows={primary} grid />{children}
    <ProfileFacts rows={secondary} />
  </section>
}

export function ProfileSection({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return <section className="profile-section" aria-label={title}><header><h2>{title}</h2>{action}</header>{children}</section>
}

export function ProfileEditorHeader({ name, title, form, cancel, backLabel }: {
  name: string; title: string; form: string; cancel: () => void; backLabel: string
}) {
  return <header className="profile-edit-header">
    <div><button className="text-button" type="button" aria-label={backLabel} onClick={cancel}>Cancel</button>
      <h1>{title}</h1><button className="text-button" type="submit" form={form}>Save</button></div>
    <p>{name}</p>
  </header>
}
