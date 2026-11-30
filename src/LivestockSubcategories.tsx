import { useState, type ReactNode } from 'react'
import { ChevronDown, Folder, Plus } from 'lucide-react'
import { ContextMenu } from './ContextMenu'
import { useInventory } from './context'
import { livestockDefaults, livestockTotals } from './livestock'
import { newItem, type Category, type Item, type Subcategory } from './model'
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

export function MoveLivestockForm({ item, groups, close }: { item: Item; groups: Subcategory[]; close: () => void }) {
  const { run } = useInventory()
  const [destination, setDestination] = useState(item.subcategoryId ?? '')
  return <form className="inset" onSubmit={async event => {
    event.preventDefault()
    if (await run(() => db.assignSubcategory(item.id, destination || null), 'Livestock moved.')) close()
  }}>
    <SubcategorySelect groups={groups} value={destination} change={setDestination} />
    <div className="actions"><button className="primary">Move</button>
      <button type="button" className="secondary" onClick={close}>Cancel</button></div>
  </form>
}

export function LivestockSubcategories({ category, groups, all, matches, query, filtering, renderRows, expanded, toggle, expandNew }: {
  category: Category; groups: Subcategory[]; all: Item[]; matches: Item[]; query: string; filtering: boolean
  renderRows: (items: Item[]) => ReactNode
  expanded: (key: string) => boolean; toggle: (key: string) => void; expandNew: (key: string) => void
}) {
  const { data, preferences, run, openItem } = useInventory()
  const [menu, setMenu] = useState('')
  const [action, setAction] = useState<{ id: string; kind: 'create' | 'rename' | 'delete' | 'order' }>()
  const [destination, setDestination] = useState('')
  const [busy, setBusy] = useState(false)
  const addAnimal = (group?: Subcategory) => openItem({
    ...newItem(category.id), type: 'Livestock', quantity: 0, livestock: { ...livestockDefaults }, subcategoryId: group?.id,
  })
  const unassigned = matches.filter(item => item.type === 'Livestock' && !item.subcategoryId)
  const tag = category.id + ':uncategorized'
  function nameForm(group?: Subcategory) {
    return <form className="inset" onSubmit={async event => {
      event.preventDefault()
      if (busy) return
      const name = String(new FormData(event.currentTarget).get('name') ?? '')
      setBusy(true)
      let saved: Subcategory | undefined
      if (await run(async () => { saved = await db.saveSubcategory(category.id, name, group?.id) },
        group ? 'Subcategory renamed.' : 'Subcategory created.') && saved) {
        if (!group) expandNew(saved.id)
        setAction(undefined)
      }
      setBusy(false)
    }}>
      <Field label="Subcategory name"><input name="name" defaultValue={group?.name ?? ''} required /></Field>
      <div className="actions"><button className="primary" disabled={busy}>{group ? 'Save name' : 'Create subcategory'}</button>
        <button type="button" className="secondary" onClick={() => setAction(undefined)}>Cancel</button></div>
    </form>
  }
  function groupHeading(key: string, title: string, items: Item[], controls?: ReactNode) {
    const { animals } = livestockTotals(items)
    return <div className="line livestock-group-heading">
      <button className="text-button" onClick={() => toggle(key)} aria-expanded={expanded(key)}>
        <Folder size={18} aria-hidden="true" /><span><strong>{title}</strong>
          <small className="muted">{animals} active {animals === 1 ? 'animal' : 'animals'}</small></span>
        <ChevronDown size={17} aria-hidden="true" />
      </button>
      {controls}
    </div>
  }
  return <>
    {groups.length === 0
      ? renderRows(matches)
      : <>
        {renderRows(matches.filter(item => item.type !== 'Livestock'))}
        {groups.map((group, index) => {
          const assigned = all.filter(item => item.subcategoryId === group.id)
          const rows = matches.filter(item => item.subcategoryId === group.id)
          if (filtering && !rows.length && !(query && group.name.toLowerCase().includes(query))) return null
          return <section className="livestock-group" key={group.id}>
            {groupHeading(group.id, group.name, assigned, !category.archived && <ContextMenu
              label={'Subcategory actions for ' + group.name} open={menu === group.id} change={open => setMenu(open ? group.id : '')}>
              <button role="menuitem" onClick={() => addAnimal(group)}>Add livestock</button>
              <button role="menuitem" onClick={() => setAction({ id: group.id, kind: 'rename' })}>Rename subcategory</button>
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
              if (await run(() => db.removeSubcategory(group.id, destination || null, !!assigned.length), 'Subcategory deleted.')) setAction(undefined)
            }}>
              {assigned.length > 0 ? <Field label="Move livestock to"><select value={destination} onChange={event => setDestination(event.target.value)}>
                <option value="">Uncategorized</option>
                {groups.filter(value => value.id !== group.id).map(value => <option key={value.id} value={value.id}>{value.name}</option>)}
              </select></Field> : <p>Delete {group.name}?</p>}
              <div className="actions"><button className="danger">Confirm deletion</button>
                <button type="button" className="secondary" onClick={() => setAction(undefined)}>Cancel</button></div>
            </form>}
            {expanded(group.id) && (rows.length ? renderRows(rows) : <Empty>{assigned.length ? 'No livestock match the current view.' : 'No livestock assigned.'}</Empty>)}
          </section>
        })}
        {unassigned.length > 0 && <section className="livestock-group">
          {groupHeading(tag, 'Uncategorized', all.filter(item => item.type === 'Livestock' && !item.subcategoryId))}
          {expanded(tag) && renderRows(unassigned)}
        </section>}
      </>}
    {action?.kind === 'create' && nameForm()}
    {!category.archived && <div className="actions">
      <button className="text-button" onClick={() => setAction({ id: '', kind: 'create' })}><Plus size={16} aria-hidden="true" /> Add subcategory</button>
      <button className="text-button" onClick={() => addAnimal()}><Plus size={16} aria-hidden="true" /> Add livestock</button>
    </div>}
    <label className="switch livestock-inactive"><input type="checkbox" checked={data.prefs.showInactiveLivestock}
      onChange={event => void preferences({ showInactiveLivestock: event.target.checked })} /> Show inactive livestock</label>
  </>
}
