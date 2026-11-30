import { addDays, localDate } from './model'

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

