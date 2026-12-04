import 'fake-indexeddb/auto'
import { test } from 'vitest'
import { appendFileSync, writeFileSync } from 'node:fs'
import { InventoryDatabase } from '../../src/storage'
import { inventoryMetrics } from '../../src/inventoryMetrics'
import { inventorySearchText } from '../../src/inventorySearch'
import { initialData, newItem, type ManualEvent } from '../../src/model'
import { validatedBackup, parseBackup } from '../../src/backup'
import { calendarEntries } from '../../src/calendar'

test('measures synthetic inventories', async () => {
for (const count of [24, 4326]) {
  const db = new InventoryDatabase('phase5-synthetic-' + count)
  const timings: Record<string, number[]> = {}
  async function measure<T>(label: string, action: () => T | Promise<T>) {
    const start = performance.now()
    const result = await action()
    ;(timings[label] ??= []).push(performance.now() - start)
    return result
  }
  try {
    await measure('initialize', () => db.initialize())
    const data = initialData()
    const category = data.categories[0].id
    for (let n = 0; n < Math.ceil(count / 36); n++) {
      const group = { ...newItem(category), name: 'Synthetic group ' + n, trackingMode: 'Individual' as const }
      data.items.push(group)
      for (let i = n * 36; i < Math.min(count, (n + 1) * 36); i++) {
        data.items.push({ ...newItem(category), name: 'Synthetic unit ' + i, serial: 'SN-' + i, quantity: 1, status: 'Owned', collectionId: group.id })
      }
    }
    data.events = Array.from({ length: count > 100 ? 500 : 68 }, (_, index): ManualEvent => ({
      id: 'series-' + index, itemId: null, title: 'Inspection ' + index, equipmentName: '', notes: '',
      type: 'Inspection', date: '2026-01-01', recurrence: { unit: 'days', step: 7, basis: 'scheduled', until: '', count: null },
      anchorDay: 1, exceptions: [], cutoff: null,
    }))
    await measure('replace', () => db.replace(data))
    writeFileSync('/tmp/homestead-phase5-fixture-' + count + '.json', validatedBackup(data))
    for (let run = 0; run < 5; run++) {
      const snapshot = await measure('read', () => db.read())
      await measure('inventory search', () => snapshot.items.filter(item => inventorySearchText(item, snapshot).includes('sn-12')))
      await measure('group member projection', () => snapshot.items.filter(item => item.collectionId === data.items[674].id))
      await measure('overview metrics', () => inventoryMetrics(snapshot.items))
      await measure('calendar month', () => calendarEntries(snapshot, { from: '2026-12-01', to: '2026-12-31' }))
      const json = await measure('validated export', () => validatedBackup(snapshot))
      await measure('parse', () => parseBackup(json))
      const units = snapshot.items.filter(item => item.collectionId === data.items[674].id)
      await measure('batch location', () => db.assignLocationBatch(units, 'Synthetic barn ' + run))
      await measure('post-write read', () => db.read())
    }
    appendFileSync('/tmp/homestead-phase5-benchmark.jsonl', JSON.stringify({ items: data.items.length, series: data.events.length, milliseconds: Object.fromEntries(Object.entries(timings).map(([key, samples]) => [key, Math.round(samples.sort((a, b) => a - b)[Math.floor(samples.length / 2)])])) }) + '\n')
  } finally { await db.delete() }
}

}, 30000)
