import { useCallback, useEffect, useState } from 'react'
import { addPlanned, type PlannedBubble } from '../shared/model'
import { DEFAULT_SHORTCUTS, keyName, type Shortcuts } from '../shared/shortcuts'
import { api, ApiError, messageOf, type BoardInfo, type User } from './api'
import { AuthPage } from './AuthPage'
import { BoardPage } from './board/BoardPage'
import { BoardSession } from './board/session'
import { CaptureDialog } from './ui/CaptureDialog'
import { day, Dialog, notify, Toaster } from './ui/bits'

function usePath(): [string, (to: string) => void] {
  const [path, setPath] = useState(location.pathname)
  useEffect(() => { const pop = () => setPath(location.pathname); addEventListener('popstate', pop); return () => removeEventListener('popstate', pop) }, [])
  return [path, useCallback(to => { history.pushState(null, '', to); setPath(to) }, [])]
}

export function App() {
  const [path, go] = usePath()
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [error, setError] = useState('')
  const load = useCallback(() => { api.me().then(u => { setError(''); setUser(u) }, e => setError(messageOf(e))) }, [])
  useEffect(load, [load])
  let page
  if (error) page = <main className="centre"><h1>Visual Board</h1><p role="alert">{error}</p><button className="primary" onClick={load}>Try again</button></main>
  else if (user === undefined) page = <main className="centre" role="status">Loading…</main>
  else if (!user || path === '/reset') page = <AuthPage resetting={path === '/reset'} onDone={() => { if (path === '/reset') go('/'); load() }} />
  else page = <SignedIn user={user} path={path} go={go} onSignedOut={() => { go('/'); setUser(null) }} />
  return <>{page}<Toaster /></>
}

/** Adds bubbles to a board that is not open, and waits until they are safely stored. */
async function captureTo(user: User, board: string, plans: PlannedBubble[]) {
  const session = new BoardSession(board, { id: user.id, name: user.name })
  try {
    const end = Date.now() + 10_000
    while (session.phase.get() !== 'ready') {
      if (session.phase.get() === 'refused') throw new Error('You can no longer open that board.')
      if (Date.now() > end) throw new Error('That board could not be opened. Check your connection and try again.')
      await new Promise(r => setTimeout(r, 40))
    }
    // Without a canvas to measure, new bubbles go in a clear row below everything else.
    const { bubbles } = session.board.get()
    const y = bubbles.length ? Math.max(...bubbles.map(b => b.y + 80 + b.items.length * 34)) + 80 : 0
    const x = bubbles.length ? Math.min(...bubbles.map(b => b.x)) : 0
    session.act((doc, me) => addPlanned(doc, me, plans, i => ({ x: x + (i % 4) * 340, y: y + Math.floor(i / 4) * 200 })))
    await session.whenSaved()
  } finally { session.destroy() }
}

function SignedIn({ user, path, go, onSignedOut }: { user: User; path: string; go: (to: string) => void; onSignedOut: () => void }) {
  const [shortcuts, setShortcuts] = useState<Shortcuts>(DEFAULT_SHORTCUTS)
  useEffect(() => { api.shortcuts().then(setShortcuts, () => {}) }, [])
  const id = path.match(/^\/board\/([0-9a-f-]{36})$/)?.[1]
  const [board, setBoard] = useState<{ id: string; info?: BoardInfo; error?: string } | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!id) return
    let live = true
    api.board(id).then(info => { if (live) setBoard({ id, info }) }, e => { if (!live) return; if (e instanceof ApiError && e.status === 401) onSignedOut(); else setBoard({ id, error: messageOf(e) }) })
    return () => { live = false }
  }, [id, attempt, onSignedOut])
  const capture = (to: string, plans: PlannedBubble[]) => captureTo(user, to, plans)
  if (!id) return <Boards user={user} go={go} shortcut={shortcuts.quickCapture} onSignedOut={onSignedOut} onCapture={capture} />
  if (board?.id !== id) return <main className="centre" role="status">Opening your board…</main>
  if (!board.info) return <main className="centre"><h1>Cannot open this board</h1><p role="alert">{board.error}</p><button onClick={() => setAttempt(attempt + 1)}>Try again</button> <button className="primary" onClick={() => go('/')}>Go to your boards</button></main>
  return <BoardPage key={id} info={board.info} user={user} shortcuts={shortcuts} onShortcuts={async s => setShortcuts(await api.saveShortcuts(s))} onLeave={() => go('/')} onCapture={capture} />
}

function Boards({ user, go, shortcut, onSignedOut, onCapture }: { user: User; go: (to: string) => void; shortcut: string; onSignedOut: () => void; onCapture: (board: string, plans: PlannedBubble[]) => Promise<void> }) {
  const [boards, setBoards] = useState<BoardInfo[] | null>(null)
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [capturing, setCapturing] = useState(false)
  const [deleting, setDeleting] = useState<BoardInfo | null>(null)
  const load = useCallback(() => { api.boards().then(b => { setError(''); setBoards(b) }, e => { if (e instanceof ApiError && e.status === 401) onSignedOut(); else setError(messageOf(e)) }) }, [onSignedOut])
  useEffect(() => { document.title = 'Your boards · Visual Board'; load() }, [load])
  const open = boards?.filter(b => !b.deletedAt) ?? []
  const deleted = boards?.filter(b => b.deletedAt) ?? []
  const attempt = async (run: () => Promise<unknown>) => { setBusy(true); try { await run() } catch (e) { notify(messageOf(e)) } finally { setBusy(false) } }
  const canCapture = open.length > 0
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (canCapture && keyName(e) === shortcut && !(e.target as HTMLElement).closest('input, textarea, select, dialog')) { e.preventDefault(); setCapturing(true) } }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [canCapture, shortcut])
  return (
    <main className="boards">
      <header className="top"><strong className="brand">Visual Board</strong><span className="gap" /><span className="muted">{user.name}</span>{canCapture && <button onClick={() => setCapturing(true)}>Quick capture</button>}<button onClick={() => void attempt(async () => { await api.signOut(); onSignedOut() })}>Sign out</button></header>
      <div className="inner">
        <h1>Your boards</h1>
        <form className="new" onSubmit={e => { e.preventDefault(); void attempt(async () => go(`/board/${(await api.createBoard(name.trim() || 'Untitled board')).id}`)) }}><input aria-label="New board name" placeholder="Name a new board" value={name} maxLength={120} onChange={e => setName(e.target.value)} /><button className="primary" disabled={busy}>Create board</button></form>
        {error ? <p className="error" role="alert">{error} <button onClick={load}>Try again</button></p> : !boards ? <p role="status">Loading your boards…</p> : !open.length ? <p className="muted">You have no boards yet. Name one above to begin.</p> : (
          <ul className="list">{open.map(b => <li key={b.id}><a href={`/board/${b.id}`} onClick={e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(`/board/${b.id}`) }}>{b.name}<small>Changed {day(b.updatedAt)}</small></a><button aria-label={`Delete ${b.name}`} onClick={() => setDeleting(b)}>Delete</button></li>)}</ul>
        )}
        {deleted.length > 0 && <details><summary>Deleted boards ({deleted.length})</summary><p className="muted">These can be restored for 30 days after deletion.</p><ul className="list">{deleted.map(b => <li key={b.id}><span>{b.name}<small>Deleted {day(b.deletedAt!)}</small></span><button aria-label={`Restore ${b.name}`} onClick={() => void attempt(async () => { await api.restoreBoard(b.id); load() })}>Restore</button></li>)}</ul></details>}
      </div>
      {capturing && <CaptureDialog boards={open} onClose={() => setCapturing(false)} onAdd={async (to, plans) => { await onCapture(to, plans); notify('Added.', { label: 'Open board', run: () => go(`/board/${to}`) }) }} />}
      {deleting && <Dialog title="Delete this board?" onClose={() => setDeleting(null)}><p>“{deleting.name}” can be restored for 30 days.</p><footer><button onClick={() => setDeleting(null)}>Cancel</button><button className="danger" data-first onClick={() => { const b = deleting; setDeleting(null); void attempt(async () => { await api.deleteBoard(b.id); load() }) }}>Delete</button></footer></Dialog>}
    </main>
  )
}
