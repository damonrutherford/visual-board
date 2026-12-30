import { useState } from 'react'
import { ACTION_IDS, ACTIONS, DEFAULT_SHORTCUTS, isUsableKey, keyName, type Action, type Shortcuts } from '../../shared/shortcuts'
import { messageOf } from '../api'
import { Dialog } from './bits'

const FIXED: [string, [string, string][]][] = [
  ['On the canvas', [['Arrow keys', 'Go to the nearest bubble'], ['Enter', 'Edit the selected bubble'], ['Shift + arrow keys', 'Move the selected bubble'], ['Delete', 'Delete the selected bubble'], ['Ctrl/⌘ + A', 'Select every bubble'], ['Shift + drag', 'Select several bubbles'], ['Ctrl/⌘ + scroll', 'Zoom'], ['Tab', 'Go to the arrows'], ['Ctrl/⌘ + Z', 'Undo'], ['Ctrl/⌘ + Shift + Z', 'Redo'], ['Ctrl/⌘ + V', 'Paste with a preview']]],
  ['While typing', [['Enter', 'New line'], ['Shift + Enter', 'Line break within a line'], ['Tab, Shift + Tab', 'Indent, outdent'], ['Escape', 'Stop typing'], ['Ctrl/⌘ + .', 'Line options, such as task or question'], ['Ctrl/⌘ + Enter', 'Complete or reopen a task'], ['Alt + Shift + ↑ ↓', 'Move a line'], ['Ctrl/⌘ + D', 'Duplicate a line or the selected lines'], ['Shift + ↑ ↓', 'Select whole lines'], ['Ctrl/⌘ + B, I', 'Bold, italic'], ['Ctrl/⌘ + Shift + H', 'Highlight'], ['Ctrl/⌘ + K', 'Add a link to selected words'], ['Alt + F10', 'Go to the formatting buttons']]],
  ['At the start of a line', [['- then space', 'Bullet'], ['1. then space', 'Numbered line'], ['# then space', 'Section heading'], ['[] then space', 'Task']]],
  ['Dates', [['5/1, 5 Jan or 2027-01-05', 'Becomes Tue 5 Jan 2027'], ['Click a date', 'Change or remove it'], ['Ctrl/⌘ + Z', 'Bring back what you typed']]],
]
export const shown = (keys: string) => keys.split('+').filter(Boolean).map(k => (k.length === 1 ? k.toUpperCase() : k[0]!.toUpperCase() + k.slice(1))).join(' + ') || '+'

export function HelpDialog({ shortcuts, onSave, onClose }: { shortcuts: Shortcuts; onSave: (s: Shortcuts) => Promise<void>; onClose: () => void }) {
  const [asking, setAsking] = useState<Action | null>(null)
  const [message, setMessage] = useState('')
  const save = async (next: Shortcuts, done: string) => { try { await onSave(next); setMessage(done) } catch (error) { setMessage(messageOf(error)) } }
  const press = (e: React.KeyboardEvent) => {
    if (!asking) return
    if (e.key === 'Tab') { setAsking(null); return }
    e.preventDefault(); e.stopPropagation()
    if (e.key === 'Escape') { setAsking(null); return }
    const key = keyName(e)
    if (!key) return
    const other = ACTION_IDS.find(a => a !== asking && shortcuts[a] === key)
    if (!isUsableKey(key)) setMessage('That key is already used by the canvas. Try another.')
    else if (other) setMessage(`${shown(key)} is already used for ${ACTIONS[other].label.toLowerCase()}. Try another.`)
    else { setAsking(null); void save({ ...shortcuts, [asking]: key }, `${ACTIONS[asking].label} is now ${shown(key)}.`) }
  }
  return (
    <Dialog title="Shortcuts" onClose={onClose} wide>
      <div className="help">
        <section><h3>Your shortcuts</h3><table><tbody>
          {ACTION_IDS.map(a => <tr key={a}><td>{ACTIONS[a].label}</td><td><button type="button" className="key" aria-label={`${ACTIONS[a].label}: ${shown(shortcuts[a])}. Change`} onClick={() => { setAsking(a); setMessage('Press the new key, or Escape to cancel.') }} onKeyDown={press} onBlur={() => setAsking(null)}>{asking === a ? 'Press a key' : shown(shortcuts[a])}</button></td></tr>)}
        </tbody></table>
          <p role="status">{message || 'Select a key to change it.'}</p>
          <button type="button" onClick={() => void save(DEFAULT_SHORTCUTS, 'Your shortcuts are back to the defaults.')}>Use defaults</button>
        </section>
        {FIXED.map(([title, rows]) => <section key={title}><h3>{title}</h3><table><tbody>{rows.map(([k, what]) => <tr key={k}><td>{what}</td><td><kbd>{k}</kbd></td></tr>)}</tbody></table></section>)}
      </div>
    </Dialog>
  )
}
