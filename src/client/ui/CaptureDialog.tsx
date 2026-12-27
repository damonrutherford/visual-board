import { useState } from 'react'
import { parseText, plan } from '../../shared/paste'
import type { PlannedBubble } from '../../shared/model'
import type { BoardInfo } from '../api'
import { messageOf } from '../api'
import { Dialog } from './bits'

/** Adds a thought to any board from any screen. The board can be changed before anything is added. */
export function CaptureDialog({ boards, current, onClose, onAdd }: { boards: BoardInfo[]; current?: string; onClose: () => void; onAdd: (board: string, plans: PlannedBubble[]) => Promise<void> }) {
  const [text, setText] = useState('')
  const [board, setBoard] = useState(current ?? boards[0]?.id ?? '')
  const [each, setEach] = useState(false)
  const [state, setState] = useState<{ busy: boolean; error?: string }>({ busy: false })
  const lines = parseText(text)
  const add = async () => {
    if (!lines.length || !board || state.busy) return
    setState({ busy: true })
    try { await onAdd(board, plan(lines, { mode: each ? 'many' : 'one', tasks: false, formatting: true })); onClose() } catch (error) { setState({ busy: false, error: messageOf(error) }) }
  }
  return (
    <Dialog title="Quick capture" onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); void add() }}>
        <label className="field">What’s on your mind?<textarea data-first rows={5} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void add() } }} /></label>
        <label className="field">Add to<select value={board} onChange={e => setBoard(e.target.value)}>{boards.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        {lines.length > 1 && <label className="check"><input type="checkbox" checked={each} onChange={e => setEach(e.target.checked)} />Make a bubble for each line</label>}
        {state.error && <p className="error" role="alert">{state.error}</p>}
        <footer><small>Ctrl or ⌘ + Enter adds it</small><button type="button" onClick={onClose}>Cancel</button><button className="primary" disabled={!lines.length || state.busy}>{state.busy ? 'Adding…' : 'Add'}</button></footer>
      </form>
    </Dialog>
  )
}
