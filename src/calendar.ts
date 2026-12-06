import { activeLivestock, livestockTitle, type LivestockRecord } from './livestock'
import type { Sale } from './sales'
import { addDays, collectionBalances, individualCollection, type Data, type EventType, type EventFields, type Item, type ManualEvent, type PurchaseTransaction, type Service } from './model'

import { actionableOccurrences, occurrences, type DateRange, type Occurrence } from './recurrence'
export { dateLabel, monthCells, monthDate } from './dates'

type Entry = { id: string; date: string; title: string; type: EventType; itemId: string | null; equipmentName: string; done: boolean; projected?: boolean }
export type CalendarEntry = Entry & (
  { source: 'manual'; series: ManualEvent; occurrence: Occurrence } |
  { source: 'purchase'; purchase: PurchaseTransaction } |
  { source: 'sale'; sale: Sale } |
  { source: 'livestock'; record: LivestockRecord; delivery?: boolean } |
  { source: 'service'; service?: Service } |
  { source: 'scheduled'; item: Item }
)

const entryOrder = (a: CalendarEntry, b: CalendarEntry) =>
  a.date.localeCompare(b.date) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id)

const manualEntry = (series: ManualEvent, occurrence: Occurrence, names: Map<string, string>): CalendarEntry => ({
  ...occurrence.event, id: 'manual-' + series.id + '-' + occurrence.index,
  equipmentName: names.get(occurrence.event.itemId ?? '') ?? occurrence.event.equipmentName,
  done: occurrence.status === 'completed', projected: occurrence.status === 'projected', source: 'manual', series, occurrence,
})

const maintenanceAllowed = (event: EventFields, blocked: Set<string>) =>
  event.type !== 'Maintenance' || !event.itemId || !blocked.has(event.itemId)

const maintenanceDue = (item: Item) => !!item.nextService && item.type === 'Equipment & assets' && !item.archived && item.status !== 'Not Applicable'

const scheduledEntry = (item: Item, date: string, index: number): CalendarEntry => ({
  itemId: item.id, equipmentName: item.name, id: 'next-service-' + item.id + '-' + index, date,
  title: 'Scheduled maintenance', type: 'Maintenance', done: false, projected: index > 0, source: 'scheduled', item,
})

function livestockEntries(data: Data, range: DateRange, scheduledOnly = false): CalendarEntry[] {
  const balances = collectionBalances(data.items)
  const animals = new Map(data.items.map(item => [item.id, item]))
  const found: CalendarEntry[] = []
  for (const record of data.livestockRecords) {
    const animal = record.itemId ? animals.get(record.itemId) : undefined
    const add = (suffix: string, date: string, title: string, done: boolean, delivery = false) => {
      if (date && date >= range.from && date <= range.to && (!scheduledOnly || !done)) {
        found.push({ id: 'animal-' + record.id + suffix, date, title, type: 'Livestock care',
          itemId: record.itemId, equipmentName: (animal?.name ?? record.animalName) + (record.kind === 'health' && record.additionalAnimals?.length
            ? ' + ' + record.additionalAnimals.length : ''), done, source: 'livestock', record, delivery })
      }
    }
    if (!scheduledOnly) add('', record.date, livestockTitle(record), true)
    if (record.kind === 'breeding') {
      if (record.delivered) add('-birth', record.delivered, 'Delivery recorded', true)
      else if (animal && (activeLivestock(animal) || (individualCollection(animal) && !animal.archived && !!balances.get(animal.id))) && !['Not pregnant', 'Delivered'].includes(record.pregnancy)) {
        add('-due', record.expected, 'Expected delivery', false, true)
      }
    }
  }
  return found
}

export type AgendaMode = 'upcoming' | 'overdue'

export function calendarAttention(data: Data, today: string) {
  const ranges = [
    { from: '0000-01-01', to: addDays(today, -1) },
    { from: today, to: today },
    { from: addDays(today, 1), to: addDays(today, 30) },
  ]
  const names = new Map(data.items.map(item => [item.id, item.name]))
  const blocked = new Set(data.items.filter(item => item.archived || item.status === 'Not Applicable').map(item => item.id))
  const maintenance = data.items.filter(maintenanceDue)
  const buckets = ranges.map(range => {
    const due = maintenance.filter(item => item.nextService >= range.from && item.nextService <= range.to)
    const entries = [...due.map(item => scheduledEntry(item, item.nextService, 0)), ...livestockEntries(data, range, true)]
    let count = entries.length
    for (const series of data.events) {
      const result = actionableOccurrences(series, range, event => maintenanceAllowed(event, blocked))
      count += result.count
      for (const occurrence of result.preview) entries.push(manualEntry(series, occurrence, names))
    }
    return { count, preview: entries.sort(entryOrder).slice(0, 3) }
  })
  return { overdue: buckets[0].count, today: buckets[1].count, next: buckets[2].count,
    overduePreview: buckets[0].preview, preview: buckets.flatMap(bucket => bucket.preview).slice(0, 3) }
}

export function calendarEntries(data: Data, range: DateRange, options: { upcoming?: boolean; agenda?: AgendaMode; type?: EventType | ''; cap?: number; perSeries?: number } = {}): CalendarEntry[] {
  const names = new Map(data.items.map(item => [item.id, item.name]))
  const blocked = new Set(data.items.filter(item => item.archived || item.status === 'Not Applicable').map(item => item.id))
  const { upcoming, agenda, type, cap = 20, perSeries = Infinity } = options
  const pending = !!(upcoming || agenda)
  const inRange = (date: string) => date >= range.from && date <= range.to
  const entries: CalendarEntry[] = []
  const documented = new Map<string, string>()
  const linkedServices = new Map<string, string>()
  const recordedCare = new Set(data.livestockRecords.flatMap(record => record.kind === 'health' && record.occurrenceKey ? [record.occurrenceKey] : []))
  for (const series of data.events) {
    const matches = (event: EventFields) => (!type || event.type === type) &&
      maintenanceAllowed(event, blocked)
    const dates = occurrences(series, range, upcoming ? 2 : perSeries, pending, pending ? matches : undefined)
    for (const occurrence of dates) {
      const { event, status } = occurrence
      if (agenda === 'overdue' && status !== 'scheduled') continue
      if (status === 'completed') {
        const key = series.id + ':' + occurrence.index
        if (occurrence.serviceId) linkedServices.set(occurrence.serviceId, event.date)
        if (event.documentedTreatment) documented.set(key, event.date)
        else if (recordedCare.has(key)) continue
      }
      if (status !== 'completed' && !maintenanceAllowed(event, blocked)) continue
      entries.push(manualEntry(series, occurrence, names))
    }
  }
  for (const entry of livestockEntries(data, range, pending)) {
    if (entry.source === 'livestock' && entry.record.kind === 'health' && entry.record.occurrenceKey &&
        documented.get(entry.record.occurrenceKey) === entry.date) continue
    entries.push(entry)
  }
  const serviceDates = new Set<string>()
  if (!pending) for (const purchase of data.purchases) {
    if (inRange(purchase.date)) entries.push({ id: 'purchase-' + purchase.id, itemId: purchase.itemId,
      equipmentName: purchase.equipmentName, date: purchase.date, title: 'Equipment purchased',
      type: 'Purchase', done: true, source: 'purchase', purchase })
  }
  if (!pending) for (const sale of data.sales) {
    if (inRange(sale.date)) entries.push({ id: 'sale-' + sale.id, itemId: sale.itemId,
      equipmentName: sale.itemName, date: sale.date, title: 'Inventory sold', type: 'Sale', done: true, source: 'sale', sale })
  }
  for (const service of data.services) {
    serviceDates.add(service.itemId + ':' + service.date)
    if (!pending && inRange(service.date) && linkedServices.get(service.id) !== service.date) entries.push({ id: 'service-' + service.id, date: service.date, title: 'Maintenance completed', type: 'Maintenance',
      itemId: service.itemId, equipmentName: names.get(service.itemId ?? '') ?? service.equipmentName ?? '', done: true, source: 'service', service })
  }
  for (const item of data.items) {
    const equipment = { itemId: item.id, equipmentName: item.name }
    if (!pending && inRange(item.lastService) && item.lastService && !serviceDates.has(item.id + ':' + item.lastService)) {
      entries.push({ ...equipment, id: 'last-service-' + item.id, date: item.lastService, title: 'Maintenance completed', type: 'Maintenance', done: true, source: 'service' })
    }
    if (maintenanceDue(item)) {
      const projection: ManualEvent = {
        ...equipment, id: item.id, date: item.nextService, title: 'Scheduled maintenance', type: 'Maintenance', notes: '',
        anchorDay: Number(item.nextService.slice(8)), cutoff: null, exceptions: [],
        recurrence: item.interval ? { unit: 'days', step: item.interval, basis: 'completion', count: null, until: '' } : null,
      }
      for (const occurrence of occurrences(projection, range, upcoming ? 2 : Infinity)) {
        if (agenda === 'overdue' && occurrence.index > 0) continue
        entries.push(scheduledEntry(item, occurrence.event.date, occurrence.index))
      }
    }
  }
  const ordered = entries.filter(entry => !type || entry.type === type)
    .sort(entryOrder)
  return upcoming ? ordered.slice(0, cap) : ordered
}

export function applyService(item: Item, service: Service): Item {
  if (service.date < item.lastService) return item
  return { ...item, lastService: service.date, nextService: item.interval ? addDays(service.date, item.interval) : '' }
}
