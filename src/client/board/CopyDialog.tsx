import { useState } from 'react'
import * as m from '../../shared/model'
import { textOf } from '../../shared/richtext'
import { useStore } from '../store'
import { Dialog, notifyUndo } from '../ui/bits'
import type { CanvasController } from './canvas'

const key = (t: m.CopyTarget) => `${t.bubble} ${t.section ?? ''}`
const title = (item: m.Item | undefined) => (item && textOf(item.body).replace(/\s+/g, ' ').slice(0, 80)) || 'Untitled'

/** Copies one line, with everything under it, to any number of bubbles and sections. */
export function CopyDialog({ c, id, onClose }: { c: CanvasController; id: string; onClose: () => void }) {
  const board = useStore(c.session.board)
  const [chosen, setChosen] = useState<ReadonlyMap<string, m.CopyTarget>>(new Map())
  const [filter, setFilter] = useState('')
  const found = c.item(id)
  if (!found) return null
  const { item, bubble: source } = found
  const whole = item.kind === 'heading'
  const lines = whole ? source.items.length - 1 : m.descendants(source.items, id).length
  // A section cannot go inside another section, so only bubbles are offered for one.
  const places = board.bubbles.filter(b => !whole || b.id !== source.id).map(b => ({
    bubble: b, own: b.id === source.id, sections: item.kind === 'item' ? b.items.filter(i => i.kind === 'section') : [],
  })).filter(p => [p.bubble.items[0], ...p.sections].some(i => title(i).toLowerCase().includes(filter.trim().toLowerCase())))
  const toggle = (t: m.CopyTarget) => { const next = new Map(chosen); if (!next.delete(key(t))) next.set(key(t), t); setChosen(next) }
  const others = places.filter(p => !p.own).map(p => ({ bubble: p.bubble.id, section: null }))
  const all = others.length > 0 && others.every(t => chosen.has(key(t)))
  const n = chosen.size
  const copy = () => {
    const made = c.session.act((doc, me) => m.copyLine(doc, me, id, [...chosen.values()]))
    onClose()
    if (made.length) notifyUndo(`Copied to ${n === 1 ? '1 place' : `${n} places`}.`, c.session.undoLater())
  }
  const box = (t: m.CopyTarget, name: string, className = '') => <label key={key(t)} className={className}><input type="checkbox" checked={chosen.has(key(t))} onChange={() => toggle(t)} /> {name}</label>
  return (
    <Dialog title={`Copy “${title(item).slice(0, 40)}”`} onClose={onClose}>
      <p>{whole ? 'The heading becomes a section, with its lines underneath.' : lines ? `Includes ${lines === 1 ? 'the line' : `the ${lines} lines`} under it.` : 'The original stays where it is.'} Copied tasks start unticked.</p>
      {board.bubbles.length > 8 && <input data-first aria-label="Find a bubble" placeholder="Find a bubble" value={filter} onChange={e => setFilter(e.target.value)} />}
      {places.length ? <div className="copy-list" role="group" aria-label="Copy to">
        {others.length > 1 && <label><input type="checkbox" checked={all} onChange={() => { const next = new Map(chosen); others.forEach(t => (all ? next.delete(key(t)) : next.set(key(t), t))); setChosen(next) }} /> <b>{filter.trim() ? 'All of these bubbles' : 'All other bubbles'}</b></label>}
        {places.map(p => <div key={p.bubble.id}>
          {box({ bubble: p.bubble.id, section: null }, title(p.bubble.items[0]) + (p.own ? ' (this bubble)' : ''))}
          {p.sections.filter(s => s.id !== id).map(s => box({ bubble: p.bubble.id, section: s.id }, title(s), 'inner'))}
        </div>)}
      </div> : <p className="muted">{filter ? 'No bubble matches that.' : 'There is no other bubble to copy to yet.'}</p>}
      <footer><button type="button" onClick={onClose}>Cancel</button><button type="button" className="primary" disabled={!n} onClick={copy}>{n > 1 ? `Copy to ${n} places` : 'Copy'}</button></footer>
    </Dialog>
  )
}
