import { useEffect, useMemo, useState, type ReactNode } from 'react'
import * as m from '../../shared/model'
import { outline } from '../../shared/shapes'
import { ALIGNS, CATEGORY_COLOURS, CATEGORY_IDS, colourName, coloursIn, FONTS, MARKER_WIDTHS, NO_CATEGORY, OUTLINES, PALETTE_IDS, PALETTES, paint, PARTS, recolourPart, SHAPES, SIZES, STICKERS, type Part } from '../../shared/styles'
import { useStore } from '../store'
import { Icon, notifyUndo } from '../ui/bits'
import type { CanvasController, Look } from './canvas'

const SHAPE_NAMES = { rounded: 'Rounded', circle: 'Circle', oval: 'Oval', rectangle: 'Rectangle', diamond: 'Diamond', hexagon: 'Hexagon', signpost: 'Signpost', drawn: 'Hand-drawn', cloud: 'Cloud', burst: 'Burst', note: 'Sticky note', speech: 'Speech bubble' }
const PART_NAMES = { both: 'Both', outline: 'Outline', background: 'Background' }
const OUTLINE_NAMES = { solid: 'Solid', dashed: 'Dashed', double: 'Double', thick: 'Thick', 'marker-fine': 'Fine marker pen', marker: 'Marker pen', 'marker-wide': 'Wide marker pen' }
const FONT_NAMES = { plain: 'Plain', serif: 'Serif', rounded: 'Friendly', hand: 'Handwritten' }

export function StylePanel({ c, onClose }: { c: CanvasController; onClose: () => void }) {
  const [part, setPart] = useState<Part>('both')
  const board = useStore(c.session.board)
  const selected = useStore(c.selected)
  const bubbles = board.bubbles.filter(b => selected.has(b.id))
  const ids = bubbles.map(b => b.id)
  useEffect(() => {
    const last = [...c.selected.get()].at(-1)
    if (last) c.revealBubble(last, 340)
    return () => c.preview.set(null)
  }, [c])
  const samples = useMemo(() => Object.fromEntries(SHAPES.map(s => [s, outline(s, 40, 14, 'sample').d])), [])
  if (!bubbles.length) return null

  const same = <T,>(read: (b: m.Bubble) => T) => { const first = read(bubbles[0]!); return bubbles.every(b => read(b) === first) ? first : undefined }
  /** Pointing at or tabbing to an option shows it on the bubble. Choosing it saves it. */
  const option = (key: string, name: string, on: boolean, look: Look, body: ReactNode, className = '') => (
    <button
      key={key} type="button" className={`choice ${className}`} aria-pressed={on} title={name} aria-label={name}
      onPointerEnter={() => c.preview.set(look)} onPointerLeave={() => c.preview.set(null)} onFocus={() => c.preview.set(look)} onBlur={() => c.preview.set(null)}
      onClick={() => { c.session.act(doc => { if (look.style) m.setStyle(doc, ids, look.style); if (look.category !== undefined) m.setCategory(doc, ids, look.category); if (look.paint) for (const b of bubbles) m.setColours(doc, [b.id], recolourPart(b, look.paint.part, look.paint.to)) }) }}
    >{body}</button>
  )
  const category = same(b => b.category)
  /** Pressed when choosing it would leave every selected bubble as it is. */
  const has = (to: NonNullable<Look['paint']>['to']) => bubbles.every(b => { const next = recolourPart(b, part, to); return next.colour === b.colour && next.fill === b.fill })
  const { palette } = board.settings
  return (
    <section className="panel style-panel" aria-label="Style and colour" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
      <header><h2>Style{ids.length > 1 ? ` ${ids.length} bubbles` : ''}</h2><button type="button" className="icon" aria-label="Close style panel" onClick={onClose}><Icon name="close" /></button></header>
      <fieldset><legend>Colour</legend>
        <div className="row parts" role="group" aria-label="Part to colour">
          {PARTS.map(p => <button key={p} type="button" className="choice text-choice" aria-label={p === 'both' ? undefined : `${PART_NAMES[p]} only`} aria-pressed={part === p} onClick={() => setPart(p)}>{PART_NAMES[p]}</button>)}
        </div>
        <div className="row palettes" role="group" aria-label="Palette">
          {PALETTE_IDS.map(id => <button key={id} type="button" className="choice text-choice" aria-pressed={palette === id} onClick={() => c.session.act(doc => m.setSettings(doc, { palette: id }))}>
            {PALETTES[id].name}<span className="strip" aria-hidden="true">{PALETTES[id].colours.slice(1, 7).map(([, fill]) => <i key={fill} style={{ background: fill }} />)}</span></button>)}
        </div>
        <div className="row colours">
          {coloursIn(palette).map(id => { const p = paint({ colour: id, fill: null, category: null }); return option(id, colourName(id), has(id), { paint: { part, to: id } }, <span className="swatch" style={{ background: part === 'outline' ? '#fff' : p.fill, borderColor: part === 'background' ? 'var(--line)' : p.line }} />) })}
        </div>
        <div className="row">
          {part === 'background' && option('white', 'White', has('white'), { paint: { part, to: 'white' } }, 'White', 'text-choice')}
          {option('own', 'Use the category’s colour', has(null), { paint: { part, to: null } }, 'Use the category’s colour', 'text-choice')}
          <button type="button" className="choice text-choice" onClick={() => { c.session.act(doc => m.recolour(doc, palette)); notifyUndo(`The whole board now uses ${PALETTES[palette].name}.`, c.session.undoLater()) }}>Recolour whole board</button>
        </div>
      </fieldset>
      <fieldset><legend>Category</legend><div className="row">
        {option('none', 'No category', category === null, { category: null }, <span className="swatch" style={{ background: NO_CATEGORY.fill, borderColor: NO_CATEGORY.ink }} />, 'named')}
        {CATEGORY_IDS.map(id => option(id, board.categories[id], category === id, { category: id }, <><span className="swatch" style={{ background: CATEGORY_COLOURS[id].fill, borderColor: CATEGORY_COLOURS[id].ink }} /><span className="caption">{board.categories[id]}</span></>, 'named'))}
      </div></fieldset>
      <fieldset><legend>Shape</legend><div className="row">
        {SHAPES.map(s => option(s, SHAPE_NAMES[s], same(b => b.style.shape) === s, { style: { shape: s } }, <svg viewBox={s === 'diamond' ? '-52 -42 144 98' : s === 'hexagon' || s === 'signpost' ? '-44 -37 128 88' : '-32 -28 104 76'} className="sample" aria-hidden="true"><path d={samples[s]} /></svg>))}
      </div></fieldset>
      <fieldset><legend>Outline</legend><div className="row">
        {OUTLINES.map(o => option(o, OUTLINE_NAMES[o], same(b => b.style.outline) === o, { style: { outline: o } }, MARKER_WIDTHS[o] ? <svg viewBox="0 0 60 42" className="pen" style={{ strokeWidth: MARKER_WIDTHS[o]! / 2.6 }} aria-hidden="true"><path d="M35 3C10 6 6 14 7 23C8 36 24 37 34 36C50 34 55 27 53 18C51 9 40 8 27 9" /></svg> : <span className={`line-sample ${o}`} />))}
      </div></fieldset>
      <fieldset><legend>Heading font</legend><div className="row">
        {FONTS.map(f => option(f, FONT_NAMES[f], same(b => b.style.font) === f, { style: { font: f } }, <span data-font={f}>{FONT_NAMES[f]}</span>, 'text-choice'))}
      </div></fieldset>
      <fieldset><legend>Text size and position</legend><div className="row">
        {SIZES.map(s => option(s, `${s[0]!.toUpperCase()}${s.slice(1)} text`, same(b => b.style.size) === s, { style: { size: s } }, s[0]!.toUpperCase() + s.slice(1), 'text-choice'))}
        {ALIGNS.map(a => option(a, a === 'left' ? 'Align left' : 'Centre heading', same(b => b.style.align) === a, { style: { align: a } }, a === 'left' ? 'Left' : 'Centre heading', 'text-choice'))}
      </div></fieldset>
      <fieldset><legend>Sticker</legend><div className="row">
        {option('no', 'Sticker: None', same(b => b.style.sticker) === '', { style: { sticker: '' } }, 'None', 'text-choice')}
        {STICKERS.map(s => option(s, `Sticker ${s}`, same(b => b.style.sticker) === s, { style: { sticker: s } }, s, 'emoji'))}
      </div></fieldset>
      <footer><button type="button" onClick={() => c.session.act(doc => m.resetStyle(doc, ids))}>Reset style</button></footer>
    </section>
  )
}
