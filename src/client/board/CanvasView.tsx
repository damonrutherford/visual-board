import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as m from '../../shared/model'
import { keyName, type Action, type Shortcuts } from '../../shared/shortcuts'
import { groupColour, isTraced, MARKER_WIDTHS, paint, type Colours } from '../../shared/styles'
import { Icon, notify } from '../ui/bits'
import { useStore } from '../store'
import type { CanvasController } from './canvas'
import { linesToClipboard, type Hooks } from './editor'
import { hasMark, ItemView } from './ItemView'
import { Links } from './Links'

const lookKey = ({ style: s, ...colours }: Colours & Pick<m.Bubble, 'style'>) => `${s.font} ${s.size} ${s.align}${paint(colours).tinted ? ' tinted' : ''}`
const LONG = 14

export function Canvas({ c, hooks, shortcuts, onAction, onDelete }: { c: CanvasController; hooks: Hooks; shortcuts: Shortcuts; onAction: (a: Action) => void; onDelete: () => void }) {
  const board = useStore(c.session.board)
  const selected = useStore(c.selected)
  const lines = useStore(c.lines)
  const near = useStore(c.near)
  const linking = useStore(c.linking)
  const now = useStore(c.today)
  useStore(c.preview)
  const root = useRef<HTMLDivElement>(null)
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null)

  useLayoutEffect(() => c.attachRoot(root.current!), [c])
  useLayoutEffect(() => { c.layoutAll() }, [c, board, near])

  // React listens to wheel events passively, so this one is added by hand.
  useEffect(() => {
    const el = root.current!
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const unit = e.deltaMode === 1 ? 20 : 1
      if (e.ctrlKey || e.metaKey) c.zoomTo(c.view.get().z * Math.exp(-Math.max(-60, Math.min(60, e.deltaY * unit)) * 0.006), e.clientX, e.clientY)
      else c.panBy(-(e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * unit, e.shiftKey && !e.deltaX ? 0 : -e.deltaY * unit)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [c])

  // Items stay in id order in the page for good. Reading order comes from aria-owns on each bubble.
  const items = useMemo(() => board.bubbles.flatMap((bubble, rank) => bubble.items.map(item => ({ item, bubble, rank }))).sort((a, b) => (a.item.id < b.item.id ? -1 : 1)), [board])
  const bubbles = useMemo(() => board.bubbles.map((bubble, rank) => ({ bubble, rank })).sort((a, b) => (a.bubble.id < b.bubble.id ? -1 : 1)), [board])
  const zOf = (id: string, rank: number) => (selected.has(id) ? 2 * (rank + board.bubbles.length) : 2 * rank) + 1

  // A selected bubble is always at full strength, so that it can be read and changed.
  const faded = (b: m.Bubble) => board.settings.fade && !selected.has(b.id) && m.isFinished(b)

  /** Follows the pointer until it is released, wherever it goes. */
  const track = (move: (e: PointerEvent) => void, end: (e: PointerEvent | null) => void) => {
    const up = (e: PointerEvent) => { stop(); end(e.type === 'pointerup' ? e : null) }
    const stop = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up) }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }

  const dragBubbles = (e: React.PointerEvent, id: string) => {
    e.preventDefault()
    const extend = e.shiftKey || e.ctrlKey || e.metaKey
    const now = c.selected.get()
    if (extend) { const next = new Set(now); if (next.has(id)) next.delete(id); else next.add(id); c.select(next); if (!next.has(id)) return } else if (!now.has(id)) c.select([id]); else c.select(now)
    const start = c.toWorld(e.clientX, e.clientY)
    const from = [...c.selected.get()].flatMap(b => { const x = c.bubble(b); return x ? [{ id: b, x: x.x, y: x.y }] : [] })
    let moved = false
    track(ev => {
      const p = c.toWorld(ev.clientX, ev.clientY)
      const [dx, dy] = [p.x - start.x, p.y - start.y]
      if (!moved && Math.hypot(dx, dy) * c.view.get().z < 4) return
      if (!moved) { moved = true; c.session.undo.stopCapturing(); c.startDrag() }
      // Counting every move as recent keeps the whole drag in one undo step, however long it takes.
      else c.session.undo.lastChange = Date.now()
      m.moveBubbles(c.session.doc, from.map(f => ({ id: f.id, x: f.x + dx, y: f.y + dy })))
    }, end => {
      if (moved && c.endDrag(end ? from.map(f => f.id) : []) && c.board.settings.together && from.some(f => { const b = c.bubble(f.id); return b && groupColour(b) })) notify('Kept beside its colour. You can change this in Board settings.')
      if (moved) c.session.undo.stopCapturing()
      if (moved && !end) c.session.undo.undo()
      if (!moved && !extend && now.size > 1) c.select([id])
    })
  }

  /** Draws an arrow to wherever the pointer is let go. A click without dragging leaves the other end to be chosen. */
  const dragLink = (e: React.PointerEvent, from: string) => {
    e.preventDefault()
    const start = { x: e.clientX, y: e.clientY }
    c.select([from])
    let moved = false
    track(ev => {
      if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5) return
      moved = true
      c.linking.set({ from, at: c.toWorld(ev.clientX, ev.clientY) })
    }, end => {
      const to = end && c.bubbleAt(end.clientX, end.clientY)
      if (!moved) { if (end) c.startLink(); return }
      if (to && to !== from) c.finishLink(from, to)
      else { c.linking.set(null); if (end) notify('Let go over another bubble to link to it.') }
    })
  }

  const onPointerDown = (e: React.PointerEvent) => {
    const target = e.target as HTMLElement
    const link = target.closest<SVGElement>('[data-link]')
    const handle = target.closest<HTMLElement>('[data-link-from]')
    if (e.button === 0 && linking) {
      e.preventDefault()
      const to = c.bubbleAt(e.clientX, e.clientY)
      if (to && to !== linking.from) c.finishLink(linking.from, to); else c.linking.set(null)
      return
    }
    if (e.button === 0 && handle) { dragLink(e, handle.dataset.linkFrom!); return }
    if (e.button === 0 && link) { e.preventDefault(); c.selectLink(link.dataset.link!); return }
    const line = target.closest<HTMLElement>('.item')
    const ring = target.closest<HTMLElement>('[data-ring-of]')
    if (e.button === 1 || (e.button === 0 && !line && !ring && !e.shiftKey)) {
      e.preventDefault()
      if (e.button === 0) { c.select([]) }
      let last = { x: e.clientX, y: e.clientY }
      root.current!.classList.add('panning')
      track(ev => { c.panBy(ev.clientX - last.x, ev.clientY - last.y); last = { x: ev.clientX, y: ev.clientY } }, () => root.current?.classList.remove('panning'))
      return
    }
    if (e.button !== 0) return
    if (ring && !line) { dragBubbles(e, ring.dataset.ringOf!); return }
    if (!line) {
      // Shift and drag draws a box around bubbles.
      e.preventDefault()
      const a = { x: e.clientX, y: e.clientY }
      const before = c.selected.get()
      const area = root.current!.getBoundingClientRect()
      track(ev => {
        const [l, t, r, b] = [Math.min(a.x, ev.clientX), Math.min(a.y, ev.clientY), Math.max(a.x, ev.clientX), Math.max(a.y, ev.clientY)]
        setMarquee({ x: l - area.left, y: t - area.top, w: r - l, h: b - t })
        const [p, q] = [c.toWorld(l, t), c.toWorld(r, b)]
        const hit = [...c.boxes].filter(([, x]) => x.x < q.x && x.x + x.w > p.x && x.y < q.y && x.y + x.h > p.y).map(([id]) => id)
        c.select([...before, ...hit], false)
      }, () => { setMarquee(null); c.focusSelection() })
      return
    }
    const bubble = line.dataset.bubble!
    if (e.ctrlKey || e.metaKey) { if (!target.closest('a')) dragBubbles(e, bubble); return }
    if (!target.closest('.text')) {
      // The edges of a line act like the bubble around it.
      if (!target.closest('button, input, form')) {
        const id = line.dataset.item!
        const box = line.getBoundingClientRect()
        e.preventDefault()
        c.edit(id, e.clientX < box.left + 24 ? 'start' : 'end')
      }
      return
    }
    // An ordinary drag inside a line selects text. Once it reaches another line, it selects whole lines.
    const from = line.dataset.item!
    track(ev => {
      const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('.item')
      const picked = c.lines.get()
      if (!over || over.dataset.bubble !== bubble || (over.dataset.item === from && !picked.size)) return
      if (!picked.size) { c.stopEditing(false); getSelection()?.removeAllRanges(); root.current!.classList.add('picking') }
      const list = c.bubble(bubble)?.items ?? []
      const [i, j] = [list.findIndex(x => x.id === from), list.findIndex(x => x.id === over.dataset.item)].sort((x, y) => x - y) as [number, number]
      const next = new Set(list.slice(i, j + 1).map(x => x.id))
      if (next.size !== picked.size || [...next].some(x => !picked.has(x))) c.lines.set(next)
    }, () => { root.current?.classList.remove('picking'); if (c.lines.get().size) root.current?.focus({ preventScroll: true }) })
  }

  const pickedItems = () => { const f = c.item([...c.lines.get()][0] ?? ''); return f ? f.bubble.items.filter(i => c.lines.get().has(i.id)) : [] }
  const copied = () => (c.lines.get().size ? pickedItems() : board.bubbles.filter(b => c.selected.get().has(b.id)).flatMap(b => b.items))
  const onCopy = (e: React.ClipboardEvent, cut = false) => {
    if (c.editing.get() || (e.target as HTMLElement).closest('input, textarea')) return
    const list = copied()
    if (!list.length) return
    e.preventDefault()
    const { text, html } = linesToClipboard(list)
    e.clipboardData.setData('text/plain', text)
    e.clipboardData.setData('text/html', html)
    if (cut && c.lines.get().size) removeLines()
  }
  const removeLines = () => {
    const list = pickedItems()
    c.lines.set(new Set())
    c.session.act(doc => list.filter(i => i.kind !== 'heading').forEach(i => m.deleteItem(doc, i.id)))
    if (list.some(i => i.kind === 'heading')) notify('The heading stays. Delete the bubble to remove it.')
    root.current?.focus({ preventScroll: true })
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, textarea, button, .ProseMirror')) return
    const mod = e.ctrlKey || e.metaKey
    const key = e.key.toLowerCase()
    const onLink = (e.target as HTMLElement).closest<SVGElement>('[data-link]')?.dataset.link
    const done = () => { e.preventDefault(); e.stopPropagation() }
    if (mod && key === 'z') { done(); if (e.shiftKey) c.session.undo.redo(); else c.session.undo.undo(); return }
    if (mod && key === 'y') { done(); c.session.undo.redo(); return }
    const arrows: Record<string, [number, number]> = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] }
    if (linking && key === 'escape') { done(); c.linking.set(null); c.select([linking.from]); return }
    if (linking && key === 'enter') { done(); c.finishLink(linking.from, [...c.selected.get()].at(-1) ?? linking.from); return }
    if (onLink) {
      if (key === 'escape') { done(); c.select([]); return }
      if (key === 'delete' || key === 'backspace') { done(); c.session.act(doc => m.deleteLink(doc, onLink)); root.current?.focus({ preventScroll: true }); return }
      if (key === 'enter' || key === ' ') { done(); document.querySelector<HTMLElement>('.link-bar button')?.focus(); return }
    }
    const picked = pickedItems()
    if (picked.length) {
      if (mod && key === 'd') { done(); c.duplicate(picked.map(i => i.id)) }
      else if (key === 'escape') { done(); c.edit(picked[0]!.id) }
      else if (key === 'delete' || key === 'backspace') { done(); removeLines() }
      else if (key === 'tab') { done(); c.session.act(doc => { for (const i of e.shiftKey ? [...picked].reverse() : picked) (e.shiftKey ? m.outdent : m.indent)(doc, i.id) }) }
      else if (e.shiftKey && (key === 'arrowdown' || key === 'arrowup')) {
        done()
        const list = c.item(picked[0]!.id)!.bubble.items
        const next = key === 'arrowdown' ? list[list.indexOf(picked.at(-1)!) + 1] : list[list.indexOf(picked[0]!) - 1]
        if (next) c.lines.set(new Set([...picked.map(i => i.id), next.id]))
      } else if (key in arrows) { done(); c.edit((key === 'arrowup' || key === 'arrowleft' ? picked[0]! : picked.at(-1)!).id) }
      return
    }
    if (mod && key === 'a') { done(); c.select(board.bubbles.map(b => b.id)); return }
    const ids = [...c.selected.get()]
    if (key === 'escape') { done(); c.select([]); return }
    if (key === 'enter' && ids.length) { done(); c.edit(c.bubble(ids.at(-1)!)!.items[0]!.id); return }
    if ((key === 'delete' || key === 'backspace') && ids.length) { done(); onDelete(); return }
    if (key in arrows && !mod && !e.altKey) {
      done()
      const [dx, dy] = arrows[key]!
      if (e.shiftKey && ids.length) {
        c.step(ids, dx * 20, dy * 20)
        c.revealBubble(ids.at(-1)!)
      } else if (ids.length) {
        const next = c.neighbour(ids.at(-1)!, dx, dy)
        if (next) { c.select([next]); c.revealBubble(next) }
      } else if (e.shiftKey || !board.bubbles.length) c.panBy(-dx * 80, -dy * 80)
      else { const first = nearestTo(c); if (first) { c.select([first]); c.revealBubble(first) } }
      return
    }
    const name = keyName(e)
    const action = (Object.keys(shortcuts) as Action[]).find(a => shortcuts[a] === name)
    if (action) { done(); onAction(action) }
  }

  return (
    <div
      ref={root} className={`canvas${linking ? ' linking' : ''}`} tabIndex={0} role="application" aria-label={`Board canvas, ${board.bubbles.length} ${board.bubbles.length === 1 ? 'bubble' : 'bubbles'}. Arrow keys move between bubbles, Enter edits.`}
      onPointerDown={onPointerDown} onKeyDown={onKeyDown} onCopy={onCopy} onCut={e => onCopy(e, true)}
      onDoubleClick={e => { if (!(e.target as HTMLElement).closest('.item, [data-ring-of], [data-link], [data-link-from]')) c.newBubble(c.toWorld(e.clientX, e.clientY)) }}
      onContextMenu={e => { const line = (e.target as HTMLElement).closest<HTMLElement>('.item'); if (line && getSelection()?.isCollapsed) { e.preventDefault(); hooks.onMenu(line.dataset.item!) } }}
    >
      <div className="world">
        <Links c={c} />
        {bubbles.map(({ bubble, rank }) => <BubbleView key={bubble.id} bubble={bubble} z={zOf(bubble.id, rank) - 1} on={selected.has(bubble.id)} faded={faded(bubble)} c={c} name={board.categories} />)}
        {items.map(({ item, bubble, rank }) => (
          <ItemView key={item.id} item={item} look={lookKey(c.lookOf(bubble))} now={now} warnDays={board.settings.warnDays} live={near.has(bubble.id)} z={zOf(bubble.id, rank)} wide={bubble.items.length > LONG} inLines={lines.has(item.id)} gutter={!(item.kind === 'heading' && c.lookOf(bubble).style.align === 'centre') && !hasMark(item) && bubble.items.some(hasMark)} faded={faded(bubble)} c={c} hooks={hooks} />
        ))}
      </div>
      {marquee && <div className="marquee" style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }} />}
    </div>
  )
}

function nearestTo(c: CanvasController) {
  const p = c.centre()
  const distance = (id: string) => { const b = c.boxes.get(id)!; return Math.hypot(b.x + b.w / 2 - p.x, b.y + b.h / 2 - p.y) }
  return [...c.boxes.keys()].sort((a, b) => distance(a) - distance(b))[0]
}

function BubbleView({ bubble, z, on, faded, c, name }: { bubble: m.Bubble; z: number; on: boolean; faded: boolean; c: CanvasController; name: m.Board['categories'] }) {
  const el = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => c.attachBubble(bubble.id, el.current!), [c, bubble.id])
  const look = c.lookOf(bubble)
  const { style, category } = look
  const { line: ink, fill, tag } = paint(look)
  const pen = MARKER_WIDTHS[style.outline]
  const thick = style.outline === 'thick' ? 5 : 2.5
  const heading = bubble.items[0]
  return (
    <div ref={el} className={`bubble${on ? ' on' : ''}${faded ? ' faded' : ''}`} data-bubble-id={bubble.id} tabIndex={-1} role="group" aria-roledescription="bubble" aria-labelledby={heading ? `item-${heading.id}` : undefined} aria-owns={bubble.items.map(i => `item-${i.id}`).join(' ')} style={{ zIndex: z }}>
      <svg width="1" height="1" aria-hidden="true" data-ring-of={bubble.id}>
        {on && (pen ? <path data-loop className="halo" strokeLinecap="round" style={{ strokeWidth: pen + 10 }} /> : <path data-ring className="halo" />)}
        <path data-ring fill={fill} stroke={pen ? 'none' : ink} strokeWidth={style.outline === 'double' ? 7 : thick} strokeDasharray={style.outline === 'dashed' ? '10 7' : undefined} strokeLinejoin="round" />
        {style.outline === 'double' && <path data-ring fill="none" stroke={fill} strokeWidth="2.6" strokeLinejoin="round" pointerEvents="none" />}
        {pen && isTraced(style.shape) && <path data-inner fill={fill} />}
        {pen && <path data-loop fill="none" stroke={ink} strokeWidth={pen} strokeLinecap="round" strokeLinejoin="round" />}
      </svg>
      {category && <span className="tag" style={{ color: tag, borderColor: tag }}>{name[category]}</span>}
      {style.sticker && <span className="sticker" aria-hidden="true">{style.sticker}</span>}
      <span className="grip" data-ring-of={bubble.id} aria-hidden="true"><Icon name="grip" /></span>
      <span className="handle" data-link-from={bubble.id} title="Drag to another bubble to link them" aria-hidden="true"><Icon name="arrow" /></span>
    </div>
  )
}
