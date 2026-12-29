import { HocuspocusProvider, HocuspocusProviderWebsocket, WebSocketStatus } from '@hocuspocus/provider'
import { api, ApiError } from '../api'
import type { BoardLink, Linked } from './link'

/** Keeps an open board in step with the server. A change counts as saved only once the server's database holds it. */
export class ServerLink implements BoardLink {
  private readonly socket: HocuspocusProviderWebsocket
  private provider!: HocuspocusProvider
  private waitingFor = Infinity
  private savedTo = 0
  private closed = false

  constructor(private readonly board: Linked) {
    this.socket = new HocuspocusProviderWebsocket({ url: `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/live`, delay: 500, minDelay: 500, maxDelay: 8000 })
    this.socket.on('status', () => this.updateSave())
    this.connect()
    this.board.doc.on('update', (_: Uint8Array, origin: unknown) => { if (origin !== this.provider) { this.waitingFor = Infinity; this.updateSave() } })
  }

  private connect() {
    this.provider = new HocuspocusProvider({
      websocketProvider: this.socket, name: this.board.id, document: this.board.doc, awareness: null,
      onSynced: () => { this.board.phase.set('ready'); this.askSaved() },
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
      await api.board(this.board.id)
      await new Promise(r => setTimeout(r, 1000))
      if (this.closed) return
      this.provider.destroy()
      this.connect()
    } catch (error) {
      if (error instanceof ApiError && error.status && error.status < 500) this.board.phase.set('refused')
      else setTimeout(() => void this.checkAccess(), 2000)
    }
  }

  private askSaved() { if (!this.closed && this.provider.synced) this.provider.sendStateless('saved?'); this.updateSave() }
  private updateSave() {
    if (this.socket.status !== WebSocketStatus.Connected) this.board.save.set('offline')
    else this.board.save.set(this.provider.unsyncedChanges === 0 && this.savedTo >= this.waitingFor ? 'saved' : 'saving')
  }
  destroy() {
    this.closed = true
    this.provider.destroy()
    this.socket.destroy()
  }
}
