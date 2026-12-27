import type { Editor } from '@tiptap/core'
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import * as m from '../../shared/model'
import { safeHref } from '../../shared/richtext'
import { TEXT_COLOURS } from '../../shared/styles'
import { useStore } from '../store'
import { Icon, notify } from '../ui/bits'
import type { CanvasController } from './canvas'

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
  const show = selected.size > 0 && !editing && !lines.size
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
      <button type="button" onClick={onDelete}><Icon name="bin" /> Delete{selected.size > 1 ? ` ${selected.size}` : ''}</button>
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
export function LineMenu({ c, id, onClose }: { c: CanvasController; id: string; onClose: () => void }) {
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
