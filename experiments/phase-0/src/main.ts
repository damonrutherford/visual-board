// Throwaway Phase 0 page. ?board=name&style=default|whiteboard|sketchbook&zoom=1
import * as Y from 'yjs'
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider'
import { Editor, Extension } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import Collaboration from '@tiptap/extension-collaboration'
import { addBubble, addItem, bubblesOf, itemsOf, listItems, moveItem, snapshot, textOf } from '../model.mjs'
import { ringPath, STYLES, type Style } from './ring'

const q = new URLSearchParams(location.search)
const board = q.get('board') ?? 'demo', style = (q.get('style') ?? 'default') as Style
document.body.dataset.style = style
const world = document.getElementById('world')!
let zoom = Number(q.get('zoom') ?? 1)
const setZoom = (z: number) => { zoom = z; world.style.transform = `translate(120px,90px) scale(${z})` }
setZoom(zoom)

const doc = new Y.Doc()
const socket = new HocuspocusProviderWebsocket({ url: `ws://${location.hostname}:${q.get('ws') ?? 4301}`, delay: 200, minDelay: 200, maxDelay: 1000 })
let synced = false
const provider = new HocuspocusProvider({ websocketProvider: socket, name: board, document: doc, onSynced: () => { synced = true; render() } })
provider.attach()

const SVG = 'http://www.w3.org/2000/svg'
type View = { el: HTMLElement; paths: SVGPathElement[]; w: number; h: number }
const rings = world.appendChild(document.createElement('div'))
// ?live=A keeps real editors only in bubble A and shows plain text elsewhere.
const live = q.get('live'), still = new Map<string, HTMLElement>()
const views = new Map<string, View>()
const editors = new Map<string, { editor: Editor; el: HTMLElement }>()

const neighbour = (id: string, step: number) => {
  const m = itemsOf(doc).get(id) as any; if (!m) return
  const list = listItems(doc, m.get('place').bubble)
  return list[list.findIndex((i: any) => i.id === id) + step]?.id as string | undefined
}
const keys = (id: string) => Extension.create({
  name: 'itemKeys', priority: 1000,
  addKeyboardShortcuts() {
    const go = (step: number) => {
      const { selection } = this.editor.state
      const edge = this.editor.view.endOfTextblock(step < 0 ? 'up' : 'down')
      const next = selection.empty && edge && neighbour(id, step)
      if (!next) return false
      editors.get(next)!.editor.commands.focus(step < 0 ? 'end' : 'start')
      return true
    }
    return {
      Enter: () => {
        const { state } = this.editor, { from, to } = state.selection
        const tail = state.doc.textBetween(to, state.doc.content.size, '\n')
        const place = (itemsOf(doc).get(id) as any).get('place')
        this.editor.commands.deleteRange({ from, to: state.doc.content.size - 1 })
        const next = addItem(doc, place.bubble, tail, id)
        render(); editors.get(next)!.editor.commands.focus('start')
        return true
      },
      ArrowUp: () => go(-1), ArrowDown: () => go(1),
      Escape: () => { this.editor.commands.blur(); return true },
    }
  },
})

function mountItem(id: string, map: any) {
  const el = document.createElement('div'); el.className = 'item'; el.dataset.id = id
  const editor = new Editor({
    element: el,
    extensions: [
      StarterKit.configure({ undoRedo: false, heading: false, bulletList: false, orderedList: false, listItem: false, listKeymap: false, blockquote: false, codeBlock: false, horizontalRule: false, trailingNode: false }),
      Collaboration.configure({ fragment: map.get('body') }), keys(id),
    ],
  })
  editors.set(id, { editor, el })
  return el
}

const bubbleOf = (id: string) => (itemsOf(doc).get(id) as any).get('place').bubble as string
const dirty = new Set<string>()
const measure = new ResizeObserver(es => {
  for (const e of es) dirty.add(bubbleOf((e.target as HTMLElement).dataset.id!))
  dirty.forEach(layout); dirty.clear()
})

// Item elements stay where they are in the page for life and are only positioned.
// Two earlier attempts re-parented them on a move and lost letters or the caret
// (results/collab-first-attempt.json and collab-second-attempt.json).
function layout(id: string) {
  const v = views.get(id), b = bubblesOf(doc).get(id) as any
  if (!v) return
  const els = listItems(doc, id).map((i: any) => editors.get(i.id)?.el ?? still.get(i.id)!)
  const sizes = els.map((el: HTMLElement) => [el.offsetWidth, el.offsetHeight])
  let h = 0; const w = Math.max(110, ...sizes.map((x: number[]) => x[0]))
  els.forEach((el: HTMLElement, i: number) => {
    el.style.transform = `translate(${b.get('x')}px,${b.get('y') + h}px)`; h += sizes[i][1]
  })
  v.el.style.transform = `translate(${b.get('x')}px,${b.get('y')}px)`
  if (w === v.w && h === v.h) return
  v.w = w; v.h = h
  v.paths.forEach((p, i) => p.setAttribute('d', ringPath(id, w, h, style, i)))
}

function render(changed?: Set<string>) {
  if (!synced) return
  bubblesOf(doc).forEach((_: any, id: string) => {
    if (!views.has(id)) {
      const el = document.createElement('div'); el.className = 'bubble'
      const svg = document.createElementNS(SVG, 'svg')
      const paths = Array.from({ length: STYLES[style].strokes }, () => svg.appendChild(document.createElementNS(SVG, 'path')))
      el.append(svg); rings.append(el); views.set(id, { el, paths, w: 0, h: 0 })
    }
    listItems(doc, id).forEach((i: any, n: number) => {
      if (live && id !== live) {
        let el = still.get(i.id)
        if (!el) {
          el = document.createElement('div'); el.className = 'item'; el.dataset.id = i.id
          const p = document.createElement('p'); p.textContent = textOf(i.map); el.append(p); world.append(el); still.set(i.id, el); measure.observe(el)
        }
        el.classList.toggle('head', n === 0); el.dataset.bubble = id
        return
      }
      if (!editors.has(i.id)) { world.append(mountItem(i.id, i.map)); measure.observe(editors.get(i.id)!.el) }
      const el = editors.get(i.id)!.el; el.classList.toggle('head', n === 0); el.dataset.bubble = id
    })
  })
  if (changed) changed.forEach(layout); else views.forEach((_, id) => layout(id))
}
bubblesOf(doc).observeDeep(() => render())
itemsOf(doc).observe((e: any) => render(e.transaction.local ? new Set([...e.keysChanged].map((k: any) => bubbleOf(k))) : undefined))
itemsOf(doc).observeDeep((events: any[]) => { if (events.some(e => e.keysChanged?.has('place'))) render() })

// Hooks for the browser tests.
Object.assign(window, { vb: {
  provider, socket, ring: (id: string) => views.get(id)!.paths[0],
  doc, editors, setZoom, ready: () => synced && document.fonts.status === 'loaded',
  addBubble: (x: number, y: number, id?: string) => addBubble(doc, x, y, id),
  addItem: (b: string, t: string, id?: string) => addItem(doc, b, t, null, id),
  move: (id: string, b: string, i?: number) => moveItem(doc, id, b, i),
  snapshot: () => snapshot(doc), text: (id: string) => textOf(itemsOf(doc).get(id)),
  offline: () => socket.disconnect(), online: () => socket.connect(),
  pending: () => provider.unsyncedChanges,
  sel: (id: string) => { const s = editors.get(id)!.editor.state.selection; return [s.from - 1, s.to - 1] },
  focused: (id: string) => editors.get(id)!.editor.view.hasFocus(),
} })
