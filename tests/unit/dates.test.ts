import { describe, expect, it } from 'vitest'
import { addDays, findDates, formatRuns, nearness, tidyDates } from '../../src/shared/dates'

const now = '2026-12-30'
const tidy = (text: string, at = now) => formatRuns([{ text }], at)[0]!.text

describe('dates', () => {
  it.each([
    ['5/1', 'Tue 5 Jan 2027'], ['5 Jan', 'Tue 5 Jan 2027'], ['5th january', 'Tue 5 Jan 2027'], ['Jan 5', 'Tue 5 Jan 2027'], ['January 5th, 2027', 'Tue 5 Jan 2027'],
    ['05/01/27', 'Tue 5 Jan 2027'], ['5/1/2027', 'Tue 5 Jan 2027'], ['5-1-2027', 'Tue 5 Jan 2027'], ['5.1.2027', 'Tue 5 Jan 2027'], ['2027-01-05', 'Tue 5 Jan 2027'],
    ['tuesday 5 jan', 'Tue 5 Jan 2027'], ['1st of March', 'Mon 1 Mar 2027'], ['28/12', 'Mon 28 Dec 2026'], ['1/6', 'Tue 1 Jun 2027'], ['29 Feb', 'Tue 29 Feb 2028'],
    ['Call by 5/1, then 12 Feb.', 'Call by Tue 5 Jan 2027, then Fri 12 Feb 2027.'], ['5 may', 'Wed 5 May 2027'], ['5 Jan 10am', 'Tue 5 Jan 2027 10am'],
    // A weekday that no longer matches, after someone edits the number.
    ['Tue 6 Jan 2027', 'Wed 6 Jan 2027'],
  ])('%s becomes %s', (typed, shown) => {
    expect(tidy(typed)).toBe(shown)
    expect(tidy(shown)).toBe(shown)
  })
  it.each(['open 24/7', '31/2', '13/13', '5 may come', '2 march past', 'v1.2.3', 'example.com/5/1', '50/100', '5/1%', '5 Jan 20', '5 Jan 202', '10 Downing', 'A5/12b', '1.5.2', '99/1', '5-7', '$5/1'])('%s is left alone', text => expect(tidy(text)).toBe(text))
  it('picks the year from the time of writing', () => {
    expect(tidy('28 Dec', '2027-01-02')).toBe('Mon 28 Dec 2026')
    expect(tidy('1 Oct', '2027-01-02')).toBe('Fri 1 Oct 2027')
  })
  it('leaves links alone and keeps other formatting', () => {
    expect(formatRuns([{ text: '5/1', marks: { link: { href: 'https://a.b' } } }, { text: ' 5/1', marks: { bold: {} } }], now)).toEqual([{ text: '5/1', marks: { link: { href: 'https://a.b' } } }, { text: ' Tue 5 Jan 2027', marks: { bold: {} } }])
  })
  it('knows when more typing could change a date', () => {
    expect(findDates('5 Jan ', now)[0]!.open).toBe(true)
    expect(findDates('5 Jan t', now)[0]!.open).toBe(false)
    expect(findDates('5/1 ', now)[0]!.open).toBe(false)
  })
  it('shows only dates written the standard way as dates', () => expect(tidyDates('5/1 and Tue 5 Jan 2027').map(d => d.day)).toEqual(['2027-01-05']))
  it('counts calendar days, whatever the clocks do', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01')
    expect(addDays('2026-09-26', 1)).toBe('2026-09-27')
    const at = (day: string, days = 3, settled = false) => nearness(day, now, days, settled)
    expect(at('2027-01-03')).toEqual({ level: 'far', note: '' })
    expect(at('2027-01-02')).toEqual({ level: 'soon', note: 'in 3 days' })
    expect(at('2026-12-31')).toEqual({ level: 'soon', note: 'tomorrow' })
    expect(at('2026-12-30')).toEqual({ level: 'today', note: 'today' })
    expect(at('2026-12-29')).toEqual({ level: 'late', note: '1 day over' })
    expect(at('2026-12-01', 3, true).level).toBe('far')
    expect(at('2026-12-31', 0).level).toBe('far')
    expect(at('2027-01-13', 14).level).toBe('soon')
  })
})
