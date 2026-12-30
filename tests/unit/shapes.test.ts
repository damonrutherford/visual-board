import { describe, expect, it } from 'vitest'
import { markerLoop, outline } from '../../src/shared/shapes'
import { CATEGORY_COLOURS, HIGHLIGHT, coloursIn, groupColour, inPalette, NO_CATEGORY, paint, PALETTE_IDS, recolourPart, SHAPES, TEXT_COLOURS } from '../../src/shared/styles'

const inside = ([x, y]: number[], poly: [number, number][]) => {
  let hit = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!, [xj, yj] = poly[j]!
    if (yi > y! !== yj > y! && x! < ((xj - xi) * (y! - yi)) / (yj - yi) + xi) hit = !hit
  }
  return hit
}
const lum = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i]!, 0)
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05) }

describe.each(SHAPES)('%s outline', shape => {
  it('encloses the text box at every size, with room to spare', () => {
    for (let w = 40; w <= 460; w += 30) for (let h = 24; h <= 1600; h = Math.ceil(h * 1.25)) {
      const { polygon } = outline(shape, w, h, 'b' + w)
      for (const p of [[-6, -6], [w + 6, -6], [w + 6, h + 6], [-6, h + 6], [w / 2, -6], [w / 2, h + 6], [-6, h / 2], [w + 6, h / 2]])
        expect(inside(p, polygon), `${w}x${h} at ${p}`).toBe(true)
    }
  })
  // Curves and slopes need more room to hold the corners of a long list.
  const room: Partial<Record<string, number>> = { oval: 1.5, diamond: 2.1 }
  it('does not waste much space around long text', () => {
    const { polygon } = outline(shape, 420, 1200, 'x')
    const ys = polygon.map(p => p[1])
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(1200 * (room[shape] ?? 1.25))
  })
  it('stays the same between renders', () => expect(outline(shape, 200, 90, 'a').d).toBe(outline(shape, 200, 90, 'a').d))
})

it('draws the circle shape as a true circle, whatever the text', () => {
  for (const [w, h] of [[340, 24], [90, 90], [120, 700]] as const) {
    const far = outline('circle', w, h, 'c').polygon.map(([x, y]) => Math.hypot(x - w / 2, y - h / 2))
    expect(Math.max(...far) - Math.min(...far)).toBeLessThan(0.01)
  }
})

it('draws an oval that is wider than tall round short text, taller round a long list, and changes smoothly', () => {
  const ratio = (w: number, h: number) => { const p = outline('oval', w, h, 'o').polygon; const [xs, ys] = [p.map(q => q[0]), p.map(q => q[1])]; return (Math.max(...xs) - Math.min(...xs)) / (Math.max(...ys) - Math.min(...ys)) }
  expect(ratio(100, 100)).toBeGreaterThan(1.3); expect(ratio(100, 600)).toBeLessThan(0.5)
  for (let h = 20; h < 900; h++) expect(Math.abs(ratio(200, h) - ratio(200, h + 1))).toBeLessThan(0.3)
})

describe.each(SHAPES)('marker pen round a %s bubble', shape => {
  it.each([7, 13, 21])('with a pen %i wide never touches the text, and its ends cross', pen => {
    for (let w = 40; w <= 460; w += 60) for (let h = 24; h <= 1600; h = Math.ceil(h * 1.5)) for (const id of ['a', 'bubble', 'z9']) {
      const loop = markerLoop(shape, outline(shape, w, h, id).polygon, w, h, id, pen).polygon
      for (const [x, y] of loop) {
        const [dx, dy] = [Math.max(-x, 0, x - w), Math.max(-y, 0, y - h)]
        expect(Math.hypot(dx, dy), `${w}x${h} ${id}`).toBeGreaterThan(pen / 2)
      }
      // Both lines can have a corner exactly where they cross, so points are counted rather than pairs of pieces.
      const crossings = new Set<string>()
      const side = (a: number[], b: number[], c: number[]) => Math.sign((b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!))
      for (let i = 0; i < 20; i++) for (let j = loop.length - 21; j < loop.length - 1; j++) {
        const [a, b, c, d] = [loop[i]!, loop[i + 1]!, loop[j]!, loop[j + 1]!]
        if (side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b)) crossings.add([Math.round((a[0] + b[0] + c[0] + d[0]) / 80), Math.round((a[1] + b[1] + c[1] + d[1]) / 80)].join())
      }
      expect(crossings.size, `${w}x${h} ${id}`).toBeGreaterThanOrEqual(1)
      const [first, ...others] = [...crossings].map(p => p.split(',').map(Number))
      for (const o of others) expect(Math.hypot(o[0]! - first![0]!, o[1]! - first![1]!), `${w}x${h} ${id}`).toBeLessThan(2)
    }
  })
})

describe('palettes', () => {
  it('keep all small print and outlines readable on every colour', () => {
    for (const id of PALETTE_IDS.flatMap(coloursIn)) {
      const { line, fill } = paint({ colour: id, fill: null, category: null })
      // Text, small print, links, open and settled signs, then every text colour.
      for (const t of ['#1f2933', '#36424e', '#174d89', '#5c3f00', '#1f5224', ...Object.values(TEXT_COLOURS)]) expect(contrast(t, fill), `${t} on ${id}`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(line, '#ffffff'), `outline of ${id}`).toBeGreaterThanOrEqual(3)
    }
  })
  it('keep different looks different when the board changes palette', () => {
    const looks = [null, ...Object.keys(CATEGORY_COLOURS)].map(category => inPalette('fluoro', { colour: null, fill: null, category: category as never }).colour)
    expect(new Set(looks).size).toBe(9)
    expect(inPalette('ocean', { colour: 'pastel-4', fill: null, category: 'teal' })).toEqual({ colour: 'ocean-4', fill: null })
    expect(inPalette('ocean', { colour: 'pastel-4', fill: 'fluoro-2', category: null })).toEqual({ colour: 'ocean-4', fill: 'ocean-2' })
    expect(inPalette('ocean', { colour: 'pastel-4', fill: 'white', category: null }).fill).toBe('white')
  })
  it('colour the outline or the background without changing how the other looks', () => {
    const colours = [null, 'pastel-1', 'fluoro-5'] as const, fills = [null, 'white', 'category', 'pastel-1', 'bold-3'] as const
    for (const category of [null, 'red'] as const) for (const colour of colours) for (const fill of fills) for (const to of ['ocean-2', 'pastel-1', null] as const) {
      const look = { colour, fill, category }, was = paint(look), chosen = paint({ colour: to, fill: null, category })
      const outline = paint({ category, ...recolourPart(look, 'outline', to) }), background = paint({ category, ...recolourPart(look, 'background', to) }), both = paint({ category, ...recolourPart(look, 'both', to) })
      expect([outline.line, outline.fill]).toEqual([chosen.line, was.fill])
      expect([background.line, background.fill]).toEqual([was.line, chosen.fill])
      expect([both.line, both.fill]).toEqual([chosen.line, chosen.fill])
      expect(paint({ category, ...recolourPart(look, 'background', 'white') })).toMatchObject({ line: was.line, fill: '#ffffff', tinted: false })
    }
  })
  it('group bubbles by background, or by outline when the background is white', () => {
    expect(groupColour({ colour: 'pastel-1', fill: 'pastel-4', category: 'red' })).toBe('pastel-4')
    expect(groupColour({ colour: 'pastel-1', fill: 'white', category: 'red' })).toBe('pastel-1')
    expect(groupColour({ colour: null, fill: null, category: 'red' })).toBe('category red')
    expect(groupColour({ colour: null, fill: null, category: null })).toBe(null)
  })
})

describe('contrast', () => {
  const fills = [...Object.values(CATEGORY_COLOURS), NO_CATEGORY]
  it('keeps labels readable on their own fill and on white', () => {
    for (const c of fills) for (const bg of [c.fill, '#ffffff']) expect(contrast(c.ink, bg), c.ink).toBeGreaterThanOrEqual(4.5)
  })
  it('keeps coloured words readable on every fill and on a highlight', () => {
    for (const t of Object.values(TEXT_COLOURS)) for (const bg of [...fills.map(f => f.fill), HIGHLIGHT]) expect(contrast(t, bg), `${t} on ${bg}`).toBeGreaterThanOrEqual(4.5)
  })
})
