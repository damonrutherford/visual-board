// Throwaway Phase 0 model. Every item has a permanent ID, its own shared text,
// and a "place" (parent bubble + sort key) that a move rewrites in one go.
import * as Y from 'yjs'

export const itemsOf = doc => doc.getMap('items')
export const bubblesOf = doc => doc.getMap('bubbles')
const newId = () => crypto.randomUUID()

/** A sort key strictly between a and b (null means open-ended). Digits 1-9a-z, never ending in '0'. */
const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz'
export function keyBetween(a, b) {
  let out = ''
  for (let i = 0; ; i++) {
    const lo = a && i < a.length ? DIGITS.indexOf(a[i]) : 0
    const hi = b && i < b.length ? DIGITS.indexOf(b[i]) : DIGITS.length
    if (hi - lo > 1) return out + DIGITS[(lo + hi) >> 1]
    out += DIGITS[lo]
    if (hi > lo) b = null
  }
}

export function addBubble(doc, x, y, id = newId()) {
  bubblesOf(doc).set(id, new Y.Map([['x', x], ['y', y]]))
  return id
}

export function addItem(doc, bubble, text = '', afterId = null, id = newId()) {
  const list = listItems(doc, bubble)
  const at = afterId ? list.findIndex(i => i.id === afterId) : list.length - 1
  const order = keyBetween(list[at]?.order ?? null, list[at + 1]?.order ?? null)
  const p = new Y.XmlElement('paragraph')
  if (text) p.insert(0, [new Y.XmlText(text)])
  const body = new Y.XmlFragment()
  body.insert(0, [p])
  itemsOf(doc).set(id, new Y.Map([['place', { bubble, order }], ['body', body]]))
  return id
}

export function listItems(doc, bubble) {
  const out = []
  itemsOf(doc).forEach((m, id) => {
    const place = m.get('place')
    if (place.bubble === bubble) out.push({ id, order: place.order, map: m })
  })
  // The ID breaks ties, so every browser agrees when two people pick the same key.
  return out.sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : a.id < b.id ? -1 : 1))
}

export function moveItem(doc, id, bubble, index = Infinity) {
  const list = listItems(doc, bubble).filter(i => i.id !== id)
  const at = Math.min(index, list.length)
  const order = keyBetween(list[at - 1]?.order ?? null, list[at]?.order ?? null)
  itemsOf(doc).get(id).set('place', { bubble, order })
}

export const textOf = map => map.get('body').toArray()
  .map(p => p.toArray().map(t => t.toDelta().map(d => d.insert).join('')).join('')).join('\n')

export const snapshot = doc => {
  const out = {}
  bubblesOf(doc).forEach((_, b) => { out[b] = listItems(doc, b).map(i => textOf(i.map)) })
  return out
}
