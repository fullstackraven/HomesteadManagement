import { DisclosureSummary } from '../DisclosureSummary'
import { allowDiscard, useFormDraft } from '../unsaved'
import { useEffect, useMemo, useState } from 'react'
import { BookOpen, ChevronLeft, ChevronRight, ClipboardList, Flag, Search } from 'lucide-react'
import { EventForm, EquipmentPicker } from '../CalendarForms'
import { ContextMenu } from '../ContextMenu'
import { useInventory } from '../context'
import { localDate } from '../model'
import { db } from '../storage'
import { Empty, Field } from '../ui'
import { guidance, sources } from './guidance'
import { areas, classifications, periods, seasonDescriptions, seasonalEventType, type PlannerData, type Recommendation } from './model'
import { annualStatus, filterGuidance } from './state'
import { currentSeason, seasonDate, stepSeason } from './timing'

export function SeasonalPlanner({ active, openEvent }: { active: boolean; openEvent: (date: string, id: string) => void }) {
  const { data, run } = useInventory()
  const planner = data.planner
  const today = localDate()
  const current = currentSeason(today, planner.preferences)
  const [view, setView] = useState<{ period: string; year: number }>(current)
  const [area, setArea] = useState('enabled')
  const [query, search] = useState('')
  const [hidden, showHidden] = useState(false)
  const [menu, showMenu] = useState(false)
  const [detail, selectDetail] = useState('')
  const [editing, edit] = useState<Recommendation | 'new'>()
  const [scheduling, schedule] = useState<Recommendation>()
  useEffect(() => {
    if (!active) { edit(undefined); schedule(undefined) }
  }, [active])
  const items = useMemo(() => filterGuidance([...guidance, ...planner.custom].filter(item =>
    hidden || (!item.archived && !planner.hidden.includes(item.id))), {
    period: view.period, year: view.year, area, query, enabled: planner.preferences.enabled,
  }), [planner.custom, planner.hidden, planner.preferences.enabled, hidden, view, area, query])
  const reset = () => { setView(current); setArea('enabled'); search(''); showHidden(false) }
  const update = (change: (value: PlannerData) => PlannerData, message?: string) => run(() => db.updatePlanner(change), message)
  const saveStatus = (item: Recommendation, state: ReturnType<typeof annualStatus>, action: 'complete' | 'skip' | 'reopen' | 'use-calendar') =>
    void run(() => db.resolvePlannerActivity(item.id, view.year, state, action))
  const opened = items.find(item => item.id === detail)
  return <div className="seasonal-planner">
    <div className="line">
      <div><small className="muted">{planner.preferences.automatic ? 'Estimated current season' : 'Current season · Manual'}</small>
        <h2>{current.period}</h2></div>
      <ContextMenu label="Seasonal Planner actions" open={menu} change={showMenu}>
        <button role="menuitem" onClick={() => edit('new')}>Add seasonal task</button>
        <button role="menuitem" onClick={() => { showHidden(!hidden); setView({ ...view, period: '' }); setArea(''); search('') }}>
          {hidden ? 'Hide archived and hidden guidance' : 'Show archived and hidden guidance'}
        </button>
      </ContextMenu>
    </div>
    <p className="muted">{seasonDescriptions[periods.indexOf(current.period)]}</p>
    <div className="line seasonal-period">
      <button className="icon" aria-label="Previous season" disabled={!view.period || view.year <= 1901} onClick={() =>
        setView(stepSeason(view.period as typeof current.period, view.year, -1))}><ChevronLeft size={20} /></button>
      <select aria-label="Seasonal period" value={view.period} onChange={event => setView({ ...view, period: event.target.value })}>
        {periods.map(period => <option key={period}>{period}</option>)}<option value="">All seasons</option>
      </select>
      <button className="icon" aria-label="Next season" disabled={!view.period || view.year >= 9998} onClick={() =>
        setView(stepSeason(view.period as typeof current.period, view.year, 1))}><ChevronRight size={20} /></button>
    </div>
    <div className="line seasonal-year">
      <span>Seasonal year {view.year}</span>
      <button className="icon" aria-label="Previous seasonal year" disabled={view.year <= 1901} onClick={() => setView({ ...view, year: view.year - 1 })}><ChevronLeft size={17} /></button>
      <button className="icon" aria-label="Next seasonal year" disabled={view.year >= 9998} onClick={() => setView({ ...view, year: view.year + 1 })}><ChevronRight size={17} /></button>
    </div>
    {(view.period !== current.period || view.year !== current.year) &&
      <button className="text-button" onClick={() => setView(current)}>Return to current season</button>}
    <div className="search"><Search size={19} aria-hidden="true" /><input type="search" aria-label="Search seasonal guidance"
      placeholder="Search seasonal guidance…" value={query} onChange={event => search(event.target.value)} /></div>
    <select className="seasonal-area" aria-label="Activity area" value={area} onChange={event => setArea(event.target.value)}>
      <option value="enabled">Enabled activity areas</option><option value="">All activity areas</option>
      {areas.map(value => <option key={value}>{value}</option>)}
    </select>
    {(query || area !== 'enabled' || hidden) && <button className="text-button" onClick={reset}>Clear filters</button>}
    {editing && <CustomTask key={editing === 'new' ? 'new' : editing.id} initial={editing === 'new' ? undefined : editing}
      period={(view.period || current.period) as typeof current.period} year={view.year} close={() => edit(undefined)} />}
    {!items.length && <Empty>No guidance matches. Try another season, activity area, or search.</Empty>}
    {classifications.map((group, index) => {
      const rows = items.filter(item => item.classification === group)
      const Icon = [Flag, ClipboardList, BookOpen][index]
      return rows.length > 0 && <section className="seasonal-group" key={group}>
        <h2><Icon size={19} aria-hidden="true" />{group}</h2>
        <ul className="plain-list">{rows.map(item => {
          const state = item.actionable ? annualStatus(planner, data.events, item.id, view.year) : undefined
          const isOpen = opened?.id === item.id
          const source = item.source && sources[item.source]
          const custom = item.id.startsWith('custom:')
          const isHidden = item.archived || planner.hidden.includes(item.id)
          return <li key={item.id}>
            <button className="history-row" aria-expanded={isOpen} onClick={() => { if (allowDiscard()) { schedule(undefined); selectDetail(isOpen ? '' : item.id) } }}>
              <span><strong>{item.title}</strong><small>{item.area}{!view.period && ' · ' + item.period}
                {state && state.status !== 'Not started' && ' · ' + state.status}{isHidden && ' · Hidden'}</small></span>
              <ChevronRight size={17} aria-hidden="true" />
            </button>
            {isOpen && <div className="inset seasonal-detail">
              <p>{item.description}</p>{item.conditions && <p className="muted">{item.conditions}</p>}
              {state?.date && <p>{state.status} · <time dateTime={state.date}>{state.date}</time></p>}
              {source && <p><a href={source.url} target="_blank" rel="noreferrer">{source.label}</a></p>}
              {scheduling?.id === item.id && <EventForm key={scheduling.id} date={view.year === current.year && scheduling.period === current.period ? today :
      seasonDate(scheduling.period, view.year, planner.preferences)} initial={{
        title: scheduling.title, notes: [scheduling.description, planner.notes[scheduling.id]].filter(Boolean).join('\n\n'),
        type: seasonalEventType(scheduling.area), itemId: scheduling.itemId,
        seasonal: { id: scheduling.id, year: view.year },
      }} close={() => schedule(undefined)} />}
              {active && <PersonalNote key={item.id} initial={planner.notes[item.id] ?? ''} save={note => update(value => ({
                ...value, notes: { ...value.notes, [item.id]: note },
              }), 'Seasonal note saved.')} />}
              {scheduling?.id !== item.id && <div className="actions">
                {state?.option && <button className="secondary" onClick={() => openEvent(state.option.entry.event.date, state.option.eventId)}>View Calendar event</button>}
                {state && state.status === 'Not started' && <button className="secondary" onClick={() => schedule(item)}>Add to Calendar</button>}
                {(state?.status === 'Not started' || state?.status === 'Scheduled') && !state.direct && <>
                  <button className="secondary" onClick={() => saveStatus(item, state, 'complete')}>{state.option ? 'Complete linked occurrence' : 'Mark complete'}</button>
                  <button className="secondary" onClick={() => saveStatus(item, state, 'skip')}>{state.option ? 'Skip linked occurrence' : 'Skip this year'}</button>
                </>}
                {state && !(state.option && state.direct) && (state.status === 'Completed' || state.status === 'Skipped') &&
                  <button className="secondary" onClick={() => saveStatus(item, state, 'reopen')}>{state.status === 'Completed' ? 'Undo completion' : 'Restore activity'}</button>}
                {state?.option && state.direct && <>
                  <p>Saved Planner history says {state.direct.status}. The linked Calendar activity says {state.status}.</p>
                  <button className="secondary" onClick={() => {
                    if (confirm('Use Calendar status and remove the separate Planner status for this year?')) saveStatus(item, state, 'use-calendar')
                  }}>Use Calendar status</button>
                  {state.status === 'Scheduled' && <button className="secondary" onClick={() => saveStatus(item, state, state.direct?.status === 'Completed' ? 'complete' : 'skip')}>
                    Apply saved Planner status to this occurrence
                  </button>}
                </>}
                {custom ? <>
                  <button className="secondary" onClick={() => { edit(item); window.scrollTo(0, 0) }}>Edit task</button>
                  <button className="secondary" onClick={() => void update(value => ({ ...value, custom: value.custom.map(task =>
                    task.id === item.id ? { ...task, archived: !task.archived } : task) }))}>{isHidden ? 'Restore task' : 'Archive task'}</button>
                  <button className="secondary" onClick={() => {
                    if (confirm('Delete this custom task? Calendar events and annual history will be kept.')) void update(value => ({
                      ...value, custom: value.custom.filter(task => task.id !== item.id),
                    }))
                  }}>Delete task</button>
                </> : <button className="secondary" onClick={() => void update(value => ({
                  ...value, hidden: isHidden ? value.hidden.filter(id => id !== item.id) : [...value.hidden, item.id],
                }))}>{isHidden ? 'Restore guidance' : 'Hide guidance'}</button>}
              </div>}
            </div>}
          </li>
        })}</ul>
      </section>
    })}
  </div>
}

function PersonalNote({ initial, save }: { initial: string; save: (note: string) => Promise<boolean> }) {
  const [note, setNote] = useState(initial)
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(undefined, busy)
  return <details><DisclosureSummary>Personal notes</DisclosureSummary><form ref={draft.form} onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    try { if (await save(note)) draft.commit() }
    finally { setBusy(false) }
  }}><Field label="Personal note"><textarea value={note} onChange={event => setNote(event.target.value)} /></Field>
    <button className="secondary" disabled={busy}>Save note</button></form></details>
}

function CustomTask({ initial, period, year, close }: { initial?: Recommendation; period: Recommendation['period']; year: number; close: () => void }) {
  const { data, run } = useInventory()
  const [itemId, setItem] = useState(initial?.itemId)
  const [busy, setBusy] = useState(false)
  const [baseline] = useState(initial)
  const [id] = useState(() => initial?.id ?? 'custom:' + crypto.randomUUID())
  const draft = useFormDraft(itemId ?? '', busy)
  return <form ref={draft.form} className="panel" onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    const values = new FormData(event.currentTarget)
    const field = (key: string) => String(values.get(key) ?? '').trim()
    const item: Recommendation = {
      ...initial, id, title: field('title'), description: field('notes'), conditions: field('timing'),
      period: field('period') as Recommendation['period'], area: field('area') as Recommendation['area'],
      classification: field('classification') as Recommendation['classification'], tags: [],
      actionable: values.has('actionable'), itemId, year: values.has('annual') ? undefined : initial?.year ?? year,
    }
    setBusy(true)
    if (await run(() => db.updatePlanner(value => {
      if (JSON.stringify(value.custom.find(task => task.id === id)) !== JSON.stringify(baseline)) {
        throw new Error('This seasonal task changed or was removed elsewhere. Reopen it before saving.')
      }
      return { ...value, custom: [...value.custom.filter(task => task.id !== id), item] }
    }), 'Seasonal task saved.')) { draft.commit(); close() }
    else setBusy(false)
  }}>
    <h2>{initial ? 'Edit seasonal task' : 'Add seasonal task'}</h2>
    <Field label="Task title"><input name="title" required defaultValue={initial?.title} /></Field>
    <Field label="Description or notes"><textarea name="notes" defaultValue={initial?.description} /></Field>
    <div className="form-grid">
      <Field label="Seasonal period"><select name="period" defaultValue={initial?.period ?? period}>{periods.map(value => <option key={value}>{value}</option>)}</select></Field>
      <Field label="Activity area"><select name="area" defaultValue={initial?.area}>{areas.map(value => <option key={value}>{value}</option>)}</select></Field>
    </div>
    <Field label="Classification"><select name="classification" defaultValue={initial?.classification ?? classifications[1]}>
      {classifications.map(value => <option key={value}>{value}</option>)}</select></Field>
    <Field label="Suggested timing"><input name="timing" defaultValue={initial?.conditions} /></Field>
    <EquipmentPicker label="Find inventory or livestock (optional)" selected={data.items.find(item => item.id === itemId)} select={item => setItem(item?.id)} />
    <label className="switch"><input name="annual" type="checkbox" defaultChecked={initial?.year === undefined} /> Show every year</label>
    <label className="switch"><input name="actionable" type="checkbox" defaultChecked={initial?.actionable ?? true} /> Allow scheduling and completion</label>
    <div className="actions"><button className="primary" disabled={busy}>Save seasonal task</button>
      <button type="button" className="secondary" onClick={() => { if (allowDiscard()) close() }}>Cancel</button></div>
  </form>
}
