import * as Y from 'yjs'
import { readBoard, SCHEMA_VERSION, metaMap } from '../shared/model'

/** A backup file holds whole boards, including their undoable deletions, as text that can be moved anywhere. */
export interface BackupBoard { id: string; name: string; data: Uint8Array }
const KIND = 'visual-board-backup'

const encode = (bytes: Uint8Array) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s) }
const decode = (text: string) => Uint8Array.from(atob(text), c => c.charCodeAt(0))

export const writeBackup = (boards: BackupBoard[]) => JSON.stringify({ kind: KIND, version: 1, savedAt: new Date().toISOString(), boards: boards.map(b => ({ id: b.id, name: b.name, data: encode(b.data) })) })

/** Reads a backup and checks that every board opens. Nothing is returned unless all of them do. */
export function readBackup(text: string): BackupBoard[] {
  let file: { kind?: unknown; version?: unknown; boards?: unknown } | null = null
  try { file = JSON.parse(text) } catch { /* reported below */ }
  if (!file || file.kind !== KIND || !Array.isArray(file.boards)) throw new Error('That file is not a Visual Board backup.')
  if (file.version !== 1) throw new Error('That backup was made by a newer version. Reload this page and try again.')
  return file.boards.map((raw: { id?: unknown; name?: unknown; data?: unknown } | null) => {
    try {
      if (typeof raw?.id !== 'string' || !/^[0-9a-f-]{36}$/.test(raw.id) || typeof raw.name !== 'string' || typeof raw.data !== 'string') throw new Error()
      const data = decode(raw.data), doc = new Y.Doc()
      Y.applyUpdate(doc, data)
      if (Number(metaMap(doc).get('schema') ?? 1) > SCHEMA_VERSION) throw new Error()
      for (const b of readBoard(doc).bubbles) if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !b.items.length) throw new Error()
      return { id: raw.id, name: raw.name.trim().slice(0, 120) || 'Untitled board', data }
    } catch { throw new Error('That backup is damaged, so nothing was added.') }
  })
}

export function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const link = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
