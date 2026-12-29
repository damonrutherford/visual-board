import { expect, it } from 'vitest'
import * as Y from 'yjs'
import { readBackup, writeBackup } from '../../src/client/backup'
import * as m from '../../src/shared/model'
import { plain, textOf } from '../../src/shared/richtext'

const me = { id: 'u1', name: 'Sam' }
const board = (text: string) => { const doc = new Y.Doc(); m.createBubble(doc, me, { x: 1, y: 2, runs: plain(text) }); return { id: crypto.randomUUID(), name: 'Plans', data: Y.encodeStateAsUpdate(doc) } }

it('brings back every board from a backup', () => {
  const boards = [board('Café 🚀'), board('x'.repeat(100_000))]
  const back = readBackup(writeBackup(boards))
  expect(back.map(b => [b.id, b.name])).toEqual(boards.map(b => [b.id, b.name]))
  const doc = new Y.Doc(); Y.applyUpdate(doc, back[0]!.data)
  expect(textOf(m.readBoard(doc).bubbles[0]!.items[0]!.body)).toBe('Café 🚀')
})
it('refuses files that are not backups, are damaged or come from a newer version', () => {
  const good = JSON.parse(writeBackup([board('a')]))
  for (const bad of ['', '[]', 'null', '{"boards":[]}']) expect(() => readBackup(bad)).toThrow('not a Visual Board backup')
  expect(() => readBackup(JSON.stringify({ ...good, version: 2 }))).toThrow('newer version')
  for (const change of [{ id: '../x' }, { data: '!!' }, { data: 'AAEC' }, { name: 5 }]) expect(() => readBackup(JSON.stringify({ ...good, boards: [good.boards[0], { ...good.boards[0], ...change }] }))).toThrow('damaged')
  const broken = new Y.Doc(); m.bubblesMap(broken).set('b', new Y.Map<unknown>([['x', 'left']]) as never)
  expect(() => readBackup(writeBackup([{ id: crypto.randomUUID(), name: 'n', data: Y.encodeStateAsUpdate(broken) }]))).toThrow('damaged')
})
