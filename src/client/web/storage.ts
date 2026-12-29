import * as Y from 'yjs'
import { metaMap, purge, RECOVERY_DAYS, SCHEMA_VERSION } from '../../shared/model'
import { cleanShortcuts, type Shortcuts } from '../../shared/shortcuts'
import { ApiError, type BoardInfo, type User } from '../types'

/*
 * Boards kept in this browser, in IndexedDB. Every change is added as its own record and never replaces another,
 * so two tabs can save the same board without losing each other's work.
 */
const DAY = 86_400_000
/** Above this many records, opening a board joins them into one. */
const JOIN_ABOVE = 50
const GONE = 'This board does not exist in this browser, or it has been deleted.'

interface Change { board: string; data: Uint8Array }
let opening: Promise<IDBDatabase> | null = null

function database(): Promise<IDBDatabase> {
  return (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const failed = () => { opening = null; reject(new ApiError('This browser is not letting Visual Board save here. Private windows and strict privacy settings can cause this.', 0)) }
    try {
      const request = indexedDB.open('visual-board', 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore('boards', { keyPath: 'id' })
        request.result.createObjectStore('changes', { autoIncrement: true }).createIndex('board', 'board')
        request.result.createObjectStore('settings')
      }
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => { db.close(); opening = null }
        db.onclose = () => { opening = null }
        resolve(db)
      }
      request.onerror = failed
    } catch { failed() }
  }))
}
const result = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })

/** Runs a change and resolves only once the browser has committed it. */
async function transact<T>(stores: string[], mode: IDBTransactionMode, run: (store: (name: string) => IDBObjectStore) => Promise<T>): Promise<T> {
  const tx = (await database()).transaction(stores, mode, { durability: 'strict' })
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = tx.onerror = () => reject(tx.error?.name === 'QuotaExceededError' ? new ApiError('There is no room left to save in this browser. Free some space and try again.', 0) : new ApiError('This browser could not save the change. Please try again.', 0))
  })
  done.catch(() => {})
  try {
    const value = await run(name => tx.objectStore(name))
    await done
    return value
  } catch (error) {
    try { tx.abort() } catch { /* already finished */ }
    if (error instanceof ApiError) throw error
    await done
    throw error
  }
}

const boardName = (value: string) => {
  const name = value.trim()
  if (!name || name.length > 120) throw new ApiError('Give the board a name of up to 120 characters.', 400)
  return name
}
const live = async (boards: IDBObjectStore, id: string) => {
  const board = await result<BoardInfo | undefined>(boards.get(id))
  if (!board || board.deletedAt) throw new ApiError(GONE, 404)
  return board
}
const change = (id: string, edit: (board: BoardInfo) => BoardInfo) => transact(['boards'], 'readwrite', async store => {
  const next = edit(await live(store('boards'), id))
  store('boards').put(next)
  return next
})
const now = () => new Date().toISOString()

export const storage = {
  async boards(): Promise<BoardInfo[]> {
    return transact(['boards', 'changes'], 'readwrite', async store => {
      const all = await result<BoardInfo[]>(store('boards').getAll())
      const expired = all.filter(b => b.deletedAt && Date.parse(b.deletedAt) < Date.now() - RECOVERY_DAYS * DAY)
      for (const board of expired) {
        store('boards').delete(board.id)
        for (const key of await result(store('changes').index('board').getAllKeys(board.id))) store('changes').delete(key)
      }
      return all.filter(b => !expired.includes(b)).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
    })
  },
  board: (id: string) => transact(['boards'], 'readonly', store => live(store('boards'), id)),
  async createBoard(name: string): Promise<BoardInfo> {
    const at = now()
    const board: BoardInfo = { id: crypto.randomUUID(), name: boardName(name), createdAt: at, updatedAt: at, deletedAt: null }
    await transact(['boards'], 'readwrite', async store => { store('boards').add(board) })
    // Asks the browser not to clear these boards when space runs low. It may refuse.
    void navigator.storage?.persist?.().catch(() => {})
    return board
  },
  async renameBoard(id: string, name: string) { const next = boardName(name); return change(id, b => ({ ...b, name: next, updatedAt: now() })) },
  deleteBoard: (id: string) => change(id, b => ({ ...b, deletedAt: now() })),
  restoreBoard: (id: string) => transact(['boards'], 'readwrite', async store => {
    const board = await result<BoardInfo | undefined>(store('boards').get(id))
    if (!board) throw new ApiError(GONE, 404)
    const next = { ...board, deletedAt: null }
    store('boards').put(next)
    return next
  }),

  /** Fills a document with everything saved for a board. */
  async load(id: string, doc: Y.Doc, origin?: unknown): Promise<void> {
    const saved = await transact(['boards', 'changes'], 'readwrite', async store => {
      await live(store('boards'), id)
      const changes = store('changes')
      const [keys, rows] = await Promise.all([result(changes.index('board').getAllKeys(id)), result<Change[]>(changes.index('board').getAll(id))])
      if (rows.length <= JOIN_ABOVE) return rows.map(r => r.data)
      const joined = new Y.Doc()
      joined.transact(() => rows.forEach(r => Y.applyUpdate(joined, r.data)))
      const data = Y.encodeStateAsUpdate(joined)
      // Old and new change places in one step, so a failure part-way leaves the old records alone.
      changes.add({ board: id, data } satisfies Change)
      keys.forEach(key => changes.delete(key))
      return [data]
    })
    doc.transact(() => saved.forEach(data => Y.applyUpdate(doc, data, origin)), origin)
  },
  save: (id: string, data: Uint8Array) => transact(['boards', 'changes'], 'readwrite', async store => {
    const board = await live(store('boards'), id)
    store('changes').add({ board: id, data } satisfies Change)
    store('boards').put({ ...board, updatedAt: now() })
  }),
  /** Adds a board from a backup. If it is already here, the two are combined and nothing newer is lost. */
  importBoard: (id: string, name: string, data: Uint8Array) => transact(['boards', 'changes'], 'readwrite', async store => {
    const here = await result<BoardInfo | undefined>(store('boards').get(id))
    const at = now()
    store('boards').put(here ? { ...here, updatedAt: at, deletedAt: null } : { id, name: boardName(name), createdAt: at, updatedAt: at, deletedAt: null } satisfies BoardInfo)
    store('changes').add({ board: id, data } satisfies Change)
    return here ? 'combined' as const : 'added' as const
  }),

  async me(): Promise<User> {
    return transact(['settings'], 'readwrite', async store => {
      const saved = await result<User | undefined>(store('settings').get('me'))
      if (saved) return saved
      const user: User = { id: crypto.randomUUID(), name: '', email: '' }
      store('settings').put(user, 'me')
      return user
    })
  },
  async setName(name: string): Promise<User> {
    const user = { ...(await storage.me()), name: name.trim().slice(0, 80) }
    await transact(['settings'], 'readwrite', async store => { store('settings').put(user, 'me') })
    return user
  },
  shortcuts: () => transact(['settings'], 'readonly', async store => cleanShortcuts(await result(store('settings').get('shortcuts')))),
  async saveShortcuts(shortcuts: Shortcuts) {
    const clean = cleanShortcuts(shortcuts)
    await transact(['settings'], 'readwrite', async store => { store('settings').put(clean, 'shortcuts') })
    return clean
  },
}

/** First steps on every opened board: note the format and clear out what was deleted long ago. */
export function prepare(doc: Y.Doc) {
  const meta = metaMap(doc)
  if (!meta.has('schema')) meta.set('schema', SCHEMA_VERSION)
  purge(doc)
}
