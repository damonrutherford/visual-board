import type { PlannedBubble, PlannedItem } from './model'
import { plain, safeHref, type Marks, type Run } from './richtext'

/** One line of pasted content. Image import will produce the same thing. */
export interface Line { runs: Run[]; depth: number; heading: number; list: 'none' | 'bullet' | 'number'; task: null | { done: boolean } }
export type Mode = 'one' | 'many' | 'note'

const tidy = (runs: Run[]): Run[] => {
  const out = runs.filter(r => r.text).map(r => ({ ...r }))
  if (out[0]) out[0].text = out[0].text.trimStart()
  const last = out.at(-1)
  if (last) last.text = last.text.trimEnd()
  return out.filter(r => r.text)
}
export const lineText = (line: Line) => line.runs.map(r => r.text).join('')

const HEADING = /^(#{1,6})\s+(?=\S)/
const BULLET = /^[-*+•◦▪–]\s+(?=\S)/
const NUMBER = /^\d{1,3}[.)]\s+(?=\S)/
const BOX = /^(\[[ xX]?\]|☐|☑|☒|✓|✔)\s*(?=\S)/
const LINK = /https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]']/g

function linkify(text: string): Run[] {
  const runs: Run[] = []
  let from = 0
  for (const m of text.matchAll(LINK)) {
    const href = safeHref(m[0])
    if (!href) continue
    if (m.index > from) runs.push({ text: text.slice(from, m.index) })
    runs.push({ text: m[0], marks: { link: { href } } })
    from = m.index + m[0].length
  }
  if (from < text.length) runs.push({ text: text.slice(from) })
  return runs
}

export function parseText(source: string): Line[] {
  const rows = source.replace(/\r\n?/g, '\n').split('\n').filter(r => r.trim())
  const widths = rows.map(r => r.match(/^[\t ]*/)![0].replace(/\t/g, '    ').length)
  // Indentation is read relative to the lines above, so two spaces, four spaces and tabs all work.
  const levels: number[] = []
  return rows.map((row, i) => {
    const width = widths[i]!
    while (levels.length && levels.at(-1)! >= width) levels.pop()
    const depth = levels.length
    levels.push(width)
    let text = row.trim()
    const heading = text.match(HEADING)?.[1]?.length ?? 0
    if (heading) text = text.replace(HEADING, '')
    const list = !heading && BULLET.test(text) ? 'bullet' : !heading && NUMBER.test(text) ? 'number' : 'none'
    if (list !== 'none') text = text.replace(list === 'bullet' ? BULLET : NUMBER, '')
    const box = text.match(BOX)
    if (box) text = text.replace(BOX, '')
    return { runs: linkify(text), depth: heading ? 0 : depth, heading, list: box ? 'none' : list, task: box ? { done: !/^(\[ ?\]|☐)$/.test(box[1]!) } : null }
  })
}

const BLOCKS = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'BLOCKQUOTE', 'PRE', 'TR', 'TABLE', 'TBODY', 'THEAD', 'DL', 'DT', 'DD', 'FIGURE', 'HR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI'])
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'IFRAME', 'OBJECT', 'SVG', 'HEAD', 'TITLE'])

/** Reads the clipboard's HTML as inert data. Nothing from it is ever inserted into the page. */
export function parseHtml(html: string): Line[] {
  const root = new DOMParser().parseFromString(html, 'text/html').body
  const lines: Line[] = []
  let current: Line | null = null
  const end = () => {
    if (current) {
      current.runs = tidy(current.runs)
      const first = current.runs[0]
      const box = first?.text.match(BOX)
      if (first && box && !current.task) {
        current.task = { done: !/^(\[ ?\]|☐)$/.test(box[1]!) }
        first.text = first.text.replace(BOX, '')
        current.list = 'none'
      }
      if (current.runs.length) lines.push(current)
    }
    current = null
  }
  const visit = (node: Node, marks: Marks, ctx: { depth: number; heading: number; list: Line['list'] }) => {
    const line = () => (current ??= { runs: [], depth: Math.max(0, ctx.depth), heading: ctx.heading, list: ctx.list, task: null })
    if (node.nodeType === 3) {
      const text = (node.nodeValue ?? '').replace(/[\s\u00a0]+/g, ' ')
      if (!text || (text === ' ' && !current)) return
      line().runs.push(Object.keys(marks).length ? { text, marks } : { text })
      return
    }
    if (node.nodeType !== 1) return
    const el = node as HTMLElement
    const tag = el.tagName.toUpperCase()
    if (SKIP.has(tag)) return
    if (tag === 'BR') { end(); return }
    if (tag === 'INPUT') {
      if (el.getAttribute('type') === 'checkbox') { line().task = { done: el.hasAttribute('checked') }; line().list = 'none' }
      return
    }
    const next: Marks = { ...marks }
    const css = el.style
    if (tag === 'STRONG' || tag === 'B' ? css.fontWeight !== 'normal' : Number(css.fontWeight) >= 600 || css.fontWeight === 'bold') next.bold = {}
    if (tag === 'EM' || tag === 'I' || css.fontStyle === 'italic') next.italic = {}
    if (tag === 'MARK') next.highlight = {}
    const href = tag === 'A' ? safeHref(el.getAttribute('href')) : null
    if (href) next.link = { href }
    const block = BLOCKS.has(tag)
    if (block) end()
    const inner = { ...ctx }
    if (/^H[1-6]$/.test(tag)) { inner.heading = Number(tag[1]); inner.depth = 0; inner.list = 'none'; delete next.bold }
    if (tag === 'UL' || tag === 'OL') { inner.depth = ctx.depth + 1; inner.list = tag === 'UL' ? 'bullet' : 'number' }
    for (const child of el.childNodes) visit(child, next, inner)
    if (tag === 'TD' || tag === 'TH') { if (current && el.nextElementSibling) (current as Line).runs.push({ text: ' ' }) }
    if (block) end()
  }
  visit(root, {}, { depth: -1, heading: 0, list: 'none' })
  end()
  return lines
}

/** Notes often put a list straight under a plain line without indenting it. For several bubbles, that list belongs to the line. */
const isLead = (l: Line) => l.depth === 0 && !l.heading && l.list === 'none' && !l.task
const hasLeads = (lines: Line[]) => lines.every(l => !l.heading) && isLead(lines[0]!) && lines.some(l => l.depth === 0 && !isLead(l))

export interface Options { mode: Mode; tasks: boolean; formatting: boolean }

/** Turns lines into the bubbles that would be created. The preview and the result both come from here. */
export function plan(lines: Line[], { mode, tasks, formatting }: Options): PlannedBubble[] {
  if (!lines.length) return []
  const runsFor = (line: Line) => (formatting ? line.runs : plain(lineText(line)))
  if (mode === 'note') {
    const runs = lines.flatMap((line, i) => [...(i ? [{ text: '\n' }] : []), ...runsFor(line)])
    return [{ heading: { runs }, items: [] }]
  }
  if (mode === 'many' && hasLeads(lines)) lines = lines.map(l => (isLead(l) ? l : { ...l, depth: l.depth + 1 }))
  const top = Math.min(...lines.map(l => l.heading || Infinity))
  const typed = (line: Line) => {
    const task = line.task ?? (tasks ? { done: false } : null)
    return { runs: runsFor(line), ...(task ? { type: 'task' as const, done: task.done } : {}) }
  }
  const out: PlannedBubble[] = []
  let inSection = false
  for (const line of lines) {
    const starts = !out.length || (mode === 'many' && (top < Infinity ? line.heading === top : line.depth === 0))
    if (starts) {
      // A real heading stays a note even when lines become tasks.
      out.push({ heading: line.heading || (mode === 'one' && !line.task) ? { runs: runsFor(line) } : typed(line), items: [] })
      inSection = false
      continue
    }
    const items = out.at(-1)!.items
    if (line.heading) { items.push({ depth: 0, kind: 'section', runs: runsFor(line) }); inSection = true; continue }
    // Without headings, the nested lines of a bubble start one level in.
    const shift = mode === 'many' && top === Infinity ? 1 : 0
    const depth = Math.min(Math.max(0, line.depth - shift), 1) + (inSection ? 1 : 0)
    items.push({ depth, kind: 'item', list: line.list, ...typed(line) } satisfies PlannedItem)
  }
  return out
}

export function count(plans: PlannedBubble[]) {
  const all = plans.flatMap(p => p.items)
  return {
    bubbles: plans.length, sections: all.filter(i => i.kind === 'section').length, items: all.filter(i => i.kind !== 'section').length,
    tasks: [...plans.map(p => p.heading), ...all].filter(i => i.type === 'task').length,
  }
}

/** The most likely choice for what was pasted. */
export function suggest(lines: Line[]): Mode {
  if (lines.length === 1) return 'one'
  const top = Math.min(...lines.map(l => l.heading || Infinity))
  if (top < Infinity) return lines.filter(l => l.heading === top).length > 1 ? 'many' : 'one'
  if (hasLeads(lines)) return lines.filter(isLead).length > 1 ? 'many' : 'one'
  return lines.every(l => l.list === 'none' && !l.task && l.depth === 0) ? 'many' : 'one'
}
