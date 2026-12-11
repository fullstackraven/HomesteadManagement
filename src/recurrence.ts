import { addDays, type EventFields, type LegacyEvent, type EventScope, type ManualEvent, type OccurrenceException } from './model'
import { monthDate, ordinalWeekdayDate } from './dates'

export type DateRange = { from: string; to: string }
export type Occurrence = {
  index: number; scheduledDate: string; event: EventFields
  status: 'scheduled' | 'projected' | 'completed' | 'skipped'
  completedDate?: string; completionNotes?: string; serviceId?: string
}
const datePattern = /^\d{4}-\d{2}-\d{2}$/
const monthNumber = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7))

export function eventFields(event: EventFields): EventFields {
  const { title, type, date, notes, itemId, equipmentName } = event
  return { title, type, date, notes, itemId, equipmentName, ...(event.documentedTreatment && { documentedTreatment: true as const }),
    ...(event.documentedService && { documentedService: true as const }) }
}

export function migrateEvent(event: LegacyEvent): ManualEvent {
  const recurrence = event.recurrence && {
    ...event.recurrence, basis: event.type === 'Maintenance' ? 'completion' as const : 'scheduled' as const, until: '', count: null,
  }
  return {
    ...eventFields(event), id: event.id, anchorDay: event.anchorDay, recurrence,
    cutoff: event.completedDate ? 0 : null,
    exceptions: event.completedDate ? [{ index: 0, scheduledDate: event.date, kind: 'complete', event: eventFields(event),
      completedDate: event.completedDate, completionNotes: '' }] : [],
  }
}

export function reviseSeries(draft: ManualEvent, original: ManualEvent, index: number, scope: EventScope): ManualEvent {
  if (scope !== 'future' || index === 0 || !original.recurrence) {
    return { ...draft, cutoff: original.cutoff, exceptions: original.exceptions }
  }
  return {
    ...draft, cutoff: original.cutoff === null ? null : Math.max(0, original.cutoff - index),
    exceptions: original.exceptions.filter(e => e.index > index).map(e => ({ ...e, index: e.index - index })),
  }
}

function schedule(series: ManualEvent) {
  const rule = series.recurrence
  const exceptions = new Map(series.exceptions.map(exception => [exception.index, exception]))
  const latest = rule?.basis === 'completion' ? series.exceptions.reduce<Extract<OccurrenceException, { kind: 'complete' }> | undefined>(
    (last, entry) => entry.kind === 'complete' && (!last || entry.index > last.index) ? entry : last, undefined) : undefined
  const base = latest?.completedDate ?? series.date
  const first = latest ? latest.index + 1 : 0
  const anchor = latest ? Number(base.slice(8)) : series.anchorDay
  const limit = Math.min(series.cutoff ?? Infinity, rule?.count ?? Infinity, rule ? Infinity : 1)
  function dateAt(index: number): string {
    if (index < first || index >= limit) return ''
    if (index === 0) return series.date
    if (!rule || !Number.isInteger(rule.step) || rule.step < 1 || rule.step > 36525) return ''
    const offset = (index - (latest?.index ?? 0)) * rule.step
    const date = rule.monthlyWeekday ? ordinalWeekdayDate(base, offset, rule.monthlyWeekday) :
      rule.unit === 'months' ? monthDate(base, offset, anchor) : addDays(base, offset)
    return datePattern.test(date) && (!rule.until || date <= rule.until) ? date : ''
  }
  let pending = first
  if (rule?.basis === 'completion') {
    while (exceptions.get(pending)?.kind === 'delete' || exceptions.get(pending)?.kind === 'skip') pending++
  }
  function occurrence(index: number): Occurrence | undefined {
    const exception = exceptions.get(index)
    if (exception?.kind === 'complete') return { index, scheduledDate: exception.scheduledDate, event: exception.event,
      status: 'completed', completedDate: exception.completedDate, completionNotes: exception.completionNotes, serviceId: exception.serviceId }
    if (exception?.kind === 'skip' && index < limit) {
      return { index, scheduledDate: exception.scheduledDate, event: exception.event ?? { ...eventFields(series), date: exception.scheduledDate }, status: 'skipped' }
    }
    const scheduledDate = dateAt(index)
    if (!scheduledDate || exception?.kind === 'delete') return undefined
    const event = exception?.kind === 'override' ? exception.event : { ...eventFields(series), date: scheduledDate }
    return { index, scheduledDate, event,
      status: rule?.basis === 'completion' && index !== pending ? 'projected' : 'scheduled' }
  }
  function seek(from: string) {
    if (!rule || from <= base) return first
    const elapsed = rule.unit === 'days' ? (Date.parse(from) - Date.parse(base)) / 86_400_000 : monthNumber(from) - monthNumber(base)
    const index = Math.max(first, (latest?.index ?? 0) + Math.floor(elapsed / rule.step))
    const date = dateAt(index)
    return date && date < from ? index + 1 : index
  }
  return { exceptions, dateAt, occurrence, seek, pending }
}

export function occurrenceAt(series: ManualEvent, index: number) {
  return schedule(series).occurrence(index)
}

/** Seek directly to the requested window. A cap is useful for lists and previews. */
export function occurrences(series: ManualEvent, range: DateRange, cap = Infinity, pendingOnly = false, include: (event: EventFields) => boolean = () => true): Occurrence[] {
  const { exceptions, dateAt, occurrence, seek } = schedule(series)
  const inRange = (date: string) => date >= range.from && date <= range.to
  const results: Occurrence[] = []
  for (const index of exceptions.keys()) {
    const value = occurrence(index)
    if (value && include(value.event) && inRange(value.event.date) && (!pendingOnly || value.status === 'scheduled' || value.status === 'projected')) results.push(value)
  }
  const generatedLimit = include(series) ? cap : 0
  for (let index = seek(range.from), count = 0; count < generatedLimit; index++) {
    const date = dateAt(index)
    if (!date || date > range.to) break
    if (exceptions.has(index)) continue
    const value = occurrence(index)
    if (value && inRange(value.event.date)) { results.push(value); count++ }
  }
  return results.sort((a, b) => a.event.date.localeCompare(b.event.date) || a.index - b.index).slice(0, cap)
}

/** Count actionable dates without visiting each past occurrence of a fixed series. */
export function actionableOccurrences(
  series: ManualEvent, range: DateRange, include: (event: EventFields) => boolean,
) {
  const { exceptions, dateAt, occurrence, seek, pending } = schedule(series)
  const inRange = (date: string) => date >= range.from && date <= range.to
  if (series.recurrence?.basis === 'completion') {
    const next = occurrence(pending)
    return next?.status === 'scheduled' && inRange(next.event.date) && include(next.event)
      ? { count: 1, preview: [next] } : { count: 0, preview: [] }
  }

  const from = seek(range.from)
  let low = from
  let high = Math.max(from, seek(range.to) + 2)
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    const date = dateAt(middle)
    if (date && date <= range.to) low = middle + 1
    else high = middle
  }
  const end = low
  const includeBase = include(series)
  let count = includeBase && inRange(dateAt(from)) ? end - from : 0
  const preview: Occurrence[] = []
  for (const index of exceptions.keys()) {
    if (includeBase && inRange(dateAt(index))) count--
    const next = occurrence(index)
    if (next?.status === 'scheduled' && inRange(next.event.date) && include(next.event)) {
      count++
      preview.push(next)
    }
  }
  if (includeBase) {
    for (let index = from, added = 0; index < end && added < 3; index++) {
      if (exceptions.has(index)) continue
      const next = occurrence(index)
      if (next && inRange(next.event.date)) { preview.push(next); added++ }
    }
  }
  return { count, preview: preview.sort((a, b) => a.event.date.localeCompare(b.event.date) || a.index - b.index).slice(0, 3) }
}

export const weekdayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const ordinalNames = [[1, 'First'], [2, 'Second'], [3, 'Third'], [4, 'Fourth'], [-1, 'Last']] as const

export function recurrenceLabel(rule: ManualEvent['recurrence']) {
  if (!rule) return ''
  if (rule.monthlyWeekday) {
    const ordinal = ordinalNames.find(([key]) => key === rule.monthlyWeekday?.ordinal)?.[1] ?? ''
    const weekday = weekdayNames[rule.monthlyWeekday.weekday]
    return rule.step === 1 ? `Every ${ordinal.toLowerCase()} ${weekday} of the month` :
      `${ordinal} ${weekday} every ${rule.step} months`
  }
  if (rule.unit === 'months') {
    const label: Record<number, string> = { 1: 'Monthly', 3: 'Every three months', 6: 'Every six months', 12: 'Annually' }
    return label[rule.step] ?? 'Every ' + rule.step + ' months'
  }
  return rule.step === 7 ? 'Weekly' : rule.step === 1 ? 'Daily' : 'Every ' + rule.step + ' days'
}
