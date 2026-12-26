// Days are plain text like '2026-12-24'. They carry no time zone, so a task stays
// on the day you put it on, whichever device or country you open it in.

/** A day, like '2026-12-24'. */
export type Day = string
/** A month, like '2026-12'. */
export type Month = string

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function toDay(date: Date): Day {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function toDate(day: Day): Date {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(year!, month! - 1, date)
}

export function getToday(): Day {
  return toDay(new Date())
}

export function addDays(day: Day, count: number): Day {
  const date = toDate(day)
  date.setDate(date.getDate() + count)
  return toDay(date)
}

export function monthOf(day: Day): Month {
  return day.slice(0, 7)
}

export function addMonths(month: Month, count: number): Month {
  const date = toDate(`${month}-01`)
  date.setMonth(date.getMonth() + count)
  return monthOf(toDay(date))
}

/** A month with the ones before and after it, up to so many months away. */
export function monthsAround(month: Month, reach: number): Month[] {
  const months: Month[] = []
  for (let count = -reach; count <= reach; count++) months.push(addMonths(month, count))
  return months
}

/**
 * The weeks to draw for a month, each as its Sunday. Months run on from one another,
 * so a week that two of them share is only drawn once, with the later one. That way
 * every month starts with the week its 1st is in.
 */
export function weeksOf(month: Month): Day[] {
  const next = startOfWeek(`${addMonths(month, 1)}-01`)
  const weeks: Day[] = []
  for (let week = startOfWeek(`${month}-01`); week < next; week = addDays(week, 7)) weeks.push(week)
  return weeks
}

function startOfWeek(day: Day): Day {
  return addDays(day, -toDate(day).getDay())
}

export const FIRST_DAY = '2000-01-01'
export const LAST_DAY = '2099-12-31'

/** Whether a day exists and is within this century. '2026-02-30' and 'tomorrow' aren't. */
export function isRealDay(text: string): boolean {
  const isWritten = /^\d{4}-\d{2}-\d{2}$/.test(text) && toDay(toDate(text)) === text
  return isWritten && text >= FIRST_DAY && text <= LAST_DAY
}

export function isWeekend(day: Day): boolean {
  return toDate(day).getDay() % 6 === 0
}

const longDay = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
const longWeekday = new Intl.DateTimeFormat('en-US', { weekday: 'long' })
const shortMonth = new Intl.DateTimeFormat('en-US', { month: 'short' })
const longMonth = new Intl.DateTimeFormat('en-US', { month: 'long' })

/** 'Thursday, December 24' */
export function formatDay(day: Day): string {
  return longDay.format(toDate(day))
}

/** 'Thursday' */
export function weekdayName(day: Day): string {
  return longWeekday.format(toDate(day))
}

/** 'Jan' */
export function shortMonthName(day: Day): string {
  return shortMonth.format(toDate(day))
}

/** 'December' */
export function monthName(month: Month): string {
  return longMonth.format(toDate(`${month}-01`))
}
