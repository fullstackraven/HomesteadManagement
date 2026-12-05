import { useEffect, useState } from 'react'
import { useInventory } from './context'
import { db } from './storage'
import type { Item } from './model'

export function GroupDeletion({ item, close, deleted = close }: { item: Item; close: () => void; deleted?: () => void }) {
  const { run } = useInventory()
  const [expected] = useState(item)
  const [plan, setPlan] = useState<Awaited<ReturnType<typeof db.reviewGroupDeletion>>>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let current = true
    void db.reviewGroupDeletion(expected).then(result => {
      if (current) setPlan(result)
    }, reason => { if (current) setError(String(reason.message ?? reason)) })
    return () => { current = false }
  }, [expected])
  const remove = async (mode: 'keep' | 'all') => {
    if (!plan || busy) return
    setBusy(true)
    try {
      if (await run(() => db.deleteGroupRecords(expected, mode, plan.members), 'Inventory deleted.')) deleted()
    } finally { setBusy(false) }
  }
  return <section className="overview-card group-inline" aria-label="Review deletion">
    <h2>Delete {expected.name}?</h2>
    {error && <p role="alert">{error}</p>}
    {plan && <>
      {!!plan.allReasons.length && <p>Protected {plan.allReasons.join(', ')}.</p>}
      <div className="actions">
        {!plan.groupReasons.length && !!plan.members.length && <button className="danger" disabled={busy} onClick={() => void remove('keep')}>Delete group and keep members</button>}
        {!plan.allReasons.length && <button className="danger" disabled={busy} onClick={() => void remove('all')}>{plan.members.length ? 'Delete group and members' : 'Confirm deletion'}</button>}
        {!!plan.allReasons.length && !expected.archived && <button className="secondary" disabled={busy} onClick={async () => {
          if (await run(() => db.changeItem(expected, 'toggle-archived'), 'Inventory archived.')) close()
        }}>Archive instead</button>}
      </div>
    </>}
    <button className="text-button" disabled={busy} onClick={close}>Cancel</button>
  </section>
}
