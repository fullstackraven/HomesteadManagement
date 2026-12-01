import { periods, profiles, seasonIndex, type Period, type SeasonalPreferences } from './model'

const dayMs = 86400000
const ordinal = (year: number, md: string) => Date.parse(year + '-' + md + 'T00:00:00Z') / dayMs
export function validFrostDay(value: string) {
  if (!/^\d\d-\d\d$/.test(value)) return false
  const day = new Date('2000-' + value + 'T00:00:00Z')
  return Number.isFinite(+day) && day.toISOString().slice(5, 10) === value
}
export function seasonStarts(year: number, prefs: SeasonalPreferences) {
  const [presetSpring, presetFall] = profiles[prefs.region]
  const spring = (prefs.spring || presetSpring).replace(/^02-29$/, year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? '02-29' : '02-28')
  const fall = (prefs.fall || presetFall).replace(/^02-29$/, '02-28')
  const lower = (a: number, b: number) => Math.min(a, b)
  const upper = (a: number, b: number) => Math.max(a, b)
  const springOffset = lower(22, upper(-22, ordinal(year, spring) - ordinal(year, '05-01')))
  const fallOffset = lower(19, upper(-19, ordinal(year, fall) - ordinal(year, '10-15')))
  return [
    ordinal(year - 1, '12-01'), ordinal(year, '01-01'), ordinal(year, '02-01'),
    ...['03-01','04-01','05-01'].map(md => ordinal(year, md) + springOffset),
    ordinal(year, '06-01') + Math.round(springOffset / 3), ordinal(year, '07-01'), ordinal(year, '08-01'),
    ...['09-01','10-01','11-01'].map(md => ordinal(year, md) + fallOffset),
  ]
}
export const seasonalYear = (date: string) => Number(date.slice(0, 4)) + Number(date.slice(5, 7) === '12')
export function currentSeason(date: string, prefs: SeasonalPreferences) {
  const year = seasonalYear(date)
  const today = ordinal(Number(date.slice(0, 4)), date.slice(5))
  const index = seasonStarts(year, prefs).filter(start => start <= today).length - 1
  return { year, period: prefs.automatic ? periods[index] : prefs.period }
}
export function stepSeason(period: Period, year: number, delta: -1 | 1) {
  const next = seasonIndex(period) + delta
  return { period: periods[(next + 12) % 12], year: year + (next < 0 ? -1 : next >= 12 ? 1 : 0) }
}
export function seasonDate(period: Period, year: number, prefs: SeasonalPreferences) {
  return new Date(seasonStarts(year, prefs)[seasonIndex(period)] * dayMs).toISOString().slice(0, 10)
}
