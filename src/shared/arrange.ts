/*
 * Keeps bubbles from overlapping. Works on plain rectangles, so the same rules can be tested without a browser.
 * A body is a set of boxes that moves as one: a single bubble, or every bubble of one colour when those are kept together.
 */
export interface Rect { id: string; x: number; y: number; w: number; h: number }
type Body = Rect[]
export const GAP = 30
/** Bubbles of one colour count as together when no further apart than this. */
const TOGETHER = 70
const SLACK = 1

export const clash = (a: Rect, b: Rect, gap = GAP - SLACK) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap
const hits = (a: Body, b: Body) => a.some(p => b.some(q => clash(p, q)))
const shift = (body: Body, dx: number, dy: number): Body => (dx || dy ? body.map(b => ({ ...b, x: b.x + dx, y: b.y + dy })) : body)
const centre = (body: Body) => {
  const l = Math.min(...body.map(b => b.x)), t = Math.min(...body.map(b => b.y))
  return { x: (l + Math.max(...body.map(b => b.x + b.w))) / 2, y: (t + Math.max(...body.map(b => b.y + b.h))) / 2 }
}

/** The shortest move that takes a body clear of everything else. The best spot always touches an edge, so only edges are tried. */
export function nearestFree(body: Body, others: Rect[]): { dx: number; dy: number } {
  if (!hits(body, others)) return { dx: 0, dy: 0 }
  const xs = new Set([0]), ys = new Set([0])
  for (const b of body) for (const o of others) {
    xs.add(Math.floor(o.x - GAP - b.w - b.x)).add(Math.ceil(o.x + o.w + GAP - b.x))
    ys.add(Math.floor(o.y - GAP - b.h - b.y)).add(Math.ceil(o.y + o.h + GAP - b.y))
  }
  const near = (s: Set<number>) => [...s].sort((a, b) => Math.abs(a) - Math.abs(b))
  const [dxs, dys] = [near(xs), near(ys)]
  let best = { dx: 0, dy: 0 }
  let far = Infinity
  for (const dx of dxs) {
    if (Math.abs(dx) >= far) break
    for (const dy of dys) {
      const d = Math.hypot(dx, dy)
      if (d >= far) break
      if (hits(shift(body, dx, dy), others)) continue
      far = d
      best = { dx, dy }
      break
    }
  }
  return best
}

/** Brings stray members back beside the rest of their colour. */
function gather(given: Body, change: Change): Body {
  const { moved = new Set() } = change
  const apart = arrange(given, { ...change, colourOf: undefined })
  const members = given.map(b => { const by = apart.get(b.id); return by ? { ...b, x: b.x + by.dx, y: b.y + by.dy } : b })
  let parts: Body[] = []
  for (const m of members) {
    const touching = parts.filter(p => p.some(b => clash(b, m, TOGETHER)))
    parts = [...parts.filter(p => !touching.includes(p)), [...touching.flat(), m]]
  }
  // The largest part stays put. Bubbles that were just moved are the ones to come back.
  const weight = (p: Body) => p.reduce((n, b) => n + (moved.has(b.id) ? 0.01 : 1), 0)
  parts.sort((a, b) => weight(b) - weight(a))
  let main = parts[0]!
  for (let rest = parts.slice(1); rest.length;) {
    const c = centre(main)
    const away = (p: Body) => { const q = centre(p); return Math.hypot(q.x - c.x, q.y - c.y) }
    rest = rest.sort((a, b) => away(a) - away(b))
    const part = rest.shift()!
    let pull = { dx: 0, dy: 0, d: Infinity }
    for (const a of part) for (const b of main) {
      const gx = a.x > b.x + b.w ? b.x + b.w - a.x : b.x > a.x + a.w ? b.x - a.x - a.w : 0
      const gy = a.y > b.y + b.h ? b.y + b.h - a.y : b.y > a.y + a.h ? b.y - a.y - a.h : 0
      const by = (g: number) => Math.sign(g) * Math.max(0, Math.abs(g) - GAP)
      const [dx, dy] = [Math.round(by(gx)), Math.round(by(gy))]
      const d = Math.hypot(dx, dy)
      if (d < pull.d) pull = { dx, dy, d }
    }
    const close = shift(part, pull.dx, pull.dy)
    const { dx, dy } = nearestFree(close, main)
    main = [...main, ...shift(close, dx, dy)]
  }
  return main
}

export interface Change {
  /** Bubbles just put somewhere. They give way to what is already there. */
  moved?: ReadonlySet<string>
  /** Bubbles that grew or changed colour. They stay, and their neighbours make room. */
  grown?: ReadonlySet<string>
  /** Sorts out the whole board, not only what is near a change. */
  all?: boolean
  /** The colour of a bubble, when bubbles of one colour are kept together. Null for a bubble that goes its own way. */
  colourOf?: ((id: string) => string | null) | undefined
}

/** Returns how far each bubble has to move. Bubbles that can stay are left out. */
export function arrange(rects: Rect[], { moved = new Set(), grown = new Set(), all = false, colourOf }: Change): Map<string, { dx: number; dy: number }> {
  const bodies: Body[] = []
  const pulled = new Set<Body>()
  const groups = new Map<string, Body>()
  for (const r of rects) {
    const key = colourOf?.(r.id) ?? null
    if (key === null) bodies.push([r])
    else if (groups.has(key)) groups.get(key)!.push(r)
    else groups.set(key, [r])
  }
  for (const members of groups.values()) {
    const body = gather(members, { moved, grown, all })
    if (body.some(b => { const m = members.find(x => x.id === b.id)!; return m.x !== b.x || m.y !== b.y })) pulled.add(body)
    bodies.push(body)
  }

  const slides = (b: Body) => b.every(r => moved.has(r.id))
  const anchors = bodies.filter(b => !slides(b) && (pulled.has(b) || b.some(r => grown.has(r.id) || moved.has(r.id))))
  let waiting = bodies.filter(b => !slides(b) && !anchors.includes(b))
  const settled: Rect[] = []
  const settle = (b: Body) => { const { dx, dy } = nearestFree(b, settled); settled.push(...shift(b, dx, dy)) }
  anchors.forEach(settle)

  const pushOut = () => {
    const c = settled.length ? centre(settled) : { x: 0, y: 0 }
    for (;;) {
      const hit = waiting.filter(b => hits(b, settled))
      if (!hit.length) return
      const away = (b: Body) => { const q = centre(b); return Math.hypot(q.x - c.x, q.y - c.y) }
      const next = hit.reduce((a, b) => (away(b) < away(a) ? b : a))
      waiting = waiting.filter(b => b !== next)
      settle(next)
    }
  }
  if (settled.length) pushOut()
  if (all) {
    // Bubbles with room around them stay exactly where they are, and the crowded ones fit in between.
    const clear = waiting.filter(b => !waiting.some(o => o !== b && hits(b, o)))
    settled.push(...clear.flat())
    waiting.filter(b => !clear.includes(b)).forEach(settle)
  } else settled.push(...waiting.flat())
  bodies.filter(slides).forEach(settle)

  const out = new Map<string, { dx: number; dy: number }>()
  const before = new Map(rects.map(r => [r.id, r]))
  for (const r of settled) {
    const b = before.get(r.id)!
    const [dx, dy] = [r.x - b.x, r.y - b.y]
    if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) out.set(r.id, { dx, dy })
  }
  return out
}
