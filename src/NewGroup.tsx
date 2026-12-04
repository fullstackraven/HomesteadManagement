import { LocationInput } from './Locations'
import { DisclosureSummary } from './DisclosureSummary'
import { useState } from 'react'
import { ArrowLeft, Layers } from 'lucide-react'
import { useInventory } from './context'
import { numberedNames } from './inventoryGroups'
import { livestockDefaults, livestockParent } from './livestock'
import { localDate, newItem } from './model'
import { db } from './storage'
import { allowDiscard, useFormDraft } from './unsaved'
import { Field } from './ui'

export function NewGroup({ categoryId, subcategoryId, close }: { categoryId: string; subcategoryId?: string; close: () => void }) {
  const { data, run, openGroup } = useInventory()
  const [id] = useState(() => crypto.randomUUID())
  const [category, setCategory] = useState(categoryId)
  const [subcategory, setSubcategory] = useState(subcategoryId ?? '')
  const [animal, setAnimal] = useState(data.categories.some(row => row.id === categoryId && livestockParent(row)))
  const [name, setName] = useState('')
  const [base, setBase] = useState('')
  const [count, setCount] = useState('1')
  const [start, setStart] = useState('1')
  const [digits, setDigits] = useState('2')
  const [individual, setIndividual] = useState(true)
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(undefined, busy)
  const names = individual ? numberedNames(base || name, Number(count), Number(start), Number(digits)) : []
  function back() { if (allowDiscard()) close() }
  return <>
    <button className="text-button" onClick={back}><ArrowLeft size={18} /> Inventory</button>
    <h1>New Group</h1>
    <form className="group-create" ref={draft.form} onSubmit={async event => {
      event.preventDefault()
      if (busy || (individual && !names.length)) return
      const fields = new FormData(event.currentTarget)
      const text = (key: string) => String(fields.get(key) ?? '').trim()
      const group = { ...newItem(category, id), name: name.trim(), subcategoryId: subcategory || undefined,
        quantity: individual ? null : Number(count), status: (individual || Number(count) > 0 ? 'Owned' : 'Needed') as 'Owned' | 'Needed',
        location: text('location'),
        ...(animal ? { type: 'Livestock' as const, livestock: { ...livestockDefaults, tracking: 'Group' as const, species: text('species'), breed: text('breed') } } : {}),
      }
      setBusy(true)
      try {
        if (await run(() => db.createInventoryGroup({ group, members: names.map(name => ({ name, id: crypto.randomUUID() })), birth: text('birth'), acquired: text('acquired') }, individual), 'Group created.')) {
          draft.commit()
          const saved = (await db.read()).items.find(row => row.id === id)
          close()
          if (saved) openGroup(saved)
        }
      } finally { setBusy(false) }
    }}>
      <section className="panel">
        <Field label="Group name"><input value={name} onChange={event => setName(event.target.value)} required /></Field>
        <Field label="Category"><select value={category} required onChange={event => {
          setCategory(event.target.value); setSubcategory('')
          setAnimal(data.categories.some(row => row.id === event.target.value && livestockParent(row)))
        }}><option value="">Choose a category</option>{data.categories.filter(row => !row.archived).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></Field>
        {data.subcategories.some(row => row.parentId === category) && <Field label="Subcategory"><select value={subcategory} onChange={event => setSubcategory(event.target.value)}><option value="">None</option>{data.subcategories.filter(row => row.parentId === category).map(row => <option value={row.id} key={row.id}>{row.name}</option>)}</select></Field>}
        <Field label="Group type"><select value={animal ? 'Livestock' : 'Equipment'} onChange={event => setAnimal(event.target.value === 'Livestock')}><option>Equipment</option><option>Livestock</option></select></Field>
      </section>
      <h2 className="section-label">Tracking</h2>
      <fieldset className="panel"><legend className="sr-only">Tracking method</legend>
        <label className="switch"><input type="radio" name="tracking" checked={!individual} onChange={() => setIndividual(false)} /> Quantity</label>
        <label className="switch"><input type="radio" name="tracking" checked={individual} onChange={() => setIndividual(true)} /> Individual</label>
      </fieldset>
      <h2 className="section-label">Members</h2>
      <section className="panel">
        <Field label="Quantity"><input type="number" required min={individual ? 1 : 0} max={individual ? 100 : 1e9} step={1} value={count} onChange={event => setCount(event.target.value)} /></Field>
        {individual && <><Field label="Member name"><input placeholder={name || 'Uses group name by default'} value={base} onChange={event => setBase(event.target.value)} /></Field>
          <details><DisclosureSummary>Numbering</DisclosureSummary>
            <div className="form-grid"><Field label="Start at"><input type="number" min="1" max="9999" value={start} onChange={event => setStart(event.target.value)} /></Field>
              <Field label="Digits"><select value={digits} onChange={event => setDigits(event.target.value)}>{[0, 1, 2, 3, 4].map(value => <option key={value} value={value}>{value === 0 ? 'No padding' : value}</option>)}</select></Field></div>
          </details></>}
        {animal && <Field label="Species"><input name="species" /></Field>}
        <details><DisclosureSummary>Shared details</DisclosureSummary>
          {animal && <><Field label="Breed"><input name="breed" /></Field>{individual && <Field label="Birth date"><input name="birth" type="date" max={localDate()} /></Field>}</>}
          {individual && <Field label="Acquisition date"><input name="acquired" type="date" max={localDate()} /></Field>}
          <LocationInput label="Location" name="location" />
        </details>
      </section>
      {!!names.length && <><h2 className="section-label">Preview</h2><section className="panel">{names.slice(0, 3).map(value => <p className="preview-member" key={value}><Layers size={17} />{value}</p>)}{names.length > 3 && <small>+ {names.length - 3} more members</small>}</section></>}
      <button className="primary" disabled={busy || !name.trim() || !category || (individual && !names.length)}>Create Group</button>
    </form>
  </>
}
