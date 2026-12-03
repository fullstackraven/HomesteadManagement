import type { ManualEvent } from '../model'
import { occurrenceAt, occurrences } from '../recurrence'
import { areas, classifications, periods, profiles, type PlannerData, type Recommendation } from './model'
import { validFrostDay } from './timing'

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown): value is string => typeof value === 'string'
const member = (value: unknown, values: readonly string[]) => text(value) && values.includes(value)
export const validSeasonYear = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1901 && value <= 9998

export function validPlanner(value: unknown, date: (value: unknown) => boolean): value is PlannerData {
  if (!object(value) || !object(value.preferences)) return false
  const p = value.preferences
  return member(p.region, Object.keys(profiles)) && text(p.spring) && (!p.spring || validFrostDay(p.spring)) &&
    text(p.fall) && (!p.fall || validFrostDay(p.fall)) && typeof p.automatic === 'boolean' && member(p.period, periods) &&
    Array.isArray(p.enabled) && p.enabled.every(area => member(area, areas)) &&
    Array.isArray(value.custom) && value.custom.every(task => object(task) && text(task.id) && task.id.startsWith('custom:') &&
      text(task.title) && !!task.title.trim() && text(task.description) && text(task.conditions) &&
      member(task.period, periods) && member(task.area, areas) && member(task.classification, classifications) &&
      typeof task.actionable === 'boolean' && Array.isArray(task.tags) && task.tags.every(text) &&
      (task.year === undefined || validSeasonYear(task.year)) && (task.itemId == null || text(task.itemId)) &&
      (task.archived === undefined || typeof task.archived === 'boolean')) &&
    new Set(value.custom.map(task => task.id)).size === value.custom.length &&
    Array.isArray(value.history) && value.history.every(row => object(row) && text(row.id) &&
      validSeasonYear(row.year) && member(row.status, ['Completed', 'Skipped']) && date(row.date)) &&
    new Set(value.history.map(row => JSON.stringify([row.id, row.year]))).size === value.history.length &&
    Array.isArray(value.hidden) && value.hidden.every(text) && object(value.notes) && Object.values(value.notes).every(text) &&
    typeof value.libraryVersion === 'number' && Number.isSafeInteger(value.libraryVersion) && value.libraryVersion >= 1
}

export function annualStatus(planner: PlannerData, events: ManualEvent[], id: string, year: number) {
  const direct = planner.history.find(entry => entry.id === id && entry.year === year)
  const range = { from: (year - 1) + '-12-01', to: year + '-11-30' }
  const linked = events.filter(event => event.seasonal?.id === id)
  const options = linked.flatMap(event => {
    const entries = occurrences(event, range).filter(entry => entry.index !== 0 &&
      entry.scheduledDate >= range.from && entry.scheduledDate <= range.to)
    for (const exception of event.exceptions) {
      if (exception.index === 0 || exception.kind === 'delete' ||
          exception.scheduledDate < range.from || exception.scheduledDate > range.to ||
          entries.some(entry => entry.index === exception.index)) continue
      const entry = occurrenceAt(event, exception.index)
      if (entry) entries.push(entry)
    }
    const first = event.seasonal?.year === year ? occurrenceAt(event, 0) : undefined
    if (first) entries.push(first)
    return entries.filter(entry => entry.status !== 'projected')
      .map(entry => ({ entry, series: event, eventId: 'manual-' + event.id + '-' + entry.index }))
  }).sort((a, b) => a.entry.event.date.localeCompare(b.entry.event.date) || a.eventId.localeCompare(b.eventId))
  const option = options.find(option => option.entry.status === 'completed') ??
    options.find(option => option.entry.status === 'scheduled') ?? options[0]
  if (option) {
    const { entry } = option
    const status = entry.status === 'completed' ? 'Completed' : entry.status === 'skipped' ? 'Skipped' : 'Scheduled'
    return { status, date: entry.completedDate ?? entry.event.date, option, direct }
  }
  return direct ? { status: direct.status, date: direct.date, direct } : { status: 'Not started' }

}

export function filterGuidance(items: Recommendation[], { period, area, query, enabled, year }: {
  period: string; area: string; query: string; enabled: readonly string[]; year: number
}) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return items.filter(item => {
    if ((period && item.period !== period) || (item.year !== undefined && item.year !== year) ||
        (area === 'enabled' && !enabled.includes(item.area)) || (area !== 'enabled' && area && area !== item.area)) return false
    const searchable = [item.title, item.period, item.area, item.description, item.conditions, ...item.tags].join(' ').toLowerCase()
    return terms.every(term => searchable.includes(term))
  })
}
