import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { downloadBackup, parseBackup } from './backup'
import { useInventory } from './context'
import { initialData, priorities, shopping, sorts, type Category, type Data, type Preferences } from './model'
import { rentals } from './recommendations'
import { db } from './storage'
import { Field } from './ui'
import packageInfo from '../package.json'

export function Settings({ manage, offlineReady }: { manage: boolean; offlineReady: boolean }) {
  const { data, preferences, run, copy, exportCsv, exportBackup } = useInventory()
  const { prefs } = data
  const [preview, setPreview] = useState<{ data: Data; name: string } | null>(null)
  const [storage, setStorage] = useState('')
  const [recovery, setRecovery] = useState(false)
  const [reset, setReset] = useState(false)
  const [resetText, setResetText] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    void db.recovery.get('latest').then(value => setRecovery(!!value)).catch(() => undefined)
    void updateStorage()
  }, [])
  async function updateStorage() {
    try {
      const estimate = await navigator.storage?.estimate?.()
      const persistent = await navigator.storage?.persisted?.()
      setStorage([estimate?.usage === undefined ? '' : `${(estimate.usage / 1024).toFixed(0)} KB used by this origin`,
        persistent === undefined ? '' : persistent ? 'Persistent storage granted' : 'Standard browser storage'].filter(Boolean).join(' · '))
    } catch { setStorage('Storage estimate unavailable.') }
  }
  function toggle(key: 'showExcluded' | 'showArchived' | 'rememberExpanded' | 'spotlight', label: string) {
    return <label className="switch"><input type="checkbox" checked={prefs[key]} onChange={e => void preferences({ [key]: e.target.checked })} />{label}</label>
  }
  async function replace(value: Data, message: string) {
    setBusy(true)
    try {
      if (await run(() => db.replace(value), message)) {
        setPreview(null)
        setReset(false)
        setResetText('')
        setRecovery(true)
      }
    } finally { setBusy(false) }
  }
  return <>
    <h1>Settings</h1>
    <section className="panel"><h2>Appearance</h2><div className="segmented" role="group" aria-label="Appearance">{(['Light', 'Dark', 'System'] as const).map(value =>
      <button key={value} aria-pressed={prefs.appearance === value} onClick={() => void preferences({ appearance: value })}>{value}</button>)}</div></section>
    <section className="panel"><h2>Inventory preferences</h2><div className="form-grid">
      <Field label="Default sorting"><select value={prefs.sort} onChange={e => void preferences({ sort: e.target.value as Preferences['sort'] })}>{sorts.map(s => <option key={s}>{s}</option>)}</select></Field>
      <Field label="Default priority filter"><select value={prefs.priority} onChange={e => void preferences({ priority: e.target.value as Preferences['priority'] })}>{['All', ...priorities].map(p => <option key={p}>{p}</option>)}</select></Field>
      {toggle('showExcluded', 'Show Not Applicable equipment')}{toggle('showArchived', 'Show archived equipment and categories')}
      {toggle('rememberExpanded', 'Remember expanded categories')}{toggle('spotlight', 'Show Recommended Equipment')}
    </div></section>
    <details className="panel" id="manage-categories" open={manage || undefined}><summary>Category management</summary><CategoryManager /></details>
    <section className="panel"><h2>Data management</h2>
      <p className="muted">Last backup {prefs.lastBackup ? new Date(prefs.lastBackup).toLocaleString() : 'has not been exported yet'}.</p>
      <div className="actions"><button className="primary" onClick={exportBackup}>Export JSON backup</button>
        <label className="file-button secondary">Import JSON backup<input aria-label="Import JSON backup" type="file" accept=".json,application/json" onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          setPreview(null)
          void run(async () => setPreview({ name: file.name, data: parseBackup(await file.text()) }))
        }} /></label></div>
      {preview && <div className="inset"><h3>Import preview</h3><p>{preview.name}</p>
        <p>{preview.data.items.length} equipment records, {preview.data.categories.length} categories, {preview.data.services.length} service records, {preview.data.items.filter(item => item.archived).length} archived items and {preview.data.deletedDefaults.length} deleted defaults.</p>
        <p>Replacing inventory saves a local recovery snapshot before importing the backup. This snapshot replaces any previous recovery snapshot.</p>
        <div className="actions"><button className="danger" disabled={busy} onClick={() => void replace(preview.data, 'Backup restored.')}>Replace current inventory</button><button className="secondary" onClick={() => setPreview(null)}>Cancel import</button></div></div>}
      {recovery && <div className="actions"><button className="secondary" onClick={() => void run(async () => {
        const snapshot = await db.recovery.get('latest')
        if (snapshot) downloadBackup(snapshot.data, 'Recovery')
      }, 'Recovery download started.')}>Download recovery snapshot</button></div>}
      <div className="actions"><button className="secondary" onClick={() => exportCsv()}>Export inventory CSV</button>
        <button className="secondary" onClick={() => copy()}>Copy complete inventory</button>
        <button className="secondary" onClick={() => copy(shopping(data.items))}>Copy remaining shopping list</button></div>
      <Field label="Backup reminder"><select value={prefs.reminder} onChange={e => void preferences({ reminder: Number(e.target.value) })}>
        <option value="0">Off</option><option value="7">After 7 days</option><option value="30">After 30 days</option><option value="90">After 90 days</option>
      </select></Field>
      <div className="actions"><button className="secondary" onClick={() => {
        if (confirm('Restore missing default equipment? Your existing records and edits will be kept. Previously deleted defaults will be added as unreviewed.')) void run(() => db.restoreCatalog(), 'Missing default equipment restored.')
      }}>Restore default catalog</button><button className="danger" onClick={() => setReset(true)}>Reset application data</button></div>
      {reset && <div className="inset"><p>Reset replaces your records, service history and preferences with a fresh catalog. Type RESET to continue.</p>
        <Field label="Reset confirmation"><input value={resetText} onChange={e => setResetText(e.target.value)} /></Field>
        <div className="actions"><button className="danger" disabled={busy || resetText !== 'RESET'} onClick={() => void replace(initialData(), 'Application data reset.')}>Reset inventory</button><button className="secondary" onClick={() => { setReset(false); setResetText('') }}>Cancel reset</button></div></div>}
    </section>
    <section className="panel"><h2>Application information</h2>
      <p>Homestead Management {packageInfo.version}</p><p className="muted">{offlineReady ? 'Available offline' : 'Offline cache is not ready'}</p>{storage && <p className="muted">{storage}</p>}
      {typeof navigator.storage?.persist === 'function' && <button className="secondary" onClick={() => void run(async () => {
        const granted = await navigator.storage.persist()
        await updateStorage()
        if (!granted) throw new Error('Your browser kept standard storage for this app.')
      }, 'Persistent storage granted.')}>Request persistent storage</button>}
      <h3>Install on iPhone</h3><p>Open the app in Safari, tap Share, choose Add to Home Screen, then tap Add. Open the installed app while online once to prepare offline access.</p>
      <h3>Privacy and storage</h3><p>Your inventory stays in this browser’s IndexedDB. You can work offline after the application files are cached. Backups in Files protect against device loss, browser data deletion and storage eviction.</p>
      <a href="https://github.com/fullstackraven/HomesteadManagement" target="_blank" rel="noreferrer">GitHub repository</a>
    </section>
    <details className="panel"><summary>Equipment worth renting</summary><ul className="rental-list">{rentals.map(name => <li key={name}>{name}</li>)}</ul></details>
  </>
}
function CategoryManager() {
  const { data, run } = useInventory()
  const [newName, setNewName] = useState('')
  const [removing, setRemoving] = useState('')
  const [target, setTarget] = useState('')
  const update = (category: Category, patch: Partial<Category>) => run(() => db.categories.update(category.id, patch))
  return <>
    <form className="actions" onSubmit={e => {
      e.preventDefault()
      const name = newName.trim()
      if (!name) return
      void run(() => db.categories.add({ id: crypto.randomUUID(), name, archived: false, order: Math.max(-1, ...data.categories.map(c => c.order)) + 1 }), 'Category added.').then(ok => { if (ok) setNewName('') })
    }}><Field label="New category"><input required value={newName} onChange={e => setNewName(e.target.value)} /></Field><button className="primary">Add category</button></form>
    <ul className="plain-list">{data.categories.map((category, index) => {
      const destinations = data.categories.filter(c => c.id !== category.id && !c.archived)
      return <li key={category.id} className="category-edit">
        <div className="line"><strong>{category.name}{category.archived ? ' (archived)' : ''}</strong><div className="line">
          <button className="icon" aria-label={'Move up ' + category.name} disabled={!index} onClick={() => void run(() => db.moveCategory(category.id, -1))}><ArrowUp size={17} /></button>
          <button className="icon" aria-label={'Move down ' + category.name} disabled={index === data.categories.length - 1} onClick={() => void run(() => db.moveCategory(category.id, 1))}><ArrowDown size={17} /></button>
        </div></div>
        <form className="actions compact" key={category.name} onSubmit={e => {
          e.preventDefault()
          const name = String(new FormData(e.currentTarget).get('name')).trim()
          if (name) void update(category, { name })
        }}><input name="name" aria-label={'New name for ' + category.name} required defaultValue={category.name} /><button className="secondary">Rename</button></form>
        <div className="actions compact"><button className="secondary" onClick={() => void update(category, { archived: !category.archived })}>{category.archived ? 'Restore category' : 'Archive category'}</button>
          <button className="secondary" disabled={!destinations.length} onClick={() => { setRemoving(category.id); setTarget(destinations[0]?.id ?? '') }}>Remove category</button></div>
        {removing === category.id && <div className="inset"><Field label="Move all equipment to"><select value={target} onChange={e => setTarget(e.target.value)}>{destinations.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <div className="actions"><button className="danger" onClick={() => void run(() => db.removeCategory(category.id, target), 'Equipment moved and category removed.').then(ok => { if (ok) setRemoving('') })}>Reassign and remove</button><button className="secondary" onClick={() => setRemoving('')}>Cancel</button></div></div>}
      </li>
    })}</ul>
  </>
}
