import { allowDiscard } from './unsaved'
import { useState } from 'react'
import { GroupDeletion } from './GroupDeletion'
import { Archive, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { useInventory } from './context'
import { groupMember, managedGroup, type Item } from './model'
import { db } from './storage'
import { SwipeSurface } from './SwipeHeader'

export function InventoryRowActions({ item, open, setOpen, children }: {
  item: Item; open: boolean; setOpen: (open: boolean) => void; children: ReactNode
}) {
  const { run } = useInventory()
  const group = managedGroup(item)
  const [deleting, setDeleting] = useState(false)
  const archive = () => {
    if (!allowDiscard()) return
    setOpen(false)
    if (group && !item.archived && !confirm('Archive the group entry? Individual members and their histories stay in inventory.')) return
    void run(() => db.changeItem(item, 'toggle-archived'), item.archived ? 'Item restored.' : 'Item archived.')
  }
  const remove = () => {
    if (!allowDiscard()) return
    setOpen(false)
    if (group || groupMember(item)) { setDeleting(true); return }
    if (confirm(item.type === 'Livestock' ? 'Delete this livestock entry? Use a departure to record a sale, processing or death.' : 'Delete this item? Its transaction and Calendar history will be retained.')) {
      void run(() => db.removeItem(item), 'Item deleted.')
    }
  }
  return <><SwipeSurface open={open} setOpen={setOpen} width={144} actions={<>
    <button className="swipe-archive" onClick={archive}><Archive size={18} />{item.archived ? 'Restore' : 'Archive'}</button>
    <button className="swipe-delete" onClick={remove}><Trash2 size={18} />Delete</button>
  </>}>{children}</SwipeSurface>{deleting && <GroupDeletion item={item} close={() => setDeleting(false)} />}</>
}
