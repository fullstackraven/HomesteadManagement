import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { backup, parseBackup, validEvent } from '../src/backup'
import { ordinalWeekdayDate, suggestedMonthlyWeekday } from '../src/dates'
import { initialData, type ManualEvent, type MonthlyWeekday } from '../src/model'
import { actionableOccurrences, occurrenceAt, occurrences, recurrenceLabel } from '../src/recurrence'
import { InventoryDatabase } from '../src/storage'

function series(date: string, ordinal: MonthlyWeekday['ordinal'], weekday: MonthlyWeekday['weekday'], step = 1): ManualEvent {
  return {
    id: 'ordinal', title: 'Check gates', type: 'Other', date, notes: '', itemId: null, equipmentName: '',
    anchorDay: Number(date.slice(8)), cutoff: null, exceptions: [],
    recurrence: { unit: 'months', basis: 'scheduled', step, count: null, until: '', monthlyWeekday: { ordinal, weekday } },
  }
}

const dates = (event: ManualEvent, count: number) =>
  occurrences(event, { from: event.date, to: '9999-12-31' }, count).map(row => row.scheduledDate)

it('uses the selected ordinal and month interval across calendar boundaries', () => {
  expect(dates(series('2026-12-17', 3, 4), 6)).toEqual([
    '2026-12-17', '2027-01-21', '2027-02-18', '2027-03-18', '2027-04-15', '2027-05-20',
  ])
  expect(dates(series('2027-01-04', 1, 1), 4)).toEqual(['2027-01-04', '2027-02-01', '2027-03-01', '2027-04-05'])
  expect(dates(series('2027-01-29', -1, 5), 4)).toEqual(['2027-01-29', '2027-02-26', '2027-03-26', '2027-04-30'])
  const quarterly = series('2027-01-03', 1, 0, 3)
  expect(dates(quarterly, 4)).toEqual(['2027-01-03', '2027-04-04', '2027-07-04', '2027-10-03'])
  expect(recurrenceLabel(quarterly.recurrence)).toBe('First Sunday every 3 months')
})

it('distinguishes Fourth from Last and handles leap years and distant windows', () => {
  expect(suggestedMonthlyWeekday('2027-01-29')).toEqual({ ordinal: -1, weekday: 5 })
  expect(suggestedMonthlyWeekday('2027-02-26')).toEqual({ ordinal: 4, weekday: 5 })
  expect(ordinalWeekdayDate('2024-02-01', 0, { ordinal: -1, weekday: 4 })).toBe('2024-02-29')
  expect(ordinalWeekdayDate('2025-02-01', 0, { ordinal: -1, weekday: 4 })).toBe('2025-02-27')
  expect(dates(series('2027-01-22', 4, 5), 1)).toEqual(['2027-01-22'])
  const event = series('2000-01-03', 1, 1)
  const range = { from: '9000-01-01', to: '9000-12-31' }
  expect(occurrences(event, range)).toHaveLength(12)
  expect(actionableOccurrences(event, range, () => true).count).toBe(12)
})

it('validates alignment and scheduled basis and respects occurrence limits and end dates', () => {
  const event = series('2026-12-17', 3, 4)
  const rule = event.recurrence!
  expect(validEvent(event)).toBe(true)
  expect(validEvent({ ...event, date: '2026-12-18' })).toBe(false)
  expect(validEvent({ ...event, recurrence: { ...rule, basis: 'completion' } })).toBe(false)
  expect(validEvent({ ...event, recurrence: { ...rule, unit: 'days' } })).toBe(false)
  expect(validEvent({ ...event, recurrence: { ...rule, monthlyWeekday: { ordinal: 5, weekday: 4 } } })).toBe(false)
  expect(dates({ ...event, recurrence: { ...rule, count: 2 } }, 6)).toEqual(['2026-12-17', '2027-01-21'])
  expect(dates({ ...event, recurrence: { ...rule, until: '2027-02-17' } }, 6)).toEqual(['2026-12-17', '2027-01-21'])
  const exported = backup({ ...initialData(), events: [event] })
  expect(parseBackup(JSON.stringify(exported)).events).toEqual([event])
  const legacy = { ...event, recurrence: { ...rule, monthlyWeekday: undefined } }
  expect(dates(parseBackup(JSON.stringify({ ...exported, schemaVersion: 17, events: [legacy] })).events[0], 3))
    .toEqual(['2026-12-17', '2027-01-17', '2027-02-17'])
})

it('preserves ordinal history through completion, skip, overrides, splitting and deletion', async () => {
  const db = new InventoryDatabase(crypto.randomUUID())
  try {
    await db.initialize()
    const event = series('2022-12-15', 3, 4)
    await db.saveEvent(event)
    const from = async () => (await db.events.get(event.id))!
    await db.completeEvent(event.id, 0, '2022-12-16', '', false, '2022-12-15')
    expect(occurrenceAt(await from(), 1)?.scheduledDate).toBe('2023-01-19')
    await db.removeEvent(event.id, 1, 'one', true)
    expect(occurrenceAt(await from(), 1)?.status).toBe('skipped')
    await db.reopenEvent(event.id, 1, '2023-01-19')
    expect(occurrenceAt(await from(), 1)?.status).toBe('scheduled')
    await db.editEvent(event.id, 1, 'one', { ...event, date: '2023-01-20', recurrence: null })
    expect(occurrenceAt(await from(), 1)?.event.date).toBe('2023-01-20')
    const change = series('2022-12-30', -1, 5)
    await expect(db.editEvent(event.id, 2, 'series', change)).rejects.toThrow(/occurrence history/)
    const future = series('2023-02-24', -1, 5)
    await db.editEvent(event.id, 2, 'future', future)
    const original = await from()
    expect(occurrenceAt(original, 0)?.completedDate).toBe('2022-12-16')
    expect(occurrenceAt(original, 1)?.event.date).toBe('2023-01-20')
    expect(occurrenceAt(original, 2)).toBeUndefined()
    const successor = (await db.events.toArray()).find(row => row.id !== event.id)!
    expect(dates(successor, 2)).toEqual(['2023-02-24', '2023-03-31'])
    await db.removeEvent(successor.id, 1, 'future')
    const snapshot = parseBackup(JSON.stringify(backup(await db.read())))
    await db.replace(snapshot)
    expect(dates((await db.events.get(successor.id))!, 6)).toEqual(['2023-02-24'])
  } finally {
    await db.delete()
  }
})
