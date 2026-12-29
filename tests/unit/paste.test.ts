// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { count, lineText, parseHtml, parseText, plan, suggest, type Options } from '../../src/shared/paste'

const all: Options = { mode: 'one', tasks: false, formatting: true }
const shape = (plans: ReturnType<typeof plan>) => plans.map(p => [p.heading.runs!.map(r => r.text).join(''), ...p.items.map(i => `${'>'.repeat(i.depth)}${i.kind === 'section' ? '#' : ''}${i.type === 'task' ? (i.done ? '[x]' : '[ ]') : ''}${i.runs!.map(r => r.text).join('')}`)])

describe('plain text', () => {
  it('turns six lines into six bubbles', () => {
    const lines = parseText('one\ntwo\r\nthree\n\nfour\nfive\nsix\n')
    expect(suggest(lines)).toBe('many')
    expect(shape(plan(lines, { ...all, mode: 'many' }))).toEqual([['one'], ['two'], ['three'], ['four'], ['five'], ['six']])
  })
  it('reads headings, lists, indentation and checkboxes', () => {
    const lines = parseText('# Website\n## Design\n- [ ] Review homepage\n    - Fonts\n1. First\n2. Second\n# Outreach\n\t[x] Call clinics')
    expect(lines.map(l => [l.heading, l.list, l.depth, l.task?.done ?? null])).toEqual([[1, 'none', 0, null], [2, 'none', 0, null], [0, 'none', 0, false], [0, 'bullet', 1, null], [0, 'number', 0, null], [0, 'number', 0, null], [1, 'none', 0, null], [0, 'none', 1, true]])
    const plans = plan(lines, { ...all, mode: 'many' })
    expect(shape(plans)).toEqual([['Website', '#Design', '>[ ]Review homepage', '>>Fonts', '>First', '>Second'], ['Outreach', '>[x]Call clinics']])
    expect(count(plans)).toEqual({ bubbles: 2, sections: 1, items: 5, tasks: 2 })
  })
  it('does not mistake ordinary text for a list', () => {
    expect(parseText('-5 degrees\n2024 budget\n3.5 hours\n#hashtag').every(l => l.list === 'none' && !l.heading)).toBe(true)
  })
  it('links web addresses and leaves the full stop out', () => {
    expect(parseText('See https://example.com/a?b=1.')[0]!.runs).toEqual([{ text: 'See ' }, { text: 'https://example.com/a?b=1', marks: { link: { href: 'https://example.com/a?b=1' } } }, { text: '.' }])
  })
  it('can keep everything in one note, or make every line a task', () => {
    const lines = parseText('Plan\na\nb')
    expect(shape(plan(lines, { ...all, mode: 'note' }))).toEqual([['Plan\na\nb']])
    expect(shape(plan(lines, { ...all, tasks: true }))).toEqual([['Plan', '[ ]a', '[ ]b']])
  })
})

describe('web and document content', () => {
  it('keeps structure and formatting', () => {
    const lines = parseHtml('<h1>Plan</h1><p>Some <b>bold</b> and <a href="https://example.com/">link</a></p><ul><li>One<ol><li>Deep</li></ol></li><li><input type="checkbox" checked> Done</li></ul>')
    expect(lines.map(l => [lineText(l), l.heading, l.list, l.depth])).toEqual([['Plan', 1, 'none', 0], ['Some bold and link', 0, 'none', 0], ['One', 0, 'bullet', 0], ['Deep', 0, 'number', 1], ['Done', 0, 'none', 0]])
    expect(lines[1]!.runs.map(r => Object.keys(r.marks ?? {}))).toEqual([[], ['bold'], [], ['link']])
    expect(lines[4]!.task).toEqual({ done: true })
  })
  it('treats scripts and unsafe links as nothing', () => {
    const lines = parseHtml('<p>Hi <a href="javascript:alert(1)">there</a><script>alert(1)</script><img src=x onerror=alert(1)></p>')
    expect(lines).toHaveLength(1)
    expect(lineText(lines[0]!)).toBe('Hi there')
    expect(lines[0]!.runs.some(r => r.marks?.link)).toBe(false)
  })
  it('can drop formatting', () => expect(plan(parseHtml('<p><b>x</b></p>'), { ...all, formatting: false })[0]!.heading.runs).toEqual([{ text: 'x' }]))
  it('gives a list under a plain line to that line', () => {
    const lines = parseText('Website\n- Homepage\n  - Fonts\nEvents\n1. Venue')
    expect(suggest(lines)).toBe('many')
    expect(shape(plan(lines, { ...all, mode: 'many' }))).toEqual([['Website', 'Homepage', '>Fonts'], ['Events', 'Venue']])
  })
})
