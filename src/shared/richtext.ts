import * as Y from 'yjs'

/** Formatting is stored the way the editor's Yjs binding expects: mark name to attributes. */
export type Marks = Partial<{ bold: object; italic: object; highlight: object; colour: { name: string }; link: { href: string } }>
export interface Run { text: string; marks?: Marks }

export const plain = (text: string): Run[] => (text ? [{ text }] : [])

/** Only web and email links are kept. Anything else, such as javascript:, becomes plain text. */
export function safeHref(href: string | null | undefined): string | null {
  if (!href) return null
  try {
    const url = new URL(href.trim())
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.href : null
  } catch { return null }
}

function fill(paragraph: Y.XmlElement, runs: Run[]) {
  for (const run of runs) {
    run.text.split('\n').forEach((part, i) => {
      if (i) paragraph.push([new Y.XmlElement('hardBreak')])
      if (!part) return
      const last = paragraph.length ? paragraph.get(paragraph.length - 1) : null
      const text = last instanceof Y.XmlText ? last : new Y.XmlText()
      if (text !== last) paragraph.push([text])
      // An empty object stops Yjs from inheriting the formatting of the text before it.
      const off: Record<string, null> = {}
      if (text === last) for (const op of text.toDelta()) for (const key of Object.keys(op.attributes ?? {})) off[key] = null
      text.insert(text.length, part, { ...off, ...run.marks })
    })
  }
}

export function makeBody(runs: Run[]): Y.XmlFragment {
  const body = new Y.XmlFragment()
  const paragraph = new Y.XmlElement('paragraph')
  body.insert(0, [paragraph])
  pending.set(body, { paragraph, runs })
  return body
}
// Yjs can only read lengths once a type is part of a document, so text goes in after the body is attached.
const pending = new WeakMap<Y.XmlFragment, { paragraph: Y.XmlElement; runs: Run[] }>()
export function fillBody(body: Y.XmlFragment) {
  const todo = pending.get(body)
  if (todo) { pending.delete(body); fill(todo.paragraph, todo.runs) }
}

export function appendRuns(body: Y.XmlFragment, runs: Run[]) {
  let paragraph = body.length ? body.get(body.length - 1) : null
  if (!(paragraph instanceof Y.XmlElement)) { paragraph = new Y.XmlElement('paragraph'); body.push([paragraph]) }
  fill(paragraph as Y.XmlElement, runs)
}

export function runsOf(body: Y.XmlFragment): Run[] {
  const runs: Run[] = []
  body.toArray().forEach((block, i) => {
    if (i) runs.push({ text: '\n' })
    if (!(block instanceof Y.XmlElement)) return
    for (const node of block.toArray()) {
      if (node instanceof Y.XmlText) {
        for (const op of node.toDelta() as { insert: string; attributes?: Marks }[]) runs.push(op.attributes ? { text: op.insert, marks: op.attributes } : { text: op.insert })
      } else runs.push({ text: '\n' })
    }
  })
  return runs
}
export const textOf = (body: Y.XmlFragment) => runsOf(body).map(r => r.text).join('')
