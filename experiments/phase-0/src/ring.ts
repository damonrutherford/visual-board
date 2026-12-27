// The ring is a superellipse that always passes outside the text box corners.
// Irregularity only ever pushes outwards, so text cannot be clipped by it.
export type Style = 'default' | 'whiteboard' | 'sketchbook'
export const STYLES: Record<Style, { wobble: number; pad: number; strokes: number }> = {
  default: { wobble: 0.025, pad: 14, strokes: 1 },
  whiteboard: { wobble: 0, pad: 16, strokes: 1 },
  sketchbook: { wobble: 0.05, pad: 14, strokes: 2 },
}
const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0 }

/** Path around a w x h text box whose top-left corner is 0,0. Same id and size always give the same path. */
export function ringPath(id: string, w: number, h: number, style: Style, stroke = 0) {
  const { wobble, pad } = STYLES[style]
  const hw = w / 2 + pad, hh = h / 2 + pad
  // Round when short; squarer as the content gets taller than it is wide.
  const n = style === 'whiteboard' ? 5 : Math.min(6, 2.3 + Math.max(0, h / w - 0.5) * 2)
  const k = 2 ** (1 / n), a = hw * k, b = hh * k
  const seed = hash(id + stroke), p1 = seed % 628 / 100, p2 = (seed >> 10) % 628 / 100
  const N = 48, pts: [number, number][] = []
  for (let i = 0; i < N; i++) {
    const t = i / N * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t)
    const r = 1 + wobble * (1 + (Math.sin(2 * t + p1) + Math.sin(3 * t + p2)) / 2) + stroke * 0.012
    pts.push([w / 2 + Math.sign(c) * Math.abs(c) ** (2 / n) * a * r, h / 2 + Math.sign(s) * Math.abs(s) ** (2 / n) * b * r])
  }
  const f = (v: number) => v.toFixed(1)
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`
  for (let i = 0; i < N; i++) {
    const [p0, p, q, q2] = [-1, 0, 1, 2].map(j => pts[(i + j + N) % N])
    d += `C${f(p[0] + (q[0] - p0[0]) / 6)} ${f(p[1] + (q[1] - p0[1]) / 6)} ${f(q[0] - (q2[0] - p[0]) / 6)} ${f(q[1] - (q2[1] - p[1]) / 6)} ${f(q[0])} ${f(q[1])}`
  }
  return d + 'Z'
}
