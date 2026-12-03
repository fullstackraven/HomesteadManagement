import { expect, it } from 'vitest'
import { backup, parseBackup } from '../src/backup'
import { initialData, type ManualEvent } from '../src/model'
import { guidance, sources } from '../src/seasonal/guidance'
import { areas, classifications, defaultPlanner, periods } from '../src/seasonal/model'
import { annualStatus, filterGuidance } from '../src/seasonal/state'
import { currentSeason, seasonDate, stepSeason, validFrostDay } from '../src/seasonal/timing'

it('bundles 12 complete, independently keyed guidance periods', () => {
  expect(guidance).toHaveLength(240)
  expect(new Set(guidance.map(item => item.id)).size).toBe(240)
  expect(new Set(guidance.map(item => item.title.toLowerCase())).size).toBe(240)
  for (const period of periods) expect(guidance.filter(item => item.period === period)).toHaveLength(20)
  expect(new Set(guidance.map(item => item.area)).size).toBe(areas.length)
  for (const item of guidance) {
    expect(classifications).toContain(item.classification)
    expect(item.description && item.conditions).toBeTruthy()
    if (item.source) expect(new URL(sources[item.source].url).protocol).toBe('https:')
  }
})

it('shares the winter year across New Year and adjusts estimated dates by profile and frost', () => {
  const { preferences } = defaultPlanner()
  expect(currentSeason('2026-12-01', preferences)).toEqual({ period: 'Early Winter', year: 2027 })
  expect(currentSeason('2027-01-01', preferences)).toEqual({ period: 'Midwinter', year: 2027 })
  expect(currentSeason('2028-02-29', { ...preferences, spring: '02-29' }).year).toBe(2028)
  expect(validFrostDay('02-29')).toBe(true)
  expect(validFrostDay('02-30')).toBe(false)
  expect(seasonDate('Early Spring', 2027, { ...preferences, region: 'Southeast' }))
    .not.toEqual(seasonDate('Early Spring', 2027, { ...preferences, region: 'Northeast' }))
  expect(seasonDate('Early Spring', 2027, { ...preferences, spring: '05-20' }))
    .not.toEqual(seasonDate('Early Spring', 2027, preferences))
  expect(currentSeason('2027-06-07', { ...preferences, automatic: false, period: 'Late Fall' }).period).toBe('Late Fall')
  expect(stepSeason('Late Fall', 2027, 1)).toEqual({ period: 'Early Winter', year: 2028 })
  expect(stepSeason('Early Winter', 2028, -1)).toEqual({ period: 'Late Fall', year: 2027 })
})

it('combines period, text, activity settings and one-time custom years', () => {
  const filters = { period: '', area: 'enabled', query: 'FREEZ', enabled: ['Barn & Livestock'], year: 2027 }
  expect(filterGuidance(guidance, filters).map(item => item.id)).toContain('freeze-water')
  expect(filterGuidance(guidance, { ...filters, period: 'Midwinter', query: 'ZZZ' })).toEqual([])
  expect(filterGuidance(guidance, { ...filters, enabled: [] })).toEqual([])
  expect(filterGuidance([{ ...guidance[0], year: 2028 }], filters)).toEqual([])
})

it('derives linked schedule and completion without writing a second Calendar record', () => {
  const planner = defaultPlanner()
  const event: ManualEvent = { id: 'event', title: 'Test', date: '2026-12-02', type: 'Other',
    seasonal: { id: 'freeze-water', year: 2027 }, notes: '', itemId: null, equipmentName: '', anchorDay: 2,
    recurrence: { unit: 'months', step: 12, basis: 'scheduled', count: null, until: '' }, exceptions: [], cutoff: null }
  expect(annualStatus(planner, [event], 'freeze-water', 2027)).toMatchObject({ status: 'Scheduled', date: '2026-12-02' })
  expect(annualStatus(planner, [event], 'freeze-water', 2028)).toMatchObject({ status: 'Scheduled', date: '2027-12-02' })
  const moved = { ...event, date: '2027-12-03' }
  expect(annualStatus(planner, [moved], 'freeze-water', 2027)).toMatchObject({ status: 'Scheduled', date: '2027-12-03' })
  const completed: ManualEvent = { ...event, exceptions: [{ kind: 'complete', index: 0, scheduledDate: event.date,
    event, completedDate: '2026-12-04', completionNotes: '' }] }
  expect(annualStatus(planner, [completed], 'freeze-water', 2027)).toMatchObject({ status: 'Completed', date: '2026-12-04' })
  expect(annualStatus(planner, [], 'freeze-water', 2027)).toEqual({ status: 'Not started' })
  planner.history.push({ id: 'freeze-water', year: 2027, status: 'Skipped', date: '2026-12-05' })
  expect(annualStatus(planner, [], 'freeze-water', 2027)).toMatchObject({ status: 'Skipped' })
  expect(annualStatus(planner, [], 'freeze-water', 2028)).toMatchObject({ status: 'Not started' })
})

it('exports personal data, validates it, and upgrades version 9 downloads', () => {
  const data = initialData()
  data.planner.custom.push({ ...guidance[0], id: 'custom:mine', itemId: data.items[0].id, year: 2027 })
  data.planner.hidden.push(guidance[2].id)
  data.planner.notes[guidance[0].id] = 'Check the north paddock too'
  expect(parseBackup(JSON.stringify(backup(data)))).toEqual(data)
  const legacy = { ...backup(data), schemaVersion: 9, planner: undefined }
  expect(parseBackup(JSON.stringify(legacy)).planner).toEqual(defaultPlanner())
  data.planner.custom[0].itemId = 'gone'
  expect(parseBackup(JSON.stringify(backup(data))).planner.custom[0].itemId).toBeNull()
})

it('retains a skipped link and attributes a rescheduled recurring occurrence to its scheduled year', () => {
  const planner = defaultPlanner()
  const event: ManualEvent = { id: 'event', title: 'Test', date: '2025-11-30', type: 'Other',
    seasonal: { id: 'freeze-water', year: 2025 }, notes: '', itemId: null, equipmentName: '', anchorDay: 30,
    recurrence: { unit: 'months', step: 12, basis: 'scheduled', count: 2, until: '' }, cutoff: null, exceptions: [] }
  event.exceptions.push({ kind: 'skip', index: 1, scheduledDate: '2026-11-30', event: { ...event, date: '2026-12-02' } })
  planner.history.push({ id: 'freeze-water', year: 2026, status: 'Completed', date: '2026-11-29' })
  expect(annualStatus(planner, [event], 'freeze-water', 2026)).toMatchObject({
    status: 'Skipped', option: { eventId: 'manual-event-1' }, direct: { status: 'Completed' },
  })
  expect(annualStatus(planner, [event], 'freeze-water', 2027)).toEqual({ status: 'Not started' })
})
