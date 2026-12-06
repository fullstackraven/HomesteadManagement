import { LivestockIdentity } from './LivestockWorkspaceUI'
import { LocationInput } from './Locations'
import { DisclosureSummary } from './DisclosureSummary'
import { useState } from 'react'
import { ArrowLeft, Layers, Minus, Plus } from 'lucide-react'
import { useInventory } from './context'
import { MemberNames } from './MemberNames'
import { numberedNames, suggestedMemberName } from './inventoryGroups'
import { livestockDefaults, livestockParent } from './livestock'
import { itemTypes, localDate, newItem, originKinds, type GroupOrigin, type Item, type ItemType } from './model'
import { db } from './storage'
import { allowDiscard, useFormDraft } from './unsaved'
import { Field } from './ui'

const newLivestockCategory = ':livestock:'

export function NewGroup({ categoryId, subcategoryId, speciesName, domain, close }: { categoryId: string; subcategoryId?: string; speciesName?: string; domain: 'equipment' | 'livestock'; close: () => void }) {
  const { data, run, openItem } = useInventory()
  const [id] = useState(() => crypto.randomUUID())
  const [category, setCategory] = useState(categoryId || (domain === 'livestock' ? newLivestockCategory : ''))
  const [subcategory, setSubcategory] = useState(subcategoryId ?? '')
  const animal = domain === 'livestock'
  const [type, setType] = useState<Exclude<ItemType, 'Livestock'>>('Equipment & assets')
  const [name, setName] = useState('')
  const [base, setBase] = useState<string>()
  const [species, setSpecies] = useState(speciesName ?? data.subcategories.find(row => row.id === subcategoryId)?.name ?? '')
  const [overrides, setOverrides] = useState<Record<number, string>>({})
  const [count, setCount] = useState('1')
  const [tracking, setTracking] = useState<boolean>()
  const individual = tracking ?? animal
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(undefined, busy)
  const names = individual ? numberedNames(base ?? suggestedMemberName(animal ? species : undefined), Number(count), 1, 2) : []
  function back() { if (allowDiscard()) close() }
  return <>
    {animal ? <LivestockIdentity name="New Group" back={back} backLabel="Livestock" icon={Layers} /> :
      <><button className="text-button" onClick={back}><ArrowLeft size={18} /> Inventory</button><h1>New Group</h1></>}
    <form className={animal ? "group-create livestock-editor" : "group-create"} ref={draft.form} onSubmit={async event => {
      event.preventDefault()
      if (busy || (individual && !names.length)) return
      const fields = new FormData(event.currentTarget)
      const text = (key: string) => String(fields.get(key) ?? '').trim()
      const group = { ...newItem(category, id), name: name.trim(), subcategoryId: subcategory || undefined,
        quantity: individual ? null : Number(count), status: (individual || Number(count) > 0 ? 'Owned' : 'Needed') as 'Owned' | 'Needed',
        location: text('location'), notes: text('notes'), type: animal ? 'Livestock' as const : type,
        ...(animal ? { livestock: { ...livestockDefaults, tracking: 'Group' as const,
          species: text('species'), breed: text('breed'), birth: text('birth'), acquired: text('acquired') } } :
          text('acquired') ? { acquiredOn: text('acquired') } : {}),
      }
      setBusy(true)
      try {
        let saved: Item | undefined
        const success = await run(async () => {
          saved = await db.createInventoryGroup({
            group, members: names.map((name, index) => ({ name: overrides[index] ?? name, id: crypto.randomUUID() })),
            birth: text('birth'), acquired: text('acquired'),
            origin: text('origin') ? { groupId: id, kind: text('origin') as GroupOrigin['kind'] } : undefined,
          }, individual, category === newLivestockCategory)
        }, 'Group created.')
        if (success && saved) {
          draft.commit()
          close()
          openItem(saved)
        }
      } finally { setBusy(false) }
    }}>
      <section className="panel group-basics">
        <Field label="Group name"><input value={name} onChange={event => setName(event.target.value)} required /></Field>
        <Field label="Category"><select value={category} required onChange={event => {
          setCategory(event.target.value); setSubcategory(''); setSpecies('')
        }}><option value="">Choose a category</option>{animal && !data.categories.some(livestockParent) && <option value={newLivestockCategory}>Livestock</option>}{data.categories.filter(row => !row.archived && (animal ? livestockParent(row) || data.items.some(item => item.categoryId === row.id && item.type === 'Livestock') : !livestockParent(row) || data.items.some(item => item.categoryId === row.id && item.type !== 'Livestock'))).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></Field>
        {data.subcategories.some(row => row.parentId === category) && <Field label="Subcategory"><select value={subcategory} onChange={event => { setSubcategory(event.target.value); setSpecies(data.subcategories.find(row => row.id === event.target.value)?.name ?? '') }}><option value="">None</option>{data.subcategories.filter(row => row.parentId === category).map(row => <option value={row.id} key={row.id}>{row.name}</option>)}</select></Field>}
        {!animal && <Field label="Inventory type"><select value={type} onChange={event => setType(event.target.value as typeof type)}>
          {itemTypes.filter(value => value !== 'Livestock').map(value => <option key={value}>{value}</option>)}
        </select></Field>}
        {animal && <><Field label="Species"><input name="species" value={species} onChange={event => setSpecies(event.target.value)} /></Field>
          <Field label="Breed"><input name="breed" /></Field></>}
      </section>
      <h2 className="section-label">Members</h2>
      <section className="panel">
        <div className="quantity-stepper"><label htmlFor="group-quantity">Quantity</label>
          <button type="button" className="secondary" aria-label="Decrease quantity" disabled={Number(count) <= (individual ? 1 : 0)} onClick={() => setCount(String(Number(count) - 1))}><Minus size={16} /></button>
          <input id="group-quantity" type="number" inputMode="numeric" required min={individual ? 1 : 0} max={individual ? 100 : 1e9} step={1} value={count} onChange={event => setCount(event.target.value)} />
          <button type="button" className="secondary" aria-label="Increase quantity" disabled={Number(count) >= (individual ? 100 : 1e9)} onClick={() => setCount(String(Number(count) + 1))}><Plus size={16} /></button>
        </div>
        <fieldset className="tracking-choice"><legend>Track members</legend>
          <label><input type="radio" name="tracking" checked={individual} onChange={() => setTracking(true)} /> Individually</label>
          <label><input type="radio" name="tracking" checked={!individual} onChange={() => setTracking(false)} /> By quantity</label>
        </fieldset>
        {individual && <MemberNames base={base ?? suggestedMemberName(animal ? species : undefined)} change={setBase} names={names} overrides={overrides} customize={setOverrides} />}
      </section>
      <details className="panel"><DisclosureSummary>Additional details</DisclosureSummary>
          {animal && <Field label="Birth date"><input name="birth" type="date" max={localDate()} /></Field>}
          <Field label="Acquisition date"><input name="acquired" type="date" max={localDate()} /></Field>
          <LocationInput label="Location" name="location" />
          <Field label="Notes"><textarea name="notes" /></Field>
          {individual && <Field label="Member origin"><select name="origin"><option value="">No origin assignment</option>
            {originKinds.filter(kind => animal || kind === 'Acquisition batch').map(kind => <option key={kind}>{kind}</option>)}
          </select></Field>}
      </details>
      <button className="primary" disabled={busy || !name.trim() || !category || (individual && !names.length)}>Create Group</button>
    </form>
  </>
}
