import * as Y from 'yjs'
import type { BoardLink, Linked } from '../board/link'
import { ApiError } from '../types'
import { prepare, storage } from './storage'

const RETRY_MS = 2000

/** Keeps an open board saved in this browser, and in step with the same board in other tabs. */
export class BrowserLink implements BoardLink {
  private readonly tabs: BroadcastChannel
  private waiting: Uint8Array[] = []
  private writing = false
  private closed = false
  private retry: ReturnType<typeof setTimeout> | undefined

  constructor(private readonly board: Linked) {
    this.tabs = new BroadcastChannel('visual-board:' + board.id)
    // Another tab has already saved what it sends, so it is shown here and not saved again.
    this.tabs.onmessage = ({ data }: MessageEvent<Uint8Array>) => Y.applyUpdate(board.doc, data, this)
    board.doc.on('update', this.changed)
    void this.open()
  }

  private async open() {
    try {
      await storage.load(this.board.id, this.board.doc, this)
      if (this.closed) return
      prepare(this.board.doc)
      if (!this.waiting.length) this.board.save.set('saved')
      this.board.phase.set('ready')
    } catch (error) {
      if (this.closed) return
      if (error instanceof ApiError && error.status === 404) { this.board.phase.set('refused'); return }
      this.board.save.set('failed')
      this.retry = setTimeout(() => void this.open(), RETRY_MS)
    }
  }
  private changed = (data: Uint8Array, origin: unknown) => {
    if (origin === this) return
    this.waiting.push(data)
    if (this.board.save.get() !== 'failed') this.board.save.set('saving')
    void this.write()
  }
  /** Saves at once. Changes made while a save is running go together in the next one. */
  private async write() {
    if (this.writing) return
    this.writing = true
    clearTimeout(this.retry)
    try {
      while (this.waiting.length) {
        const count = this.waiting.length
        const data = count === 1 ? this.waiting[0]! : Y.mergeUpdates(this.waiting)
        await storage.save(this.board.id, data)
        this.waiting.splice(0, count)
        if (!this.closed) this.tabs.postMessage(data)
      }
      this.board.save.set('saved')
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) this.board.phase.set('refused')
      else {
        this.board.save.set('failed')
        if (!this.closed) this.retry = setTimeout(() => void this.write(), RETRY_MS)
      }
    } finally { this.writing = false }
  }
  destroy() {
    this.closed = true
    clearTimeout(this.retry)
    this.board.doc.off('update', this.changed)
    this.tabs.close()
  }
}
