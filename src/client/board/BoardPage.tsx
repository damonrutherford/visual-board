import { useCallback, useEffect, useMemo, useState } from 'react'
import { flushSync } from 'react-dom'
import * as m from '../../shared/model'
import { parseHtml, parseText, type Line } from '../../shared/paste'
import type { Action, Shortcuts } from '../../shared/shortcuts'
import { textOf } from '../../shared/richtext'
import { CATEGORY_COLOURS, CATEGORY_IDS } from '../../shared/styles'
import { api, messageOf, type BoardInfo, type User } from '../api'
import { WEB } from '../mode'
import { useStore } from '../store'
import { CaptureDialog } from '../ui/CaptureDialog'
import { HelpDialog, shown } from '../ui/HelpDialog'
import { PasteDialog } from '../ui/PasteDialog'
import { day, Dialog, Icon, notify } from '../ui/bits'
import { Canvas } from './CanvasView'
import { CanvasController } from './canvas'
import { CopyDialog } from './CopyDialog'
import { BubbleBar, DateCard, FormatBar, LineMenu, LinkBar } from './Floating'
import type { Hooks } from './editor'
import { BoardSession } from './session'
import { SettingsPanel } from './SettingsPanel'
import { StylePanel } from './StylePanel'

interface Props { info: BoardInfo; user: User; shortcuts: Shortcuts; onShortcuts: (s: Shortcuts) => Promise<void>; onLeave: () => void; onCapture: (board: string, plans: m.PlannedBubble[]) => Promise<void> }

export function BoardPage(props: Props) {
  const { info, user } = props
  const [c, setC] = useState<CanvasController | null>(null)
  useEffect(() => {
    const session = new BoardSession(info.id, { id: user.id, name: user.name })
    const controller = new CanvasController(session)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the connection must be opened and closed with the page
    setC(controller)
    return () => { controller.destroy(); session.destroy() }
  }, [info.id, user.id, user.name])
  return c ? <Loaded c={c} {...props} /> : null
}

type Open = null | 'style' | 'settings' | { copy: string } | { date: string; n: number } | 'categories' | 'deleted' | 'help' | { delete: string[] } | { menu: string } | { paste: Line[]; at: string | null } | { capture: BoardInfo[] }

function Loaded({ c, info, shortcuts, onShortcuts, onLeave, onCapture }: Props & { c: CanvasController }) {
  const { session } = c
  const phase = useStore(session.phase)
  const save = useStore(session.save)
  const history = useStore(session.history)
  const board = useStore(session.board)
  const view = useStore(c.view)
  const selected = useStore(c.selected)
  const editing = useStore(c.editing)
  const linking = useStore(c.linking)
  const [everReady, setEverReady] = useState(false)
  if (phase === 'ready' && !everReady) setEverReady(true)
  const [name, setName] = useState(info.name)
  const [open, setOpen] = useState<Open>(null)
  const [asks, setAsks] = useState({ link: 0, format: 0 })
  const close = useCallback(() => setOpen(null), [])
  const hooks = useMemo<Hooks>(() => ({
    onPaste: (paste, at) => setOpen({ paste, at }), onMenu: menu => setOpen({ menu }), onDate: (date, n) => setOpen({ date, n }), notify,
    onFormat: () => setAsks(a => ({ ...a, format: a.format + 1 })), onLink: () => setAsks(a => ({ ...a, link: a.link + 1 })),
  }), [])

  useEffect(() => { document.title = `${name} · Visual Board` }, [name])
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (session.phase.get() === 'ready' && session.save.get() !== 'saved') e.preventDefault() }
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [session])
  useEffect(() => { if (everReady) c.root?.focus({ preventScroll: true }) }, [everReady, c])

  const capture = async () => { c.stopEditing(false); try { setOpen({ capture: (await api.boards()).filter(b => !b.deletedAt) }) } catch (error) { notify(messageOf(error)) } }
  const remove = (ids: string[]) => {
    setOpen(null)
    session.act(doc => m.deleteBubbles(doc, ids))
    c.select([])
    notify(ids.length === 1 ? 'Bubble deleted.' : `${ids.length} bubbles deleted.`, { label: 'Undo', run: () => session.act(doc => ids.forEach(id => m.restoreBubble(doc, id))) })
  }
  const askDelete = () => {
    const ids = [...c.selected.get()]
    if (!ids.length) return
    if (ids.every(id => m.isEmptyBubble(c.bubble(id)!))) remove(ids)
    else setOpen({ delete: ids })
  }
  const onAction = (action: Action) => {
    if (action === 'newBubble') c.newBubble()
    else if (action === 'quickCapture') void capture()
    else if (action === 'styles') { if (c.selected.get().size) setOpen('style'); else notify('Select a bubble first.') }
    else if (action === 'link') c.startLink()
    else if (action === 'fit') c.fit()
    else if (action === 'zoomIn') c.zoomBy(1.25)
    else if (action === 'zoomOut') c.zoomBy(0.8)
    else if (action === 'zoomReset') c.zoomTo(1)
    else setOpen('help')
  }
  const addPlans = (plans: m.PlannedBubble[]) => {
    const spots = c.spots(plans.map(p => 60 + 28 * (p.items.length + Math.ceil((p.heading.runs ?? []).reduce((n, r) => n + r.text.length, 0) / 30))))
    // Drawn and measured at once. Waiting for a frame could interrupt someone who has already started typing.
    const ids = flushSync(() => session.act((doc, me) => m.addPlanned(doc, me, plans, i => spots[i]!)))
    c.select(ids)
    if (ids.length === 1) c.revealBubble(ids[0]!); else c.fit()
  }
  const onPasteCanvas = (e: React.ClipboardEvent) => {
    if ((e.target as HTMLElement).closest('input, textarea, .ProseMirror, dialog')) return
    const [html, text] = [e.clipboardData.getData('text/html'), e.clipboardData.getData('text/plain')]
    if (!html && !text.trim()) { if (e.clipboardData.files.length) notify('Pictures and files cannot be pasted yet.'); return }
    e.preventDefault()
    const rich = html ? parseHtml(html) : []
    const lines = rich.length ? rich : parseText(text)
    if (lines.length) setOpen({ paste: lines, at: null })
  }
  const rename = async (next: string) => {
    if (!next.trim() || next.trim() === name) return
    try { setName((await api.renameBoard(info.id, next)).name) } catch (error) { notify(messageOf(error)) }
  }

  if (phase === 'refused') return <main className="centre"><h1>This board is no longer available</h1><p>{WEB ? 'It has been deleted. You can restore it from your boards for 30 days.' : 'It may have been deleted, or you may be signed out.'}</p><button className="primary" onClick={onLeave}>Go to your boards</button></main>
  const status = { saved: 'Saved', saving: 'Saving…', offline: 'Offline. Keep this tab open', failed: 'Not saved. Keep this tab open' }[save]
  const menuFor = open && typeof open === 'object' && 'menu' in open ? open.menu : null
  const dateFor = open && typeof open === 'object' && 'date' in open ? open : null
  return (
    <div className="board" onPaste={onPasteCanvas}>
      <header className="top">
        <button type="button" className="icon" aria-label="Your boards" onClick={onLeave}><Icon name="back" /></button>
        <input key={name} className="board-name" aria-label="Board name" defaultValue={name} maxLength={120} onBlur={e => { if (!e.target.value.trim()) e.target.value = name; void rename(e.target.value) }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = name; e.currentTarget.blur() } }} />
        <span className={`save ${save}`} role="status">{everReady ? status : ''}</span>
        <span className="gap" />
        <button type="button" className="icon" aria-label="Undo" title="Undo" disabled={!history.undo} onClick={() => session.undo.undo()}><Icon name="undo" /></button>
        <button type="button" className="icon" aria-label="Redo" title="Redo" disabled={!history.redo} onClick={() => session.undo.redo()}><Icon name="redo" /></button>
        <button type="button" aria-expanded={open === 'categories'} onClick={() => setOpen(open === 'categories' ? null : 'categories')}>Categories</button>
        <button type="button" aria-expanded={open === 'settings'} onClick={() => setOpen(open === 'settings' ? null : 'settings')}>Board settings</button>
        <button type="button" onClick={() => setOpen('deleted')}>Deleted</button>
        <button type="button" onClick={() => void capture()}>Quick capture</button>
        <button type="button" className="primary" disabled={!everReady} onClick={() => c.newBubble()}><Icon name="plus" /> New bubble</button>
      </header>
      <div className="stage">
        {!everReady ? <div className="centre" role="status">{save === 'offline' ? 'Trying to reach the server…' : save === 'failed' ? 'This browser is not opening the board. Trying again…' : 'Opening your board…'}</div> : <>
          <Canvas c={c} hooks={hooks} shortcuts={shortcuts} onAction={onAction} onDelete={askDelete} />
          {!board.bubbles.length && <div className="empty"><h2>Start with a thought</h2><p>Double-click anywhere, press {shown(shortcuts.newBubble)}, or paste a list.</p></div>}
          {open !== 'style' && !menuFor && <BubbleBar c={c} onStyle={() => setOpen('style')} onDelete={askDelete} />}
          <LinkBar c={c} />
          {!menuFor && !dateFor && <FormatBar c={c} linkAsked={asks.link} focusAsked={asks.format} />}
          {menuFor && <LineMenu key={menuFor} c={c} id={menuFor} onClose={close} onCopy={() => setOpen({ copy: menuFor })} onDate={n => setOpen({ date: menuFor, n })} />}
          {dateFor && <DateCard key={`${dateFor.date} ${dateFor.n}`} c={c} id={dateFor.date} n={dateFor.n} onClose={close} />}
          {open === 'style' && selected.size > 0 && <StylePanel c={c} onClose={() => { close(); c.focusSelection() }} />}
          {open === 'categories' && <Categories c={c} onClose={close} />}
          {open === 'settings' && <SettingsPanel c={c} onClose={close} />}
          {linking && <div className="hint"><span>Choose the bubble to link to. Click it, or use the arrow keys and Enter</span><button type="button" onClick={() => { c.linking.set(null); c.select([linking.from]) }}>Cancel <kbd>Esc</kbd></button></div>}
          {editing && !menuFor && <div className="hint"><span>Enter for a new line, Tab to indent, Ctrl/⌘ + . for options</span><button type="button" onPointerDown={e => e.preventDefault()} onClick={() => c.stopEditing()}>Done <kbd>Esc</kbd></button></div>}
          <div className="zoom" role="toolbar" aria-label="Zoom">
            <button type="button" className="icon" aria-label="Zoom out" onClick={() => c.zoomBy(0.8)}><Icon name="minus" /></button>
            <button type="button" aria-label={`Zoom is ${Math.round(view.z * 100)}%. Reset to 100%`} onClick={() => c.zoomTo(1)}>{Math.round(view.z * 100)}%</button>
            <button type="button" className="icon" aria-label="Zoom in" onClick={() => c.zoomBy(1.25)}><Icon name="plus" /></button>
            <button type="button" className="icon" aria-label="Fit everything on screen" title="Fit" onClick={() => c.fit()}><Icon name="fit" /></button>
            <button type="button" className="icon" aria-label="Shortcuts" title="Shortcuts" onClick={() => setOpen('help')}><Icon name="help" /></button>
          </div>
        </>}
      </div>
      {open && typeof open === 'object' && 'copy' in open && <CopyDialog c={c} id={open.copy} onClose={close} />}
      {open === 'help' && <HelpDialog shortcuts={shortcuts} onSave={onShortcuts} onClose={close} />}
      {open === 'deleted' && <Dialog title="Deleted bubbles" onClose={close}>
        <p>Deleted bubbles can be restored for {m.RECOVERY_DAYS} days.</p>
        {board.deleted.length ? <ul className="list">{board.deleted.map(d => <li key={d.id}><span>{d.title || 'Untitled'}<small>Deleted {day(d.at)}</small></span><button type="button" onClick={() => session.act(doc => m.restoreBubble(doc, d.id))}>Restore</button></li>)}</ul> : <p className="muted">Nothing has been deleted.</p>}
      </Dialog>}
      {open && typeof open === 'object' && 'delete' in open && <Dialog title={open.delete.length === 1 ? 'Delete this bubble?' : `Delete ${open.delete.length} bubbles?`} onClose={close}>
        <p>{open.delete.length === 1 ? `“${textOf(c.bubble(open.delete[0]!)?.items[0]?.body ?? emptyBody).slice(0, 80) || 'Untitled'}” can be restored` : 'They can be restored'} for {m.RECOVERY_DAYS} days.</p>
        <footer><button type="button" onClick={close}>Cancel</button><button type="button" className="danger" data-first onClick={() => remove(open.delete)}>Delete</button></footer>
      </Dialog>}
      {open && typeof open === 'object' && 'paste' in open && <PasteDialog lines={open.paste} into={open.at ? textOf(c.item(open.at)?.bubble.items[0]?.body ?? emptyBody).slice(0, 40) : null} onClose={() => { const { at } = open; close(); if (at) c.edit(at) }} onAdd={(plans, into) => {
        const { at } = open
        close()
        if (!into || !at) { addPlans(plans); return }
        session.act((doc, me) => m.addLines(doc, me, c.item(at)!.bubble.id, at, plans.flatMap(p => [{ ...p.heading, depth: 0, kind: 'item' as const }, ...p.items])))
        c.edit(at)
      }} />}
      {open && typeof open === 'object' && 'capture' in open && <CaptureDialog boards={open.capture} current={info.id} onClose={close} onAdd={async (to, plans) => { if (to === info.id) addPlans(plans); else { await onCapture(to, plans); notify('Added.') } }} />}
    </div>
  )
}
const emptyBody = { toArray: () => [] } as unknown as m.Item['body']

function Categories({ c, onClose }: { c: CanvasController; onClose: () => void }) {
  const board = useStore(c.session.board)
  return (
    <section className="panel" aria-label="Categories" onKeyDown={e => { if (e.key === 'Escape') onClose() }}>
      <header><h2>Categories</h2><button type="button" className="icon" aria-label="Close categories" onClick={onClose}><Icon name="close" /></button></header>
      <p className="muted">Everyone on this board sees these names.</p>
      {CATEGORY_IDS.map(id => (
        <label key={id} className="category"><span className="swatch" style={{ background: CATEGORY_COLOURS[id].fill, borderColor: CATEGORY_COLOURS[id].ink }} /><span className="sr">Name for {id}</span>
          <input key={board.categories[id]} defaultValue={board.categories[id]} maxLength={40} onBlur={e => { if (e.target.value.trim() !== board.categories[id]) c.session.act(doc => m.renameCategory(doc, id, e.target.value)) }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
          <small>{board.bubbles.filter(b => b.category === id).length}</small>
        </label>
      ))}
    </section>
  )
}
