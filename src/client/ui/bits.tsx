import { useEffect, useRef, type ReactNode } from 'react'
import { Store, useStore } from '../store'

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    const before = document.activeElement as HTMLElement | null
    dialog.showModal()
    // React's autoFocus runs before the dialog opens, so the field to start in is marked instead.
    dialog.querySelector<HTMLElement>('[data-first]')?.focus()
    return () => { dialog.close(); if (before?.isConnected) before.focus({ preventScroll: true }) }
  }, [])
  return (
    <dialog ref={ref} className={wide ? 'wide' : ''} aria-labelledby="dialog-title" onCancel={e => { e.preventDefault(); onClose() }} onKeyDown={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()}>
      <header><h2 id="dialog-title">{title}</h2><button type="button" className="icon" aria-label="Close" onClick={onClose}><Icon name="close" /></button></header>
      {children}
    </dialog>
  )
}

const PATHS = {
  close: 'M5 5l10 10M15 5L5 15', back: 'M12 4l-6 6 6 6', undo: 'M8 5L4 9l4 4M4 9h8a4 4 0 010 8H9', redo: 'M12 5l4 4-4 4M16 9H8a4 4 0 000 8h3', plus: 'M10 4v12M4 10h12', minus: 'M4 10h12',
  fit: 'M4 8V4h4M12 4h4v4M16 12v4h-4M8 16H4v-4', more: 'M5 10h.01M10 10h.01M15 10h.01', bin: 'M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10', style: 'M4 16l3-1 8-8-2-2-8 8zM11 5l2-2 4 4-2 2', grip: 'M5 8h10M5 12h10',
  arrow: 'M4 10h12M11 5l5 5-5 5', unlink: 'M3 10h4M13 10h4M8 7l4 6M12 7l-4 6', both: 'M4 10h12M12 6l4 4-4 4M8 6l-4 4 4 4', line: 'M4 10h12', swap: 'M4 7h11M12 4l3 3-3 3M16 13H5M8 10l-3 3 3 3',
  help: 'M7.5 7.5a2.5 2.5 0 113.5 2.3c-.7.3-1 .8-1 1.7M10 14.5h.01', question: 'M7 7.5a3 3 0 114.2 2.7c-.9.4-1.2 1-1.2 1.8M10 15h.01', decision: 'M10 3l7 7-7 7-7-7zM7.5 10l1.8 1.8 3.2-3.4', link: 'M8 12l4-4M9 6l1-1a3.5 3.5 0 015 5l-1 1M11 14l-1 1a3.5 3.5 0 01-5-5l1-1',
} as const
export type IconName = keyof typeof PATHS
export const Icon = ({ name }: { name: IconName }) => <svg className="glyph" viewBox="0 0 20 20" aria-hidden="true"><path d={PATHS[name]} /></svg>

interface Toast { id: number; text: string; action?: { label: string; run: () => void } }
const toast = new Store<Toast | null>(null)
let count = 0
export function notify(text: string, action?: Toast['action']) { toast.set({ id: ++count, text, action }) }
/** A message with an Undo that only ever undoes the change it is about. */
export function notifyUndo(text: string, undo: () => boolean) {
  notify(text, { label: 'Undo', run: () => { if (!undo()) setTimeout(() => notify('You have made other changes since. Use the Undo button to step back through them.')) } })
}
export function Toaster() {
  const current = useStore(toast)
  useEffect(() => {
    if (!current) return
    const timer = setTimeout(() => toast.set(null), current.action ? 10_000 : 6000)
    return () => clearTimeout(timer)
  }, [current])
  return (
    <div className="toasts" role="status">
      {current && <div className="toast" key={current.id}><span>{current.text}</span>{current.action && <button type="button" onClick={() => { current.action!.run(); toast.set(null) }}>{current.action.label}</button>}<button type="button" className="icon" aria-label="Dismiss" onClick={() => toast.set(null)}><Icon name="close" /></button></div>}
    </div>
  )
}

export const day = (at: number | string) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
