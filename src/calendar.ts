import { addDays, localDate, type Data, type EventType, type Item, type ManualEvent, type PurchaseHistory, type Service } from './model'

export function dateLabel(date: string, options: Intl.DateTimeFormatOptions = { dateStyle: 'full' }) {
  return new Date(date + 'T12:00:00').toLocaleDateString(undefined, options)
}

export function monthDate(date: string, offset = 0, day = Number(date.slice(8))) {
  const month = new Date(date.slice(0, 7) + '-01T12:00:00')
  month.setMonth(month.getMonth() + offset)
  const end = new Date(month)
  end.setMonth(end.getMonth() + 1, 0)
  month.setDate(Math.min(day, end.getDate()))
  return localDate(month)
}

export function monthCells(date: string) {
  const first = monthDate(date, 0, 1)
  const weekday = new Date(first + 'T12:00:00').getDay()
  const days = Number(monthDate(date, 0, 31).slice(8))
  return [...Array<string | null>(weekday).fill(null), ...Array.from({ length: days }, (_, i) => addDays(first, i))]
}

export function nextOccurrence(event: ManualEvent, completedDate: string): string {
  const rule = event.recurrence
  if (!rule) return ''
  const base = event.type === 'Maintenance' ? completedDate : event.date
  const anchor = event.type === 'Maintenance' ? Number(base.slice(8)) : event.anchorDay
  const after = (steps: number) => rule.unit === 'days' ? addDays(base, steps * rule.step) : monthDate(base, steps * rule.step, anchor)
  let next = after(1)
  if (event.type !== 'Maintenance' && completedDate >= base) {
    // Count date-only intervals without iterating over missed occurrences.
    const monthNumber = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7))
    const elapsed = rule.unit === 'days'
      ? (Date.parse(completedDate) - Date.parse(base)) / 86_400_000
      : monthNumber(completedDate) - monthNumber(base)
    const steps = Math.max(1, Math.floor(elapsed / rule.step))
    next = after(steps)
    if (/^\d{4}-\d{2}-\d{2}$/.test(next) && next <= completedDate) next = after(steps + 1)
  }
  return /^\d{4}-\d{2}-\d{2}$/.test(next) ? next : ''
}

type Entry = { id: string; date: string; title: string; type: EventType; itemId: string | null; equipmentName: string; done: boolean }
export type CalendarEntry = Entry & (
  { source: 'manual'; event: ManualEvent } |
  { source: 'purchase'; price: number | null } |
  { source: 'service'; service?: Service } |
  { source: 'scheduled'; item: Item }
)

export function purchaseSnapshot(item: Item): PurchaseHistory {
  return { id: crypto.randomUUID(), itemId: item.id, equipmentName: item.name, date: item.purchaseDate, price: item.purchasePrice }
}

export function calendarEntries(data: Data): CalendarEntry[] {
  const names = new Map(data.items.map(item => [item.id, item.name]))
  const blocked = new Set(data.items.filter(item => item.archived || item.status === 'Not Applicable').map(item => item.id))
  const entries: CalendarEntry[] = data.events.filter(event => event.completedDate || event.type !== 'Maintenance' ||
    !event.itemId || !blocked.has(event.itemId)).map(event => ({
    id: 'manual-' + event.id, date: event.date, title: event.title, type: event.type, itemId: event.itemId,
    equipmentName: names.get(event.itemId ?? '') ?? event.equipmentName, done: !!event.completedDate, source: 'manual', event,
  }))
  const serviceDates = new Set<string>()
  const purchase = (id: string, itemId: string | null, name: string, date: string, price: number | null) => {
    entries.push({ id, itemId, equipmentName: name, date, price, title: 'Equipment purchased', type: 'Purchase', done: true, source: 'purchase' })
  }
  for (const history of data.purchases) purchase('purchase-' + history.id, history.itemId, names.get(history.itemId ?? '') ?? history.equipmentName, history.date, history.price)
  for (const service of data.services) {
    serviceDates.add(service.itemId + ':' + service.date)
    entries.push({ id: 'service-' + service.id, date: service.date, title: 'Maintenance completed', type: 'Maintenance',
      itemId: service.itemId, equipmentName: names.get(service.itemId ?? '') ?? service.equipmentName ?? '', done: true, source: 'service', service })
  }
  for (const item of data.items) {
    const equipment = { itemId: item.id, equipmentName: item.name }
    if (item.purchaseDate) purchase('current-purchase-' + item.id, item.id, item.name, item.purchaseDate, item.purchasePrice)
    if (item.lastService && !serviceDates.has(item.id + ':' + item.lastService)) {
      entries.push({ ...equipment, id: 'last-service-' + item.id, date: item.lastService, title: 'Maintenance completed', type: 'Maintenance', done: true, source: 'service' })
    }
    if (item.nextService && !item.archived && item.status !== 'Not Applicable') {
      entries.push({ ...equipment, id: 'next-service-' + item.id, date: item.nextService, title: 'Scheduled maintenance', type: 'Maintenance', done: false, source: 'scheduled', item })
    }
  }
  return entries.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id))
}

export function applyService(item: Item, service: Service): Item {
  if (service.date < item.lastService) return item
  return { ...item, lastService: service.date, nextService: item.interval ? addDays(service.date, item.interval) : '' }
}
