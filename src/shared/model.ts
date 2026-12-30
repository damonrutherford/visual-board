import * as Y from 'yjs'
import { formatDay, formatRuns, MAX_WARN_DAYS, tidyDates, type Day } from './dates'
import { keyBetween } from './order'
import { appendRuns, fillBody, makeBody, runsOf, textOf, type Run } from './richtext'
import { CATEGORY_IDS, DEFAULT_CATEGORY_NAMES, inPalette, isColour, isFill, PALETTE_IDS, readStyle, type BubbleStyle, type CategoryId, type ColourId, type Colours, type FillId, type PaletteId } from './styles'

/** Version of the document layout. Raise it with any change that older code could not read. */
export const SCHEMA_VERSION = 1
/** Marks this person's own changes, so that undo covers them and nobody else's. */
export const LOCAL = Symbol('local change')
export const RECOVERY_DAYS = 30

export const ITEM_TYPES = ['note', 'task', 'question', 'decision'] as const
export type ItemType = (typeof ITEM_TYPES)[number]
export type Kind = 'heading' | 'section' | 'item'
export type ListStyle = 'none' | 'bullet' | 'number'
export interface Person { id: string; name: string }
export interface Stamp { by: Person; at: number }
export interface Agreement extends Stamp { text: string }
export interface Answer extends Stamp { text: string }
interface Place { bubble: string; parent: string | null; order: string }

export interface Item {
  id: string
  bubble: string
  /** The parent after invalid nesting has been corrected. */
  parent: string | null
  order: string
  kind: Kind
  type: ItemType
  list: ListStyle
  /** Position within a numbered list, or 0. */
  number: number
  depth: number
  done: Stamp | null
  answer: Answer | null
  agreed: Agreement[]
  created: Stamp
  body: Y.XmlFragment
}
export interface Bubble { id: string; x: number; y: number; category: CategoryId | null; /** The bubble's own colour, or null to use its category's. */ colour: ColourId | null; /** Its background, when that differs from the outline. */ fill: FillId | null; style: BubbleStyle; items: Item[]; created: Stamp }
export const LINK_KINDS = ['arrow', 'both', 'line'] as const
export type LinkKind = (typeof LINK_KINDS)[number]
/** An arrow between two bubbles. It shows a relationship and nothing more. */
export interface Link { id: string; from: string; to: string; kind: LinkKind }
/** Choices that belong to the board, so everyone on it sees the same thing. */
export interface Settings { /** Days before a date when it starts to stand out. */ warnDays: number; /** Keep bubbles of one colour beside each other. */ together: boolean; /** Fade bubbles whose tasks are all done. */ fade: boolean; /** The colours on offer. */ palette: PaletteId }
export const DEFAULT_SETTINGS: Settings = { warnDays: 3, together: false, fade: false, palette: 'pastel' }
export interface Board { bubbles: Bubble[]; links: Link[]; settings: Settings; categories: Record<CategoryId, string>; deleted: { id: string; title: string; at: number }[] }

type YMap = Y.Map<unknown>
export const itemsMap = (doc: Y.Doc) => doc.getMap<YMap>('items')
export const bubblesMap = (doc: Y.Doc) => doc.getMap<YMap>('bubbles')
export const categoriesMap = (doc: Y.Doc) => doc.getMap<string>('categories')
export const linksMap = (doc: Y.Doc) => doc.getMap<YMap>('links')
export const settingsMap = (doc: Y.Doc) => doc.getMap<unknown>('settings')
export const metaMap = (doc: Y.Doc) => doc.getMap<unknown>('meta')
const change = <T>(doc: Y.Doc, fn: () => T): T => doc.transact(fn, LOCAL)
const newId = () => crypto.randomUUID()
const placeOf = (m: YMap) => m.get('place') as Place
const isLive = (m: YMap | undefined): m is YMap => !!m && !m.get('deletedAt')

// ---------- Reading ----------

/** Nesting allowed: section > item > sub-item, or item > sub-item. Anything else is lifted to a valid level. */
function parentsIn(items: Map<string, YMap>): Map<string, string | null> {
  const out = new Map<string, string | null>()
  const resolve = (id: string, trail: Set<string>): string | null => {
    const known = out.get(id)
    if (known !== undefined) return known
    const m = items.get(id)!
    const wanted = placeOf(m).parent
    const parent = wanted ? items.get(wanted) : undefined
    let result: string | null = null
    if (parent && wanted && m.get('kind') === 'item' && parent.get('kind') !== 'heading' && !trail.has(wanted)) {
      const above = resolve(wanted, new Set(trail).add(id))
      const tooDeep = parent.get('kind') === 'item' && above !== null && items.get(above)!.get('kind') === 'item'
      result = tooDeep ? above : wanted
      if (result === id) result = null
    }
    out.set(id, result)
    return result
  }
  for (const id of items.keys()) resolve(id, new Set([id]))
  return out
}

function readItems(all: Map<string, YMap>): Item[] {
  const parents = parentsIn(all)
  const items = [...all].map(([id, m]): Item => {
    const place = placeOf(m)
    return {
      id, bubble: place.bubble, parent: parents.get(id) ?? null, order: place.order, number: 0, depth: 0,
      kind: m.get('kind') as Kind, type: (m.get('type') as ItemType) ?? 'note', list: (m.get('list') as ListStyle) ?? 'none',
      done: (m.get('done') as Stamp) ?? null, answer: (m.get('answer') as Answer) ?? null, agreed: (m.get('agreed') as Agreement[]) ?? [],
      created: m.get('created') as Stamp, body: m.get('body') as Y.XmlFragment,
    }
  })
  // The id breaks ties, so every browser agrees when two people choose the same key.
  items.sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : a.id < b.id ? -1 : 1))
  const children = Map.groupBy(items.filter(i => i.kind !== 'heading'), i => i.parent)
  const out = items.filter(i => i.kind === 'heading').slice(0, 1)
  const walk = (parent: string | null, depth: number) => {
    let n = 0
    for (const item of children.get(parent) ?? []) {
      item.depth = depth
      n = item.list === 'number' && item.kind === 'item' ? n + 1 : 0
      item.number = n
      out.push(item)
      walk(item.id, depth + 1)
    }
  }
  walk(null, 0)
  return out
}

function liveByBubble(doc: Y.Doc) {
  const out = new Map<string, Map<string, YMap>>()
  itemsMap(doc).forEach((m, id) => {
    if (!isLive(m)) return
    const { bubble } = placeOf(m)
    let group = out.get(bubble)
    if (!group) out.set(bubble, (group = new Map()))
    group.set(id, m)
  })
  return out
}

function readSettings(doc: Y.Doc): Settings {
  const map = settingsMap(doc)
  const [days, palette] = [map.get('warnDays'), map.get('palette') as PaletteId]
  return {
    warnDays: typeof days === 'number' && Number.isInteger(days) && days >= 0 && days <= MAX_WARN_DAYS ? days : DEFAULT_SETTINGS.warnDays,
    together: map.get('together') === true, fade: map.get('fade') === true, palette: PALETTE_IDS.includes(palette) ? palette : DEFAULT_SETTINGS.palette,
  }
}

export function readBoard(doc: Y.Doc): Board {
  const groups = liveByBubble(doc)
  const board: Board = { bubbles: [], links: [], settings: readSettings(doc), deleted: [], categories: { ...DEFAULT_CATEGORY_NAMES } }
  bubblesMap(doc).forEach((m, id) => {
    const items = readItems(groups.get(id) ?? new Map())
    const deletedAt = m.get('deletedAt') as number | undefined
    if (deletedAt) {
      board.deleted.push({ id, title: items[0] ? textOf(items[0].body) : '', at: deletedAt })
      return
    }
    const category = m.get('category') as CategoryId | undefined
    const [colour, fill] = [m.get('colour'), m.get('fill')]
    board.bubbles.push({
      id, x: m.get('x') as number, y: m.get('y') as number, items, created: m.get('created') as Stamp,
      category: category && CATEGORY_IDS.includes(category) ? category : null, colour: isColour(colour) ? colour : null, fill: isFill(fill) ? fill : null, style: readStyle(Object.fromEntries(m.entries())),
    })
  })
  // A steady order that does not depend on where bubbles sit or who created them first on the network.
  board.bubbles.sort((a, b) => a.created.at - b.created.at || (a.id < b.id ? -1 : 1))
  const live = new Set(board.bubbles.map(b => b.id))
  // An arrow to a deleted bubble is hidden, and comes back if the bubble does.
  linksMap(doc).forEach((m, id) => {
    const [from, to, kind] = [m.get('from') as string, m.get('to') as string, m.get('kind') as LinkKind]
    if (live.has(from) && live.has(to) && from !== to) board.links.push({ id, from, to, kind: LINK_KINDS.includes(kind) ? kind : 'arrow' })
  })
  board.links.sort((a, b) => (a.id < b.id ? -1 : 1))
  board.deleted.sort((a, b) => b.at - a.at)
  for (const id of CATEGORY_IDS) board.categories[id] = categoriesMap(doc).get(id) ?? DEFAULT_CATEGORY_NAMES[id]
  return board
}

export function itemsIn(doc: Y.Doc, bubble: string): Item[] {
  const own = new Map<string, YMap>()
  itemsMap(doc).forEach((m, id) => { if (isLive(m) && placeOf(m).bubble === bubble) own.set(id, m) })
  return readItems(own)
}
function find(doc: Y.Doc, id: string) {
  const m = itemsMap(doc).get(id)
  if (!isLive(m)) return null
  const list = itemsIn(doc, placeOf(m).bubble)
  const item = list.find(i => i.id === id)
  return item ? { m, list, item } : null
}
const siblings = (list: Item[], parent: string | null) => list.filter(i => i.kind !== 'heading' && i.parent === parent)
export const descendants = (list: Item[], id: string): Item[] => list.filter(i => i.parent === id).flatMap(i => [i, ...descendants(list, i.id)])
/** Every task is ticked off. A bubble that never had a task is not finished, so notes are left alone. */
export const isFinished = ({ items }: Pick<Bubble, 'items'>) => items.some(i => i.type === 'task') && items.every(i => i.type !== 'task' || !!i.done)
export const isEmptyBubble = (bubble: Bubble) => bubble.items.every(i => !textOf(i.body).trim())

// ---------- Creating ----------

export interface NewItem { kind?: Kind; type?: ItemType; list?: ListStyle; runs?: Run[]; done?: boolean }
function putItem(doc: Y.Doc, place: Place, by: Person, spec: NewItem, at: number): string {
  const id = newId()
  const body = makeBody(spec.runs ?? [])
  const created: Stamp = { by, at }
  itemsMap(doc).set(id, new Y.Map<unknown>([
    ['place', place], ['kind', spec.kind ?? 'item'], ['type', spec.type ?? 'note'], ['list', spec.list ?? 'none'],
    ['created', created], ['body', body], ...(spec.done ? [['done', created] as [string, unknown]] : []),
  ]))
  fillBody(body)
  return id
}

export function createBubble(doc: Y.Doc, by: Person, spec: { x: number; y: number; category?: CategoryId | null; at?: number } & NewItem) {
  return change(doc, () => {
    const bubble = newId()
    const at = spec.at ?? Date.now()
    bubblesMap(doc).set(bubble, new Y.Map<unknown>([
      ['x', Math.round(spec.x)], ['y', Math.round(spec.y)], ['created', { by, at }], ...(spec.category ? [['category', spec.category] as [string, unknown]] : []),
    ]))
    const heading = putItem(doc, { bubble, parent: null, order: 'i' }, by, { ...spec, kind: 'heading' }, at)
    return { bubble, heading }
  })
}

/** Adds an item straight after another one, at the same level. After a heading or section, it becomes the first item inside. */
export function createItemAfter(doc: Y.Doc, by: Person, afterId: string, spec: NewItem = {}): string | null {
  return change(doc, () => {
    const found = find(doc, afterId)
    if (!found) return null
    const { item, list } = found
    // Enter at the end of an item with sub-items goes to the first of them, which is the next line on screen.
    const inside = item.kind !== 'item' || list.some(i => i.parent === item.id)
    const parent = item.kind === 'heading' ? null : inside ? item.id : item.parent
    const peers = siblings(list, parent)
    const index = inside ? -1 : peers.findIndex(i => i.id === item.id)
    return putItem(doc, { bubble: item.bubble, parent, order: keyBetween(peers[index]?.order ?? null, peers[index + 1]?.order ?? null) }, by, spec, Date.now())
  })
}

// ---------- Outline ----------

const setPlace = (doc: Y.Doc, id: string, place: Place) => itemsMap(doc).get(id)!.set('place', place)

export function indent(doc: Y.Doc, id: string): boolean {
  return change(doc, () => {
    const found = find(doc, id)
    if (!found || found.item.kind !== 'item') return false
    const { item, list } = found
    const peers = siblings(list, item.parent)
    const above = peers[peers.findIndex(i => i.id === id) - 1]
    if (!above) return false
    // A sub-item is the deepest level.
    if (item.parent && list.find(i => i.id === item.parent)!.kind === 'item') return false
    const own = siblings(list, id)
    let last = siblings(list, above.id).at(-1)?.order ?? null
    // Under another item there is no room for a further level, so its own sub-items move alongside it.
    for (const moving of above.kind === 'item' ? [item, ...own] : [item]) {
      last = keyBetween(last, null)
      setPlace(doc, moving.id, { bubble: item.bubble, parent: above.id, order: last })
    }
    return true
  })
}

export function outdent(doc: Y.Doc, id: string): boolean {
  return change(doc, () => {
    const found = find(doc, id)
    if (!found || !found.item.parent) return false
    const { item, list } = found
    const parent = list.find(i => i.id === item.parent)!
    const peers = siblings(list, parent.parent)
    const index = peers.findIndex(i => i.id === parent.id)
    setPlace(doc, id, { bubble: item.bubble, parent: parent.parent, order: keyBetween(parent.order, peers[index + 1]?.order ?? null) })
    return true
  })
}

/** Adds an empty item just above another one, at the same level. */
export function createItemBefore(doc: Y.Doc, by: Person, beforeId: string, spec: NewItem = {}): string | null {
  return change(doc, () => {
    const found = find(doc, beforeId)
    if (!found || found.item.kind === 'heading') return null
    const { item, list } = found
    const peers = siblings(list, item.parent)
    const index = peers.findIndex(i => i.id === item.id)
    return putItem(doc, { bubble: item.bubble, parent: item.parent, order: keyBetween(peers[index - 1]?.order ?? null, item.order) }, by, spec, Date.now())
  })
}

/** Moves an item past its neighbour at the same level, taking its sub-items along. */
export function moveBy(doc: Y.Doc, id: string, step: -1 | 1): boolean {
  return change(doc, () => {
    const found = find(doc, id)
    if (!found || found.item.kind === 'heading') return false
    const peers = siblings(found.list, found.item.parent)
    const index = peers.findIndex(i => i.id === id)
    if (!peers[index + step]) return false
    const [before, after] = step < 0 ? [peers[index - 2], peers[index - 1]] : [peers[index + 1], peers[index + 2]]
    setPlace(doc, id, { bubble: found.item.bubble, parent: found.item.parent, order: keyBetween(before?.order ?? null, after?.order ?? null) })
    return true
  })
}

export function setKind(doc: Y.Doc, id: string, kind: 'section' | 'item') {
  change(doc, () => {
    const found = find(doc, id)
    if (!found || found.item.kind === 'heading' || found.item.kind === kind) return
    const { item, list } = found
    let top = item
    while (top.parent) top = list.find(i => i.id === top.parent)!
    if (kind === 'section' && top !== item) {
      const peers = siblings(list, null)
      setPlace(doc, id, { bubble: item.bubble, parent: null, order: keyBetween(top.order, peers[peers.indexOf(top) + 1]?.order ?? null) })
    }
    itemsMap(doc).get(id)!.set('kind', kind)
  })
}

/** Moves an item and everything under it into a bubble of its own. Ids, dates and history are kept. */
export function moveToNewBubble(doc: Y.Doc, by: Person, id: string, x: number, y: number): string | null {
  return change(doc, () => {
    const found = find(doc, id)
    if (!found || found.item.kind === 'heading') return null
    const under = descendants(found.list, id)
    const bubble = newId()
    bubblesMap(doc).set(bubble, new Y.Map<unknown>([['x', Math.round(x)], ['y', Math.round(y)], ['created', { by, at: Date.now() }]]))
    for (const item of under) setPlace(doc, item.id, { bubble, parent: item.parent === id ? null : item.parent, order: item.order })
    found.m.set('kind', 'heading')
    setPlace(doc, id, { bubble, parent: null, order: 'i' })
    return bubble
  })
}

// ---------- Content ----------

export function setType(doc: Y.Doc, id: string, type: ItemType) {
  // Answers, completion and agreed wording stay stored, so converting back brings them back.
  change(doc, () => { const m = itemsMap(doc).get(id); if (isLive(m)) m.set('type', type) })
}
export const setList = (doc: Y.Doc, id: string, list: ListStyle) => change(doc, () => { const m = itemsMap(doc).get(id); if (isLive(m)) m.set('list', list) })

export function setDone(doc: Y.Doc, by: Person, id: string, done: boolean) {
  change(doc, () => { const m = itemsMap(doc).get(id); if (isLive(m)) m.set('done', done ? { by, at: Date.now() } : null) })
}
export function setAnswer(doc: Y.Doc, by: Person, id: string, text: string) {
  change(doc, () => { const m = itemsMap(doc).get(id); if (isLive(m)) m.set('answer', text.trim() ? { text: text.trim(), by, at: Date.now() } : null) })
}
/** Saves the current wording as agreed. Earlier versions are kept. */
export function agree(doc: Y.Doc, by: Person, id: string) {
  change(doc, () => {
    const m = itemsMap(doc).get(id)
    if (!isLive(m)) return
    const text = textOf(m.get('body') as Y.XmlFragment)
    const past = (m.get('agreed') as Agreement[]) ?? []
    if (text.trim() && past.at(-1)?.text !== text) m.set('agreed', [...past, { text, by, at: Date.now() }])
  })
}

/** Joins an item onto the end of the line above it. Returns that line and where the joined text starts. */
export function joinUp(doc: Y.Doc, id: string): { id: string; offset: number } | null {
  return change(doc, () => {
    const found = find(doc, id)
    if (!found) return null
    const { list, item, m } = found
    const above = list[list.findIndex(i => i.id === id) - 1]
    if (!above) return null
    const offset = textOf(above.body).length
    const runs = runsOf(item.body)
    if (runs.length) appendRuns(above.body, runs)
    liftChildren(doc, list, item)
    m.set('deletedAt', Date.now())
    return { id: above.id, offset }
  })
}
function liftChildren(doc: Y.Doc, list: Item[], item: Item) {
  const peers = siblings(list, item.parent)
  const next = peers[peers.indexOf(item) + 1]?.order ?? null
  let last = item.order
  for (const child of siblings(list, item.id)) {
    last = keyBetween(last, next)
    setPlace(doc, child.id, { bubble: item.bubble, parent: item.parent, order: last })
  }
}

/** Removes one line. Its sub-items stay and move up a level. */
export function deleteItem(doc: Y.Doc, id: string) {
  change(doc, () => {
    const found = find(doc, id)
    if (!found || found.item.kind === 'heading') return
    liftChildren(doc, found.list, found.item)
    found.m.set('deletedAt', Date.now())
  })
}

// ---------- Bubbles ----------

export function moveBubbles(doc: Y.Doc, places: { id: string; x: number; y: number }[]) {
  change(doc, () => {
    for (const { id, x, y } of places) {
      const m = bubblesMap(doc).get(id)
      if (!isLive(m)) continue
      if (m.get('x') !== Math.round(x)) m.set('x', Math.round(x))
      if (m.get('y') !== Math.round(y)) m.set('y', Math.round(y))
    }
  })
}
const eachBubble = (doc: Y.Doc, ids: string[], fn: (m: YMap) => void) => change(doc, () => ids.forEach(id => { const m = bubblesMap(doc).get(id); if (isLive(m)) fn(m) }))
export const setCategory = (doc: Y.Doc, ids: string[], category: CategoryId | null) => eachBubble(doc, ids, m => { if (category) m.set('category', category); else m.delete('category') })
export const setStyle = (doc: Y.Doc, ids: string[], style: Partial<BubbleStyle>) => eachBubble(doc, ids, m => Object.entries(style).forEach(([k, v]) => m.set(k, v)))
export const resetStyle = (doc: Y.Doc, ids: string[]) => eachBubble(doc, ids, m => ['shape', 'outline', 'font', 'size', 'align', 'sticker', 'colour', 'fill'].forEach(k => m.delete(k)))
export const setColours = (doc: Y.Doc, ids: string[], next: Pick<Colours, 'colour' | 'fill'>) => eachBubble(doc, ids, m => { for (const key of ['colour', 'fill'] as const) if (next[key]) m.set(key, next[key]); else m.delete(key) })
/** Gives every bubble the matching colour from one palette. Bubbles that looked alike still do. */
export const recolour = (doc: Y.Doc, palette: PaletteId) => change(doc, () => { for (const b of readBoard(doc).bubbles) setColours(doc, [b.id], inPalette(palette, b)) })
export const deleteBubbles = (doc: Y.Doc, ids: string[]) => eachBubble(doc, ids, m => m.set('deletedAt', Date.now()))
export const restoreBubble = (doc: Y.Doc, id: string) => change(doc, () => { bubblesMap(doc).get(id)?.delete('deletedAt') })
export const renameCategory = (doc: Y.Doc, id: CategoryId, name: string) => change(doc, () => { categoriesMap(doc).set(id, name.trim().slice(0, 40) || DEFAULT_CATEGORY_NAMES[id]) })

export const setSettings = (doc: Y.Doc, next: Partial<Settings>) => change(doc, () => Object.entries(next).forEach(([k, v]) => settingsMap(doc).set(k, v)))

// ---------- Arrows ----------

/** Links two bubbles. If they are already linked the same way round, that link is returned. */
export function addLink(doc: Y.Doc, from: string, to: string): string | null {
  return change(doc, () => {
    if (from === to || !isLive(bubblesMap(doc).get(from)) || !isLive(bubblesMap(doc).get(to))) return null
    const same = readBoard(doc).links.find(l => (l.from === from && l.to === to) || (l.kind !== 'arrow' && l.from === to && l.to === from))
    if (same) return same.id
    const id = newId()
    linksMap(doc).set(id, new Y.Map<unknown>([['from', from], ['to', to], ['kind', 'arrow']]))
    return id
  })
}
export const setLinkKind = (doc: Y.Doc, id: string, kind: LinkKind) => change(doc, () => { linksMap(doc).get(id)?.set('kind', kind) })
export const reverseLink = (doc: Y.Doc, id: string) => change(doc, () => {
  const m = linksMap(doc).get(id)
  if (!m) return
  const [from, to] = [m.get('from'), m.get('to')]
  m.set('from', to); m.set('to', from)
})
export const deleteLink = (doc: Y.Doc, id: string) => change(doc, () => { linksMap(doc).delete(id) })

// ---------- Copying lines ----------

/** Where a copy goes: the end of a bubble, or the end of one of its sections. */
export interface CopyTarget { bubble: string; section: string | null }

/**
 * Copies a line, and everything under it, to one or more places. The original is untouched.
 * Copies start afresh: tasks are not ticked, and answers and agreements stay with the original.
 * A copied heading becomes a section that holds the bubble's lines.
 */
export function copyLine(doc: Y.Doc, by: Person, id: string, targets: CopyTarget[]): string[] {
  return change(doc, () => {
    const found = find(doc, id)
    if (!found) return []
    const { item, list } = found
    const root = readCopy(list, item)
    const roots = [root]
    if (item.kind === 'heading') for (const top of siblings(list, null)) (top.kind === 'section' ? roots : root.under).push(readCopy(list, top))
    return targets.flatMap(({ bubble, section }) => {
      if (!isLive(bubblesMap(doc).get(bubble))) return []
      const there = itemsIn(doc, bubble)
      // A section cannot sit inside another, so it goes at the end of the bubble.
      const parent = root.spec.kind === 'item' && there.some(i => i.id === section && i.kind === 'section') ? section : null
      let last = siblings(there, parent).at(-1)?.order ?? null
      return roots.map(c => { const order = keyBetween(last, null); last = order; return putCopy(doc, by, c, { bubble, parent, order }) })
    })
  })
}

interface Copy { spec: NewItem; under: Copy[] }
const readCopy = (list: Item[], i: Item): Copy => ({
  spec: { kind: i.kind === 'heading' ? 'section' : i.kind, type: i.type, list: i.list, runs: runsOf(i.body) },
  under: siblings(list, i.id).map(child => readCopy(list, child)),
})
function putCopy(doc: Y.Doc, by: Person, copy: Copy, place: { bubble: string; parent: string | null; order: string }): string {
  const made = putItem(doc, place, by, copy.spec, Date.now())
  let last: string | null = null
  for (const child of copy.under) { last = keyBetween(last, null); putCopy(doc, by, child, { bubble: place.bubble, parent: made, order: last }) }
  return made
}

/** Repeats lines of one bubble, with everything under them, straight after the last of them at the same level. Headings are left out. */
export function duplicateLines(doc: Y.Doc, by: Person, ids: string[]): string[] {
  return change(doc, () => {
    const list = (ids[0] && find(doc, ids[0])?.list) || []
    const under = new Set(ids.flatMap(id => descendants(list, id).map(i => i.id)))
    // A line under another chosen line is copied along with it.
    const roots = list.filter(i => ids.includes(i.id) && i.kind !== 'heading' && !under.has(i.id))
    return [...new Set(roots.map(i => i.parent))].flatMap(parent => {
      const [group, peers] = [roots.filter(i => i.parent === parent), siblings(list, parent)]
      const next = peers[peers.indexOf(group.at(-1)!) + 1]?.order ?? null
      let last = group.at(-1)!.order
      return group.map(i => { last = keyBetween(last, next); return putCopy(doc, by, readCopy(list, i), { bubble: i.bubble, parent, order: last }) })
    })
  })
}

// ---------- Dates ----------

/** Changes or removes the nth date in a line. With no such date, adds one to the end. */
export function setDate(doc: Y.Doc, id: string, n: number, day: Day | null) {
  change(doc, () => {
    const m = itemsMap(doc).get(id)
    if (!isLive(m)) return
    const body = m.get('body') as Y.XmlFragment
    let seen = 0
    for (const block of body.toArray()) for (const node of block instanceof Y.XmlElement ? block.toArray() : []) {
      if (!(node instanceof Y.XmlText)) continue
      const ops = node.toDelta() as { insert: string; attributes?: object }[]
      const text = ops.map(o => o.insert).join('')
      for (const d of tidyDates(text)) {
        if (seen++ !== n) continue
        let at = 0
        const marks = ops.find(o => (at += o.insert.length) > d.from)?.attributes ?? {}
        if (day) { node.delete(d.from, d.to - d.from); node.insert(d.from, formatDay(day), marks); return }
        // The space before goes too, so that no double space is left behind.
        const from = text[d.from - 1] === ' ' ? d.from - 1 : d.from
        node.delete(from, d.to - from)
        return
      }
    }
    if (!day) return
    const text = textOf(body)
    appendRuns(body, [{ text: (text && !/\s$/.test(text) ? ' ' : '') + formatDay(day) }])
  })
}

/** Drops a bubble nobody typed in. It leaves nothing behind to recover. */
export function discardEmpty(doc: Y.Doc, id: string): boolean {
  const items = itemsIn(doc, id)
  if (!isLive(bubblesMap(doc).get(id)) || items.some(i => textOf(i.body).trim())) return false
  change(doc, () => { items.forEach(i => itemsMap(doc).delete(i.id)); bubblesMap(doc).delete(id) })
  return true
}

/** Permanently removes anything deleted longer ago than the recovery period. Runs on the server. */
export function purge(doc: Y.Doc, now = Date.now()): number {
  const limit = now - RECOVERY_DAYS * 86_400_000
  const old = (m: YMap) => { const at = m.get('deletedAt'); return typeof at === 'number' && at < limit }
  let removed = 0
  doc.transact(() => {
    const gone = new Set([...bubblesMap(doc)].filter(([, m]) => old(m)).map(([id]) => id))
    for (const [id, m] of [...itemsMap(doc)]) if (old(m) || gone.has(placeOf(m).bubble)) { itemsMap(doc).delete(id); removed++ }
    for (const id of gone) { bubblesMap(doc).delete(id); removed++ }
    for (const [id, m] of [...linksMap(doc)]) if (![m.get('from'), m.get('to')].every(end => bubblesMap(doc).has(end as string))) { linksMap(doc).delete(id); removed++ }
  })
  return removed
}

// ---------- Paste and import ----------

export interface PlannedItem extends NewItem { depth: number }
export interface PlannedBubble { heading: NewItem; items: PlannedItem[] }

const withDates = <T extends NewItem>(item: T): T => (item.runs ? { ...item, runs: formatRuns(item.runs) } : item)

/** Adds reviewed bubbles in one change, so one undo removes them all. */
export function addPlanned(doc: Y.Doc, by: Person, plans: PlannedBubble[], place: (index: number) => { x: number; y: number }): string[] {
  const now = Date.now()
  return change(doc, () => plans.map((plan, index) => {
    // A millisecond apart, so that bubbles are read out in the order they were pasted.
    const { bubble, heading } = createBubble(doc, by, { ...place(index), ...withDates(plan.heading), at: now + index })
    addLines(doc, by, bubble, heading, plan.items)
    return bubble
  }))
}
export function addLines(doc: Y.Doc, by: Person, bubble: string, afterId: string, lines: PlannedItem[]) {
  change(doc, () => {
    const found = find(doc, afterId)
    if (!found) return
    const { list, item } = found
    let root = item
    while (root.parent) root = list.find(i => i.id === root.parent)!
    const tops = siblings(list, null)
    const next = tops[root.kind === 'heading' ? 0 : tops.indexOf(root) + 1]?.order ?? null
    let topOrder = root.kind === 'heading' ? null : root.order
    const last = new Map<string | null, string | null>()
    // The most recent line at each depth, which is what a deeper line nests under.
    const trail: string[] = []
    for (const line of lines) {
      const depth = Math.min(line.depth, trail.length)
      const parent = depth ? trail[depth - 1]! : null
      let order: string
      if (parent === null) order = topOrder = keyBetween(topOrder, next)
      else { order = keyBetween(last.get(parent) ?? null, null); last.set(parent, order) }
      trail.length = depth
      trail.push(putItem(doc, { bubble, parent, order }, by, withDates(line), Date.now()))
    }
  })
}
