import { ArrowLeft, ChevronRight, Palette, SlidersHorizontal, MapPin, ClipboardList, Download, Upload, Shield, Info, Search, RefreshCw } from 'lucide-react'
import { allowDiscard } from './unsaved'
import { DisclosureSummary } from './DisclosureSummary'
import { Locations } from './Locations'
import { CatalogRestore, DuplicateReview } from './CatalogReview'
import { SeasonalPreferencesForm } from './seasonal/Preferences'
import { useEffect, useState } from 'react'
import { deletionConflicts, downloadBackup, parseBackup, prepareDeletionRecovery } from './backup'
import { useInventory } from './context'
import { initialData, priorities, shopping, sorts, type Data, type Preferences } from './model'
import { db } from './storage'
import { Field } from './ui'
import packageInfo from '../package.json'

export function Settings({ offlineReady, updateReady, applyUpdate }: { offlineReady: boolean; updateReady: boolean; applyUpdate: () => void }) {
  const { data, preferences, run, copy, exportCsv, exportBackup } = useInventory()
  const { prefs } = data
  const [preview, setPreview] = useState<{ data: Data; name: string; repairs: number; conflicts?: { id: string; name: string }[] } | null>(null)
  const [conflicts, setConflicts] = useState<{ id: string; name: string }[] | null>(null)
  const [integritySnapshot, setIntegritySnapshot] = useState(false)
  const [storage, setStorage] = useState('')
  const [recovery, setRecovery] = useState(false)
  const [reset, setReset] = useState(false)
  const [resetText, setResetText] = useState('')
  const [busy, setBusy] = useState(false)
  const [organization, organize] = useState<'locations' | 'catalog' | 'duplicates' | 'preferences' | 'appearance' | 'backup' | 'recovery' | 'updates' | 'about'>()
  useEffect(() => {
    void db.recovery.get('latest').then(value => setRecovery(!!value)).catch(() => undefined)
    void db.recovery.get('integrity').then(value => setIntegritySnapshot(!!value)).catch(() => undefined)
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
  function toggle(key: 'showExcluded' | 'showArchived' | 'rememberExpanded', label: string) {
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
  if (organization === 'locations') return <Locations close={() => organize(undefined)} />
  if (organization === 'catalog') return <CatalogRestore close={() => organize(undefined)} />
  if (organization === 'duplicates') return <DuplicateReview close={() => organize(undefined)} />
  if (!organization) {
    const row = (title: string, Icon: typeof Palette, action: () => void, value?: string) =>
      <button className="settings-row" onClick={action}><Icon size={19} aria-hidden="true" /><span>{title}</span>{value && <small>{value}</small>}<ChevronRight size={17} aria-hidden="true" /></button>
    return <><h1>Settings</h1>
      <h2 className="section-label">General</h2><div className="settings-list">
        {row('Appearance', Palette, () => organize('appearance'), prefs.appearance)}
        {row('Preferences', SlidersHorizontal, () => organize('preferences'))}
      </div>
      <h2 className="section-label">Inventory</h2><div className="settings-list">
        {row('Locations', MapPin, () => organize('locations'))}
        {row('Catalog', ClipboardList, () => organize('catalog'))}
        {row('Review possible duplicates', Search, () => organize('duplicates'))}
      </div>
      <h2 className="section-label">Data &amp; Backup</h2><div className="settings-list">
        {row('Export JSON backup', Download, exportBackup)}
        {row('Restore backup', Upload, () => organize('backup'))}
        {row('Data recovery', Shield, () => organize('recovery'))}
      </div>
      <h2 className="section-label">Application</h2><div className="settings-list">
        {row('App updates', RefreshCw, () => organize('updates'), updateReady ? 'Ready' : undefined)}
        {row('About', Info, () => organize('about'))}
      </div>
    </>
  }
  return <>
    <button className="text-button" onClick={() => { if (busy || !allowDiscard()) return; setPreview(null); setReset(false); setResetText(''); organize(undefined) }}><ArrowLeft size={18} /> Settings</button>
    <h1>{{ appearance: 'Appearance', preferences: 'Preferences', backup: 'Restore backup', recovery: 'Data recovery', updates: 'App updates', about: 'About' }[organization]}</h1>
    {organization === 'appearance' &&     <section className="panel"><div className="segmented" role="group" aria-label="Appearance">{(['Light', 'Dark', 'System'] as const).map(value =>
      <button key={value} aria-pressed={prefs.appearance === value} onClick={() => void preferences({ appearance: value })}>{value}</button>)}</div></section>}
    {organization === 'preferences' && <><SeasonalPreferencesForm /><section className="panel"><h2>Inventory preferences</h2><div className="form-grid">
      <Field label="Default sorting"><select value={prefs.sort} onChange={e => void preferences({ sort: e.target.value as Preferences['sort'] })}>{sorts.map(s => <option key={s}>{s}</option>)}</select></Field>
      <Field label="Default priority filter"><select value={prefs.priority} onChange={e => void preferences({ priority: e.target.value as Preferences['priority'] })}>{['All', ...priorities].map(p => <option key={p}>{p}</option>)}</select></Field>
      {toggle('showExcluded', 'Show Not Applicable equipment')}{toggle('showArchived', 'Show archived equipment and categories')}
      {toggle('rememberExpanded', 'Remember expanded categories')}
    </div></section></>}
    {organization === 'backup' && <section className="panel"><h2>Data management</h2>
      <p className="muted">Last backup download started {prefs.lastBackup ? new Date(prefs.lastBackup).toLocaleString() : '— never'}. Check that the file was saved externally.</p>
      <div className="actions"><button className="primary" onClick={exportBackup}>Export JSON backup</button>
        <label className="file-button secondary">Import JSON backup<input aria-label="Import JSON backup" type="file" accept=".json,application/json" onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          setPreview(null)
          void run(async () => {
            let repairs = 0
            const source = await file.text()
            try {
              const data = parseBackup(source, count => { repairs = count })
              setPreview({ name: file.name, data, repairs })
            } catch (error) {
              const recovered = prepareDeletionRecovery(source)
              if (!recovered) throw error
              setPreview({ name: file.name, data: recovered.data, repairs, conflicts: recovered.conflicts })
            }
          })
        }} /></label></div>
      {preview && <div className="inset"><h3>Import preview</h3><p>{preview.name}</p>
        <p>{preview.data.items.length} equipment records, {preview.data.categories.length} categories, {preview.data.subcategories.length} subcategories, {preview.data.services.length} service records, {preview.data.events.length} calendar events, {preview.data.purchases.length} purchases, {preview.data.sales.length} sales, {preview.data.livestockRecords.length} livestock records, {preview.data.items.filter(item => item.archived).length} archived items and {preview.data.deletedDefaults.length} deleted defaults.</p>
        {!!preview.repairs && <p role="status">{preview.repairs} invalid subcategory {preview.repairs === 1 ? 'reference was' : 'references were'} cleared. Inventory items are kept.</p>}
        {preview.conflicts && <>
          <p>These records are present in the file and also marked deleted. Recovering keeps the listed records and their history and clears only the conflicting deletion markers. Keep the original file.</p>
          <ul>{preview.conflicts.map(item => <li key={item.id}>{item.name} ({item.id})</li>)}</ul>
        </>}
        {!preview.data.sportsCatalogApplied && <p>The new default catalog category will be reconciled during import.</p>}
        <p>Replacing inventory saves a local recovery snapshot before importing the backup. This snapshot replaces any previous recovery snapshot.</p>
        <div className="actions"><button className="danger" disabled={busy} onClick={() => void replace(preview.data, 'Backup restored.')}>{preview.conflicts ? 'Recover backup and replace current inventory' : 'Replace current inventory'}</button><button className="secondary" onClick={() => setPreview(null)}>Cancel import</button></div></div>}
      </section>}
    {organization === 'recovery' && <section className="panel">
      <details className="subsection"><DisclosureSummary>Backup diagnostics and repair</DisclosureSummary>
        <p>Diagnostic files preserve the source as-is and may require repair before import.</p>
        <div className="actions">
          <button className="secondary" onClick={() => void run(async () => downloadBackup(await db.read(), 'Diagnostic'), 'Diagnostic download started.')}>Export current diagnostic JSON</button>
          <button className="secondary" onClick={() => void run(async () => setConflicts(deletionConflicts(await db.read())))}>Check for conflicting deletion markers</button>
          {integritySnapshot && <button className="secondary" onClick={() => void run(async () => {
            const snapshot = await db.recovery.get('integrity')
            if (snapshot) downloadBackup(snapshot.data, 'Before-repair-diagnostic')
          }, 'Diagnostic download started.')}>Download pre-repair source</button>}
        </div>
        {conflicts && (conflicts.length ? <>
          <p>These live records also have deletion markers. Repair keeps the records and history and clears only the conflicting markers. A local copy of the pre-repair source replaces the previous pre-repair copy.</p>
          <ul>{conflicts.map(item => <li key={item.id}>{item.name} ({item.id})</li>)}</ul>
          <button className="danger" disabled={busy} onClick={async () => {
            if (!confirm('Keep these live records and clear their conflicting deletion markers?')) return
            setBusy(true)
            try {
              if (await run(() => db.repairDeletionConflicts(conflicts.map(item => item.id)), 'Conflicting deletion markers repaired.')) {
                setConflicts(null)
                setIntegritySnapshot(true)
              }
            } finally { setBusy(false) }
          }}>Keep live records and repair markers</button>
        </> : <p role="status">No conflicting deletion markers found.</p>)}
      </details>
      {recovery && <div className="actions"><button className="secondary" onClick={() => void run(async () => {
        const snapshot = await db.recovery.get('latest')
        if (snapshot) downloadBackup(snapshot.data, 'Recovery')
      }, 'Recovery download started.')}>Download recovery snapshot</button></div>}
      <div className="actions"><button className="secondary" onClick={() => exportCsv()}>Export inventory CSV</button>
        <button className="secondary" onClick={() => copy()}>Copy complete inventory</button>
        <button className="secondary" onClick={() => copy(shopping(data.items), 'purchases')}>Copy remaining shopping list</button></div>
      <Field label="Backup reminder"><select value={prefs.reminder} onChange={e => void preferences({ reminder: Number(e.target.value) })}>
        <option value="0">Off</option><option value="7">After 7 days</option><option value="30">After 30 days</option><option value="90">After 90 days</option>
      </select></Field>
      <div className="actions"><button className="danger" onClick={() => setReset(true)}>Reset application data</button></div>
      {reset && <div className="inset"><p>Reset replaces your inventory, calendar, history and preferences with a fresh catalog. Type RESET to continue.</p>
        <Field label="Reset confirmation"><input value={resetText} onChange={e => setResetText(e.target.value)} /></Field>
        <div className="actions"><button className="danger" disabled={busy || resetText !== 'RESET'} onClick={() => void replace(initialData(), 'Application data reset.')}>Reset inventory</button><button className="secondary" onClick={() => { setReset(false); setResetText('') }}>Cancel reset</button></div></div>}
    </section>}
    {organization === 'updates' && <section className="panel">
      <p>{updateReady ? 'An app update is ready.' : 'No update is ready to install.'}</p>
      {updateReady && <button className="primary" onClick={() => { if (allowDiscard()) void run(applyUpdate) }}>Install update</button>}
      <p className="muted">{offlineReady ? 'Available offline' : 'Offline cache is not ready'}</p>
    </section>}
    {organization === 'about' && <section className="panel"><h2>Application information</h2>
      <p>Homestead Management {packageInfo.version}</p>
      {import.meta.env.VITE_BUILD_DATE && <p className="muted">Build {import.meta.env.VITE_BUILD_COMMIT || 'unknown revision'} · {import.meta.env.VITE_BUILD_DATE}</p>}
      {updateReady && <p className="muted">An app update is ready.</p>}<p className="muted">{offlineReady ? 'Available offline' : 'Offline cache is not ready'}</p>{storage && <p className="muted">{storage}</p>}
      {typeof navigator.storage?.persist === 'function' && <button className="secondary" onClick={() => void run(async () => {
        const granted = await navigator.storage.persist()
        await updateStorage()
        if (!granted) throw new Error('Your browser kept standard storage for this app.')
      }, 'Persistent storage granted.')}>Request persistent storage</button>}
    </section>}
  </>
}