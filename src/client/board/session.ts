import { HocuspocusProvider, HocuspocusProviderWebsocket, WebSocketStatus } from '@hocuspocus/provider'
import { ySyncPluginKey } from '@tiptap/y-tiptap'
import * as Y from 'yjs'
import { bubblesMap, categoriesMap, itemsMap, LOCAL, readBoard, type Board, type Person } from '../../shared/model'
import { api, ApiError } from '../api'
import { Store } from '../store'

export type SaveState = 'saved' | 'saving' | 'offline'
export type Phase = 'loading' | 'ready' | 'refused'

/** One open board: its document, its connection, and this person's undo history. */
export class BoardSession {
  readonly doc = new Y.Doc()
  readonly undo: Y.UndoManager
  readonly board: Store<Board>
  readonly phase = new Store<Phase>('loading')
  readonly save = new Store<SaveState>('saving')
  readonly history = new Store({ undo: false, redo: false })
  private readonly socket: HocuspocusProviderWebsocket
  private provider!: HocuspocusProvider
  private waitingFor = Infinity
  private savedTo = 0
  private closed = false

  constructor(readonly id: string, readonly me: Person) {
    const scope = [itemsMap(this.doc), bubblesMap(this.doc), categoriesMap(this.doc)] as Y.AbstractType<unknown>[]
    this.undo = new Y.UndoManager(scope, { trackedOrigins: new Set([LOCAL, ySyncPluginKey]) })
    const history = () => this.history.set({ undo: this.undo.undoStack.length > 0, redo: this.undo.redoStack.length > 0 })
    for (const event of ['stack-item-added', 'stack-item-popped', 'stack-cleared'] as const) this.undo.on(event, history)
    this.board = new Store(readBoard(this.doc))
    // Typing changes only the text inside an item, which its own editor shows. Everything else redraws the board.
    const refresh = () => this.board.set(readBoard(this.doc))
    itemsMap(this.doc).observeDeep(events => { if (events.some(e => e.target instanceof Y.Map)) refresh() })
    bubblesMap(this.doc).observeDeep(refresh)
    categoriesMap(this.doc).observe(refresh)

    this.socket = new HocuspocusProviderWebsocket({ url: `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/live`, delay: 500, minDelay: 500, maxDelay: 8000 })
    this.socket.on('status', () => this.updateSave())
    this.connect()
    this.doc.on('update', (_: Uint8Array, origin: unknown) => { if (origin !== this.provider) { this.waitingFor = Infinity; this.updateSave() } })
  }

  private connect() {
    this.provider = new HocuspocusProvider({
      websocketProvider: this.socket, name: this.id, document: this.doc, awareness: null,
      onSynced: () => { this.phase.set('ready'); this.askSaved() },
      onUnsyncedChanges: ({ number }) => { if (number === 0) this.askSaved(); else this.updateSave() },
      onStateless: ({ payload }) => {
        const message = JSON.parse(payload) as { received?: number; saved: number }
        if (message.received !== undefined) this.waitingFor = message.received
        this.savedTo = message.saved
        this.updateSave()
      },
      onAuthenticationFailed: () => void this.checkAccess(),
      // The server closes one board while the socket stays open when access may have changed.
      onClose: () => { this.waitingFor = Infinity; if (this.socket.status === WebSocketStatus.Connected) void this.checkAccess() },
    })
    this.provider.attach()
  }
  private async checkAccess() {
    if (this.closed) return
    try {
      await api.board(this.id)
      await new Promise(r => setTimeout(r, 1000))
      if (this.closed) return
      this.provider.destroy()
      this.connect()
    } catch (error) {
      if (error instanceof ApiError && error.status && error.status < 500) this.phase.set('refused')
      else setTimeout(() => void this.checkAccess(), 2000)
    }
  }

  private askSaved() { if (!this.closed && this.provider.synced) this.provider.sendStateless('saved?'); this.updateSave() }
  private updateSave() {
    if (this.socket.status !== WebSocketStatus.Connected) this.save.set('offline')
    else this.save.set(this.provider.unsyncedChanges === 0 && this.savedTo >= this.waitingFor ? 'saved' : 'saving')
  }

  /** Runs a change as one undo step of its own. */
  act<T>(fn: (doc: Y.Doc, me: Person) => T): T {
    this.undo.stopCapturing()
    try { return fn(this.doc, this.me) } finally { this.undo.stopCapturing() }
  }
  async whenSaved(ms = 15000) {
    const end = Date.now() + ms
    while (this.save.get() !== 'saved' || this.phase.get() !== 'ready') {
      if (this.phase.get() === 'refused') throw new Error('You can no longer open this board.')
      if (Date.now() > end) throw new Error('This could not be saved. Check your connection and try again.')
      await new Promise(r => setTimeout(r, 50))
    }
  }
  destroy() {
    this.closed = true
    this.provider.destroy()
    this.socket.destroy()
    this.undo.destroy()
    this.doc.destroy()
  }
}
