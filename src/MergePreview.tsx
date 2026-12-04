import { DisclosureSummary } from './DisclosureSummary'
import { useState } from 'react'
import { useInventory } from './context'
import { mergeable, mergeFields, mergeConflicts, mergeEvidence, mergedItem, type MergeChoices, type MergeField } from './organization'
import { inventoryMetrics } from './inventoryMetrics'
import { trackingMode, type Item } from './model'
import { db } from './storage'
import { Field } from './ui'
import { allowDiscard, useFormDraft } from './unsaved'

export function MergePreview({ source: sourceInput, close, done }: { source: Item; close: () => void; done: () => void }) {
  const { data, run } = useInventory()
  const [snapshot] = useState(data)
  const [source] = useState(sourceInput)
  const [targetId, select] = useState('')
  const [quantity, setQuantity] = useState<MergeChoices['quantity'] | ''>('')
  const [fields, setFields] = useState<MergeChoices['fields']>({})
  const [separate, setSeparate] = useState(false)
  const [busy, setBusy] = useState(false)
  const draft = useFormDraft(JSON.stringify([targetId, quantity, fields, separate]), busy, !!targetId)
  const target = snapshot.items.find(item => item.id === targetId)
  const conflicts = target ? mergeConflicts(source, target) : []
  const labels: Record<MergeField, string> = { name: 'Name', categoryId: 'Category and subcategory placement', subcategoryId: 'Subcategory',
    priority: 'Priority', status: 'Ownership status', desired: 'Desired quantity', replacementCost: 'Replacement cost', estimatedCost: 'Estimated cost',
    interval: 'Service interval', location: 'Location', brand: 'Brand', model: 'Model', serial: 'Serial number', condition: 'Condition',
    lastService: 'Last service date', nextService: 'Next service date', serviceNotes: 'Service notes', unit: 'Unit', reorderAt: 'Reorder threshold',
    warrantyUntil: 'Warranty end date', acquiredOn: 'Acquisition date' }
  const label = (key: MergeField) => labels[key]
  const value = (item: Item, key: MergeField) => key === 'categoryId' ? snapshot.categories.find(row => row.id === item.categoryId)?.name :
    key === 'subcategoryId' ? snapshot.subcategories.find(row => row.id === item.subcategoryId)?.name ?? 'None' : String(item[key] ?? 'Unknown')
  let result: Item | undefined
  let problem = ''
  if (target && quantity) {
    try { result = mergedItem(source, target, { quantity, fields }) } catch (error) { problem = (error as Error).message }
  }
  const cancel = () => { if (allowDiscard()) close() }
  const before = inventoryMetrics(snapshot.items)
  const after = result ? inventoryMetrics(snapshot.items.map(item => item.id === source.id ? { ...item, archived: true } : item.id === result!.id ? result! : item)) : undefined
  return <><button className="text-button" onClick={cancel}>Back to equipment</button><h1>Preview inventory merge</h1>
    <p>Merge only duplicate records describing a requirement or asset. Separate physical units can stay independent or be organized in an individually tracked group. Individual animals, identified group members and group containers cannot be merged.</p>
    <form className="panel" ref={draft.form} onSubmit={async event => {
      event.preventDefault(); if (busy || !target || !result || !quantity || (quantity === 'sum' && !separate)) return
      if (!confirm('Merge these records using the reviewed values and archive the source?')) return
      setBusy(true)
      try { if (await run(() => db.mergeItems(source, target, { quantity, fields }, mergeEvidence(snapshot, source, target)), 'Inventory records merged.')) { draft.commit(); done() } }
      finally { setBusy(false) }
    }}>
      <h2>Source: {source.name}</h2><p>{trackingMode(source)} tracking · Quantity {source.quantity ?? 'Unknown'} · {source.id}</p>
      <Field label="Destination equipment"><select value={targetId} onChange={event => { select(event.target.value); setFields({}); setQuantity(''); setSeparate(false) }}>
        <option value="">Choose equipment</option>{snapshot.items.filter(item => mergeable(item) && item.id !== source.id && item.type === source.type && (trackingMode(item) === trackingMode(source) || (!item.trackingMode && !source.trackingMode))).map(item => <option key={item.id} value={item.id}>{item.name} · {snapshot.categories.find(category => category.id === item.categoryId)?.name}</option>)}
      </select></Field>
      {target && <><p>Destination: {target.name} · {trackingMode(target)} tracking · Quantity {target.quantity ?? 'Unknown'} · {target.id}</p>
        <Field label="Resulting quantity"><select required value={quantity} onChange={event => setQuantity(event.target.value as MergeChoices['quantity'])}>
          <option value="">Choose how quantities represent the physical inventory</option><option value="target">Keep destination quantity ({target.quantity ?? 'Unknown'})</option>
          <option value="source">Keep source quantity ({source.quantity ?? 'Unknown'})</option>
          {trackingMode(target) !== 'Ownership' && source.quantity !== null && target.quantity !== null && <option value="sum">Add quantities of separate physical units</option>}
        </select></Field>
        {quantity === 'sum' && <label className="switch"><input type="checkbox" checked={separate} onChange={event => setSeparate(event.target.checked)} /> These records represent separate physical units; add their quantities.</label>}
        {conflicts.map(key => <Field key={key} label={'Retain ' + label(key)}><select required value={fields[key] ?? ''} onChange={event => setFields({ ...fields, [key]: event.target.value })}>
          <option value="">Choose retained value</option><option value="target">Destination: {value(target, key)}</option><option value="source">Source: {value(source, key)}</option>
        </select></Field>)}
        <h2>Histories and associations</h2>
        {[source, target].map(item => <section className="subsection" key={item.id}><h3>{item.name}</h3>
          <p>{snapshot.categories.find(row => row.id === item.categoryId)?.name} · {snapshot.subcategories.find(row => row.id === item.subcategoryId)?.name ?? 'No subcategory'}</p>
          <p>Notes: {item.notes || 'None'}</p>
          <ul><li>Purchases: {snapshot.purchases.filter(row => row.itemId === item.id).length}</li><li>Sales: {snapshot.sales.filter(row => row.itemId === item.id).length}</li>
            <li>Service records: {snapshot.services.filter(row => row.itemId === item.id).length}</li><li>Calendar series: {snapshot.events.filter(row => row.itemId === item.id || row.exceptions.some(ex => 'event' in ex && ex.event?.itemId === item.id)).length}</li></ul>
          <details><DisclosureSummary>Review history values</DisclosureSummary><ul>
            {snapshot.purchases.filter(row => row.itemId === item.id).map(row => <li key={'p'+row.id}>Purchase {row.date} · Quantity {row.quantity ?? 'Unknown'} · Unit price {row.price ?? 'Unknown'} · {row.notes}</li>)}
            {snapshot.sales.filter(row => row.itemId === item.id).map(row => <li key={'s'+row.id}>Sale {row.date} · Quantity {row.quantity} · Unit price {row.price ?? 'Unknown'} · {row.notes}</li>)}
            {snapshot.services.filter(row => row.itemId === item.id).map(row => <li key={'m'+row.id}>Service {row.date} · Cost {row.cost ?? 'Unknown'} · {row.notes}</li>)}
            {snapshot.events.filter(row => row.itemId === item.id).map(row => <li key={row.id}>{row.date} · {row.title}</li>)}
          </ul></details>
        </section>)}
        <p>Known quantity determines ownership for quantity-tracked inventory. Notes are retained together. Purchases, services and Calendar associations move to the destination. Existing stock-adjusted sales retain their history but are detached to prevent replaying their stock effect against the destination. Source stays archived with its stable ID. Financial totals do not change.</p>
        {result && <section className="subsection"><h2>Result</h2><p>{result.name} · Quantity {result.quantity ?? 'Unknown'} · {result.status}</p>
          <p>Active entries: {before.activeEntries} → {after?.activeEntries}. Equipment coverage: {before.equipment.percent}% → {after?.equipment.percent}%.</p>
          <p>Notes: {result.notes || 'None'}</p><details><DisclosureSummary>All retained values</DisclosureSummary><dl>{mergeFields.map(key => <div key={key}><dt>{label(key)}</dt><dd>{value(result!, key) || 'Unknown'}</dd></div>)}</dl></details></section>}
        {!!problem && <p role="status">{problem}</p>}
      </>}
      <div className="actions"><button className="primary" disabled={busy || !result || (quantity === 'sum' && !separate)}>Merge and archive</button><button type="button" className="secondary" onClick={cancel}>Cancel merge</button></div>
    </form></>
}
