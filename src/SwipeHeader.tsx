import { useRef, useState, type ReactNode, type PointerEvent } from 'react'
import { Archive, ArchiveRestore, Trash2 } from 'lucide-react'

export function SwipeHeader({ open, setOpen, archive, remove, archived, children }: {
  open: boolean; setOpen: (open: boolean) => void; archive: () => void; remove: () => void; archived: boolean; children: ReactNode
}) {
  const ArchiveIcon = archived ? ArchiveRestore : Archive
  return <SwipeSurface open={open} setOpen={setOpen} actions={<>
    <button onClick={archive} className="swipe-archive"><ArchiveIcon size={18} />{archived ? 'Restore' : 'Archive'}</button>
    <button onClick={remove} className="swipe-delete"><Trash2 size={18} />Delete</button>
  </>}>{children}</SwipeSurface>
}

export function SwipeSurface({ open, setOpen, actions, width = 144, children }: {
  open: boolean; setOpen: (open: boolean) => void; actions: ReactNode; width?: number; children: ReactNode
}) {
  const [drag, setDrag] = useState<number | null>(null)
  const gesture = useRef<{ id: number; x: number; y: number; start: number; horizontal: boolean } | null>(null)
  const suppressClick = useRef(false)
  const offset = drag ?? (open ? -width : 0)
  function move(event: PointerEvent<HTMLDivElement>) {
    const active = gesture.current
    if (!active || active.id !== event.pointerId) return
    const dx = event.clientX - active.x
    const dy = event.clientY - active.y
    if (!active.horizontal) {
      if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) { gesture.current = null; return }
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.3) return
      active.horizontal = true
      suppressClick.current = true
      event.currentTarget.setPointerCapture(event.pointerId)
      setOpen(true)
    }
    setDrag(Math.max(-width, Math.min(0, active.start + dx)))
  }
  function end(event: PointerEvent<HTMLDivElement>, cancelled: boolean) {
    const active = gesture.current
    if (!active || active.id !== event.pointerId) return
    gesture.current = null
    if (active.horizontal) {
      const dx = event.clientX - active.x
      setOpen(cancelled || dx === 0 ? active.start < 0 : dx < -32 || (active.start < 0 && dx < 32))
      setDrag(null)
    }
  }
  return <div className="swipe-header" onKeyDown={event => {
    if (!actions || (event.target instanceof Element && event.target.closest('.swipe-header') !== event.currentTarget)) return
    if (event.key === 'ArrowLeft' && event.target instanceof HTMLButtonElement && !open) {
      event.preventDefault()
      setOpen(true)
      const element = event.currentTarget
      requestAnimationFrame(() => element.querySelector<HTMLButtonElement>('.swipe-actions button')?.focus())
    } else if (event.key === 'Escape' && open) {
      event.preventDefault()
      setOpen(false)
      event.currentTarget.querySelector<HTMLButtonElement>('.swipe-surface button')?.focus()
    }
  }}>
    <div className="swipe-actions" style={{ width }} data-visible={open || drag !== null} inert={!open || drag !== null}>
      {actions}
    </div>
    <div className={drag !== null ? 'swipe-surface dragging' : 'swipe-surface'} style={{ transform: offset ? `translateX(${offset}px)` : undefined }}
      onPointerDown={event => {
        if (event.target instanceof Element && event.target.closest('.swipe-surface') !== event.currentTarget) return
        suppressClick.current = false
        if (!actions || !event.isPrimary || event.button !== 0 || (event.target instanceof Element && event.target.closest('[aria-haspopup="menu"]'))) return
        gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, start: open ? -width : 0, horizontal: false }
      }}
      onPointerMove={move} onPointerUp={event => end(event, false)} onPointerCancel={event => end(event, true)}
      onClickCapture={event => {
        if (suppressClick.current) { suppressClick.current = false; event.preventDefault(); event.stopPropagation() }
      }}>{children}</div>
  </div>
}
