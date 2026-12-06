import { useEffect, useRef, useState } from 'react'
import {
  closestCenter, DndContext, DragOverlay, KeyboardSensor, PointerSensor, useSensor, useSensors, type Modifier,
} from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { GripVertical } from 'lucide-react'
import { useInventory } from './context'
import { type Category, type Item } from './model'
import { db } from './storage'
import { CategoryHead, Empty } from './ui'

const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 })

export function CategoryOrder({ close, visibleIds }: { close: () => void; visibleIds: string[] }) {
  const { data, run } = useInventory()
  const [initial] = useState(() => data.categories.filter(category => !category.archived).map(category => category.id))
  const [visible] = useState(() => initial.filter(id => visibleIds.includes(id)))
  const [order, setOrder] = useState(visible)
  const [dragging, setDragging] = useState<string>()
  const [saving, setSaving] = useState(false)
  const done = useRef<HTMLButtonElement>(null)
  useEffect(() => { done.current?.focus({ preventScroll: true }) }, [])
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 7 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const categories = new Map(data.categories.map(category => [category.id, category]))
  const items = new Map<string, Item[]>()
  for (const item of data.items.filter(item => item.type !== 'Livestock')) {
    const group = items.get(item.categoryId)
    if (group) group.push(item)
    else items.set(item.categoryId, [item])
  }
  const active = dragging ? categories.get(dragging) : undefined
  async function save() {
    if (saving || dragging) return
    if (order.every((id, index) => id === visible[index])) { close(); return }
    setSaving(true)
    try {
      let index = 0
      const fullOrder = initial.map(id => visible.includes(id) ? order[index++] : id)
      if (await run(() => db.saveCategoryOrder(fullOrder, initial), 'List order saved.')) close()
    } finally { setSaving(false) }
  }

  return <>
    <div className="title-line inventory-reorder-title">
      <h1>Homestead Inventory</h1>
      <div className="inventory-header-actions">
        <button type="button" className="secondary" disabled={saving || !!dragging} onClick={close}>Cancel</button>
        <button type="button" className="primary" ref={done} disabled={saving || !!dragging} onClick={() => void save()}>Done</button>
      </div>
    </div>
    <p className="muted reorder-instructions">Drag the handles to reorder lists.</p>
    <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[verticalOnly]}
      accessibility={{
        screenReaderInstructions: {
          draggable: 'Press Space to pick up a list. Use the arrow keys to move it, Space to drop it, or Escape to cancel the drag.',
        },
        announcements: {
          onDragStart: ({ active }) => 'Picked up ' + categories.get(String(active.id))?.name + '.',
          onDragOver: ({ active, over }) => over ? categories.get(String(active.id))?.name + ', position ' + (order.indexOf(String(over.id)) + 1) + ' of ' + order.length + '.' : '',
          onDragEnd: ({ active, over }) => categories.get(String(active.id))?.name + (over ? ' placed at position ' + (order.indexOf(String(over.id)) + 1) + '.' : ' returned to its position.'),
          onDragCancel: ({ active }) => 'Reordering canceled for ' + categories.get(String(active.id))?.name + '.',
        },
      }}
      onDragStart={({ active }) => setDragging(String(active.id))}
      onDragCancel={() => setDragging(undefined)}
      onDragEnd={({ active, over }) => {
        setDragging(undefined)
        if (!over || active.id === over.id) return
        setOrder(current => arrayMove(current, current.indexOf(String(active.id)), current.indexOf(String(over.id))))
      }}>
      <SortableContext items={order} strategy={verticalListSortingStrategy}>
        <ul className="reorder-list" aria-label="Inventory category order">
          {order.map(id => {
            const category = categories.get(id)
            return category && <SortableCategory key={id} category={category} items={items.get(id) ?? []}
              disabled={saving} reducedMotion={reducedMotion} />
          })}
        </ul>
      </SortableContext>
      <DragOverlay dropAnimation={null} transition={reducedMotion ? 'none' : undefined} zIndex={8}>
        {active && <div className="category reorder-lifted" aria-hidden="true">
          <CategoryHead name={active.name} livestockRoot={active.livestockRoot} items={items.get(active.id) ?? []}
            actions={<span className="reorder-grip"><GripVertical size={20} /></span>} />
        </div>}
      </DragOverlay>
    </DndContext>
    {!order.length && <Empty>No active lists to reorder.</Empty>}
  </>
}

function SortableCategory({ category, items, disabled, reducedMotion }: {
  category: Category; items: Item[]; disabled: boolean; reducedMotion: boolean
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: category.id, disabled })
  return <li ref={setNodeRef} data-category-id={category.id} className="category reorder-category" style={{
    transform: transform ? `translate3d(0, ${transform.y}px, 0)` : undefined,
    transition: reducedMotion ? undefined : transition,
    opacity: isDragging ? 0 : undefined,
  }}>
    <CategoryHead name={category.name} livestockRoot={category.livestockRoot} items={items} actions={
      <button type="button" className="icon reorder-grip" {...attributes} {...listeners} ref={setActivatorNodeRef}
        disabled={disabled} aria-label={'Reorder ' + category.name}><GripVertical size={20} /></button>
    } />
  </li>
}
