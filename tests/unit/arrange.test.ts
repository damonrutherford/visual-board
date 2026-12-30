import { describe, expect, it } from 'vitest'
import { arrange, nearestFree, type Change, type Rect } from '../../src/shared/arrange'

let seed = 7
const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
const box = (id: string, x: number, y: number, w = 100, h = 60): Rect => ({ id, x, y, w, h })
const crowd = (n: number, spread: number) => Array.from({ length: n }, (_, i) => box(`b${i}`, Math.round(random() * spread), Math.round(random() * spread), 80 + random() * 200, 50 + random() * 200))
const after = (rects: Rect[], change: Change) => { const moves = arrange(rects, change); return rects.map(r => { const m = moves.get(r.id); return m ? { ...r, x: r.x + m.dx, y: r.y + m.dy } : r }) }
const overlaps = (rects: Rect[]) => rects.flatMap((a, i) => rects.slice(i + 1).filter(b => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).map(b => `${a.id} ${b.id}`))

describe('keeping bubbles apart', () => {
  it('leaves a tidy board alone', () => expect(arrange([box('a', 0, 0), box('b', 200, 0)], { all: true, grown: new Set(['a']) }).size).toBe(0))
  it('moves a dropped bubble the shortest way and nothing else', () => {
    const moves = arrange([box('a', 0, 0), box('b', 90, 5)], { moved: new Set(['b']) })
    expect([...moves.keys()]).toEqual(['b'])
    expect(moves.get('b')).toEqual({ dx: 40, dy: 0 })
    expect(nearestFree([box('b', 500, 0)], [box('a', 0, 0)])).toEqual({ dx: 0, dy: 0 })
  })
  it('keeps a growing bubble still and passes the push along', () => {
    const moves = arrange([box('a', 0, 0, 150), box('b', 120, 0), box('c', 240, 0)], { grown: new Set(['a']) })
    expect(moves.has('a')).toBe(false)
    expect(moves.has('b')).toBe(true)
  })
  it('sorts out crowded boards of any size', () => {
    for (let i = 0; i < 25; i++) expect(overlaps(after(crowd(30, 600), { all: true }))).toEqual([])
  })
  it('stays sorted through a long run of drops and growth', () => {
    let rects = after(crowd(25, 900), { all: true })
    for (let i = 0; i < 150; i++) {
      const id = `b${Math.floor(random() * 25)}`
      const grow = random() < 0.5
      rects = rects.map(r => (r.id !== id ? r : grow ? { ...r, w: r.w + random() * 60, h: r.h + random() * 60 } : { ...r, x: Math.round(random() * 900), y: Math.round(random() * 900) }))
      const before = rects.find(r => r.id === id)!
      rects = after(rects, grow ? { grown: new Set([id]) } : { moved: new Set([id]) })
      expect(overlaps(rects)).toEqual([])
      if (grow) expect(rects.find(r => r.id === id)).toEqual(before)
    }
  })
  it('moves several dropped bubbles as separate pieces that also miss each other', () => {
    expect(overlaps(after([box('a', 0, 0), box('b', 10, 10), box('c', 20, 20)], { moved: new Set(['b', 'c']) }))).toEqual([])
  })
})

describe('keeping colours together', () => {
  const colourOf = (id: string) => (Number(id.slice(1)) % 4 ? `colour ${Number(id.slice(1)) % 4}` : null)
  const apart = (rects: Rect[]) => {
    const left: string[] = []
    for (const colour of ['colour 1', 'colour 2', 'colour 3']) {
      const all = rects.filter(r => colourOf(r.id) === colour)
      const reached = new Set([all[0]!])
      for (const a of reached) for (const b of all) if (a.x < b.x + b.w + 71 && b.x < a.x + a.w + 71 && a.y < b.y + b.h + 71 && b.y < a.y + a.h + 71) reached.add(b)
      if (reached.size < all.length) left.push(colour)
    }
    return left
  }
  it('gathers each colour without overlaps, and leaves a gathered board alone', () => {
    for (let i = 0; i < 25; i++) {
      const rects = after(crowd(24, 2500), { all: true, colourOf })
      expect(overlaps(rects)).toEqual([]); expect(apart(rects)).toEqual([])
      expect(arrange(rects, { all: true, colourOf }).size).toBe(0)
    }
  })
  it('stays gathered through a long run of drops, growth and colour changes', () => {
    let rects = after(crowd(20, 1500), { all: true, colourOf })
    for (let i = 0; i < 100; i++) {
      const id = `b${Math.floor(random() * 20)}`
      const grow = random() < 0.5
      rects = after(rects.map(r => (r.id !== id ? r : grow ? { ...r, w: r.w + 40, h: r.h + 30 } : { ...r, x: Math.round(random() * 3000), y: Math.round(random() * 3000) })), { colourOf, ...(grow ? { grown: new Set([id]) } : { moved: new Set([id]) }) })
      expect(overlaps(rects)).toEqual([]); expect(apart(rects)).toEqual([])
    }
  })
  it('leaves bubbles with no colour where they are when there is room', () => {
    const rects = [box('b1', 0, 0), box('b5', 900, 0), box('b4', 0, 900)]
    expect([...arrange(rects, { all: true, colourOf }).keys()]).toEqual(['b5'])
  })
})
