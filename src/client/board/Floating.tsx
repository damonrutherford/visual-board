import type { Editor } from '@tiptap/core'
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import * as m from '../../shared/model'
import { addDays, formatDay, isDay, tidyDates } from '../../shared/dates'
import { safeHref, textOf } from '../../shared/richtext'
import { TEXT_COLOURS } from '../../shared/styles'
import { useStore } from '../store'
import { Icon, notify, notifyUndo } from '../ui/bits'
import type { CanvasController } from './canvas'
import { describe, route } from './Links'

/** Keeps a floating control inside the canvas area. */
function useBeside(ref: React.RefObject<HTMLElement | null>, find: () => { left: number; top: number; bottom: number } | null, deps: unknown[]) {
  useLayoutEffect(() => {
    const el = ref.current
    const at = find()
    if (!el || !at) return
    const area = el.offsetParent!.getBoundingClientRect()
    const above = at.top - area.top - el.offsetHeight - 10
    el.style.left = `${Math.max(8, Math.min(area.width - el.offsetWidth - 8, at.left - area.left))}px`
    el.style.top = `${above > 8 ? above : Math.min(area.height - el.offsetHeight - 8, at.bottom - area.top + 10)}px`
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}

/** Buttons beside the selected bubble. */
export function BubbleBar({ c, onStyle, onDelete }: { c: CanvasController; onStyle: () => void; onDelete: () => void }) {
  const selected = useStore(c.selected)
  const editing = useStore(c.editing)
  const version = useStore(c.layoutVersion)
  const view = useStore(c.view)
  const lines = useStore(c.lines)
  const ref = useRef<HTMLDivElement>(null)
  const linking = useStore(c.linking)
  const board = useStore(c.session.board)
  // With one bubble selected, every arrow touching it. With several, only the arrows between them.
  const arrows = board.links.filter(l => (selected.size === 1 ? selected.has(l.from) || selected.has(l.to) : selected.has(l.from) && selected.has(l.to)))
  const unlink = () => {
    c.session.act(doc => arrows.forEach(l => m.deleteLink(doc, l.id)))
    c.focusSelection()
    notifyUndo(arrows.length === 1 ? 'Arrow removed.' : `${arrows.length} arrows removed.`, c.session.undoLater())
  }
  const show = selected.size > 0 && !editing && !lines.size && !linking
  useBeside(ref, () => {
    const boxes = [...selected].flatMap(id => c.boxes.get(id) ?? [])
    if (!boxes.length || !c.root) return null
    const r = c.root.getBoundingClientRect()
    const [left, top, bottom] = [Math.min(...boxes.map(b => b.x)), Math.min(...boxes.map(b => b.y)), Math.max(...boxes.map(b => b.y + b.h))]
    return { left: r.left + view.x + left * view.z, top: r.top + view.y + (top - 26) * view.z, bottom: r.top + view.y + bottom * view.z }
  }, [selected, version, view, show])
  if (!show) return null
  return (
    <div ref={ref} className="bar" role="toolbar" aria-label="Selected bubble">
      {selected.size === 1 && <button type="button" onClick={() => c.edit(c.bubble([...selected][0]!)!.items[0]!.id)}>Edit</button>}
      <button type="button" onClick={onStyle}><Icon name="style" /> Style</button>
      {selected.size < 3 && <button type="button" onClick={() => c.startLink()}><Icon name="arrow" /> {selected.size === 2 ? 'Link these' : 'Link to…'}</button>}
      {arrows.length > 0 && <button type="button" onClick={unlink}><Icon name="unlink" /> {arrows.length === 1 ? 'Remove arrow' : `Remove ${arrows.length} arrows`}</button>}
      <button type="button" onClick={onDelete}><Icon name="bin" /> Delete{selected.size > 1 ? ` ${selected.size}` : ''}</button>
    </div>
  )
}

/** Buttons beside the selected arrow. */
export function LinkBar({ c }: { c: CanvasController }) {
  const board = useStore(c.session.board)
  const id = useStore(c.link)
  const version = useStore(c.layoutVersion)
  const view = useStore(c.view)
  const ref = useRef<HTMLDivElement>(null)
  const link = board.links.find(l => l.id === id)
  useBeside(ref, () => {
    const at = link && route(c, link)?.centre
    if (!at || !c.root) return null
    const r = c.root.getBoundingClientRect()
    const [x, y] = [r.left + view.x + at[0] * view.z, r.top + view.y + at[1] * view.z]
    return { left: x - (ref.current?.offsetWidth ?? 0) / 2, top: y - 10, bottom: y + 10 }
  }, [link, version, view])
  if (!link) return null
  const kind = (value: m.LinkKind, name: string) => <button type="button" aria-label={name} title={name} aria-pressed={link.kind === value} onClick={() => c.session.act(doc => m.setLinkKind(doc, link.id, value))}><Icon name={value} /></button>
  const leave = () => document.getElementById(`link-${link.id}`)?.focus()
  return (
    <div ref={ref} className="bar link-bar" role="toolbar" aria-label={describe(c, link)} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); leave() } }}>
      {kind('arrow', 'One-way arrow')}{kind('both', 'Two-way arrow')}{kind('line', 'Plain line')}
      {link.kind === 'arrow' && <button type="button" onClick={() => c.session.act(doc => m.reverseLink(doc, link.id))}><Icon name="swap" /> Reverse</button>}
      <button type="button" onClick={() => { c.session.act(doc => m.deleteLink(doc, link.id)); c.root?.focus({ preventScroll: true }) }}><Icon name="bin" /> Remove arrow</button>
    </div>
  )
}

/** Changes, adds or removes a date in a line. */
export function DateCard({ c, id, n, onClose }: { c: CanvasController; id: string; n: number; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const now = useStore(c.today)
  const [was] = useState(() => { const f = c.item(id); return (f && tidyDates(textOf(f.item.body))[n]?.day) ?? null })
  const [value, setValue] = useState(was ?? now)
  useBeside(ref, () => {
    const line = document.getElementById(`item-${id}`)
    const r = (line?.querySelector(`.date[data-n="${n}"]`) ?? line)?.getBoundingClientRect()
    return r ? { left: r.left, top: r.top, bottom: r.bottom } : null
  }, [id, n])
  useEffect(() => {
    ref.current?.querySelector('input')?.focus()
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose() }
    addEventListener('pointerdown', away, true)
    return () => removeEventListener('pointerdown', away, true)
  }, [onClose])
  const back = () => { onClose(); if (c.item(id)) c.edit(id) }
  const save = (day: string | null) => { c.session.act(doc => m.setDate(doc, id, was ? n : Infinity, day)); back() }
  const quick = (name: string, day: string) => <button type="button" title={formatDay(day)} onClick={() => save(day)}>{name}</button>
  return (
    <div ref={ref} className="bar date-card" role="dialog" aria-label={was ? 'Change date' : 'Add a date'} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); back() } }}>
      <form onSubmit={e => { e.preventDefault(); if (isDay(value)) save(value); else notify('That date does not exist. Please check it.') }}>
        <input type="date" aria-label="Date" value={value} min="1900-01-01" max="2099-12-31" onChange={e => setValue(e.target.value)} />
        <button type="submit" className="primary">{was ? 'Change' : 'Add'}</button>
      </form>
      <div className="row">{quick('Today', now)}{quick('Tomorrow', addDays(now, 1))}{quick('In a week', addDays(now, 7))}{was && <button type="button" onClick={() => save(null)}>Remove date</button>}</div>
    </div>
  )
}

/** Formatting for selected words, beside the selection. */
export function FormatBar({ c, linkAsked, focusAsked }: { c: CanvasController; linkAsked: number; focusAsked: number }) {
  const id = useStore(c.editing)
  const view = useStore(c.view)
  const [tick, again] = useReducer((n: number) => n + 1, 0)
  const [link, setLink] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const editor: Editor | undefined = id ? c.editors.get(id) : undefined
  useEffect(() => {
    if (!editor) return
    const close = () => { setLink(null); again() }
    editor.on('selectionUpdate', close); editor.on('transaction', again)
    return () => { editor.off('selectionUpdate', close); editor.off('transaction', again) }
  }, [editor])
  const [seen, setSeen] = useState({ linkAsked, focusAsked })
  if (seen.linkAsked !== linkAsked) {
    setSeen({ ...seen, linkAsked })
    if (editor && !editor.state.selection.empty) setLink((editor.getAttributes('link').href as string | undefined) ?? '')
  }
  useEffect(() => { if (focusAsked) ref.current?.querySelector('button')?.focus() }, [focusAsked])
  const show = !!editor && !editor.isDestroyed && !editor.state.selection.empty
  useBeside(ref, () => {
    if (!show) return null
    const { from, to } = editor.state.selection
    const [a, b] = [editor.view.coordsAtPos(from), editor.view.coordsAtPos(to)]
    return { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom) }
  }, [show, tick, view, link])
  if (!show) return null
  const keep = (e: React.PointerEvent) => { e.preventDefault(); e.stopPropagation() }
  const back = () => editor.view.focus()
  const toggle = (name: string, label: string, body: React.ReactNode, run: () => void) => <button type="button" aria-label={label} title={label} aria-pressed={editor.isActive(name)} onPointerDown={keep} onClick={() => { run(); back() }}>{body}</button>
  const saveLink = () => {
    const typed = link!.trim()
    const href = typed ? safeHref(/^[a-z][a-z0-9+.-]*:/i.test(typed) ? typed : /^\S+@\S+$/.test(typed) ? `mailto:${typed}` : `https://${typed}`) : null
    if (typed && !href) { notify('That link cannot be used. Try a web address such as https://example.com.'); return }
    if (href) editor.commands.setLink({ href }); else editor.commands.unsetLink()
    setLink(null); back()
  }
  return (
    <div ref={ref} className="bar" role="toolbar" aria-label="Text formatting" onKeyDown={e => {
      if (e.key === 'Escape') { e.stopPropagation(); setLink(null); back() }
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
      if (step && (e.target as HTMLElement).tagName === 'BUTTON') { const all = [...ref.current!.querySelectorAll('button')]; all[(all.indexOf(e.target as HTMLButtonElement) + step + all.length) % all.length]!.focus() }
    }}>
      {link !== null ? (
        <form onSubmit={e => { e.preventDefault(); saveLink() }}><input autoFocus aria-label="Link address" placeholder="https://" value={link} onChange={e => setLink(e.target.value)} /><button type="submit">Save</button></form>
      ) : <>
        {toggle('bold', 'Bold', <b>B</b>, () => editor.commands.toggleBold())}
        {toggle('italic', 'Italic', <i>I</i>, () => editor.commands.toggleItalic())}
        {toggle('highlight', 'Highlight', <mark>H</mark>, () => editor.commands.toggleHighlight())}
        {(Object.keys(TEXT_COLOURS) as (keyof typeof TEXT_COLOURS)[]).map(name => (
          <button key={name} type="button" className="ink" aria-label={`${name[0]!.toUpperCase()}${name.slice(1)} text`} title={`${name} text`} aria-pressed={editor.isActive('colour', { name })} onPointerDown={keep}
            onClick={() => { if (editor.isActive('colour', { name })) editor.commands.unsetMark('colour'); else editor.commands.setMark('colour', { name }); back() }}><span data-colour={name}>A</span></button>
        ))}
        <button type="button" aria-label="Link" title="Link" aria-pressed={editor.isActive('link')} onPointerDown={keep} onClick={() => setLink((editor.getAttributes('link').href as string | undefined) ?? '')}><Icon name="link" /></button>
      </>}
    </div>
  )
}

/** Everything that can be done to one line. Opens beside it, by pointer or Ctrl+full stop. */
export function LineMenu({ c, id, onClose, onCopy, onDate }: { c: CanvasController; id: string; onClose: () => void; onCopy: () => void; onDate: (n: number) => void }) {
  useStore(c.session.board)
  const ref = useRef<HTMLDivElement>(null)
  const found = c.item(id)
  useBeside(ref, () => {
    const el = document.getElementById(`item-${id}`)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { left: r.right + 8, top: r.top + ref.current!.offsetHeight / 2, bottom: r.bottom }
  }, [id])
  const [wasEditing] = useState(() => c.editing.get() === id)
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[role^=menuitem]')?.focus()
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose() }
    addEventListener('pointerdown', away, true)
    return () => removeEventListener('pointerdown', away, true)
  }, [onClose])
  if (!found) return null
  const { item } = found
  const close = () => { onClose(); if (c.item(id)) { if (wasEditing) c.edit(id); else c.focusSelection() } }
  const act = (fn: Parameters<typeof c.session.act>[0]) => { c.session.act(fn); close() }
  const radio = (name: string, on: boolean, fn: Parameters<typeof c.session.act>[0]) => <button key={name} type="button" role="menuitemradio" aria-checked={on} onClick={() => act(fn)}>{name}</button>
  const entry = (name: string, fn: () => void, hint?: string) => <button type="button" role="menuitem" onClick={fn}>{name}{hint && <kbd>{hint}</kbd>}</button>
  const hasDate = tidyDates(textOf(item.body)).length > 0
  const names = { note: 'Note', task: 'Task', question: 'Question', decision: 'Decision' }
  return (
    <div ref={ref} className="menu" role="menu" aria-label="Line options" onKeyDown={e => {
      e.stopPropagation()
      const all = [...ref.current!.querySelectorAll<HTMLElement>('[role^=menuitem]')]
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
      if (step) { e.preventDefault(); all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]!.focus() }
      if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close() }
    }}>
      <div role="group" aria-label="Type"><p>Type</p>{m.ITEM_TYPES.map(t => radio(names[t], item.type === t, doc => m.setType(doc, id, t)))}</div>
      <div role="group" aria-label="Line"><p>{item.kind === 'heading' ? 'Bubble' : 'Line'}</p>
        {item.kind !== 'heading' && entry('Duplicate', () => { onClose(); c.lines.set(new Set()); c.duplicate([id]) }, 'Ctrl D')}
        {entry('Copy to…', onCopy)}
        {entry(hasDate ? 'Change date…' : 'Add a date…', () => onDate(hasDate ? 0 : -1))}
      </div>
      {item.kind !== 'heading' && <>
        <div role="group" aria-label="Layout"><p>Layout</p>
          {radio('Plain line', item.kind === 'item' && item.list === 'none', doc => { m.setKind(doc, id, 'item'); m.setList(doc, id, 'none') })}
          {radio('Bullet', item.kind === 'item' && item.list === 'bullet', doc => { m.setKind(doc, id, 'item'); m.setList(doc, id, 'bullet') })}
          {radio('Number', item.kind === 'item' && item.list === 'number', doc => { m.setKind(doc, id, 'item'); m.setList(doc, id, 'number') })}
          {radio('Section heading', item.kind === 'section', doc => m.setKind(doc, id, 'section'))}
        </div>
        <div role="group" aria-label="Move"><p>Move</p>
          {entry('Move up', () => act(doc => m.moveBy(doc, id, -1)), 'Alt Shift ↑')}
          {entry('Move down', () => act(doc => m.moveBy(doc, id, 1)), 'Alt Shift ↓')}
          {entry('Indent', () => act(doc => m.indent(doc, id)), 'Tab')}
          {entry('Outdent', () => act(doc => m.outdent(doc, id)), 'Shift Tab')}
          {entry('Move to a new bubble', () => {
            const box = c.boxes.get(item.bubble)!
            const spot = c.freeSpot({ x: box.x + box.w + 160, y: box.y + 60 })
            const bubble = c.session.act((doc, me) => m.moveToNewBubble(doc, me, id, spot.x, spot.y))
            onClose()
            if (bubble) { c.select([bubble]); c.revealBubble(bubble) }
          })}
          {entry('Delete line', () => { onClose(); c.stopEditing(false); c.session.act(doc => m.deleteItem(doc, id)); c.focusSelection() })}
        </div>
      </>}
      {item.agreed.length > 1 && <div role="group" aria-label="Earlier agreed wording"><p>Earlier agreed wording</p>{item.agreed.slice(0, -1).reverse().map(a => <blockquote key={a.at}>{a.text}<small>{a.by.name}, {new Date(a.at).toLocaleDateString('en-GB')}</small></blockquote>)}</div>}
    </div>
  )
}
