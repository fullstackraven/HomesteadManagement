import { useId, useState } from 'react'
import { useInventory } from './context'
import type { InventoryLocation, Item } from './model'
import { db } from './storage'
import { Field } from './ui'
import { allowDiscard, useFormDraft } from './unsaved'

export function LocationInput({ value, change, name, label = 'Storage location' }: { value?: string; change?: (value: string) => void; name?: string; label?: string }) {
  const { data } = useInventory()
  const id = useId()
  return <Field label={label}><input name={name} list={id} value={value} onChange={change ? event => change(event.target.value) : undefined} />
    <datalist id={id}>{data.locations?.map(row => <option key={row.id} value={row.name} />)}</datalist></Field>
}

export function Locations({ close }: { close: () => void }) {
  const { data, run } = useInventory()
  const [editing, edit] = useState<{ id: string; name: string; expected?: InventoryLocation; affected: Item[] }>()
  const [removing, remove] = useState<{ location: InventoryLocation; affected: Item[] }>()
  const [destination, setDestination] = useState('')
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(undefined, busy)
  const cancel = () => { if (allowDiscard()) { edit(undefined); remove(undefined) } }
  return <><button className="text-button" onClick={() => { if (allowDiscard()) close() }}>Back to Settings</button><h1>Locations</h1>
    <p>Optional physical locations, independent of categories. Existing free-text locations stay unchanged.</p>
    {!editing && !removing && <><button className="secondary" onClick={() => edit({ id: crypto.randomUUID(), name: '', affected: [] })}>Add location</button>
      <ul className="plain-list">{data.locations?.map(location => <li key={location.id}><strong>{location.name}</strong>
        <small> · {data.items.filter(item => item.locationId === location.id).length} assigned records</small>
        <div className="actions"><button className="text-button" onClick={() => edit({ ...location, expected: location, affected: data.items.filter(item => item.locationId === location.id) })}>Rename {location.name}</button>
          <button className="text-button" onClick={() => { setDestination(''); remove({ location, affected: data.items.filter(item => item.locationId === location.id) }) }}>Remove {location.name}</button></div>
      </li>)}</ul></>}
    {editing && <form className="panel" ref={draft.form} onSubmit={async event => {
      event.preventDefault(); if (busy) return
      const name = String(new FormData(event.currentTarget).get('name'))
      setBusy(true)
      try { if (await run(() => db.saveLocation(editing.id, name, editing.expected, editing.affected), 'Location saved.')) { draft.commit(); edit(undefined) } }
      finally { setBusy(false) }
    }}><Field label="Location name"><input name="name" required maxLength={120} defaultValue={editing.name} /></Field>
      <div className="actions"><button className="primary" disabled={busy}>Save location</button><button type="button" className="secondary" onClick={cancel}>Cancel</button></div></form>}
    {removing && <form className="panel" ref={draft.form} onSubmit={async event => {
      event.preventDefault(); if (busy || !confirm('Remove this location and reassign or clear its listed records? Inventory and histories are retained.')) return
      setBusy(true)
      try { if (await run(() => db.removeLocation(removing.location, removing.affected, destination || null), 'Location removed.')) { draft.commit(); remove(undefined) } }
      finally { setBusy(false) }
    }}><h2>Remove {removing.location.name}</h2><p>{removing.affected.length} records will be reassigned. Nothing is deleted.</p>
      <Field label="Reassign location"><select value={destination} onChange={event => setDestination(event.target.value)}>
        <option value="">Clear location assignment</option>{data.locations?.filter(row => row.id !== removing.location.id).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select></Field><ul>{removing.affected.map(item => <li key={item.id}>{item.name}</li>)}</ul>
      <div className="actions"><button className="danger" disabled={busy}>Confirm remove location</button><button type="button" className="secondary" onClick={cancel}>Cancel</button></div></form>}
  </>
}
