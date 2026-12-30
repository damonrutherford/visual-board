import { formatDay, nearness, tidyDates, type Day } from '../../shared/dates'
import { memo, useLayoutEffect, useReducer, useRef, useState, type ReactNode } from 'react'
import * as m from '../../shared/model'
import { runsOf, textOf } from '../../shared/richtext'
import { day, Icon } from '../ui/bits'
import type { CanvasController } from './canvas'
import { createEditor, type Hooks } from './editor'

interface Props { item: m.Item; look: string; now: Day; warnDays: number; live: boolean; z: number; wide: boolean; inLines: boolean; /** Leaves room for a mark, so that the words line up with lines that have one. */ gutter: boolean; faded: boolean; c: CanvasController; hooks: Hooks }

/** The width of a tick box, sign, bullet or number, with the space after it. The same as .mark in style.css. */
const MARK = 26
export const hasMark = (item: m.Item) => item.type !== 'note' || (item.kind === 'item' && item.list !== 'none')

/** Finished work needs no warning about its dates. */
const isSettled = (item: m.Item) => (item.type === 'task' && !!item.done) || (item.type === 'question' && !!item.answer)

/** One line. It keeps the same element on the page for life, whichever bubble it belongs to. */
export const ItemView = memo(function ItemView({ item, look, now, warnDays, live, z, wide, inLines, gutter, faded, c, hooks }: Props) {
  const el = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => c.attachItem(item.id, el.current!), [c, item.id])
  const { session } = c
  const done = item.type === 'task' && !!item.done
  const settled = isSettled(item)
  const kindName = item.kind === 'heading' ? 'Heading' : item.kind === 'section' ? 'Section' : item.depth > 0 ? `Line, level ${item.depth + 1}` : 'Line'
  const label = `${kindName}${item.type === 'note' ? '' : `, ${item.type}${done ? ', completed' : item.type === 'question' && item.answer ? ', answered' : ''}`}`
  return (
    <div ref={el} id={`item-${item.id}`} data-item={item.id} data-bubble={item.bubble} data-level={item.depth} data-look={look} className={`item ${item.kind}${done ? ' done' : ''}${wide ? ' broad' : ''}${inLines ? ' picked' : ''}${faded ? ' faded' : ''}`} style={{ zIndex: z, paddingLeft: item.depth * 22 + (gutter ? MARK : 0) }}>
      <Marker item={item} onToggle={() => session.act((d, me) => m.setDone(d, me, item.id, !item.done))} onMenu={() => hooks.onMenu(item.id)} />
      <div className="content">
        {live ? <LiveText item={item} label={label} dates={`${now} ${warnDays} ${settled}`} c={c} hooks={hooks} /> : <StillText item={item} now={now} warnDays={warnDays} />}
        {item.type === 'question' && <Answer item={item} c={c} />}
        {item.type === 'decision' && <Agreed item={item} c={c} />}
      </div>
      <button type="button" className="more icon" tabIndex={-1} aria-label="Line options" aria-haspopup="menu" onPointerDown={e => e.stopPropagation()} onClick={() => hooks.onMenu(item.id)}><Icon name="more" /></button>
    </div>
  )
})

function Marker({ item, onToggle, onMenu }: { item: m.Item; onToggle: () => void; onMenu: () => void }) {
  const stop = { onPointerDown: (e: React.PointerEvent) => { e.stopPropagation(); e.preventDefault() }, tabIndex: -1, type: 'button' as const }
  if (item.type === 'task') return <button {...stop} className="mark box" role="checkbox" aria-checked={!!item.done} aria-label={item.done ? 'Reopen task' : 'Complete task'} onClick={onToggle}>{item.done && <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10l4 4 8-9" /></svg>}</button>
  if (item.type === 'question') return <button {...stop} className={`mark sign${item.answer ? ' settled' : ''}`} aria-label={item.answer ? 'Answered question' : 'Open question'} onClick={onMenu}><Icon name="question" /></button>
  if (item.type === 'decision') return <button {...stop} className={`mark sign${item.agreed.length ? ' settled' : ''}`} aria-label={item.agreed.length ? 'Agreed decision' : 'Proposed decision'} onClick={onMenu}><Icon name="decision" /></button>
  if (item.kind === 'item' && item.list !== 'none') return <span className="mark plain" aria-hidden="true">{item.list === 'bullet' ? '•' : `${item.number}.`}</span>
  return null
}

function LiveText({ item, label, dates, c, hooks }: { item: m.Item; label: string; dates: string; c: CanvasController; hooks: Hooks }) {
  const host = useRef<HTMLDivElement>(null)
  // A layout effect, so that the editor exists before the next key press arrives.
  useLayoutEffect(() => {
    const editor = createEditor(host.current!, item.id, item.body, c, hooks)
    const off = c.registerEditor(item.id, editor)
    return () => { off(); editor.destroy() }
  }, [item.id, item.body, c, hooks])
  useLayoutEffect(() => { host.current!.firstElementChild?.setAttribute('aria-label', label) }, [label, item.body])
  // Ticking a task, midnight or a new setting changes how dates look without changing the text.
  useLayoutEffect(() => { const e = c.editors.get(item.id); if (e && !e.isDestroyed) e.view.dispatch(e.state.tr) }, [dates, c, item.id])
  return <div ref={host} />
}

function Dated({ text, item, now, warnDays }: { text: string; item: m.Item; now: Day; warnDays: number }) {
  const out: ReactNode[] = []
  let at = 0
  for (const d of tidyDates(text)) {
    const { level, note } = nearness(d.day, now, warnDays, isSettled(item))
    out.push(text.slice(at, d.from), <span key={d.from} className={`date ${level}`} data-note={note || undefined}>{formatDay(d.day)}</span>)
    at = d.to
  }
  return <>{out}{text.slice(at)}</>
}

function StillText({ item, now, warnDays }: { item: m.Item; now: Day; warnDays: number }) {
  const [, again] = useReducer((n: number) => n + 1, 0)
  useLayoutEffect(() => { item.body.observeDeep(again); return () => item.body.unobserveDeep(again) }, [item.body])
  return <div className="text"><p>{runsOf(item.body).map((run, i) => run.text === '\n' ? <br key={i} /> : <Formatted key={i} marks={run.marks ?? {}}><Dated text={run.text} item={item} now={now} warnDays={warnDays} /></Formatted>)}{!textOf(item.body) && <br />}</p></div>
}
function Formatted({ marks, children }: { marks: NonNullable<ReturnType<typeof runsOf>[number]['marks']>; children: ReactNode }) {
  let out = children
  if (marks.colour) out = <span data-colour={marks.colour.name}>{out}</span>
  if (marks.highlight) out = <mark>{out}</mark>
  if (marks.italic) out = <em>{out}</em>
  if (marks.bold) out = <strong>{out}</strong>
  if (marks.link) out = <a className="link">{out}</a>
  return out
}

function Answer({ item, c }: { item: m.Item; c: CanvasController }) {
  const [draft, setDraft] = useState<string | null>(null)
  const save = () => { if (draft !== null && draft.trim() !== (item.answer?.text ?? '')) c.session.act((d, me) => m.setAnswer(d, me, item.id, draft)); setDraft(null) }
  const stop = { onPointerDown: (e: React.PointerEvent) => e.stopPropagation(), onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation() }
  if (draft !== null) return (
    <form className="under" {...stop} onSubmit={e => { e.preventDefault(); save() }} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) save() }}>
      <input autoFocus aria-label="Answer" placeholder="Answer" value={draft} maxLength={500} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setDraft(null) }} />
      <button type="submit">Save</button>
    </form>
  )
  if (!item.answer) return <button type="button" className="under quiet" {...stop} onClick={() => setDraft('')}>Add answer</button>
  return <div className="under"><span className="answer">{item.answer.text}</span><small>{item.answer.by.name}, {day(item.answer.at)} <button type="button" className="quiet" {...stop} onClick={() => setDraft(item.answer!.text)}>Edit answer</button></small></div>
}

function Agreed({ item, c }: { item: m.Item; c: CanvasController }) {
  const [, again] = useReducer((n: number) => n + 1, 0)
  useLayoutEffect(() => { item.body.observeDeep(again); return () => item.body.unobserveDeep(again) }, [item.body])
  const last = item.agreed.at(-1)
  const changed = last && last.text !== textOf(item.body)
  const button = (text: string) => <button type="button" className="quiet" onPointerDown={e => e.stopPropagation()} onClick={() => c.session.act((d, me) => m.agree(d, me, item.id))}>{text}</button>
  if (!last) return <div className="under">{button('Mark as agreed')}</div>
  return (
    <div className="under">
      {changed && <span className="answer">Agreed wording: “{last.text}”</span>}
      <small>{changed ? 'Edited since. Agreed by' : 'Agreed by'} {last.by.name}, {day(last.at)} {changed && button('Agree new wording')}</small>
    </div>
  )
}
