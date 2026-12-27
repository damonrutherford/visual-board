import { useState } from 'react'
import { count, plan, suggest, type Line, type Mode, type Options } from '../../shared/paste'
import type { PlannedBubble } from '../../shared/model'
import type { Run } from '../../shared/richtext'
import { Dialog } from './bits'

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
const Runs = ({ runs = [] }: { runs?: Run[] }) => <>{runs.map((r, i) => <span key={i} className={Object.keys(r.marks ?? {}).join(' ')} data-colour={r.marks?.colour?.name}>{r.text}</span>)}</>

/** Shows what pasted content will become before any of it is added. Image review will reuse this. */
export function PasteDialog({ lines, into, onClose, onAdd }: { lines: Line[]; into: string | null; onClose: () => void; onAdd: (plans: PlannedBubble[], into: boolean) => void }) {
  const [options, setOptions] = useState<Options>(() => ({ mode: suggest(lines), tasks: false, formatting: true }))
  const [here, setHere] = useState(into !== null)
  const plans = plan(lines, here ? { ...options, mode: options.mode === 'note' ? 'note' : 'one' } : options)
  const n = count(plans)
  const mode = (value: Mode, label: string, hint: string) => (
    <label className="option"><input type="radio" name="mode" checked={!here && options.mode === value} onChange={() => { setHere(false); setOptions({ ...options, mode: value }) }} /><span>{label}<small>{hint}</small></span></label>
  )
  const total = here ? plural(lines.length, 'line') : [plural(n.bubbles, 'bubble'), n.sections && plural(n.sections, 'section'), n.items && plural(n.items, 'line')].filter(Boolean).join(', ')
  return (
    <Dialog title="Paste" onClose={onClose} wide>
      <div className="paste">
        <div>
          <fieldset><legend>Add as</legend>
            {into !== null && <label className="option"><input type="radio" name="mode" checked={here} onChange={() => setHere(true)} /><span>Lines here<small>In “{into || 'Untitled'}”, below the current line</small></span></label>}
            {mode('many', 'Several bubbles', 'One for each top-level line or heading')}
            {mode('one', 'One bubble', 'The first line becomes the heading')}
            {mode('note', 'One plain note', 'Everything together, as text')}
          </fieldset>
          <label className="check"><input type="checkbox" checked={options.tasks} disabled={!here && options.mode === 'note'} onChange={e => setOptions({ ...options, tasks: e.target.checked })} />Make each line a task</label>
          <label className="check"><input type="checkbox" checked={!options.formatting} onChange={e => setOptions({ ...options, formatting: !e.target.checked })} />Plain text only</label>
        </div>
        <div className="preview" tabIndex={0} role="region" aria-label="Preview">
          {plans.slice(0, 30).map((p, i) => (
            <div className="card" key={i}>
              <strong>{p.heading.type === 'task' && '☐ '}<Runs runs={p.heading.runs} /></strong>
              {p.items.slice(0, 60).map((item, j) => <div key={j} style={{ paddingLeft: item.depth * 18 }} className={item.kind === 'section' ? 'sub' : ''}>{item.type === 'task' ? (item.done ? '☑ ' : '☐ ') : item.list === 'bullet' ? '• ' : item.list === 'number' ? '– ' : ''}<Runs runs={item.runs} /></div>)}
              {p.items.length > 60 && <small>and {p.items.length - 60} more</small>}
            </div>
          ))}
          {plans.length > 30 && <small>and {plans.length - 30} more bubbles</small>}
        </div>
      </div>
      <footer><span role="status">{total}{n.tasks ? `, ${plural(n.tasks, 'task')}` : ''}</span><button type="button" onClick={onClose}>Cancel</button><button type="button" className="primary" data-first onClick={() => onAdd(plans, here)}>Add</button></footer>
    </Dialog>
  )
}
