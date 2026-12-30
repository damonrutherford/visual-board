import { flushSync } from 'react-dom'
import type { Editor } from '@tiptap/core'
import * as m from '../../shared/model'
import { arrange, clash, type Rect } from '../../shared/arrange'
import { today, type Day } from '../../shared/dates'
import { markerLoop, outline, PAD, type Point } from '../../shared/shapes'
import { textOf } from '../../shared/richtext'
import { groupColour, isTraced, MARKER_WIDTHS, recolourPart, type BubbleStyle, type CategoryId, type ColourId, type Part, type Shape } from '../../shared/styles'
import { notify, notifyUndo } from '../ui/bits'
import { Store } from '../store'
import type { BoardSession } from './session'

export interface View { x: number; y: number; z: number }
export interface Box { x: number; y: number; w: number; h: number }
type Caret = 'start' | 'end' | number | { x: number; edge: 'top' | 'bottom' }
export interface Look { style?: Partial<BubbleStyle>; category?: CategoryId | null; /** A colour for the outline, the background or both. */ paint?: { part: Part; to: ColourId | 'white' | null } }

const MIN_ZOOM = 0.2
const MAX_ZOOM = 3
const MIN_WIDTH = 90
const GAP = 24
const REACH = 600
/** Where the arrow handle sits on shapes that leave the corner of their box empty, as a share of the box. */
const HANDLE_AT: Partial<Record<Shape, [number, number]>> = { circle: [0.87, 0.87], oval: [0.87, 0.87], diamond: [0.76, 0.76] }

/**
 * Everything about the canvas that is personal to this window: where it is looking, what is selected,
 * which line is being edited, and where measured text ends up on screen. None of it is saved to the board.
 */
export class CanvasController {
  readonly view = new Store<View>({ x: 0, y: 0, z: 1 })
  readonly selected = new Store<ReadonlySet<string>>(new Set())
  readonly editing = new Store<string | null>(null)
  /** Whole lines selected across one bubble. */
  readonly lines = new Store<ReadonlySet<string>>(new Set())
  /** Goes up when boxes change, for controls that sit beside a bubble. */
  readonly layoutVersion = new Store(0)
  readonly preview = new Store<Look | null>(null)
  readonly near = new Store<ReadonlySet<string>>(new Set())
  readonly boxes = new Map<string, Box>()
  /** The drawn outline of each bubble, in board coordinates, for arrows to end on. */
  readonly outlines = new Map<string, { points: Point[]; /** Half the width of a marker pen, which is drawn outside the points. */ edge: number }>()
  /** The selected arrow. */
  readonly link = new Store<string | null>(null)
  /** The bubble a new arrow starts from, while its other end is being chosen. `at` is the pointer, when dragging. */
  readonly linking = new Store<{ from: string; at: { x: number; y: number } | null } | null>(null)
  readonly today = new Store<Day>(today())
  readonly editors = new Map<string, Editor>()
  root: HTMLElement | null = null
  private readonly itemEls = new Map<string, HTMLElement>()
  private readonly bubbleEls = new Map<string, HTMLElement>()
  private readonly sizes = new Map<string, [number, number]>()
  private wantFocus: { id: string; at: Caret } | null = null
  private draft: { bubble: string; undoLength: number } | null = null
  /** Where every bubble was when last checked for overlaps. */
  private seen = new Map<string, Box & { key: string | null }>()
  /** True after this person's own change. Undo, redo and other people's changes never move anything else. */
  private armed = false
  private opened = false
  private dragging = false
  private readonly observer = new ResizeObserver(entries => {
    const dirty = new Set<string>()
    for (const entry of entries) {
      const el = entry.target as HTMLElement
      if (!el.isConnected) continue
      this.sizes.set(el.dataset.item!, [el.offsetWidth, el.offsetHeight])
      dirty.add(el.dataset.bubble!)
    }
    dirty.forEach(id => this.layout(id))
    this.laidOut()
  })
  private readonly off: (() => void)[]

  constructor(readonly session: BoardSession) {
    this.off = [session.board.subscribe(() => this.boardChanged()), this.view.subscribe(() => { this.applyView(); this.updateNear() }), this.preview.subscribe(() => this.layoutAll())]
    const watch = (tr: { local: boolean; origin: unknown; changed: Map<unknown, unknown> }) => { if (tr.changed.size) this.armed = tr.local && tr.origin !== session.undo && session.undo.trackedOrigins.has(tr.origin) }
    session.doc.on('afterTransaction', watch)
    const tick = setInterval(() => this.today.set(today()), 30_000)
    this.off.push(() => session.doc.off('afterTransaction', watch), () => clearInterval(tick))
  }
  destroy() { this.observer.disconnect(); this.off.forEach(f => f()) }

  get board() { return this.session.board.get() }
  bubble = (id: string) => this.board.bubbles.find(b => b.id === id)
  item = (id: string) => { for (const b of this.board.bubbles) { const item = b.items.find(i => i.id === id); if (item) return { bubble: b, item } } return null }
  lookOf(bubble: m.Bubble) {
    const preview = this.selected.get().has(bubble.id) ? this.preview.get() : null
    return { style: { ...bubble.style, ...preview?.style }, category: preview?.category !== undefined ? preview.category : bubble.category, ...(preview?.paint ? recolourPart(bubble, preview.paint.part, preview.paint.to) : { colour: bubble.colour, fill: bubble.fill }) }
  }

  // ---------- Elements and layout ----------

  attachRoot = (el: HTMLElement) => { this.root = el; this.applyView(); this.layoutAll(); this.fit(); void document.fonts.ready.then(() => requestAnimationFrame(() => this.open())); return () => { this.root = null } }
  attachItem = (id: string, el: HTMLElement) => {
    this.itemEls.set(id, el)
    this.sizes.set(id, [el.offsetWidth, el.offsetHeight])
    this.observer.observe(el)
    return () => { this.observer.unobserve(el); this.itemEls.delete(id); this.sizes.delete(id) }
  }
  attachBubble = (id: string, el: HTMLElement) => { this.bubbleEls.set(id, el); return () => { this.bubbleEls.delete(id); this.boxes.delete(id); this.outlines.delete(id) } }

  /** Items never move within the page, only on screen. Moving them in the page loses letters while someone types. */
  layout(id: string) {
    const bubble = this.bubble(id)
    const el = this.bubbleEls.get(id)
    if (!bubble || !el) return
    const { style, category } = this.lookOf(bubble)
    const parts = bubble.items.map(i => ({ el: this.itemEls.get(i.id), size: this.sizes.get(i.id) ?? [0, 0] }))
    const tag = el.querySelector<HTMLElement>('.tag')
    const w = Math.max(MIN_WIDTH, tag && category ? tag.offsetWidth : 0, ...parts.map(p => p.size[0]!))
    // Only the heading is centred. The lines under it move as one block, so that they share a straight left edge.
    const body = Math.max(0, ...parts.slice(1).map(p => p.size[0]!))
    let h = 0
    for (const [i, part] of parts.entries()) {
      const dx = style.align === 'centre' ? (w - (i ? body : part.size[0]!)) / 2 : 0
      if (part.el) part.el.style.transform = `translate(${bubble.x + dx}px, ${bubble.y + h}px)`
      h += part.size[1]!
    }
    el.style.transform = `translate(${bubble.x}px, ${bubble.y}px)`
    if (tag) {
      if (category) { tag.style.transform = `translate(${style.align === 'centre' ? (w - tag.offsetWidth) / 2 : 0}px, ${h + 6}px)`; h += 30 }
    }
    const { d, polygon: shape } = outline(style.shape, w, h, id)
    for (const path of el.querySelectorAll('path[data-ring]')) path.setAttribute('d', d)
    const pen = MARKER_WIDTHS[style.outline]
    const loop = pen ? markerLoop(style.shape, shape, w, h, id, pen) : null
    if (loop) for (const path of el.querySelectorAll('path[data-loop]')) path.setAttribute('d', loop.d)
    if (loop) el.querySelector('path[data-inner]')?.setAttribute('d', loop.inner)
    const polygon = loop?.polygon ?? shape
    const edge = (pen ?? 0) / 2
    const xs = polygon.map(p => p[0])
    const ys = polygon.map(p => p[1])
    const [left, top] = [Math.min(...xs) - edge, Math.min(...ys) - edge]
    const box = { x: bubble.x + left, y: bubble.y + top, w: Math.max(...xs) + edge - left, h: Math.max(...ys) + edge - top }
    const sticker = el.querySelector<HTMLElement>('.sticker')
    if (sticker) sticker.style.transform = `translate(${w + PAD.x - 14}px, ${-PAD.y - 26}px)`
    const grip = el.querySelector<HTMLElement>('.grip')
    if (grip) grip.style.transform = `translate(${w / 2 - 22}px, ${top - 24}px)`
    const handle = el.querySelector<HTMLElement>('.handle')
    const spot = MARKER_WIDTHS[style.outline] && !isTraced(style.shape) ? undefined : HANDLE_AT[style.shape]
    if (handle) handle.style.transform = `translate(${spot ? left + box.w * spot[0] : left + box.w + 2}px, ${spot ? top + box.h * spot[1] : top + box.h - 26}px)`
    this.boxes.set(id, box)
    this.outlines.set(id, { points: polygon.map(p => [p[0] + bubble.x, p[1] + bubble.y]), edge })
  }
  layoutAll() { for (const b of this.board.bubbles) this.layout(b.id); this.laidOut() }
  // ---------- Keeping bubbles apart ----------

  private rects = (): Rect[] => this.board.bubbles.flatMap(b => { const box = this.boxes.get(b.id); return box ? [{ id: b.id, ...box }] : [] })
  private remember() {
    this.seen = new Map(this.board.bubbles.flatMap(b => { const box = this.boxes.get(b.id); return box ? [[b.id, { ...box, key: groupColour(b) }]] : [] }))
  }
  /** Whether a style is being tried out that is not the bubble's own. Trying something never moves the neighbours. */
  private trying() {
    const look = this.preview.get()
    if (!look) return false
    return this.board.bubbles.some(b => this.selected.get().has(b.id) && Object.entries(look.style ?? {}).some(([k, v]) => b.style[k as keyof BubbleStyle] !== v))
  }
  /** Moves bubbles so that none overlap, as part of the change that caused it. Returns whether anything moved. */
  private makeRoom(change: { moved?: Set<string>; grown?: Set<string>; all?: boolean }): Map<string, { dx: number; dy: number }> {
    const { together } = this.board.settings
    const keys = together ? new Map(this.board.bubbles.map(b => [b.id, groupColour(b)])) : null
    const moves = arrange(this.rects(), { ...change, ...(keys ? { colourOf: (id: string) => keys.get(id) ?? null } : {}) })
    this.remember()
    if (!moves.size) return moves
    const places = [...moves].map(([id, { dx, dy }]) => {
      const was = this.seen.get(id)!
      this.seen.set(id, { ...was, x: was.x + dx, y: was.y + dy })
      const b = this.bubble(id)!
      return { id, x: b.x + dx, y: b.y + dy }
    })
    this.session.follow(doc => m.moveBubbles(doc, places))
    return moves
  }
  /** Works out what this person's last change did to the layout, and makes room for it. */
  private checkRoom() {
    if (!this.opened || this.dragging || this.trying()) return
    if (!this.armed) { this.remember(); return }
    const [moved, grown] = [new Set<string>(), new Set<string>()]
    for (const b of this.board.bubbles) {
      const box = this.boxes.get(b.id)
      if (!box) continue
      const was = this.seen.get(b.id)
      if (!was) { if (b.id === this.draft?.bubble) grown.add(b.id); else moved.add(b.id) }
      else if (box.w > was.w + 0.5 || box.h > was.h + 0.5 || was.key !== groupColour(b)) grown.add(b.id)
      else if (Math.abs(box.x - was.x) > 0.5 || Math.abs(box.y - was.y) > 0.5) moved.add(b.id)
    }
    if (moved.size || grown.size) this.makeRoom({ moved, grown }); else this.remember()
  }
  /** Boards made before bubbles kept apart may have overlaps, which are sorted out once on opening. */
  private open() {
    if (this.opened || !this.root) return
    this.opened = true
    if (!this.makeRoom({ all: true }).size) return
    this.session.undo.stopCapturing()
    this.fit()
    notifyUndo('Some bubbles overlapped, so they have been moved apart.', this.session.undoLater())
  }
  /** Sorts out the whole board, for example after choosing to keep colours together. */
  tidy() { this.makeRoom({ all: true }) }
  startDrag() { this.dragging = true }
  endDrag(ids: Iterable<string>) {
    this.dragging = false
    const moves = this.makeRoom({ moved: new Set(ids) })
    return [...ids].some(id => moves.has(id))
  }
  /** Moves bubbles one step by keyboard, passing over anything in the way. */
  step(ids: string[], dx: number, dy: number) {
    const others = this.rects().filter(r => !ids.includes(r.id))
    const own = this.rects().filter(r => ids.includes(r.id))
    let n = 1
    while (n < 500 && own.some(a => others.some(b => clash({ ...a, x: a.x + dx * n, y: a.y + dy * n }, b)))) n++
    m.moveBubbles(this.session.doc, ids.map(id => { const b = this.bubble(id)!; return { id, x: b.x + dx * n, y: b.y + dy * n } }))
  }

  private laidOut() { this.checkRoom(); this.updateNear(); this.layoutVersion.set(this.layoutVersion.get() + 1) }
  applyView() {
    const { x, y, z } = this.view.get()
    const world = this.root?.querySelector<HTMLElement>('.world')
    if (world) world.style.transform = `translate(${x}px, ${y}px) scale(${z})`
  }
  /** Bubbles near the visible area get real editors. The rest show plain text, which is much lighter. */
  private updateNear() {
    if (!this.root) return
    const { x, y, z } = this.view.get()
    const [w, h] = [this.root.clientWidth, this.root.clientHeight]
    const near = new Set<string>()
    for (const b of this.board.bubbles) {
      const box = this.boxes.get(b.id) ?? { x: b.x, y: b.y, w: 300, h: 300 }
      if ((box.x + box.w) * z + x > -REACH && box.x * z + x < w + REACH && (box.y + box.h) * z + y > -REACH && box.y * z + y < h + REACH) near.add(b.id)
    }
    const old = this.near.get()
    if (near.size !== old.size || [...near].some(id => !old.has(id))) this.near.set(near)
  }
  private boardChanged() {
    const ids = new Set(this.board.bubbles.map(b => b.id))
    if ([...this.selected.get()].some(id => !ids.has(id))) this.selected.set(new Set([...this.selected.get()].filter(id => ids.has(id))))
    if ([...this.lines.get()].some(id => !this.item(id))) this.lines.set(new Set())
    const link = this.link.get()
    if (link && !this.board.links.some(l => l.id === link)) this.link.set(null)
    const linking = this.linking.get()
    if (linking && !ids.has(linking.from)) this.linking.set(null)
  }

  // ---------- Looking around ----------

  toWorld(clientX: number, clientY: number) {
    const r = this.root!.getBoundingClientRect()
    const { x, y, z } = this.view.get()
    return { x: (clientX - r.left - x) / z, y: (clientY - r.top - y) / z }
  }
  panBy(dx: number, dy: number) { const v = this.view.get(); this.view.set({ ...v, x: v.x + dx, y: v.y + dy }) }
  zoomTo(z: number, clientX?: number, clientY?: number) {
    const r = this.root!.getBoundingClientRect()
    const [cx, cy] = [(clientX ?? r.left + r.width / 2) - r.left, (clientY ?? r.top + r.height / 2) - r.top]
    const v = this.view.get()
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z))
    this.view.set({ z: next, x: cx - ((cx - v.x) / v.z) * next, y: cy - ((cy - v.y) / v.z) * next })
  }
  zoomBy = (factor: number) => this.zoomTo(this.view.get().z * factor)
  fit(ids?: Iterable<string>) {
    const boxes = [...(ids ?? this.board.bubbles.map(b => b.id))].flatMap(id => this.boxes.get(id) ?? [])
    const [w, h] = [this.root!.clientWidth, this.root!.clientHeight]
    if (!boxes.length) { this.view.set({ x: w / 2, y: h / 2, z: 1 }); return }
    const [l, t] = [Math.min(...boxes.map(b => b.x)), Math.min(...boxes.map(b => b.y))]
    const [r, b] = [Math.max(...boxes.map(b => b.x + b.w)), Math.max(...boxes.map(b => b.y + b.h))]
    const z = Math.min(1, Math.max(MIN_ZOOM, Math.min((w - 80) / (r - l), (h - 120) / (b - t))))
    this.view.set({ z, x: w / 2 - ((l + r) / 2) * z, y: h / 2 - ((t + b) / 2) * z })
  }
  /** Pans just enough to bring a rectangle, in window coordinates, into view. */
  reveal(rect: { left: number; right: number; top: number; bottom: number }, margin = 40) {
    const r = this.root!.getBoundingClientRect()
    const shift = (lo: number, hi: number, min: number, max: number) => (lo < min + margin ? min + margin - lo : hi > max - margin ? Math.max(max - margin - hi, min + margin - lo) : 0)
    const [dx, dy] = [shift(rect.left, rect.right, r.left, r.right), shift(rect.top, rect.bottom, r.top, r.bottom)]
    if (dx || dy) this.panBy(dx, dy)
  }
  /** `covered` is the width of a panel lying over the right-hand side. */
  revealBubble(id: string, covered = 0) {
    const box = this.boxes.get(id)
    if (!box) return
    const r = this.root!.getBoundingClientRect()
    const { x, y, z } = this.view.get()
    this.reveal({ left: r.left + x + box.x * z, right: r.left + x + (box.x + box.w) * z + covered, top: r.top + y + box.y * z, bottom: r.top + y + (box.y + box.h) * z })
  }
  revealCaret() {
    const id = this.editing.get()
    const view = id ? this.editors.get(id)?.view : undefined
    if (view?.hasFocus()) this.reveal(view.coordsAtPos(view.state.selection.head))
  }

  /** The closest gap to a point that a new bubble fits in. Taken boxes include ones added in the same go. */
  freeSpot(near: { x: number; y: number }, size = { w: 220, h: 110 }, extra: Box[] = []): { x: number; y: number } {
    const taken = [...this.boxes.values(), ...extra]
    const clear = (x: number, y: number) => taken.every(b => x + size.w + GAP < b.x || x > b.x + b.w + GAP || y + size.h + GAP < b.y || y > b.y + b.h + GAP)
    const [x0, y0] = [near.x - size.w / 2, near.y - size.h / 2]
    for (let ring = 0; ring < 60; ring++) {
      const steps = Math.max(1, ring * 8)
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2
        const [x, y] = [x0 + Math.cos(a) * ring * 70, y0 + Math.sin(a) * ring * 50]
        if (clear(x, y)) return { x: x + 30, y: y + 30 }
      }
    }
    return { x: Math.max(...taken.map(b => b.x + b.w)) + GAP + 30, y: y0 }
  }
  centre() { const r = this.root!.getBoundingClientRect(); return this.toWorld(r.left + r.width / 2, r.top + r.height / 2) }
  /** Places for several new bubbles, in rows that read left to right. */
  spots(heights: number[]): { x: number; y: number }[] {
    const colW = 340
    // Enough columns to come out roughly the shape of a screen.
    const area = heights.reduce((a, h) => a + (h + 70) * colW, 0)
    const cols = Math.min(heights.length, Math.max(1, Math.round(Math.sqrt(area * 1.6) / colW)))
    const rows: number[] = []
    heights.forEach((h, i) => { const r = Math.floor(i / cols); rows[r] = Math.max(rows[r] ?? 0, h + 70) })
    const total = rows.reduce((a, b) => a + b, 0)
    const at = this.freeSpot(this.centre(), { w: cols * colW, h: total })
    return heights.map((_, i) => ({ x: at.x + (i % cols) * colW, y: at.y + rows.slice(0, Math.floor(i / cols)).reduce((a, b) => a + b, 0) }))
  }

  // ---------- Selecting and editing ----------

  select(ids: Iterable<string>, focus = true) {
    this.stopEditing(false)
    this.lines.set(new Set())
    this.preview.set(null)
    this.link.set(null)
    const next = new Set(ids)
    this.selected.set(next)
    if (focus) this.focusSelection()
  }
  focusSelection() {
    const last = [...this.selected.get()].at(-1)
    const el = last ? this.bubbleEls.get(last) : null
    ;(el ?? this.root)?.focus({ preventScroll: true })
  }
  /** Puts the caret in a line at once, before the browser can deliver another key press. */
  edit(id: string, at: Caret = 'end') {
    const found = this.item(id)
    if (!found) return
    this.wantFocus = { id, at }
    flushSync(() => {
      this.lines.set(new Set())
      this.preview.set(null)
      this.link.set(null)
      this.selected.set(new Set([found.bubble.id]))
      this.editing.set(id)
    })
    this.tryFocus()
  }
  registerEditor(id: string, editor: Editor) {
    this.editors.set(id, editor)
    this.tryFocus()
    return () => { if (this.editors.get(id) === editor) this.editors.delete(id) }
  }
  private tryFocus() {
    const want = this.wantFocus
    const editor = want && this.editors.get(want.id)
    if (!want || !editor) return
    this.wantFocus = null
    const { view } = editor
    const end = view.state.doc.content.size - 1
    let pos = want.at === 'start' ? 1 : end
    if (typeof want.at === 'number') pos = Math.min(end, 1 + want.at)
    if (typeof want.at === 'object') {
      const r = view.dom.getBoundingClientRect()
      const x = Math.min(Math.max(want.at.x, r.left + 1), r.right - 1)
      pos = view.posAtCoords({ left: x, top: want.at.edge === 'top' ? r.top + 6 : r.bottom - 6 })?.pos ?? pos
    }
    view.focus()
    editor.commands.setTextSelection(pos)
    this.revealCaret()
  }
  /** Repeats lines just below, in the same bubble, and moves to the copy. */
  duplicate(ids: string[]) {
    const lines = ids.length > 1 || this.lines.get().size > 0
    const made = this.session.act((doc, me) => m.duplicateLines(doc, me, ids))
    if (!made.length) { notify('A heading cannot be duplicated. Use Copy to… to put it in another bubble.'); return }
    if (lines) { this.lines.set(new Set(made)); this.root?.focus({ preventScroll: true }) } else this.edit(made[0]!)
  }
  /** Called when a line gains focus by any route, such as a click. */
  editorFocused(id: string) {
    const found = this.item(id)
    if (!found) return
    if (this.editing.get() !== id) this.left(this.editing.get(), id)
    this.lines.set(new Set())
    this.link.set(null)
    this.selected.set(new Set([found.bubble.id]))
    this.editing.set(id)
  }
  stopEditing(focus = true) {
    const id = this.editing.get()
    if (!id) return
    this.wantFocus = null
    this.editors.get(id)?.commands.blur()
    this.editing.set(null)
    this.left(id, null)
    if (focus) this.focusSelection()
  }
  /** Tidies up after leaving a line: an empty line goes, and so does a bubble nobody typed in. */
  private left(id: string | null, next: string | null) {
    const found = id && this.item(id)
    if (!found || (next && this.item(next)?.bubble.id === found.bubble.id)) return
    const { bubble, item } = found
    const { doc, undo } = this.session
    if (m.isEmptyBubble(bubble) && bubble.items.every(i => i.type === 'note')) {
      m.discardEmpty(doc, bubble.id)
      // A cancelled bubble should not need an extra undo to get past.
      if (this.draft?.bubble === bubble.id && undo.undoStack.length >= this.draft.undoLength) { undo.undoStack.length = this.draft.undoLength; undo.stopCapturing() }
    } else if (item.kind === 'item' && !textOf(item.body).trim() && item.type === 'note') m.deleteItem(doc, item.id)
    this.draft = null
  }

  /** The closest place to a point where an empty bubble touches nothing. */
  private clearOf(at: { x: number; y: number }) {
    const moves = arrange([...this.rects(), { id: '', x: at.x - 34, y: at.y - 26, w: 190, h: 84 }], { moved: new Set(['']) }).get('')
    return moves ? { x: at.x + moves.dx, y: at.y + moves.dy } : at
  }
  // ---------- Arrows ----------

  /** Starts an arrow from a bubble. With two selected, links them straight away. */
  startLink() {
    const ids = [...this.selected.get()]
    if (!ids.length) { notify('Select a bubble first.'); return }
    if (ids.length === 2) { this.finishLink(ids[0]!, ids[1]!); return }
    if (this.board.bubbles.length < 2) { notify('Add a second bubble to link to.'); return }
    this.select([ids.at(-1)!])
    this.linking.set({ from: ids.at(-1)!, at: null })
  }
  finishLink(from: string, to: string) {
    this.linking.set(null)
    if (from === to) return
    const id = this.session.act(doc => m.addLink(doc, from, to))
    if (id) this.selectLink(id)
  }
  selectLink(id: string) {
    // Drawn at once, so that a new arrow is there to take the focus.
    flushSync(() => { this.select([], false); this.link.set(id) })
    document.getElementById(`link-${id}`)?.focus({ preventScroll: true })
  }
  /** The bubble under a point in the window. */
  bubbleAt(clientX: number, clientY: number): string | null {
    const el = document.elementFromPoint(clientX, clientY)
    return el?.closest<HTMLElement>('.item')?.dataset.bubble ?? el?.closest<HTMLElement>('[data-ring-of]')?.dataset.ringOf ?? null
  }

  newBubble(at?: { x: number; y: number }) {
    this.stopEditing(false)
    const spot = at ? this.clearOf(at) : this.freeSpot(this.centre())
    const undoLength = this.session.undo.undoStack.length
    const { bubble, heading } = this.session.act((doc, me) => m.createBubble(doc, me, spot))
    this.draft = { bubble, undoLength }
    this.edit(heading, 'start')
    this.revealBubble(bubble)
  }

  /** The nearest bubble in a direction, for moving around with the arrow keys. */
  neighbour(from: string, dx: number, dy: number): string | null {
    const mid = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 })
    const box = this.boxes.get(from)
    if (!box) return null
    const a = mid(box)
    let best: string | null = null
    let score = Infinity
    for (const [id, other] of this.boxes) {
      if (id === from) continue
      const b = mid(other)
      const along = (b.x - a.x) * dx + (b.y - a.y) * dy
      const across = Math.abs((b.x - a.x) * dy) + Math.abs((b.y - a.y) * dx)
      if (along <= 0) continue
      const s = along + across * 2
      if (s < score) { score = s; best = id }
    }
    return best
  }
}
