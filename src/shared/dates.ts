import type { Run } from './richtext'

/*
 * Dates live in the text of a line, always written the same way: "Tue 5 Jan 2027". The text is the only record of the
 * date, so it cannot disagree with anything else, and it survives copying, exports and older versions of the app.
 */
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAY_MS = 86_400_000
/** With no year, a date this recent is taken as just gone rather than nearly a year away. */
const JUST_GONE = 30
export const MAX_WARN_DAYS = 60

/** A calendar day as YYYY-MM-DD, with no time or time zone. */
export type Day = string
const pad = (n: number) => String(n).padStart(2, '0')
const stamp = (day: Day) => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10))
/** Today where the reader is. */
export const today = (now = new Date()): Day => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
export const daysBetween = (a: Day, b: Day) => Math.round((stamp(b) - stamp(a)) / DAY_MS)
export const addDays = (day: Day, n: number): Day => new Date(stamp(day) + n * DAY_MS).toISOString().slice(0, 10)
export const isDay = (value: string) => /^(19|20)\d\d-\d\d-\d\d$/.test(value) && makeDay(+value.slice(0, 4), +value.slice(5, 7), +value.slice(8, 10)) === value
export const formatDay = (day: Day) => `${DAYS[new Date(stamp(day)).getUTCDay()]} ${+day.slice(8, 10)} ${MONTHS[+day.slice(5, 7) - 1]} ${day.slice(0, 4)}`

/** Null for dates that do not exist, such as 31 February. */
function makeDay(year: number, month: number, date: number): Day | null {
  const d = new Date(Date.UTC(year, month - 1, date))
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === date ? `${year}-${pad(month)}-${pad(date)}` : null
}
function withoutYear(month: number, date: number, now: Day): Day | null {
  const year = +now.slice(0, 4)
  // Up to eight years ahead, because 29 February can be that far off.
  for (let y = year - 1; y <= year + 8; y++) {
    const day = makeDay(y, month, date)
    if (day && daysBetween(now, day) >= -JUST_GONE) return day
  }
  return null
}

const WEEKDAY = '(?:(?:mon|tues?|wed(?:s|nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?,?\\s+)?'
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\b'
const YEAR = '((?:19|20)\\d\\d)'
const DATE = '(\\d{1,2})'
const PATTERN = new RegExp(
  `(?<![\\w/.:@#+$£€-])(?:${WEEKDAY}(?:${DATE}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}(?:,?\\s+${YEAR})?|${DATE}/${DATE}(?:/(\\d{4}|\\d\\d))?|${DATE}([-.])${DATE}\\8${YEAR}|${MONTH}\\s+${DATE}(?:st|nd|rd|th)?(?:,?\\s+${YEAR})?)|${YEAR}-(\\d\\d)-(\\d\\d))(?![\\w/%]|[-.:]\\d)`, 'gi')

export interface FoundDate { from: number; to: number; day: Day; raw: string; tidy: boolean; /** More typing could still add a year. */ open: boolean }

/** Every date in a piece of text. Day comes before month. */
export function findDates(text: string, now = today()): FoundDate[] {
  // Most lines have no digits at all.
  if (!/\d/.test(text)) return []
  const out: FoundDate[] = []
  for (const g of text.matchAll(PATTERN)) {
    const raw = g[0]
    const rest = text.slice(g.index + raw.length)
    const word = g[2] ?? g[11]
    const year = g[3] ?? g[6] ?? g[10] ?? g[13] ?? g[14]
    let date: number, month: number
    if (word) { date = +(g[1] ?? g[12])!; month = MONTHS.findIndex(m => word.toLowerCase().startsWith(m.toLowerCase())) + 1 }
    else if (g[4]) { date = +g[4]; month = +g[5]! }
    else if (g[7]) { date = +g[7]; month = +g[9]! }
    else { date = +g[16]!; month = +g[15]! }
    if (raw === '24/7') continue
    if (word && !year) {
      // "5 may come" and "2 march past" are not dates. Neither is a year that is still being typed.
      if (/^(may|march)$/.test(word) && (g[11] || /^\s+[a-z]/i.test(rest))) continue
      if (/^,?\s+(\d{2,3}\s*$|\d{4})/.test(rest)) continue
    }
    const day = year ? makeDay(year.length === 2 ? 2000 + +year : +year, month, date) : withoutYear(month, date, now)
    if (!day) continue
    out.push({ from: g.index, to: g.index + raw.length, day, raw, tidy: raw === formatDay(day), open: !!word && !year && /^[\s,]*\d{0,4}$/.test(rest) })
  }
  return out
}
/** Only dates already written the standard way. These are the ones shown as dates. */
export const tidyDates = (text: string) => findDates(text).filter(d => d.tidy)

/** Rewrites the dates in new text the standard way, leaving links alone. */
export const formatRuns = (runs: Run[], now = today()): Run[] => runs.map(run => {
  if (run.marks?.link) return run
  let text = run.text
  for (const d of findDates(text, now).reverse()) text = text.slice(0, d.from) + formatDay(d.day) + text.slice(d.to)
  return text === run.text ? run : { ...run, text }
})

export interface Nearness { level: 'far' | 'soon' | 'today' | 'late'; /** Said in words as well as colour. */ note: string }
/** How close a date is. `settled` is for finished work, which needs no warning. */
export function nearness(day: Day, now: Day, warnDays: number, settled: boolean): Nearness {
  const left = daysBetween(now, day)
  if (settled || left > warnDays) return { level: 'far', note: '' }
  if (left === 0) return { level: 'today', note: 'today' }
  if (left < 0) return { level: 'late', note: left === -1 ? '1 day over' : `${-left} days over` }
  return { level: 'soon', note: left === 1 ? 'tomorrow' : `in ${left} days` }
}
