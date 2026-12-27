import type { Shape } from './styles'

type Point = [number, number]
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
