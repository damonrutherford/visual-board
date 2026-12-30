import { Editor, Extension, Mark, mergeAttributes } from '@tiptap/core'
import Bold from '@tiptap/extension-bold'
import { Document } from '@tiptap/extension-document'
import HardBreak from '@tiptap/extension-hard-break'
import Highlight from '@tiptap/extension-highlight'
import Italic from '@tiptap/extension-italic'
import Link from '@tiptap/extension-link'
import Paragraph from '@tiptap/extension-paragraph'
import { Text } from '@tiptap/extension-text'
import { Plugin, TextSelection } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { ySyncPlugin } from '@tiptap/y-tiptap'
import type * as Y from 'yjs'
import * as m from '../../shared/model'
import { findDates, formatDay, formatRuns, nearness, tidyDates } from '../../shared/dates'
import { parseHtml, parseText, type Line } from '../../shared/paste'
import { safeHref, textOf, type Run } from '../../shared/richtext'
import { TEXT_COLOURS } from '../../shared/styles'
import type { CanvasController } from './canvas'

/** Coloured words are stored by colour name, so the palette can be tuned without touching boards. */
const Colour = Mark.create({
  name: 'colour',
  addAttributes: () => ({ name: { default: 'blue', parseHTML: el => { const n = el.getAttribute('data-colour'); return n && n in TEXT_COLOURS ? n : 'blue' }, renderHTML: a => ({ 'data-colour': a.name as string }) } }),
  parseHTML: () => [{ tag: 'span[data-colour]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes), 0],
})

export interface Hooks {
  onPaste(lines: Line[], itemId: string): void
  onMenu(itemId: string): void
  /** Opens the calendar on the nth date in a line. */
  onDate(itemId: string, n: number): void
  onFormat(): void
  onLink(): void
  notify(message: string): void
}

const PREFIXES: [RegExp, (id: string, doc: Y.Doc) => void][] = [
  [/^[-*]$/, (id, doc) => m.setList(doc, id, 'bullet')],
  [/^1[.)]$/, (id, doc) => m.setList(doc, id, 'number')],
  [/^#$/, (id, doc) => m.setKind(doc, id, 'section')],
  [/^\[ ?\]$/, (id, doc) => m.setType(doc, id, 'task')],
]

export function createEditor(element: HTMLElement, id: string, body: Y.XmlFragment, c: CanvasController, hooks: Hooks): Editor {
  const { session } = c
  const here = () => c.item(id)
  const lineBeside = (step: -1 | 1) => { const f = here(); return f ? f.bubble.items[f.bubble.items.findIndex(i => i.id === id) + step] : undefined }

  /** What was typed for each date that has been tidied, so that undoing it is final. */
  const tidied = new Set<string>()
  const refused = new Set<string>()
  let typed = false
  let edited = false
  const lineText = (e: Editor) => e.state.doc.textBetween(1, e.state.doc.content.size - 1, '', '\n')
  const tidy = (e: Editor, leaving: boolean) => {
    if (e.isDestroyed || e.view.composing) return
    const text = lineText(e)
    const caret = e.state.selection.head - 1
    const found = findDates(text, c.today.get()).filter(d => !d.tidy && !refused.has(d.raw)
      // While typing, a date is left alone until it is clearly finished.
      && (leaving || (caret > d.to && !(d.open && caret <= d.to + /^[\s,]*\d{0,4}/.exec(text.slice(d.to))![0].length)))
      && !e.state.doc.rangeHasMark(d.from + 1, d.to + 1, e.schema.marks.link!))
    if (!found.length) return
    let { tr } = e.state
    for (const d of found.reverse()) {
      tidied.add(d.raw)
      tr = tr.replaceWith(d.from + 1, d.to + 1, e.schema.text(formatDay(d.day), e.state.doc.resolve(d.from + 2).marks()))
    }
    // A step of its own, so that one undo brings back exactly what was typed.
    session.undo.stopCapturing()
    e.view.dispatch(tr)
    session.undo.stopCapturing()
  }
  const undone = () => {
    if (!tidied.size || editor.isDestroyed) return
    const text = lineText(editor)
    for (const raw of tidied) if (text.includes(raw)) refused.add(raw)
  }

  const keys = Extension.create({
    name: 'lineKeys',
    priority: 1000,
    addKeyboardShortcuts() {
      const editor = this.editor
      const caret = () => editor.state.selection
      const atStart = () => caret().empty && caret().from === 1
      const atEnd = () => caret().empty && caret().from === editor.state.doc.content.size - 1
      const step = (dir: 'up' | 'down') => {
        if (!caret().empty || !editor.view.endOfTextblock(dir)) return false
        const next = lineBeside(dir === 'up' ? -1 : 1)
        if (!next) return true
        c.edit(next.id, { x: editor.view.coordsAtPos(caret().head).left, edge: dir === 'up' ? 'bottom' : 'top' })
        return true
      }
      const selectLines = (dir: -1 | 1) => {
        const next = lineBeside(dir)
        if (!next || !editor.view.endOfTextblock(dir < 0 ? 'up' : 'down')) return false
        c.stopEditing(false)
        c.lines.set(new Set([id, next.id]))
        c.root?.focus({ preventScroll: true })
        return true
      }
      const undo = (redo: boolean) => { if (redo) session.undo.redo(); else session.undo.undo(); return true }
      return {
        Enter: () => {
          const found = here()
          if (!found) return true
          if (edited) tidy(editor, true)
          const { item } = found
          const { doc } = editor.state
          const { from, to } = caret()
          if (item.kind === 'item' && doc.content.size <= 2 && item.type === 'note') {
            // Enter on an empty line steps back out of the list, then out of the level.
            if (item.list !== 'none') { session.act(d => m.setList(d, id, 'none')); return true }
            if (item.parent) { session.act(d => m.outdent(d, id)); return true }
          }
          const spec = { type: item.kind === 'item' && item.type === 'task' ? 'task' as const : 'note' as const, list: item.kind === 'item' ? item.list : 'none' as const }
          if (item.kind === 'item' && from === 1 && to === 1 && doc.content.size > 2) { session.act((d, me) => m.createItemBefore(d, me, id, spec)); return true }
          const tail = runsBetween(editor, to, doc.content.size)
          session.undo.stopCapturing()
          if (from < doc.content.size - 1) editor.view.dispatch(editor.state.tr.delete(from, doc.content.size - 1))
          const next = m.createItemAfter(session.doc, session.me, id, { ...spec, runs: tail })
          session.undo.stopCapturing()
          if (next) c.edit(next, 'start')
          return true
        },
        Tab: () => { session.act(d => m.indent(d, id)); return true },
        'Shift-Tab': () => { session.act(d => m.outdent(d, id)); return true },
        Escape: () => { c.stopEditing(); return true },
        Backspace: () => {
          const found = here()
          if (!found || !atStart()) return false
          if (found.item.kind === 'heading') return true
          if (found.item.list !== 'none') { session.act(d => m.setList(d, id, 'none')); return true }
          const joined = session.act(d => m.joinUp(d, id))
          if (joined) c.edit(joined.id, joined.offset)
          return true
        },
        Delete: () => {
          const next = lineBeside(1)
          if (!atEnd() || !next) return false
          const joined = session.act(d => m.joinUp(d, next.id))
          if (joined) c.edit(joined.id, joined.offset)
          return true
        },
        ArrowUp: () => step('up'),
        ArrowDown: () => step('down'),
        ArrowLeft: () => { const p = lineBeside(-1); if (!atStart() || !p) return false; c.edit(p.id, 'end'); return true },
        ArrowRight: () => { const n = lineBeside(1); if (!atEnd() || !n) return false; c.edit(n.id, 'start'); return true },
        'Shift-ArrowUp': () => selectLines(-1),
        'Shift-ArrowDown': () => selectLines(1),
        'Alt-Shift-ArrowUp': () => { session.act(d => m.moveBy(d, id, -1)); return true },
        'Alt-Shift-ArrowDown': () => { session.act(d => m.moveBy(d, id, 1)); return true },
        'Mod-Enter': () => { const f = here(); if (f?.item.type === 'task') session.act((d, me) => m.setDone(d, me, id, !f.item.done)); return true },
        'Mod-.': () => { hooks.onMenu(id); return true },
        'Mod-d': () => { c.duplicate([id]); return true },
        'Mod-k': () => { hooks.onLink(); return true },
        'Alt-F10': () => { hooks.onFormat(); return true },
        'Mod-z': () => undo(false),
        'Mod-Shift-z': () => undo(true),
        'Mod-y': () => undo(true),
      }
    },
    addProseMirrorPlugins: () => [
      ySyncPlugin(body),
      new Plugin({
        props: {
          decorations(state) {
            const dates = tidyDates(state.doc.textBetween(1, state.doc.content.size - 1, '', '\n'))
            const item = dates.length ? here()?.item : null
            if (!item) return null
            const settled = (item.type === 'task' && !!item.done) || (item.type === 'question' && !!item.answer)
            return DecorationSet.create(state.doc, dates.map((d, n) => {
              const { level, note } = nearness(d.day, c.today.get(), c.board.settings.warnDays, settled)
              return Decoration.inline(d.from + 1, d.to + 1, { class: `date ${level}`, 'data-n': String(n), title: 'Click to change the date', ...(note ? { 'data-note': note } : {}) })
            }))
          },
          handleTextInput(view, from, to, text) {
            typed = true
            edited = true
            const kind = here()?.item.kind
            if (text !== ' ' || from !== to || !kind) return false
            const before = view.state.doc.textBetween(1, from, '', ' ')
            const rule = PREFIXES.find(([re]) => re.test(before))
            if (!rule || (kind !== 'item' && !before.startsWith('['))) return false
            session.undo.stopCapturing()
            view.dispatch(view.state.tr.delete(1, from))
            rule[1](id, session.doc)
            session.undo.stopCapturing()
            return true
          },
          handlePaste(view, event) {
            const data = event.clipboardData
            if (!data) return false
            const [html, text] = [data.getData('text/html'), data.getData('text/plain')]
            if (!html && !text) { if (data.files.length) hooks.notify('Pictures and files cannot be pasted yet.'); return true }
            const lines = html ? parseHtml(html) : parseText(text)
            const rows = text.split(/\r?\n/).filter(r => r.trim()).length
            if (lines.length > 1 || rows > 1) { hooks.onPaste(lines.length > 1 ? lines : parseText(text), id); return true }
            session.undo.stopCapturing()
            // A single line goes in as typed, without reading "- " or "# " as structure.
            const runs = html && lines[0] ? lines[0].runs : [{ text: text.replace(/\r?\n/g, ' ') }]
            const nodes = toNodes(view.state.schema, formatRuns(runs, c.today.get()))
            const { from, to } = view.state.selection
            const tr = view.state.tr.replaceWith(from, to, nodes)
            tr.setSelection(TextSelection.create(tr.doc, tr.mapping.map(to)))
            view.dispatch(tr)
            session.undo.stopCapturing()
            return true
          },
          handleDrop: () => true,
          handleClick(_view, _pos, event) {
            const date = (event.target as HTMLElement).closest<HTMLElement>('.date')
            if (date && !event.shiftKey && !event.ctrlKey && !event.metaKey) { hooks.onDate(id, Number(date.dataset.n)); return true }
            const link = (event.target as HTMLElement).closest('a')
            const href = link && safeHref(link.getAttribute('href'))
            if (!href || !(event.ctrlKey || event.metaKey)) return false
            window.open(href, '_blank', 'noopener,noreferrer')
            return true
          },
        },
      }),
    ],
  })

  const editor = new Editor({
    element,
    injectCSS: false,
    enableInputRules: false,
    enablePasteRules: false,
    extensions: [
      Document.extend({ content: 'paragraph' }), Paragraph, Text, HardBreak, Bold, Italic, Highlight, Colour,
      Link.configure({ openOnClick: false, linkOnPaste: false, autolink: true, defaultProtocol: 'https', isAllowedUri: uri => !!safeHref(uri), HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' } }), keys,
    ],
    editorProps: { attributes: { class: 'text', tabindex: '-1', role: 'textbox', 'aria-multiline': 'true', spellcheck: 'true' } },
    onFocus: () => c.editorFocused(id),
    onUpdate: ({ editor: e }) => { if (typed) { typed = false; tidy(e, false) } },
    onBlur: ({ editor: e }) => { if (edited) { edited = false; tidy(e, true) } },
    onDestroy: () => session.undo.off('stack-item-popped', undone),
    onTransaction: ({ transaction }) => { if (transaction.docChanged || transaction.selectionSet) queueMicrotask(() => c.revealCaret()) },
  })
  session.undo.on('stack-item-popped', undone)
  return editor
}

function toNodes(schema: Editor['schema'], runs: Run[]) {
  return runs.filter(r => r.text).map(r => schema.text(r.text, Object.entries(r.marks ?? {}).flatMap(([name, attrs]) => (schema.marks[name] ? [schema.marks[name].create(attrs)] : []))))
}
function runsBetween(editor: Editor, from: number, to: number): Run[] {
  const runs: Run[] = []
  editor.state.doc.nodesBetween(from, Math.min(to, editor.state.doc.content.size - 1), (node, pos) => {
    if (node.type.name === 'hardBreak') runs.push({ text: '\n' })
    if (!node.isText) return
    const text = node.text!.slice(Math.max(0, from - pos))
    if (text) runs.push(node.marks.length ? { text, marks: Object.fromEntries(node.marks.map(k => [k.type.name, k.attrs])) } : { text })
  })
  return runs
}

/** Copies whole lines as an indented list, readable here and in other apps. */
export function linesToClipboard(items: m.Item[]): { text: string; html: string } {
  const least = Math.min(...items.map(i => i.depth))
  const box = (i: m.Item) => (i.type === 'task' ? (i.done ? '[x] ' : '[ ] ') : '')
  const text = items.map(i => {
    const lead = i.kind === 'section' ? '## ' : i.kind === 'heading' ? '# ' : i.list === 'number' ? `${i.number}. ` : i.list === 'bullet' ? '- ' : ''
    return '  '.repeat(i.depth - least) + lead + box(i) + textOf(i.body).replace(/\n/g, ' ')
  }).join('\n')
  const escape = (s: string) => s.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!)
  let html = ''
  let depth = 0
  const to = (n: number) => { while (depth < n) { html += '<ul>'; depth++ } while (depth > n) { html += '</ul>'; depth-- } }
  for (const i of items) {
    const level = i.kind === 'heading' ? 1 : i.kind === 'section' ? 2 : 0
    to(level ? 0 : i.depth - least + 1)
    const inner = escape(box(i) + textOf(i.body)).replace(/\n/g, ' ')
    html += level ? `<h${level}>${inner}</h${level}>` : `<li>${inner}</li>`
  }
  to(0)
  return { text, html }
}
