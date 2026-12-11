import { addDays, localDate, type MonthlyWeekday } from './model'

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


export function ordinalWeekdayDate(date: string, offset: number, { ordinal, weekday }: MonthlyWeekday) {
  const target = new Date(date.slice(0, 7) + '-01T00:00:00Z')
  target.setUTCMonth(target.getUTCMonth() + offset + (ordinal === -1 ? 1 : 0), ordinal === -1 ? 0 : 1)
  const difference = (weekday - target.getUTCDay() + 7) % 7
  target.setUTCDate(target.getUTCDate() + (ordinal === -1 ? -((7 - difference) % 7) : difference + 7 * (ordinal - 1)))
  return target.getUTCFullYear() >= 0 && target.getUTCFullYear() <= 9999 ? target.toISOString().slice(0, 10) : ''
}

export function suggestedMonthlyWeekday(date: string): MonthlyWeekday {
  const value = new Date(date + 'T00:00:00Z')
  const ordinal = Math.ceil(value.getUTCDate() / 7)
  return Number.isNaN(ordinal) ? { ordinal: 1, weekday: 0 } :
    { ordinal: (ordinal === 5 ? -1 : ordinal) as MonthlyWeekday['ordinal'], weekday: value.getUTCDay() as MonthlyWeekday['weekday'] }
}
