// The interface is in English, so dates are too, whatever the device language is.
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const month = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric' })
const fullMonth = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' })
const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short' })
const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })

/** "2026-12-31" → "31 Dec 2026" */
export function formatDay(date: string): string {
  return format(day, `${date}T00:00`, date)
}

/** "2026-12" → "Dec 2026" */
export function formatMonth(yearMonth: string): string {
  return format(month, `${yearMonth}-01T00:00`, yearMonth)
}

/** "2026-12" → "December 2026" */
export function formatFullMonth(yearMonth: string): string {
  return format(fullMonth, `${yearMonth}-01T00:00`, yearMonth)
}

/** "2026-12-31" → "Thu" */
export function formatWeekday(date: string): string {
  return format(weekday, `${date}T00:00`, '')
}

/** ISO timestamp → "today at 14:05" or "31 Dec 2026 at 14:05", in local time */
export function formatMoment(timestamp: string): string {
  const date = format(day, timestamp, '')
  if (!date) return 'some time ago'
  const isToday = date === format(day, new Date().toISOString(), '')
  return `${isToday ? 'today' : date} at ${format(time, timestamp, '')}`
}

function format(formatter: Intl.DateTimeFormat, iso: string, fallback: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? fallback : formatter.format(date)
}

/** A moment as local calendar date, YYYY-MM-DD, and local time, HH:MM:SS. */
export function localMoment(moment = new Date()): { date: string; time: string } {
  const join = (separator: string, ...parts: number[]) =>
    parts.map((n) => String(n).padStart(2, '0')).join(separator)
  return {
    date: join('-', moment.getFullYear(), moment.getMonth() + 1, moment.getDate()),
    time: join(':', moment.getHours(), moment.getMinutes(), moment.getSeconds()),
  }
}

/** Today as a local calendar date, YYYY-MM-DD. */
export function today(): string {
  return localMoment().date
}

/** 1, "tick" → "1 tick"; 2, "tick" → "2 ticks" */
export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}
