import { Check, ChevronRight, SkipForward, Trash2 } from 'lucide-react'
import { type ReactNode } from 'react'
import { ContextMenu } from './ContextMenu'
import { dateLabel, type CalendarEntry } from './calendar'
import { recurrenceLabel } from './recurrence'
import { SwipeSurface } from './SwipeHeader'

export function CalendarEventRow({ entry, showDate, status, icon, busy, toggle, edit, details, skip, restore, remove, open, setOpen, menu, setMenu }: {
  entry: CalendarEntry; showDate: boolean; status: string; icon: ReactNode; busy: boolean
  toggle?: () => void; edit: () => void; details: () => void; skip?: () => void; restore?: () => void; remove?: () => void
  open: boolean; setOpen: (open: boolean) => void; menu: boolean; setMenu: (open: boolean) => void
}) {
  const meta = [entry.type, entry.equipmentName, entry.source === 'manual' && entry.series.recurrence
    ? recurrenceLabel(entry.series.recurrence) : '', status].filter(Boolean).join(' · ')
  const actions = remove && <>
    {skip && <button className="swipe-skip" onClick={skip}><SkipForward size={17} aria-hidden="true" />Skip</button>}
    <button className="swipe-delete" onClick={remove}><Trash2 size={17} aria-hidden="true" />Delete</button>
  </>
  return <li className="calendar-task-row" data-completed={entry.done} data-open-swipe={open}>
    <SwipeSurface open={open} setOpen={setOpen} actions={actions} width={skip ? 144 : 72}>
      <div className="calendar-task-line">
        {toggle ? <button type="button" className={'calendar-toggle event-' + entry.type.toLowerCase().replaceAll(' ', '-')}
          aria-label={(entry.done ? 'Reopen ' : 'Complete ') + entry.title} aria-disabled={busy} onClick={open ? () => setOpen(false) : toggle}>
          <span>{entry.done && <Check size={14} aria-hidden="true" />}</span>
        </button> : icon}
        <button className="calendar-event" onClick={open ? () => setOpen(false) : edit}>
          {showDate && <time dateTime={entry.date}>{dateLabel(entry.date, { month: 'short', day: 'numeric' })}</time>}
          <span><strong>{entry.title}</strong><small>{meta}</small></span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
        {(toggle || remove) && <ContextMenu label={'Actions for ' + entry.title} open={menu} change={setMenu}>
          <button role="menuitem" onClick={details}>Event details</button>
          {restore && <button role="menuitem" onClick={restore}>Undo skip</button>}
          {skip && <button role="menuitem" onClick={skip}>Skip occurrence</button>}
          {remove && <button role="menuitem" onClick={remove}>Delete event</button>}
        </ContextMenu>}
      </div>
    </SwipeSurface>
  </li>
}
