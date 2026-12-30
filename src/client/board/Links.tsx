import * as m from '../../shared/model'
import { textOf } from '../../shared/richtext'
import type { Point } from '../../shared/shapes'
import { useStore } from '../store'
import type { Box, CanvasController } from './canvas'

const middle = (b: Box): Point => [b.x + b.w / 2, b.y + b.h / 2]
/** Space between the end of an arrow and the bubble. */
const CLEAR = 7
const HEAD = 15

/** The last place a line from the middle of a bubble crosses its outline. */
function leave({ points: outline, edge }: { points: Point[]; edge: number }, from: Point, towards: Point): Point {
  const [dx, dy] = [towards[0] - from[0], towards[1] - from[1]]
  let far = 0
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length]!
    const [ex, ey] = [q[0] - p[0], q[1] - p[1]]
    const cross = dx * ey - dy * ex
    if (!cross) return
    const t = ((p[0] - from[0]) * ey - (p[1] - from[1]) * ex) / cross
    const u = ((p[0] - from[0]) * dy - (p[1] - from[1]) * dx) / cross
    if (u >= 0 && u <= 1 && t > far) far = t
  })
  const length = Math.hypot(dx, dy) || 1
  const reach = far + (CLEAR + edge) / length
  return [from[0] + dx * reach, from[1] + dy * reach]
}
const round = (p: Point) => p.map(n => Math.round(n * 10) / 10).join(' ')
/** A filled arrowhead at `tip`, pointing away from `behind`. */
function head(tip: Point, behind: Point) {
  const a = Math.atan2(tip[1] - behind[1], tip[0] - behind[0])
  const wing = (turn: number): Point => [tip[0] - HEAD * Math.cos(a + turn), tip[1] - HEAD * Math.sin(a + turn)]
  return `M${round(tip)}L${round(wing(0.45))}L${round(wing(-0.45))}Z`
}

/** A gently curved line between two bubbles. The curve keeps two opposite arrows from lying on top of each other. */
export function route(c: CanvasController, link: Pick<m.Link, 'from' | 'to' | 'kind'>, pointer?: Point | null) {
  const [a, b] = [c.boxes.get(link.from), c.boxes.get(link.to)]
  const [shapeA, shapeB] = [c.outlines.get(link.from), c.outlines.get(link.to)]
  if (!a || !shapeA || (!pointer && (!b || !shapeB))) return null
  const [from, to] = [middle(a), pointer ?? middle(b!)]
  const [start, end] = [leave(shapeA, from, to), pointer ?? leave(shapeB!, to, from)]
  const bend: Point = [(start[0] + end[0]) / 2 - (end[1] - start[1]) * 0.12, (start[1] + end[1]) / 2 + (end[0] - start[0]) * 0.12]
  const centre: Point = [(start[0] + 2 * bend[0] + end[0]) / 4, (start[1] + 2 * bend[1] + end[1]) / 4]
  // The line stops inside the arrowhead, so that its blunt end never shows past the tip.
  const back = (tip: Point): Point => { const l = Math.hypot(bend[0] - tip[0], bend[1] - tip[1]) || 1, by = Math.min(HEAD * 0.6, l); return [tip[0] + ((bend[0] - tip[0]) / l) * by, tip[1] + ((bend[1] - tip[1]) / l) * by] }
  return { start, end, bend, centre, d: `M${round(link.kind === 'both' ? back(start) : start)}Q${round(bend)} ${round(link.kind === 'line' ? end : back(end))}` }
}

const title = (c: CanvasController, id: string) => textOf(c.bubble(id)!.items[0]!.body).slice(0, 60) || 'Untitled'
export const describe = (c: CanvasController, l: m.Link) => `${l.kind === 'arrow' ? 'Arrow' : l.kind === 'both' ? 'Two-way arrow' : 'Line'} from ${title(c, l.from)} to ${title(c, l.to)}`

/** Arrows sit behind the bubbles, so they never cover any words. */
export function Links({ c }: { c: CanvasController }) {
  const board = useStore(c.session.board)
  const chosen = useStore(c.link)
  const linking = useStore(c.linking)
  useStore(c.layoutVersion)
  const draft = linking?.at ? route(c, { from: linking.from, to: '', kind: 'arrow' }, [linking.at.x, linking.at.y]) : null
  return (
    <svg className="links" width="1" height="1">
      {board.links.map(link => {
        const r = route(c, link)
        if (!r) return null
        return (
          <g key={link.id} id={`link-${link.id}`} data-link={link.id} className={chosen === link.id ? 'on' : ''} tabIndex={0} role="button" aria-label={`${describe(c, link)}. Enter for options`} onFocus={() => { if (c.link.get() !== link.id) c.selectLink(link.id) }}>
            <path className="reach" d={r.d} />
            <path className="stroke" d={r.d} />
            {link.kind !== 'line' && <path className="head" d={head(r.end, r.bend)} />}
            {link.kind === 'both' && <path className="head" d={head(r.start, r.bend)} />}
          </g>
        )
      })}
      {draft && <g className="on" pointerEvents="none"><path className="stroke" d={draft.d} /><path className="head" d={head(draft.end, draft.bend)} /></g>}
    </svg>
  )
}
