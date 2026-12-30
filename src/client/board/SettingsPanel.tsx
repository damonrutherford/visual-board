import { MAX_WARN_DAYS } from '../../shared/dates'
import * as m from '../../shared/model'
import { useStore } from '../store'
import { Icon } from '../ui/bits'
import type { CanvasController } from './canvas'

export function SettingsPanel({ c, onClose }: { c: CanvasController; onClose: () => void }) {
  const { settings } = useStore(c.session.board)
  const saveDays = (input: HTMLInputElement) => {
    const days = Math.round(Number(input.value))
    if (!input.value.trim() || !(days >= 0 && days <= MAX_WARN_DAYS)) { input.value = String(settings.warnDays); return }
    input.value = String(days)
    if (days !== settings.warnDays) c.session.act(doc => m.setSettings(doc, { warnDays: days }))
  }
  return (
    <section className="panel" aria-label="Board settings" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
      <header><h2>Board settings</h2><button type="button" className="icon" aria-label="Close board settings" onClick={onClose}><Icon name="close" /></button></header>
      <div className="setting">
        <label className="check"><input type="checkbox" checked={settings.together} onChange={e => { const together = e.target.checked; c.session.act(doc => m.setSettings(doc, { together })); if (together) c.tidy() }} /> Keep bubbles of the same colour together</label>
        <small>Goes by the background, or the outline if the background is white. Bubbles you have not given a colour or category stay where you put them.</small>
      </div>
      <div className="setting">
        <label className="check"><input type="checkbox" checked={settings.fade} onChange={e => { const fade = e.target.checked; c.session.act(doc => m.setSettings(doc, { fade })) }} /> Fade bubbles with no open tasks</label>
        <small>A bubble fades once all its tasks are ticked, and comes back when you select it or a task is open again. Bubbles that never had a task do not fade.</small>
      </div>
      <label className="setting">Days of warning before a date
        <input key={settings.warnDays} type="number" min={0} max={MAX_WARN_DAYS} defaultValue={settings.warnDays} onBlur={e => saveDays(e.target)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
        <small>Dates turn amber this many days ahead, orange on the day and red once they have passed.</small>
      </label>
    </section>
  )
}
