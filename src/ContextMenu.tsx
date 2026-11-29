import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Ellipsis } from 'lucide-react'

const gap = 6
export function ContextMenu({ label, open, change, children }: {
  label: string; open: boolean; change: (open: boolean) => void; children: ReactNode
}) {
  const id = useId()
  const anchor = useRef<HTMLButtonElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const update = useRef(change)
  update.current = change
  useLayoutEffect(() => {
    if (!open || !popup.current || !anchor.current) return
    const menu = popup.current
    const button = anchor.current
    const viewport = window.visualViewport
    const inset = getComputedStyle(menu)
    const safe = (edge: string) => Number.parseFloat(inset.getPropertyValue('--menu-safe-' + edge)) || 0
    function place() {
      const { left, right, top, bottom } = button.getBoundingClientRect()
      const visualLeft = viewport?.offsetLeft ?? 0
      const visualTop = viewport?.offsetTop ?? 0
      const minX = Math.max(visualLeft, safe('left')) + gap
      const maxX = Math.min(visualLeft + (viewport?.width ?? window.innerWidth), window.innerWidth - safe('right')) - gap
      const minY = Math.max(visualTop, safe('top')) + gap
      const dock = document.querySelector('.bottom-nav')?.getBoundingClientRect().top ?? Infinity
      const maxY = Math.min(visualTop + (viewport?.height ?? window.innerHeight), window.innerHeight - safe('bottom'), dock) - gap
      if (bottom < minY || top > maxY || right < minX || left > maxX) { update.current(false); return }
      menu.style.width = Math.min(240, maxX - minX) + 'px'
      const height = menu.scrollHeight + 2
      const below = Math.max(0, maxY - bottom - gap)
      const above = Math.max(0, top - minY - gap)
      const opensDown = height <= below || (height > above && below >= above)
      const available = opensDown ? below : above
      const size = Math.min(height, available)
      menu.style.maxHeight = size + 'px'
      menu.style.left = Math.max(minX, Math.min(right - menu.offsetWidth, maxX - menu.offsetWidth)) + 'px'
      menu.style.top = (opensDown ? bottom + gap : top - gap - size) + 'px'
    }
    function outside(event: Event) {
      if (event.target instanceof Node && !button.contains(event.target) && !menu.contains(event.target)) update.current(false)
    }
    place()
    menu.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true })
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, { passive: true })
    viewport?.addEventListener('resize', place)
    viewport?.addEventListener('scroll', place)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place)
      viewport?.removeEventListener('resize', place)
      viewport?.removeEventListener('scroll', place)
    }
  }, [open])
  function dismiss() {
    change(false)
    anchor.current?.focus({ preventScroll: true })
  }
  return <>
    <button ref={anchor} className="icon" aria-label={label} aria-expanded={open} aria-haspopup="menu"
      aria-controls={open ? id : undefined} onClick={() => change(!open)}><Ellipsis /></button>
    {open && createPortal(<div id={id} ref={popup} className="action-menu contextual-menu" role="menu" aria-label={label}
      onClick={event => {
        if (event.target instanceof Element && event.target.closest('button:not(:disabled)')) dismiss()
      }}
      onKeyDown={event => {
        if (event.key === 'Escape' || event.key === 'Tab') {
          if (event.key === 'Escape') event.preventDefault()
          dismiss()
          return
        }
        const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
        const index = items.indexOf(document.activeElement as HTMLButtonElement)
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 :
          event.key === 'ArrowDown' ? (index + 1) % items.length :
          event.key === 'ArrowUp' ? (index - 1 + items.length) % items.length : -1
        if (next >= 0) { event.preventDefault(); items[next]?.focus() }
      }}>{children}</div>, document.body)}
  </>
}
