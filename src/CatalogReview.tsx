import { DisclosureSummary } from './DisclosureSummary'
import { useState } from 'react'
import { useInventory } from './context'
import { catalogCandidates, duplicateSuggestions, equivalentName } from './organization'
import { initialData, type Data } from './model'
import { db } from './storage'
import { allowDiscard, useFormDraft } from './unsaved'
import { Field } from './ui'

export function CatalogRestore({ close }: { close: () => void }) {
  const { data, run } = useInventory()
  const [snapshot] = useState<Data>(data)
  const rows = catalogCandidates(snapshot)
  const [scope, setScope] = useState('missing')
  const [selected, select] = useState<string[]>([])
  const [containers, selectContainers] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(JSON.stringify([selected, containers]), busy, selected.length + containers.length > 0)
  const visible = rows.filter(row => scope === 'deleted' ? row.deleted : !row.deleted)
  const defaults = initialData()
  return <><button className="text-button" onClick={() => { if (allowDiscard()) close() }}>Back to Settings</button><h1>Restore default catalog</h1>
    <p>Review missing defaults, including Hunting, Fishing &amp; Shooting Sports. Existing records, archived entries and personal fields are kept. Deleted defaults require deliberate selection. Archived parent categories are not restored or unarchived here.</p>
    <form className="panel" ref={draft.form} onSubmit={async event => {
      event.preventDefault(); if (busy || (!selected.length && !containers.length) || !confirm('Restore the ' + selected.length + ' selected defaults and ' + containers.length + ' selected containers, including required missing parents?')) return
      setBusy(true)
      try { if (await run(() => db.restoreCatalog(selected, snapshot, containers), 'Selected defaults restored.')) { draft.commit(); close() } }
      finally { setBusy(false) }
    }}><Field label="Restoration scope"><select value={scope} onChange={event => setScope(event.target.value)}>
      <option value="missing">Missing defaults (excluding intentional deletions)</option><option value="deleted">Review intentionally deleted defaults</option>
    </select></Field>
      <p>{selected.length} selected. Missing parent categories and required default subcategories will be created with their stable IDs; existing renamed containers stay unchanged.</p>
      <button type="button" className="secondary" onClick={() => select([...new Set([...selected, ...visible.filter(row => !row.blocked && !row.equivalents.length).map(row => row.item.id)])])}>Select visible defaults without equivalent records</button>
      <ul className="plain-list">{visible.map(row => <li key={row.item.id}>
        <label className="switch"><input type="checkbox" disabled={row.blocked} checked={selected.includes(row.item.id)} onChange={event => select(event.target.checked ? [...selected, row.item.id] : selected.filter(id => id !== row.item.id))} />{row.item.name}</label>
        <small>{snapshot.categories.find(category => category.id === row.item.categoryId)?.name ?? defaults.categories.find(category => category.id === row.item.categoryId)?.name}{row.deleted ? ' · Intentionally deleted' : ''}{row.blocked ? ' · Parent archived' : ''}</small>
        {!!row.equivalents.length && <p className="muted">Possible equivalent already exists: {row.equivalents.map(item => item.name + (item.archived ? ' (archived)' : item.status === 'Not Applicable' ? ' (Not Applicable)' : '')).join(', ')}. Select only if a separate catalog requirement is intended.</p>}
      </li>)}</ul>
      {!visible.length && <p>No defaults in this scope.</p>}
      <details><DisclosureSummary>Restore missing default categories and subcategories separately</DisclosureSummary><p>This does not restore items or reset personal fields. Existing renamed or archived containers stay unchanged.</p><ul className="plain-list">
        {[...defaults.categories.filter(row => !snapshot.categories.some(current => current.id === row.id || current.name.trim().toLowerCase() === row.name.trim().toLowerCase())), ...defaults.subcategories.filter(row =>
          !snapshot.subcategories.some(current => current.id === row.id || (current.parentId === row.parentId && current.name.trim().toLowerCase() === row.name.trim().toLowerCase())) &&
          !snapshot.categories.find(current => current.id === row.parentId)?.archived)].map(row => <li key={row.id}><label className="switch"><input type="checkbox" checked={containers.includes(row.id)} onChange={event => selectContainers(event.target.checked ? [...containers, row.id] : containers.filter(id => id !== row.id))} />{row.name}</label></li>)}
      </ul></details>
      <div className="actions"><button className="primary" disabled={busy || (!selected.length && !containers.length)}>Restore selected defaults</button><button type="button" className="secondary" onClick={() => { if (allowDiscard()) close() }}>Cancel</button></div>
    </form></>
}

export function DuplicateReview({ close }: { close: () => void }) {
  const { data, openItem } = useInventory()
  const suggestions = duplicateSuggestions(data.items)
  const defaults = initialData()
  const missing = catalogCandidates(data).filter(row => row.equivalents.length)
  return <><button className="text-button" onClick={close}>Back</button><h1>Review possible duplicates</h1>
    <p>Suggestions compare normalized names and a small known synonym list. Names do not establish physical identity. No records are merged, moved or deleted automatically. Distinct individuals and livestock are excluded. Use a group to organize separate physical units.</p>
    <p>{suggestions.length} possible overlaps · {missing.length} missing defaults with an existing possible equivalent</p>
    {suggestions.map(group => <section className="subsection" key={group[0].id}><h2>{group[0].name}</h2><ul className="plain-list">{group.map(item => <li key={item.id}>
      <button className="text-button" onClick={() => openItem(item)}>{item.name}</button> · {data.categories.find(category => category.id === item.categoryId)?.name} · {item.archived ? 'Archived' : item.status}{item.catalog ? ' · Default requirement' : ' · Custom entry'}
      {!!item.serial && <small> · Serial {item.serial}</small>}
    </li>)}</ul></section>)}
    <details><DisclosureSummary>Missing default equivalents ({missing.length})</DisclosureSummary><ul>{missing.map(row => <li key={row.item.id}>{row.item.name}: {row.equivalents.map(item => item.name + (item.archived ? ' (archived)' : '')).join(', ')}{row.deleted ? ' · deletion marker retained' : ''}</li>)}</ul></details>
    <details><DisclosureSummary>Default catalog name overlaps</DisclosureSummary><ul>{duplicateSuggestions(defaults.items).map(group => <li key={group[0].id}>{equivalentName(group[0].name)} · {group.map(item => item.id).join(', ')}</li>)}</ul></details>
  </>
}
