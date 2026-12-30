import { isTraced, type Shape } from './styles'

export type Point = [number, number]
export interface Outline {
  /** SVG path in the coordinates of the text box, whose top-left corner is 0,0. */
  d: string
  /** Corner points of the shape, joined by straight lines. The drawn shape never sits inside them. */
  polygon: Point[]
}
export const PAD = { x: 18, y: 14 }

const TAU = Math.PI * 2
const fmt = (n: number) => (Math.round(n * 10) / 10).toString()
const at = (p: Point) => `${fmt(p[0])} ${fmt(p[1])}`

function seedOf(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return h >>> 0
}

/** A superellipse through the corners of the padded text box. Larger n is squarer. */
function around(w: number, h: number, n: number) {
  const k = 2 ** (1 / n)
  const a = (w / 2 + PAD.x) * k
  const b = (h / 2 + PAD.y) * k
  return (angle: number, scale = 1): Point => {
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    // Dividing by the norm spaces points evenly by angle, which avoids kinks in tall shapes.
    const r = scale / (Math.abs(c * b) ** n + Math.abs(s * a) ** n) ** (1 / n)
    return [w / 2 + c * a * b * r, h / 2 + s * a * b * r]
  }
}

/** Keeps an oval clearly wider than tall round squarish text, and changes smoothly to a tall one for a long list. */
const ovalRatio = (text: number) => (text >= 1.35 || text <= 0.5 ? text : text >= 1 ? 1.35 : 0.5 + ((text - 0.5) / 0.5) * 0.85)

/** Angles that follow the box's proportions, so points are spread along the outline. */
function angles(count: number, w: number, h: number): number[] {
  return Array.from({ length: count }, (_, i) => {
    const t = (i / count) * TAU
    return Math.atan2(Math.sin(t) * (h / 2 + PAD.y), Math.cos(t) * (w / 2 + PAD.x))
  })
}

function smooth(points: Point[]): string {
  const n = points.length
  let d = `M${at(points[0]!)}`
  for (let i = 0; i < n; i++) {
    const [a, b, c, e] = [-1, 0, 1, 2].map(j => points[(i + j + n) % n]!) as [Point, Point, Point, Point]
    d += `C${at([b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6])} ${at([c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6])} ${at(c)}`
  }
  return d + 'Z'
}

/**
 * The outline for a text box. It is built outwards from the box, so it cannot cut into the text,
 * and the same id and size always give the same outline.
 */
export function outline(shape: Shape, w: number, h: number, id: string): Outline {
  // Long bubbles need squarer curves, or their corners would bulge far beyond the text.
  const stretch = Math.max(w / h, h / w)
  const squarer = Math.min(5, Math.max(0, stretch - 1) * 0.8)
  if (shape === 'note') {
    const [l, t, r, b] = [-PAD.x, -PAD.y, w + PAD.x, h + PAD.y + 6]
    const polygon: Point[] = [[l, t], [r, t], [r, b - 18], [r - 18, b], [l, b]]
    return { d: `M${polygon.map(at).join('L')}Z`, polygon }
  }
  if (shape === 'circle' || shape === 'oval') {
    // Just large enough to hold the corners of the text. A circle is always a true circle.
    const [x, y, across, down] = [w / 2, h / 2, w / 2 + 10, h / 2 + 10]
    const ratio = shape === 'circle' ? 1 : ovalRatio(across / down)
    const b = Math.hypot(across / ratio, down)
    const a = b * ratio
    const polygon = Array.from({ length: 72 }, (_, i): Point => [x + a * Math.cos((i / 72) * TAU), y + b * Math.sin((i / 72) * TAU)])
    return { d: `M${at([x - a, y])}a${fmt(a)} ${fmt(b)} 0 1 1 ${fmt(2 * a)} 0a${fmt(a)} ${fmt(b)} 0 1 1 ${fmt(-2 * a)} 0Z`, polygon }
  }
  const straight = (polygon: Point[]) => ({ d: `M${polygon.map(at).join('L')}Z`, polygon })
  if (shape === 'diamond') {
    // The smallest diamond whose sides pass outside the corners of the text.
    const [x, y, a, b] = [w / 2, h / 2, w + 24, h + 20]
    return straight([[x, y - b], [x + a, y], [x, y + b], [x - a, y]])
  }
  if (shape === 'rectangle' || shape === 'hexagon' || shape === 'signpost') {
    const [l, t, r, b] = [-PAD.x, -PAD.y, w + PAD.x, h + PAD.y]
    const point = shape === 'rectangle' ? 0 : Math.min(60, Math.max(20, (b - t) * 0.3))
    const middle = h / 2
    if (shape === 'rectangle') return straight([[l, t], [r, t], [r, b], [l, b]])
    return straight([[l, t], [r, t], [r + point, middle], [r, b], [l, b], ...(shape === 'hexagon' ? [[l - point, middle] as Point] : [])])
  }
  if (shape === 'speech') {
    const [l, t, r, b, c] = [-PAD.x - 4, -PAD.y - 4, w + PAD.x + 4, h + PAD.y + 4, 18]
    const tail = Math.min(w * 0.35, 70)
    return {
      d: `M${l + c} ${t}H${fmt(r - c)}Q${fmt(r)} ${t} ${fmt(r)} ${t + c}V${fmt(b - c)}Q${fmt(r)} ${fmt(b)} ${fmt(r - c)} ${fmt(b)}H${fmt(tail)}L${fmt(tail - 32)} ${fmt(b + 28)}L${fmt(tail - 28)} ${fmt(b)}H${l + c}Q${l} ${fmt(b)} ${l} ${fmt(b - c)}V${t + c}Q${l} ${t} ${l + c} ${t}Z`,
      polygon: [[l + c, t], [r - c, t], [r, t + c], [r, b - c], [r - c, b], [l + c, b], [l, b - c], [l, t + c]],
    }
  }
  if (shape === 'cloud' || shape === 'burst') {
    const point = around(w, h, 2.6 + squarer)
    // A margin in pixels rather than a share of the size, so long bubbles do not swell.
    const base = 1 + Math.min(0.08, (shape === 'burst' ? 16 : 22) / Math.max(w, h))
    const perimeter = 2 * (w + h + 2 * PAD.x + 2 * PAD.y)
    if (shape === 'burst') {
      const spikes = Math.max(14, Math.min(60, Math.round(perimeter / 46)))
      const spike = 1 + Math.min(0.2, 20 / Math.max(w, h))
      const ring = angles(spikes * 2, w, h)
      const polygon = ring.map((a, i) => point(a, i % 2 ? base + spike - 1 : base))
      return { d: `M${polygon.map(at).join('L')}Z`, polygon }
    }
    const polygon = angles(Math.max(9, Math.min(40, Math.round(perimeter / 78))), w, h).map(a => point(a, base))
    const n = polygon.length
    const d = polygon.map((p, i) => {
      const q = polygon[(i + 1) % n]!
      const r = fmt(Math.hypot(q[0] - p[0], q[1] - p[1]) * 0.56)
      return `A${r} ${r} 0 0 1 ${at(q)}`
    }).join('')
    return { d: `M${at(polygon[0]!)}${d}Z`, polygon }
  }
  const drawn = shape === 'drawn'
  const point = around(w, h, (drawn ? 2.8 : 4.5) + squarer)
  const seed = seedOf(id)
  const [p1, p2] = [(seed % 628) / 100, ((seed >>> 10) % 628) / 100]
  const polygon = angles(72, w, h).map(a => point(a, drawn ? 1.03 + 0.012 * (Math.sin(2 * a + p1) + Math.sin(3 * a + p2)) : 1.005))
  return { d: smooth(polygon), polygon }
}

const boundsOf = (points: Point[]) => {
  const [xs, ys] = [points.map(p => p[0]), points.map(p => p[1])]
  const [x, y] = [Math.min(...xs), Math.min(...ys)]
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

/**
 * A loop drawn round a shape with a marker pen. It does not close: the finish runs on past the start and crosses it.
 * The inner edge of the pen stays outside the text at every width.
 */
export function markerLoop(shape: Shape, polygon: Point[], w: number, h: number, id: string, pen: number): Outline & { /** The area to fill, which ends where the pen crosses. */ inner: string } {
  const traced = isTraced(shape)
  const round = shape === 'circle' || shape === 'oval'
  const b = traced && !round ? { x: 0, y: 0, w, h } : boundsOf(polygon)
  const inset = traced ? 0 : 6
  const size = { w: Math.max(20, b.w - 2 * inset), h: Math.max(20, b.h - 2 * inset) }
  const stretch = Math.max(size.w / size.h, size.h / size.w)
  const point = round ? (a: number): Point => [size.w / 2 * (1 + Math.cos(a)), size.h / 2 * (1 + Math.sin(a))] : around(size.w, size.h, 3 + Math.min(5, Math.max(0, stretch - 1) * 0.8))
  const seed = seedOf(id)
  const phase = (seed % 628) / 100
  // Measured along the line, so that the crossing looks the same on a wide bubble as on a tall one.
  const ring = (round ? Array.from({ length: 360 }, (_, i) => (i / 360) * TAU) : angles(360, size.w, size.h)).map(a => point(a))
  const along = [0]
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]!; along.push(along[i]! + Math.hypot(q[0] - p[0], q[1] - p[1])) })
  const full = along.at(-1)!
  const on = (length: number): Point => {
    const s = ((length % full) + full) % full
    let i = along.findIndex(a => a > s) - 1
    if (i < 0) i = 0
    const [p, q] = [ring[i]!, ring[(i + 1) % ring.length]!]
    const f = (s - along[i]!) / (along[i + 1]! - along[i]! || 1)
    return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]
  }
  const swing = 6 + pen * 0.45
  const base = pen / 2 + 4
  const overlap = Math.min(70 + pen * 3, full * 0.2)
  // The ends cross on a long side: along the top of a wide bubble, or down the right of a tall one.
  const tall = size.h > size.w * 1.3
  const aim: Point = tall ? [size.w + PAD.x, size.h * 0.4 - overlap / 2] : [size.w * 0.62 - overlap / 2, -PAD.y]
  const nearest = ring.reduce((n, p, i) => (Math.hypot(p[0] - aim[0], p[1] - aim[1]) < Math.hypot(ring[n]![0] - aim[0], ring[n]![1] - aim[1]) ? i : n), 0)
  const from = along[nearest]! + ((seed >>> 8) % 12)
  const total = full + overlap
  const steps = Math.max(48, Math.min(160, Math.round(total / 10)))
  const points = Array.from({ length: steps + 1 }, (_, i): Point => {
    const s = (i / steps) * total
    // Out at the start, in after the crossing, then level. The finish does the reverse.
    const swerve = (d: number) => (d < overlap ? Math.cos((Math.PI * d) / overlap) : d < 2 * overlap ? -(1 + Math.cos((Math.PI * (d - overlap)) / overlap)) / 2 : 0)
    const wave = 1.5 * Math.sin((3 * TAU * s) / full + phase)
    const out = base + swing * 0.7 * (swerve(s) + swerve(total - s)) + wave
    const [p, q, r] = [on(from + s - 9), on(from + s), on(from + s + 9)]
    const length = Math.hypot(r[0] - p[0], r[1] - p[1]) || 1
    // Going clockwise on screen, outwards is to the left of the direction of travel.
    return [b.x + inset + q[0] + ((r[1] - p[1]) / length) * out, b.y + inset + q[1] - ((r[0] - p[0]) / length) * out]
  })
  let d = `M${at(points[0]!)}`
  for (let i = 0; i < steps; i++) {
    const [p, q, r, s] = [points[Math.max(0, i - 1)]!, points[i]!, points[i + 1]!, points[Math.min(steps, i + 2)]!]
    d += `C${at([q[0] + (r[0] - p[0]) / 6, q[1] + (r[1] - p[1]) / 6])} ${at([r[0] - (s[0] - q[0]) / 6, r[1] - (s[1] - q[1]) / 6])} ${at(r)}`
  }
  const spare = Math.round((overlap / 2 / total) * steps)
  return { d, polygon: points, inner: `M${points.slice(spare, steps + 1 - spare).map(at).join('L')}Z` }
}
