import { addDays, type Data, type EventType, type EventFields, type Item, type ManualEvent, type PurchaseHistory, type Service } from './model'

import { occurrences, type DateRange, type Occurrence } from './recurrence'
export { dateLabel, monthCells, monthDate } from './dates'

type Entry = { id: string; date: string; title: string; type: EventType; itemId: string | null; equipmentName: string; done: boolean; projected?: boolean }
export type CalendarEntry = Entry & (
  { source: 'manual'; series: ManualEvent; occurrence: Occurrence } |
  { source: 'purchase'; price: number | null } |
  { source: 'service'; service?: Service } |
  { source: 'scheduled'; item: Item }
)

export function purchaseSnapshot(item: Item): PurchaseHistory {
  return { id: crypto.randomUUID(), itemId: item.id, equipmentName: item.name, date: item.purchaseDate, price: item.purchasePrice }
}

export function calendarEntries(data: Data, range: DateRange, options: { upcoming?: boolean; type?: EventType | ''; cap?: number } = {}): CalendarEntry[] {
  const names = new Map(data.items.map(item => [item.id, item.name]))
  const blocked = new Set(data.items.filter(item => item.archived || item.status === 'Not Applicable').map(item => item.id))
  const { upcoming, type, cap = 20 } = options
  const inRange = (date: string) => date >= range.from && date <= range.to
  const entries: CalendarEntry[] = []
  for (const series of data.events) {
    const matches = (event: EventFields) => (!type || event.type === type) &&
      (event.type !== 'Maintenance' || !event.itemId || !blocked.has(event.itemId))
    const dates = occurrences(series, range, upcoming ? 2 : Infinity, upcoming, upcoming ? matches : undefined)
    for (const occurrence of dates) {
      const { event, status } = occurrence
      if (status !== 'completed' && event.type === 'Maintenance' && event.itemId && blocked.has(event.itemId)) continue
      entries.push({ ...event, id: 'manual-' + series.id + '-' + occurrence.index,
        equipmentName: names.get(event.itemId ?? '') ?? event.equipmentName, done: status === 'completed',
        projected: status === 'projected', source: 'manual', series, occurrence })
    }
  }
  const serviceDates = new Set<string>()
  const purchase = (id: string, itemId: string | null, name: string, date: string, price: number | null) => {
    if (!upcoming && inRange(date)) entries.push({ id, itemId, equipmentName: name, date, price, title: 'Equipment purchased', type: 'Purchase', done: true, source: 'purchase' })
  }
  for (const history of data.purchases) purchase('purchase-' + history.id, history.itemId, names.get(history.itemId ?? '') ?? history.equipmentName, history.date, history.price)
  for (const service of data.services) {
    serviceDates.add(service.itemId + ':' + service.date)
    if (!upcoming && inRange(service.date)) entries.push({ id: 'service-' + service.id, date: service.date, title: 'Maintenance completed', type: 'Maintenance',
      itemId: service.itemId, equipmentName: names.get(service.itemId ?? '') ?? service.equipmentName ?? '', done: true, source: 'service', service })
  }
  for (const item of data.items) {
    const equipment = { itemId: item.id, equipmentName: item.name }
    if (item.purchaseDate) purchase('current-purchase-' + item.id, item.id, item.name, item.purchaseDate, item.purchasePrice)
    if (!upcoming && inRange(item.lastService) && item.lastService && !serviceDates.has(item.id + ':' + item.lastService)) {
      entries.push({ ...equipment, id: 'last-service-' + item.id, date: item.lastService, title: 'Maintenance completed', type: 'Maintenance', done: true, source: 'service' })
    }
    if (item.nextService && !item.archived && item.status !== 'Not Applicable') {
      const projection: ManualEvent = {
        ...equipment, id: item.id, date: item.nextService, title: 'Scheduled maintenance', type: 'Maintenance', notes: '',
        anchorDay: Number(item.nextService.slice(8)), cutoff: null, exceptions: [],
        recurrence: item.interval ? { unit: 'days', step: item.interval, basis: 'completion', count: null, until: '' } : null,
      }
      for (const occurrence of occurrences(projection, range, upcoming ? 2 : Infinity)) {
        entries.push({ ...equipment, id: 'next-service-' + item.id + '-' + occurrence.index, date: occurrence.event.date,
          title: 'Scheduled maintenance', type: 'Maintenance', done: false, projected: occurrence.index > 0, source: 'scheduled', item })
      }
    }
  }
  const ordered = entries.filter(entry => !type || entry.type === type)
    .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id))
  return upcoming ? ordered.slice(0, cap) : ordered
}

export function applyService(item: Item, service: Service): Item {
  if (service.date < item.lastService) return item
  return { ...item, lastService: service.date, nextService: item.interval ? addDays(service.date, item.interval) : '' }
}
