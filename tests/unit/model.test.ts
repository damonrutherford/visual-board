import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import * as m from '../../src/shared/model'
import { keyBetween } from '../../src/shared/order'
import { plain, textOf } from '../../src/shared/richtext'
import { cleanShortcuts, DEFAULT_SHORTCUTS } from '../../src/shared/shortcuts'

const me = { id: 'u1', name: 'Sam' }
const setup = (...lines: m.PlannedItem[]) => {
  const doc = new Y.Doc()
  const { bubble, heading } = m.createBubble(doc, me, { x: 10, y: 20, runs: plain('Title') })
  m.addLines(doc, me, bubble, heading, lines)
  return { doc, bubble, heading }
}
const line = (text: string, depth = 0, kind: m.Kind = 'item'): m.PlannedItem => ({ runs: plain(text), depth, kind })
const show = (doc: Y.Doc, bubble: string) => m.itemsIn(doc, bubble).map(i => `${'>'.repeat(i.depth)}${i.kind === 'section' ? '#' : ''}${textOf(i.body)}`)
const id = (doc: Y.Doc, text: string) => m.readBoard(doc).bubbles.flatMap(b => b.items).find(i => textOf(i.body) === text)!.id
const fork = (doc: Y.Doc) => { const d = new Y.Doc(); Y.applyUpdate(d, Y.encodeStateAsUpdate(doc)); return d }
const sync = (a: Y.Doc, b: Y.Doc) => { Y.applyUpdate(a, Y.encodeStateAsUpdate(b)); Y.applyUpdate(b, Y.encodeStateAsUpdate(a)) }
const undoFor = (doc: Y.Doc) => new Y.UndoManager([m.itemsMap(doc), m.bubblesMap(doc)], { trackedOrigins: new Set([m.LOCAL]), captureTimeout: 0 })

describe('order keys', () => {
  it('always finds a key between two others', () => {
    const keys: string[] = []
    let seed = 3
    for (let i = 0; i < 3000; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      const at = seed % (keys.length + 1)
      const key = keyBetween(keys[at - 1] ?? null, keys[at] ?? null)
      expect(!keys[at - 1] || keys[at - 1]! < key).toBe(true)
      expect(!keys[at] || key < keys[at]!).toBe(true)
      keys.splice(at, 0, key)
    }
  })
})

describe('outline', () => {
  it('nests sections, items and sub-items and no deeper', () => {
    const { doc, bubble } = setup(line('S', 0, 'section'), line('a', 1), line('b', 2), line('c', 2), line('d', 1), line('e', 0))
    expect(show(doc, bubble)).toEqual(['Title', '#S', '>a', '>>b', '>>c', '>d', 'e'])
    expect(m.indent(doc, id(doc, 'b'))).toBe(false)
    expect(m.indent(doc, id(doc, 'd'))).toBe(true)
    expect(show(doc, bubble)).toEqual(['Title', '#S', '>a', '>>b', '>>c', '>>d', 'e'])
    expect(m.indent(doc, id(doc, 'e'))).toBe(true)
    expect(show(doc, bubble).at(-1)).toBe('>e')
  })
  it('keeps sub-items beside an item when nesting it leaves no room below', () => {
    const { doc, bubble } = setup(line('a'), line('b'), line('c', 1))
    m.indent(doc, id(doc, 'b'))
    expect(show(doc, bubble)).toEqual(['Title', 'a', '>b', '>c'])
  })
  it('moves out a level and past neighbours', () => {
    const { doc, bubble } = setup(line('a'), line('b', 1), line('c'))
    m.outdent(doc, id(doc, 'b'))
    expect(show(doc, bubble)).toEqual(['Title', 'a', 'b', 'c'])
    m.moveBy(doc, id(doc, 'c'), -1)
    expect(show(doc, bubble)).toEqual(['Title', 'a', 'c', 'b'])
    expect(m.moveBy(doc, id(doc, 'a'), -1)).toBe(false)
  })
  it('repairs a loop made by two people nesting at once', () => {
    const { doc, bubble } = setup(line('S', 0, 'section'), line('a'), line('b'))
    const other = fork(doc)
    const [a, b] = [id(doc, 'a'), id(doc, 'b')]
    m.itemsMap(doc).get(a)!.set('place', { bubble, parent: b, order: 'i' })
    m.itemsMap(other).get(b)!.set('place', { bubble, parent: a, order: 'i' })
    sync(doc, other)
    expect(show(doc, bubble).map(s => s.replace(/>/g, '')).sort()).toEqual(['#S', 'Title', 'a', 'b'])
    expect(show(doc, bubble)).toEqual(show(other, bubble))
  })
  it('numbers only consecutive numbered items', () => {
    const { doc, bubble } = setup({ ...line('a'), list: 'number' }, { ...line('b'), list: 'number' }, line('c'), { ...line('d'), list: 'number' })
    expect(m.itemsIn(doc, bubble).map(i => i.number)).toEqual([0, 1, 2, 0, 1])
  })
})

describe('editing', () => {
  it('joins a line onto the one above and keeps its sub-items', () => {
    const { doc, bubble } = setup(line('a'), line('b'), line('c', 1))
    expect(m.joinUp(doc, id(doc, 'b'))).toMatchObject({ offset: 1 })
    expect(show(doc, bubble)).toEqual(['Title', 'ab', 'c'])
  })
  it('keeps the id, author and completion when a line becomes its own bubble', () => {
    const { doc } = setup(line('a'), line('b', 1))
    const a = id(doc, 'a')
    m.setType(doc, a, 'task'); m.setDone(doc, me, a, true)
    const bubble = m.moveToNewBubble(doc, { id: 'u2', name: 'Alex' }, a, 5, 5)!
    expect(show(doc, bubble)).toEqual(['a', 'b'])
    expect(m.itemsIn(doc, bubble)[0]).toMatchObject({ id: a, kind: 'heading', type: 'task', done: { by: me }, created: { by: me } })
  })
  it('keeps answers and agreed wording when the type changes and changes back', () => {
    const { doc, bubble, heading } = setup()
    m.setType(doc, heading, 'question'); m.setAnswer(doc, me, heading, ' Leeds ')
    m.setType(doc, heading, 'note'); m.setType(doc, heading, 'decision'); m.agree(doc, me, heading); m.agree(doc, me, heading)
    const item = m.itemsIn(doc, bubble)[0]!
    expect(item.answer!.text).toBe('Leeds')
    expect(item.agreed.map(a => a.text)).toEqual(['Title'])
  })
  it('undoes a whole paste in one step, and only this person’s changes', () => {
    const { doc, bubble } = setup()
    const undo = undoFor(doc)
    m.addPlanned(doc, me, [1, 2, 3].map(n => ({ heading: { runs: plain('p' + n) }, items: [line('x'), line('y', 1)] })), i => ({ x: i, y: 0 }))
    const other = fork(doc)
    m.moveBubbles(other, [{ id: bubble, x: 99, y: 99 }])
    sync(doc, other)
    undo.undo()
    const board = m.readBoard(doc)
    expect(board.bubbles).toHaveLength(1)
    expect(board.bubbles[0]).toMatchObject({ x: 99, y: 99 })
    undo.redo()
    expect(m.readBoard(doc).bubbles).toHaveLength(4)
    expect(m.readBoard(doc).bubbles.map(b => show(doc, b.id))).toEqual(expect.arrayContaining([['p1', 'x', '>y'], ['p2', 'x', '>y'], ['p3', 'x', '>y']]))
  })
})

describe('deleting', () => {
  it('recovers a deleted bubble whole, and purges it after 30 days', () => {
    const { doc, bubble } = setup(line('a'))
    m.deleteBubbles(doc, [bubble])
    expect(m.readBoard(doc)).toMatchObject({ bubbles: [], deleted: [{ id: bubble, title: 'Title' }] })
    m.restoreBubble(doc, bubble)
    expect(show(doc, bubble)).toEqual(['Title', 'a'])
    m.deleteBubbles(doc, [bubble])
    expect(m.purge(doc, Date.now() + 29 * 86_400_000)).toBe(0)
    expect(m.purge(doc, Date.now() + 31 * 86_400_000)).toBe(3)
    expect(m.itemsMap(doc).size).toBe(0)
  })
  it('discards only bubbles nobody typed in', () => {
    const doc = new Y.Doc()
    const { bubble } = m.createBubble(doc, me, { x: 0, y: 0 })
    expect(m.discardEmpty(doc, bubble)).toBe(true)
    expect(m.readBoard(doc).deleted).toEqual([])
    const kept = m.createBubble(doc, me, { x: 0, y: 0, runs: plain('x') }).bubble
    expect(m.discardEmpty(doc, kept)).toBe(false)
  })
})

describe('styles', () => {
  it('ignores values it does not know and resets to the default', () => {
    const { doc, bubble } = setup()
    m.setStyle(doc, [bubble], { shape: 'cloud', sticker: '🚀' })
    m.bubblesMap(doc).get(bubble)!.set('font', 'comic'); m.bubblesMap(doc).get(bubble)!.set('category', '__proto__')
    expect(m.readBoard(doc).bubbles[0]).toMatchObject({ category: null, style: { shape: 'cloud', sticker: '🚀', font: 'plain' } })
    m.resetStyle(doc, [bubble])
    expect(m.readBoard(doc).bubbles[0]!.style.shape).toBe('rounded')
  })
})

describe('finished bubbles', () => {
  const finished = (...lines: Parameters<typeof setup>) => m.isFinished(m.readBoard(setup(...lines).doc).bubbles[0]!)
  const task = (done: boolean) => ({ ...line('t', 1), type: 'task' as const, done })
  it('have tasks, all of them ticked', () => {
    expect(finished(task(true), line('note'), task(true))).toBe(true)
    expect(finished(task(true), task(false))).toBe(false)
    expect(finished(line('only a note'))).toBe(false)
    expect(finished()).toBe(false)
  })
})

describe('copying lines', () => {
  const two = () => {
    const a = setup(line('Task list', 0, 'section'), { ...line('Call Priya', 1), type: 'task', done: true }, line('about hours', 2))
    const { bubble: b, heading } = m.createBubble(a.doc, me, { x: 0, y: 0, runs: plain('Other') })
    m.addLines(a.doc, me, b, heading, [line('first'), line('Later', 0, 'section'), line('old', 1)])
    return { ...a, b }
  }
  it('copies a task and what is under it to several places, unticked, in one undo', () => {
    const { doc, bubble, b } = two()
    const undo = undoFor(doc)
    const made = m.copyLine(doc, me, id(doc, 'Call Priya'), [{ bubble: b, section: null }, { bubble: b, section: id(doc, 'Later') }])
    expect(made).toHaveLength(2)
    expect(show(doc, b)).toEqual(['Other', 'first', '#Later', '>old', '>Call Priya', '>>about hours', 'Call Priya', '>about hours'])
    expect(show(doc, bubble)).toEqual(['Title', '#Task list', '>Call Priya', '>>about hours'])
    const copies = m.itemsIn(doc, b).filter(i => made.includes(i.id))
    expect(copies.map(i => [i.type, i.done])).toEqual([['task', null], ['task', null]])
    undo.undo()
    expect(show(doc, b)).toEqual(['Other', 'first', '#Later', '>old'])
  })
  it('duplicates lines in place, with what is under them, in one undo', () => {
    const { doc, bubble, b } = two()
    const undo = undoFor(doc)
    const [made] = m.duplicateLines(doc, me, [id(doc, 'Call Priya')])
    expect(show(doc, bubble)).toEqual(['Title', '#Task list', '>Call Priya', '>>about hours', '>Call Priya', '>>about hours'])
    expect(m.itemsIn(doc, bubble).find(i => i.id === made)).toMatchObject({ type: 'task', done: null })
    undo.undo(); expect(show(doc, bubble)).toHaveLength(4)
    // Chosen together, a line and its section are copied once, before whatever comes next.
    m.duplicateLines(doc, me, [id(doc, 'first')]); expect(show(doc, b)).toEqual(['Other', 'first', 'first', '#Later', '>old'])
    m.duplicateLines(doc, me, [id(doc, 'Later'), id(doc, 'old')]); expect(show(doc, b)).toEqual(['Other', 'first', 'first', '#Later', '>old', '#Later', '>old'])
    expect(m.duplicateLines(doc, me, [m.itemsIn(doc, b)[0]!.id])).toEqual([])
  })
  it('copies sections and whole bubbles without nesting sections', () => {
    const { doc, bubble, b } = two()
    m.copyLine(doc, me, id(doc, 'Later'), [{ bubble, section: id(doc, 'Task list') }])
    expect(show(doc, bubble)).toEqual(['Title', '#Task list', '>Call Priya', '>>about hours', '#Later', '>old'])
    m.copyLine(doc, me, m.itemsIn(doc, b)[0]!.id, [{ bubble, section: null }])
    expect(show(doc, bubble).slice(6)).toEqual(['#Other', '>first', '#Later', '>old'])
  })
})

describe('arrows', () => {
  it('link once, reverse, hide with a deleted bubble and come back with it', () => {
    const { doc, bubble } = setup()
    const { bubble: b } = m.createBubble(doc, me, { x: 0, y: 0, runs: plain('B') })
    const link = m.addLink(doc, bubble, b)!
    expect(m.addLink(doc, bubble, b)).toBe(link)
    expect(m.addLink(doc, bubble, bubble)).toBe(null)
    m.reverseLink(doc, link); m.setLinkKind(doc, link, 'both')
    expect(m.readBoard(doc).links).toEqual([{ id: link, from: b, to: bubble, kind: 'both' }])
    m.deleteBubbles(doc, [b]); expect(m.readBoard(doc).links).toEqual([])
    m.restoreBubble(doc, b); expect(m.readBoard(doc).links).toHaveLength(1)
    m.deleteBubbles(doc, [b]); m.purge(doc, Date.now() + 40 * 86_400_000); expect(m.linksMap(doc).size).toBe(0)
  })
})

describe('dates in lines', () => {
  it('are written the same way when pasted, and can be changed, removed and added', () => {
    const { doc } = setup(line('Pay by 5/1/2027 or 7 Jan 2027 please'))
    const it = () => m.readBoard(doc).bubbles[0]!.items[1]!
    expect(textOf(it().body)).toBe('Pay by Tue 5 Jan 2027 or Thu 7 Jan 2027 please')
    m.setDate(doc, it().id, 1, '2027-02-01'); expect(textOf(it().body)).toBe('Pay by Tue 5 Jan 2027 or Mon 1 Feb 2027 please')
    m.setDate(doc, it().id, 0, null); expect(textOf(it().body)).toBe('Pay by or Mon 1 Feb 2027 please')
    m.setDate(doc, it().id, Infinity, '2027-03-01'); expect(textOf(it().body)).toBe('Pay by or Mon 1 Feb 2027 please Mon 1 Mar 2027')
  })
})

describe('colours and settings', () => {
  it('fall back safely when unknown', () => {
    const { doc, bubble } = setup()
    m.setColours(doc, [bubble], { colour: 'pastel-3', fill: 'white' }); expect(m.readBoard(doc).bubbles[0]!).toMatchObject({ colour: 'pastel-3', fill: 'white' })
    m.recolour(doc, 'ocean'); expect(m.readBoard(doc).bubbles[0]!.colour).toBe('ocean-3')
    m.setColours(doc, [bubble], { colour: 'pastel-99', fill: 'pastel-99' }); expect(m.readBoard(doc).bubbles[0]!).toMatchObject({ colour: null, fill: null })
    m.settingsMap(doc).set('warnDays', -4); m.settingsMap(doc).set('palette', 'neon')
    expect(m.readBoard(doc).settings).toEqual(m.DEFAULT_SETTINGS)
  })
  it('keep a person’s shortcuts when a new action would take one of their keys', () => {
    const old: Record<string, string> = { ...DEFAULT_SHORTCUTS, newBubble: 'l' }; delete old.link
    expect(cleanShortcuts(old)).toMatchObject({ newBubble: 'l', link: 'alt+l' })
  })
})
