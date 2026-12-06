import { allowDiscard, useFormDraft } from './unsaved'
import { useState, type ReactNode } from 'react'
import { ChevronDown, Folder, Plus } from 'lucide-react'
import { ContextMenu } from './ContextMenu'
import { useInventory } from './context'
import { livestockDefaults, livestockTotals } from './livestock'
import { coverage, newItem, type Category, type Item, type Subcategory } from './model'
import { db } from './storage'
import { Empty, Field } from './ui'

export function SubcategorySelect({ groups, value, change, create = false }: {
  groups: Subcategory[]; value: string; change: (value: string) => void; create?: boolean
}) {
  return <Field label="Subcategory"><select value={value} onChange={event => change(event.target.value)}>
    <option value="">No subcategory</option>
    {groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
    {create && <option value=":new:">Create new subcategory</option>}
  </select></Field>
}

export function MoveInventoryForm({ item, groups, close }: { item: Item; groups: Subcategory[]; close: () => void }) {
  const { run } = useInventory()
  const [baseline] = useState(item)
  const [destination, setDestination] = useState(item.subcategoryId ?? '')
  const draft = useFormDraft()
  return <form ref={draft.form} className="inset" onSubmit={async event => {
    event.preventDefault()
    if (await run(() => db.assignSubcategory(item.id, destination || null, baseline), 'Item moved.')) { draft.commit(); close() }
  }}>
    <SubcategorySelect groups={groups} value={destination} change={setDestination} />
    <div className="actions"><button className="primary">Move</button>
      <button type="button" className="secondary" onClick={() => { if (allowDiscard()) close() }}>Cancel</button></div>
  </form>
}

export function InventorySubcategories({ newGroup, category, livestock, groups, all, matches, query, filtering, renderRows, expanded, toggle, expandNew, balances }: {
  newGroup: (subcategoryId: string) => void; category: Category; livestock: boolean; groups: Subcategory[]; all: Item[]; matches: Item[]; query: string; filtering: boolean
  renderRows: (items: Item[]) => ReactNode
  expanded: (key: string) => boolean; toggle: (key: string) => void; expandNew: (key: string) => void; balances: Map<string, number>
}) {
  const { data, preferences, run, openItem } = useInventory()
  const [menu, setMenu] = useState('')
  const [action, setAction] = useState<{ id: string; kind: 'create' | 'rename' | 'delete' | 'order'; expectedName?: string }>()
  const [destination, setDestination] = useState('')
  const [busy, setBusy] = useState(false)
  const addItem = (group?: Subcategory) => openItem({
    ...newItem(category.id), ...(livestock && { type: 'Livestock' as const, quantity: 0, livestock: { ...livestockDefaults } }),
    subcategoryId: group?.id,
  })
  const draft = useFormDraft(undefined, busy)
  const unassigned = matches.filter(item => !item.subcategoryId)
  function nameForm(group?: Subcategory) {
    return <form ref={draft.form} className="inset" onSubmit={async event => {
      event.preventDefault()
      if (busy) return
      const name = String(new FormData(event.currentTarget).get('name') ?? '')
      setBusy(true)
      let saved: Subcategory | undefined
      if (await run(async () => { saved = await db.saveSubcategory(category.id, name, group?.id, action?.expectedName) },
        group ? 'Subcategory renamed.' : 'Subcategory created.') && saved) {
        draft.commit()
        if (!group) expandNew(saved.id)
        setAction(undefined)
      }
      setBusy(false)
    }}>
      <Field label="Subcategory name"><input name="name" defaultValue={group?.name ?? ''} required /></Field>
      <div className="actions"><button className="primary" disabled={busy}>{group ? 'Save name' : 'Create subcategory'}</button>
        <button type="button" className="secondary" onClick={() => { if (allowDiscard()) setAction(undefined) }}>Cancel</button></div>
    </form>
  }
  function groupHeading(key: string, title: string, items: Item[], controls?: ReactNode) {
    let count: string
    if (livestock) {
      const { animals } = livestockTotals(items)
      count = `${animals} active ${animals === 1 ? 'animal' : 'animals'}`
    } else {
      const { owned, total } = coverage(items, balances)
      count = `${owned} of ${total} owned`
    }
    return <div className="line livestock-group-heading">
      <button className="text-button" onClick={() => toggle(key)} aria-expanded={expanded(key)}>
        <Folder size={18} aria-hidden="true" /><span><strong>{title}</strong>
          <small className="muted">{count}</small></span>
        <ChevronDown size={17} aria-hidden="true" />
      </button>
      {controls}
    </div>
  }
  return <>
    {groups.map((group, index) => {
      const assigned = all.filter(item => item.subcategoryId === group.id)
      const rows = matches.filter(item => item.subcategoryId === group.id)
      if (filtering && !rows.length && !(query && group.name.toLowerCase().includes(query))) return null
      return <section className="livestock-group" key={group.id}>
        {groupHeading(group.id, group.name, assigned, !category.archived && <ContextMenu
          label={'Subcategory actions for ' + group.name} open={menu === group.id} change={open => setMenu(open ? group.id : '')}>
          <button role="menuitem" onClick={() => { setMenu(''); newGroup(group.id) }}>New Group</button>
          <button role="menuitem" onClick={() => addItem(group)}>{livestock ? 'Add livestock' : 'Add item'}</button>
          <button role="menuitem" onClick={() => setAction({ id: group.id, kind: 'rename', expectedName: group.name })}>Rename subcategory</button>
          <button role="menuitem" onClick={() => setAction({ id: group.id, kind: 'order' })}>Reorder subcategories</button>
          <button role="menuitem" onClick={() => { setDestination(''); setAction({ id: group.id, kind: 'delete' }) }}>Delete subcategory</button>
        </ContextMenu>)}
        {action?.id === group.id && action.kind === 'rename' && nameForm(group)}
        {action?.id === group.id && action.kind === 'order' && <div className="actions">
          <button className="secondary" disabled={index === 0} onClick={() => void run(() => db.moveSubcategory(group.id, -1))}>Move up</button>
          <button className="secondary" disabled={index === groups.length - 1} onClick={() => void run(() => db.moveSubcategory(group.id, 1))}>Move down</button>
          <button className="secondary" onClick={() => setAction(undefined)}>Done</button>
        </div>}
        {action?.id === group.id && action.kind === 'delete' && <form className="inset" onSubmit={async event => {
          event.preventDefault()
          if (await run(() => db.removeSubcategory(group.id, destination || null, !!assigned.length, livestock ? 'livestock' : 'equipment'), 'Subcategory deleted.')) setAction(undefined)
        }}>
          {assigned.length > 0 ? <Field label={livestock ? 'Move livestock to' : 'Move items to'}><select value={destination} onChange={event => setDestination(event.target.value)}>
            <option value="">Move to parent list</option>
            {groups.filter(value => value.id !== group.id).map(value => <option key={value.id} value={value.id}>{value.name}</option>)}
          </select></Field> : <p>Delete {group.name}?</p>}
          <div className="actions"><button className="danger">Confirm deletion</button>
            <button type="button" className="secondary" onClick={() => setAction(undefined)}>Cancel</button></div>
        </form>}
        {expanded(group.id) && (rows.length ? renderRows(rows) : <Empty>{assigned.length ? 'No items match the current view.' : 'No items assigned.'}</Empty>)}
      </section>
    })}
    {renderRows(unassigned)}
    {action?.kind === 'create' && nameForm()}
    {!category.archived && <div className="actions">
      <button className="text-button" onClick={() => setAction({ id: '', kind: 'create' })}><Plus size={16} aria-hidden="true" /> Add subcategory</button>
      {livestock && <button className="text-button" onClick={() => addItem()}><Plus size={16} aria-hidden="true" /> Add livestock</button>}
    </div>}
    {livestock && <label className="switch livestock-inactive"><input type="checkbox" checked={data.prefs.showInactiveLivestock}
      onChange={event => void preferences({ showInactiveLivestock: event.target.checked })} /> Show inactive livestock</label>}
  </>
}
