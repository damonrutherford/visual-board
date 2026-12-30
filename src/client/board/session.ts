import { ySyncPluginKey } from '@tiptap/y-tiptap'
import * as Y from 'yjs'
import { bubblesMap, categoriesMap, itemsMap, linksMap, LOCAL, readBoard, settingsMap, type Board, type Person } from '../../shared/model'
import { WEB } from '../mode'
import { Store } from '../store'
import { BrowserLink } from '../web/link'
import type { BoardLink, Phase, SaveState } from './link'
import { ServerLink } from './serverLink'

/** One open board: its document, the link that saves it, and this person's undo history. */
export class BoardSession {
  readonly doc = new Y.Doc()
  readonly undo: Y.UndoManager
  readonly board: Store<Board>
  readonly phase = new Store<Phase>('loading')
  readonly save = new Store<SaveState>('saving')
  readonly history = new Store({ undo: false, redo: false })
  private readonly link: BoardLink

  constructor(readonly id: string, readonly me: Person) {
    const scope = [itemsMap(this.doc), bubblesMap(this.doc), categoriesMap(this.doc), linksMap(this.doc), settingsMap(this.doc)] as Y.AbstractType<unknown>[]
    this.undo = new Y.UndoManager(scope, { trackedOrigins: new Set([LOCAL, ySyncPluginKey]) })
    const history = () => this.history.set({ undo: this.undo.undoStack.length > 0, redo: this.undo.redoStack.length > 0 })
    for (const event of ['stack-item-added', 'stack-item-popped', 'stack-cleared'] as const) this.undo.on(event, history)
    this.board = new Store(readBoard(this.doc))
    // Typing changes only the text inside an item, which its own editor shows. Everything else redraws the board.
    const refresh = () => this.board.set(readBoard(this.doc))
    itemsMap(this.doc).observeDeep(events => { if (events.some(e => e.target instanceof Y.Map)) refresh() })
    bubblesMap(this.doc).observeDeep(refresh)
    categoriesMap(this.doc).observe(refresh)
    linksMap(this.doc).observeDeep(refresh)
    settingsMap(this.doc).observe(refresh)

    this.link = WEB ? new BrowserLink(this) : new ServerLink(this)
  }

  /** Runs a change as one undo step of its own. */
  act<T>(fn: (doc: Y.Doc, me: Person) => T): T {
    this.undo.stopCapturing()
    try { return fn(this.doc, this.me) } finally { this.undo.stopCapturing() }
  }
  /** Runs a change that follows from the last one, such as neighbours making room, so that one undo covers both. */
  follow(fn: (doc: Y.Doc) => void) {
    const { undo } = this
    const open = undo.lastChange
    if (undo.undoStack.length) undo.lastChange = Date.now()
    fn(this.doc)
    if (!open) undo.stopCapturing()
  }
  /** An Undo for a message about the last change. It does nothing once something newer has happened. */
  undoLater(): () => boolean {
    const step = this.undo.undoStack.at(-1)
    return () => { const last = !!step && this.undo.undoStack.at(-1) === step; if (last) this.undo.undo(); return last }
  }
  async whenSaved(ms = 15000) {
    const end = Date.now() + ms
    while (this.save.get() !== 'saved' || this.phase.get() !== 'ready') {
      if (this.phase.get() === 'refused') throw new Error('You can no longer open this board.')
      if (Date.now() > end) throw new Error('This could not be saved. Please try again.')
      await new Promise(r => setTimeout(r, 50))
    }
  }
  destroy() {
    this.link.destroy()
    this.undo.destroy()
    this.doc.destroy()
  }
}
