import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { SHAPES } from '../../src/shared/styles'
import { addDays, formatDay, today } from '../../src/shared/dates'
import { Key, sleep, type BubbleSeen, type Page } from './harness'

export interface Ctx { p: Page; base: string; mail: () => Promise<string[]>; note: (text: string) => void }
export type Case = [string, (x: Ctx) => Promise<void>]
export const same = (what: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}\n     got ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`) }
export const ok = (what: string, value: unknown) => { if (!value) throw new Error(what) }
const six = ['Website', 'Booking forms', 'Clinic photos', 'Opening hours', 'Newsletter', 'Launch party']
const active = (p: Page) => p.js<string>(`const e = document.activeElement; return (e.closest('label')?.textContent ?? '') + '|' + (e.getAttribute('aria-label') ?? e.textContent ?? '')`)
const tabTo = async (p: Page, label: string) => { for (let i = 0; i < 40; i++) { if ((await active(p)).includes(label)) return; await p.type(Key.TAB) } throw new Error(`Tab never reached "${label}"`) }
const eventually = (p: Page, what: string, want: unknown) => p.until(what, async () => JSON.stringify(await p.lines()) === JSON.stringify(want)).catch(async e => { throw new Error(`${e.message}\n     got ${JSON.stringify(await p.lines())}\n    want ${JSON.stringify(want)}`) })
/** Every line must sit inside the outline that is drawn, tested against the shape itself. */
const outside = (p: Page) => p.js<string[]>(`
  const bad = []
  for (const b of document.querySelectorAll('.bubble')) {
    const path = b.querySelector('svg path[data-ring]:not(.halo)'), m = path.getScreenCTM().inverse()
    for (const id of b.getAttribute('aria-owns').split(' ')) {
      const r = document.querySelector('#' + CSS.escape(id) + ' .content').getBoundingClientRect()
      for (const [x, y] of [[r.left, r.top], [r.right, r.top], [r.left, r.bottom], [r.right, r.bottom], [r.left, (r.top + r.bottom) / 2], [r.right, (r.top + r.bottom) / 2]])
        if (!path.isPointInFill(new DOMPoint(x, y).matrixTransform(m))) bad.push(id + ' ' + Math.round(x) + ',' + Math.round(y))
    }
  }
  return bad`)

/** What a person can do on a board, whichever version they use. */
export const cases: Case[] = [
  ['acceptance: six lines become six bubbles, rearranged and reloaded, by keyboard alone', async ({ p }) => {
    await p.type('c')
    await p.until('quick capture', () => p.js(`return document.activeElement.tagName === 'TEXTAREA'`))
    for (const [i, line] of six.entries()) await p.type(line, ...(i < 5 ? [Key.ENTER] : []))
    await tabTo(p, 'Make a bubble for each line'); await p.type(' ')
    await tabTo(p, 'Add'); while (!(await active(p)).endsWith('|Add')) await p.type(Key.TAB)
    await p.type(Key.ENTER)
    await p.until('six bubbles', async () => (await p.board()).length === 6)
    await sleep(200)
    same('Each line should be its own bubble', (await p.lines()).map(l => l.join()).sort(), [...six].sort())
    await p.type(Key.ESCAPE); await p.type(Key.ARROW_DOWN)
    const chosen = () => p.js<string>(`return document.querySelector('.bubble.on').dataset.bubbleId`)
    const id = await chosen()
    const spots = () => p.js<Record<string, string>>(`return Object.fromEntries([...document.querySelectorAll('.bubble')].map(b => [b.dataset.bubbleId, b.style.transform]))`)
    const before = await spots()
    for (let i = 0; i < 5; i++) await p.chord(Key.SHIFT, Key.ARROW_LEFT)
    for (let i = 0; i < 3; i++) await p.chord(Key.SHIFT, Key.ARROW_DOWN)
    await sleep(100)
    const after = await spots()
    ok('The chosen bubble should have moved', before[id] !== after[id])
    same('No other bubble should move', Object.keys(before).filter(k => before[k] !== after[k]), [id])
    await p.reload()
    same('Positions should survive a reload', await spots(), after)
    same('Text should survive a reload', (await p.lines()).map(l => l.join()).sort(), [...six].sort())
  }],
  ['typing: Enter, Tab, Shift+Tab, Backspace, prefixes and Shift+Enter', async ({ p }) => {
    await p.type('n'); await p.type('Website', Key.ENTER, 'Homepage', Key.ENTER, Key.TAB, 'Fonts', Key.ENTER)
    await p.chord(Key.SHIFT, Key.TAB); await p.type('Images', Key.ENTER, '- bullet', Key.ENTER, 'second')
    await eventually(p, 'nested lines', [['Website', 'Homepage', '>Fonts', 'Images', '•bullet', '•second']])
    for (let i = 0; i < 6; i++) await p.type(Key.BACK_SPACE)
    await p.type(Key.BACK_SPACE, Key.BACK_SPACE, 's', Key.ENTER)
    await p.type(Key.BACK_SPACE, '# Next', Key.ENTER, '[] Call Priya')
    await p.chord(Key.SHIFT, Key.ENTER); await p.type('about hours')
    await eventually(p, 'prefixes', [['Website', 'Homepage', '>Fonts', 'Images', '•bullets', '#Next', '>[ ]Call Priya\nabout hours']])
    await p.type(Key.ESCAPE); await p.reload()
    same('Structure should survive a reload', await p.lines(), [['Website', 'Homepage', '>Fonts', 'Images', '•bullets', '#Next', '>[ ]Call Priya\nabout hours']])
  }],
  ['typing: Enter splits a line at the caret and Backspace joins it again', async ({ p }) => {
    await p.type('n'); await p.type('Top', Key.ENTER, 'onetwo', Key.ARROW_LEFT, Key.ARROW_LEFT, Key.ARROW_LEFT, Key.ENTER)
    await eventually(p, 'split', [['Top', 'one', 'two']])
    await p.type(Key.BACK_SPACE); await eventually(p, 'join', [['Top', 'onetwo']])
    await p.type('X'); await eventually(p, 'the caret at the join', [['Top', 'oneXtwo']])
  }],
  ['four item types: task, question, decision and note', async ({ p }) => {
    const choose = async (name: string) => { await p.chord(Key.CONTROL, '.'); await p.until('line options', () => p.has('Task')); await p.press(name); await sleep(80) }
    await p.type('n'); await p.type('Launch', Key.ENTER, 'Book venue'); await choose('Task')
    await p.chord(Key.CONTROL, Key.ENTER); await eventually(p, 'a completed task', [['Launch', '[x]Book venue']])
    await p.type(Key.ENTER, 'Which date?'); await choose('Question')
    await p.press('Add answer'); await p.type('12 May', Key.ENTER)
    const q = await p.line('Which date?'); await p.click(q.x + q.w - 3, q.y + q.h / 2)
    await p.type(Key.END, Key.ENTER, 'Use the blue logo'); await choose('Decision'); await p.press('Mark as agreed'); await sleep(100)
    const d = await p.line('Use the blue logo'); await p.click(d.x + d.w - 3, d.y + d.h / 2); await p.type(Key.END, ' everywhere', Key.ESCAPE)
    await p.reload()
    const text = await p.js<string>(`return document.querySelector('.world').innerText`)
    ok('The answer should be kept: ' + text, /12 May\s+Sam Field/.test(text))
    ok('The agreed wording should be kept beside the edit', text.includes('Agreed wording: “Use the blue logo”') && text.includes('Edited since. Agreed by Sam Field'))
  }],
  ['paste: several bubbles, one bubble, tasks and plain text', async ({ p }) => {
    await p.paste('Website\n- [ ] Homepage\n  - Fonts\nEvents\n1. Venue')
    await p.until('the preview', () => p.has('Several bubbles')); await p.type(Key.ENTER)
    await p.until('two bubbles', async () => (await p.board()).length === 2)
    same('Outline', (await p.lines()).sort(), [['Events', '1.Venue'], ['Website', '[ ]Homepage', '>•Fonts']])
    await p.type(Key.ESCAPE)
    await p.paste('One\nTwo', '<p><b>One</b> bold</p><p>Two <a href="javascript:alert(1)">bad</a></p>'); await p.press('One bubble'); await p.press('Make each line a task'); await p.press('Add')
    await p.until('a third bubble', async () => (await p.board()).length === 3)
    ok('The line below the heading should be a task', (await p.lines()).some(l => l.join() === 'One bold,[ ]Two bad'))
    ok('An unsafe link should not survive', !(await p.js(`return document.querySelector('.world').innerHTML.includes('javascript:')`)))
    await sleep(100); await p.chord(Key.CONTROL, 'z')
    await p.until('one undo to remove the whole paste', async () => (await p.board()).length === 2)
  }],
  ['paste: a real copy and paste through the clipboard, and into a line being typed', async ({ p, note }) => {
    await p.type('c'); await p.until('quick capture', () => p.js(`return document.activeElement.tagName === 'TEXTAREA'`))
    await p.type('alpha', Key.ENTER, 'beta', Key.ENTER, 'gamma')
    await p.chord(Key.CONTROL, 'a'); await p.chord(Key.CONTROL, 'c'); await p.type(Key.ESCAPE); await sleep(150)
    await p.chord(Key.CONTROL, 'v'); await sleep(400)
    if (await p.has('Several bubbles')) { await p.press('Several bubbles'); await p.press('Add'); await p.until('three bubbles', async () => (await p.board()).length === 3) } else throw new Error('The clipboard paste did not arrive')
    note('used the system clipboard')
    await p.type(Key.ESCAPE); await p.type('n'); await p.type('Here'); await p.paste('first\nsecond')
    await p.press('Lines here'); await p.press('Add')
    await p.until('lines in the open bubble', async () => (await p.lines()).some(l => l.join() === 'Here,first,second'))
    await p.type('!'); await p.until('typing to carry on', async () => (await p.lines()).some(l => l.join().includes('!')))
  }],
  ['styles: every shape holds 40 lines, at every text size, without clipping', async ({ p, note }) => {
    await p.paste(['Everything we might do this spring', ...Array.from({ length: 39 }, (_, i) => `${'  '.repeat(i % 4)}- Line ${i + 1} ${i % 5 === 0 ? 'with rather more words, so that it wraps on to a second or third row of the bubble' : 'short'}`)].join('\n'))
    await p.press('One bubble'); await p.press('Add'); await p.until('40 lines', async () => (await p.lines())[0]?.length === 40); await sleep(200)
    await p.type('s'); await p.until('styles', () => p.has('Cloud'))
    let checks = 0
    for (const shape of ['Rounded', 'Circle', 'Oval', 'Rectangle', 'Diamond', 'Hexagon', 'Signpost', 'Hand-drawn', 'Cloud', 'Burst', 'Sticky note', 'Speech bubble']) for (const size of ['Small text', 'Medium text', 'Large text']) {
      await p.press(shape); await p.press(size); await p.press(checks % 2 ? 'Centre heading' : 'Align left'); await p.js(`document.activeElement.blur()`); await sleep(120)
      const bad = await outside(p); checks++
      ok(`${shape}, ${size}: outside the outline: ${bad.slice(0, 4).join('; ')}`, !bad.length)
    }
    same('Shapes tested', checks, SHAPES.length * 3); note(`${checks} combinations of 40 lines`)
  }],
  ['styles: shape, outline, font, size, sticker, category and a renamed category survive a reload', async ({ p }) => {
    await p.type('n'); await p.type('Big idea', Key.ENTER, 'details', Key.ESCAPE); await p.type('s')
    for (const o of ['Cloud', 'Double', 'Handwritten', 'Large text', 'Sticker 🚀', 'Ideas']) await p.press(o)
    same('Fonts that failed to load', await p.js(`return ['Body', 'Lora', 'Friendly', 'Hand'].filter(f => ![...document.fonts].some(x => x.family.replaceAll('"', '') === f && x.status === 'loaded'))`), [])
    await p.press('Close style panel'); await p.press('Categories'); await p.press('Name for teal')
    await p.chord(Key.CONTROL, 'a'); await p.type('Wild ideas', Key.ENTER); await p.press('Close categories')
    const look = () => p.js<string>(`const b = document.querySelector('.bubble'), i = document.querySelector('.item.heading'), s = getComputedStyle(i.querySelector('.text')); return [b.querySelectorAll('svg path').length, b.querySelector('path[data-ring]:not(.halo)').getAttribute('stroke'), b.querySelector('.sticker').textContent, b.querySelector('.tag').textContent, s.fontFamily.split(',')[0], s.fontSize].join()`)
    await p.type(Key.ESCAPE); await p.click(700, 600); await sleep(100)
    const before = await look()
    ok(`Look should show every choice: ${before}`, before.includes('🚀') && before.includes('Wild ideas') && before.includes('Hand'))
    await p.reload(); same('Look after reload', await look(), before)
  }],
  ['formatting: bold, highlight, colour and link on selected words', async ({ p }) => {
    await p.type('n'); await p.type('Note', Key.ENTER, 'plain words'); await sleep(50)
    for (let i = 0; i < 5; i++) await p.chord(Key.SHIFT, Key.ARROW_LEFT)
    await p.chord(Key.CONTROL, 'b'); await p.press('Highlight'); await p.press('Red text'); await p.chord(Key.CONTROL, 'k')
    await p.until('the link field', () => p.js(`return document.activeElement.getAttribute('aria-label') === 'Link address'`))
    await p.type('example.com', Key.ENTER); await sleep(100); await p.type(Key.ESCAPE); await p.reload()
    same('Formatting', await p.js(`const t = [...document.querySelectorAll('.item .text')].at(-1), all = [...document.querySelectorAll('.text')].find(t => t.innerText.trim() === 'plain words'); return ['strong', 'mark', '[data-colour=red]', 'a[href^="https://example.com"]'].map(s => all.querySelector(s)?.textContent)`), ['words', 'words', 'words', 'words'])
  }],
  ['selection: dragging across lines selects whole lines, which indent, copy and delete together', async ({ p }) => {
    await p.type('n'); await p.type('Top', Key.ENTER, 'aaaa', Key.ENTER, 'bbbb', Key.ENTER, 'cccc', Key.ENTER, 'dddd', Key.ESCAPE); await sleep(100)
    const [b, c] = [await p.line('bbbb'), await p.line('cccc')]
    await p.drag([b.x + 10, b.y + b.h / 2], [c.x + 20, c.y + c.h / 2]); await sleep(80)
    same('Selected lines', await p.js(`return [...document.querySelectorAll('.item.picked')].map(i => i.innerText.trim()).sort()`), ['bbbb', 'cccc'])
    await p.type(Key.TAB); await eventually(p, 'indenting', [['Top', 'aaaa', '>bbbb', '>cccc', 'dddd']])
    await p.type(Key.DELETE); await eventually(p, 'deleting', [['Top', 'aaaa', 'dddd']])
    await p.chord(Key.CONTROL, 'z'); await eventually(p, 'undo', [['Top', 'aaaa', '>bbbb', '>cccc', 'dddd']])
  }],
  ['pointer: double-click makes a bubble, dragging moves it, one undo puts it back', async ({ p }) => {
    await p.click(400, 300, 2); await p.until('a new bubble', () => p.js(`return document.activeElement.closest('.item') !== null`)); await p.type('Here', Key.ESCAPE); await sleep(100)
    const at = (await p.board())[0]!
    await p.drag([at.x + at.w / 2, at.y + 6], [at.x + at.w / 2 + 300, at.y + 156]); await sleep(100)
    const moved = (await p.board())[0]!
    ok(`Moved by ${moved.x - at.x}, ${moved.y - at.y}`, Math.abs(moved.x - at.x - 300) < 3 && Math.abs(moved.y - at.y - 150) < 3)
    await p.chord(Key.CONTROL, 'z'); await sleep(100)
    const back = (await p.board())[0]!; ok('One undo should put it back', back && Math.abs(back.x - at.x) < 2)
    await p.chord(Key.CONTROL, Key.SHIFT, 'z'); await sleep(100); ok('Redo should move it again', Math.abs((await p.board())[0]!.x - moved.x) < 2)
  }],
  ['undo: typing, splitting and deleting reverse in order, and an abandoned bubble leaves nothing', async ({ p }) => {
    await p.type('n'); await p.type('Keep', Key.ESCAPE); await sleep(600)
    await p.type('n'); await p.type(Key.ESCAPE); await sleep(50); same('Abandoned bubble', await p.lines(), [['Keep']])
    await p.type(Key.ARROW_DOWN, Key.ENTER, Key.ENTER, 'extra'); await eventually(p, 'extra line', [['Keep', 'extra']])
    for (let i = 0; i < 4 && (await p.lines())[0]!.length > 1; i++) { await p.chord(Key.CONTROL, 'z'); await sleep(60) }
    same('Undo should reach the earlier state', await p.lines(), [['Keep']])
  }],
  ['deleting: a bubble with text asks first, can be undone, and can be restored after a reload', async ({ p }) => {
    await p.type('n'); await p.type('Precious', Key.ENTER, 'details', Key.ESCAPE); await p.type(Key.DELETE)
    await p.until('the question', () => p.has('Cancel')); await p.type(Key.ENTER); await p.until('no bubbles', async () => !(await p.board()).length)
    await p.press('Undo'); await eventually(p, 'undo', [['Precious', 'details']])
    await p.type(Key.ESCAPE); const l = await p.line('Precious'); await p.click(l.x + 5, l.y + 8); await p.type(Key.ESCAPE, Key.DELETE)
    await p.until('the question', () => p.has('Cancel')); await p.type(Key.ENTER); await p.until('no bubbles', async () => !(await p.board()).length)
    await p.reload(); await p.press('Deleted'); await p.press('Restore'); await eventually(p, 'restore', [['Precious', 'details']])
  }],
  ['zoom: typing, clicking and dragging land in the right place at 50% and 200%', async ({ p }) => {
    await p.type('n'); await p.type('Target', Key.ENTER, 'abcdef', Key.ESCAPE)
    for (const z of [50, 200]) {
      await p.js(`window.__z = 0`)
      for (let i = 0; i < 12; i++) { const now = await p.js<number>(`return parseInt([...document.querySelectorAll('.zoom button')][1].textContent)`); if (z < 100 ? now <= 52 : now >= 195) break; await p.type(z < 100 ? '-' : '=') }
      await p.js(`document.querySelector('.canvas').focus()`)
      const l = (await p.line('abcdef')) ?? (await p.line('abcXdef')); await p.click(l.x + l.w / 2, l.y + l.h / 2); await p.type('X'); await sleep(60)
      ok(`At ${z}% the caret should land mid-line: ${JSON.stringify(await p.lines())}`, /^ab?cX+/.test((await p.lines())[0]![1]!) || /^abcd?X/.test((await p.lines())[0]![1]!))
      await p.type(Key.BACK_SPACE, Key.ESCAPE); await p.type('0'); await sleep(60)
    }
  }],
  ['saving: what the page calls Saved survives closing the page straight away', async ({ p }) => {
    await p.type('n'); await p.type('Quick'); const url = await p.d.getCurrentUrl(); await p.until('Saving or Saved', () => p.js(`return document.querySelector('.save').textContent !== ''`)); await p.saved()
    await p.d.get('about:blank'); await p.d.get(url); await p.ready(); await eventually(p, 'the text', [['Quick']])
  }],
  ['shortcuts: a changed key works, survives a reload, and refuses a clash', async ({ p }) => {
    await p.type('?'); await p.until('the guide', () => p.has('Use defaults')); await p.press('New bubble: N. Change'); await p.type('c')
    await p.until('a refusal', () => p.js(`return /already used/.test(document.querySelector('dialog').textContent)`)); await p.type('b'); await p.until('the change', () => p.has('New bubble: B. Change'))
    await p.type(Key.ESCAPE); await p.reload(); await p.until('preferences', async () => { await p.type('b'); return p.js(`return !!document.activeElement.closest('.item')`) }); await p.type('Works'); await eventually(p, 'a bubble from B', [['Works']])
    await p.type(Key.ESCAPE, '?'); await p.press('Use defaults'); await p.until('defaults', () => p.has('New bubble: N. Change'))
  }],
  ['boards: rename, delete, restore, and quick capture into another board', async ({ p, base }) => {
    await p.press('Board name'); await p.chord(Key.CONTROL, 'a'); await p.type('Garden plan', Key.ENTER); await sleep(200)
    await p.press('Your boards'); await p.until('the list', () => p.js(`return document.querySelector('main').innerText.includes('Garden plan')`))
    await p.press('Quick capture'); await p.until('the box', () => p.js(`return document.activeElement.tagName === 'TEXTAREA'`)); await p.type('Buy seeds'); await p.press('Add')
    await p.until('confirmation', () => p.has('Open board')); await p.press('Open board'); await p.ready(); await eventually(p, 'the captured bubble', [['Buy seeds']])
    await p.press('Your boards'); await p.press('Delete Garden plan'); await p.press('Delete'); await p.until('a deleted board', () => p.js(`return !!document.querySelector('details')`))
    await p.press('Deleted boards (1)'); await p.press('Restore Garden plan'); await p.until('it to come back', () => p.has('Delete Garden plan')); void base
  }],
]

export const overlapping = (all: BubbleSeen[]) => all.flatMap((a, i) => all.slice(i + 1).filter(b => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).map(b => `${a.lines[0]} and ${b.lines[0]}`))
const named = async (p: Page, title: string) => { const b = (await p.board()).find(b => b.lines[0] === title); if (!b) throw new Error(`No bubble called ${title}`); return b }
/** The bare edge at the top left of a bubble, clear of its words. */
const grab = (b: BubbleSeen): [number, number] => [b.x + b.w / 2, b.y + 7]
const add = async (p: Page, ...titles: string[]) => {
  await p.paste(titles.map(t => `# ${t}`).join('\n')); await p.press('Several bubbles'); await p.press('Add')
  await p.until('the bubbles', async () => titles.every(t => t.length) && (await p.board()).length >= titles.length); await sleep(200); await p.type(Key.ESCAPE); await sleep(50)
}
const pick = async (p: Page, title: string) => { const b = await named(p, title); await p.click(...grab(b)); await p.until(`${title} selected`, () => p.js(`return document.querySelector('.bubble.on')?.dataset.bubbleId === arguments[0]`, b.id)) }
const links = (p: Page) => p.js<string[]>(`return [...document.querySelectorAll('[data-link]')].map(l => l.getAttribute('aria-label').split('.')[0])`)
const dates = (p: Page) => p.js<string[]>(`return [...document.querySelectorAll('.item .date')].map(d => d.textContent + '|' + [...d.classList].find(c => c !== 'date') + '|' + (d.dataset.note ?? ''))`)

cases.push(
  ['colours: a bubble keeps its category and takes its own colour, and a palette can recolour the board', async ({ p }) => {
    await add(p, 'One', 'Two'); await pick(p, 'One'); await p.type('s'); await p.press('Risks'); await p.press('Fluoro'); await p.press('Fluoro pink'); await p.press('Marker pen')
    await p.press('Close style panel'); await p.type(Key.ESCAPE); await sleep(50)
    const look = async (t: string) => { const { id } = await named(p, t); return p.js<unknown[]>(`const b = document.querySelector('[data-bubble-id="' + arguments[0] + '"]'); return [b.querySelector('path[data-ring]').getAttribute('fill'), b.querySelector('.tag')?.textContent ?? null, b.querySelectorAll('path[data-loop]:not(.halo)').length]`, id) }
    same('Own colour, category kept', await look('One'), ['#ffa8e2', 'Risks', 1]); same('The other is untouched', await look('Two'), ['#f4f9fe', null, 0])
    await p.reload(); same('After a reload', await look('One'), ['#ffa8e2', 'Risks', 1])
    await pick(p, 'One'); await p.type('s'); await p.press('Ocean'); same('Choosing a palette changes nothing by itself', await look('One'), ['#ffa8e2', 'Risks', 1])
    await p.press('Recolour whole board'); await sleep(80); same('Recoloured', [(await look('One'))[0], (await look('Two'))[0]], ['#f8dbe6', '#b0d6f5'])
    await p.press('Undo'); await sleep(80); same('One undo', [(await look('One'))[0], (await look('Two'))[0]], ['#ffa8e2', '#f4f9fe'])
    await p.press('Use the category’s colour'); await sleep(50); same('Back to its category', (await look('One'))[0], '#fceaea')
  }],
  ['colours: the outline and the background are chosen separately, survive a reload and undo one at a time', async ({ p }) => {
    await add(p, 'Solo'); await pick(p, 'Solo'); await p.type('s')
    const look = () => p.js<string[]>(`const r = document.querySelector('.bubble path[data-ring]:not(.halo)'); return [r.getAttribute('stroke'), r.getAttribute('fill')]`)
    const away = async () => { await p.js(`document.activeElement.blur()`); await sleep(60) }
    await p.press('Pastel red'); await away(); same('Both', await look(), ['#c9605f', '#ffd6d3'])
    await p.press('Outline only'); await p.press('Bold'); await p.press('Bold blue'); await away(); same('Outline only', await look(), ['#134fa8', '#ffd6d3'])
    await p.press('Background only'); await p.press('Fluoro'); await p.press('Fluoro yellow'); await away(); same('Background only', await look(), ['#134fa8', '#f8ff4a'])
    await p.press('White'); await away(); same('White', await look(), ['#134fa8', '#ffffff']); await p.press('Close style panel')
    await p.reload(); same('After a reload', await look(), ['#134fa8', '#ffffff'])
    await pick(p, 'Solo'); await p.type('s'); await p.press('Outline only'); await p.press('Fluoro pink'); await away(); same('Outline again', await look(), ['#e6008c', '#ffffff'])
    await p.press('Close style panel'); await p.press('Undo'); await sleep(80); same('One undo', await look(), ['#134fa8', '#ffffff'])
  }],
  ['marker pen: every width and shape holds long text without the pen touching it', async ({ p }) => {
    await p.paste(['Plan', ...Array.from({ length: 14 }, (_, i) => `- Line ${i + 1} ${i % 3 ? '' : 'that is long enough to wrap on to a second row of the bubble'}`)].join('\n')); await p.press('One bubble'); await p.press('Add'); await sleep(250); await p.type('s')
    for (const pen of ['Fine marker pen', 'Marker pen', 'Wide marker pen']) for (const shape of ['Rounded', 'Hand-drawn', 'Cloud', 'Burst', 'Sticky note', 'Speech bubble']) {
      await p.press(pen); await p.press(shape); await p.js(`document.activeElement.blur()`); await sleep(60)
      const touching = await p.js<string[]>(`const path = [...document.querySelectorAll('path[data-loop]:not(.halo)')].at(-1), m = path.getScreenCTM().inverse(), bad = []
        for (const t of document.querySelectorAll('.item .content')) { const r = t.getBoundingClientRect(); for (const x of [r.left, (r.left + r.right) / 2, r.right]) for (const y of [r.top, r.bottom]) if (path.isPointInStroke(new DOMPoint(x, y).matrixTransform(m))) bad.push(t.innerText) } return bad`)
      same(`${pen}, ${shape}: text under the pen`, touching, [])
    }
  }],
  ['copy: a task goes to several bubbles and a section at once, unticked, and one undo removes every copy', async ({ p }) => {
    await p.paste('# Monday\n- [x] Water plants\n  - Back garden\n# Tuesday\n- Shop\n# Wednesday\n## Evening\n- Cook'); await p.press('Several bubbles'); await p.press('Add')
    await p.until('three bubbles', async () => (await p.board()).length === 3); await sleep(200)
    const l = await p.line('Water plants'); await p.click(l.x + 5, l.y + l.h / 2); await p.chord(Key.CONTROL, '.'); await p.press('Copy to…')
    await p.until('the list', () => p.has('Tuesday')); ok('Its own bubble is not offered', !(await p.js<string>(`return document.querySelector('.copy-list').innerText`)).includes('Monday')); await p.press('Tuesday'); await p.press('Evening'); await p.press('Copy to 2 places'); await sleep(200)
    const lines = async () => (await p.lines()).sort((a, b) => (a[0]! < b[0]! ? -1 : 1))
    const want = [['Monday', '[x]Water plants', '>•Back garden'], ['Tuesday', '•Shop', '[ ]Water plants', '>•Back garden'], ['Wednesday', '#Evening', '>•Cook', '>[ ]Water plants', '>>•Back garden']]
    const got = await lines(); same('Copied', got, want)
    same('Nothing should overlap after the bubbles grow', overlapping(await p.board()), [])
    await p.reload(); same('After a reload', await lines(), want)
  }],
  ['duplicate: a line repeats below itself by menu and by key, several lines repeat together, and undo removes them', async ({ p }) => {
    await p.paste('# Jobs\n- [x] Water\n  - Back\n- Shop'); await p.press('One bubble'); await p.press('Add'); await p.until('the bubble', async () => (await p.lines())[0]?.length === 4); await sleep(200)
    const lines = async () => (await p.lines())[0]!, start = await lines()
    const at = async (t: string) => { const l = await p.line(t); await p.click(l.x + 5, l.y + l.h / 2) }
    await at('Water'); await p.chord(Key.CONTROL, '.'); await p.press('Duplicate'); await sleep(100)
    same('By menu', await lines(), ['Jobs', '[x]Water', '>•Back', '[ ]Water', '>•Back', '•Shop'])
    await p.type('!'); await sleep(80); same('The copy is ready to change', (await lines())[3], '[ ]Water!'); await p.press('Undo'); await p.press('Undo'); await sleep(80); same('Undone', await lines(), start)
    await at('Shop'); await p.chord(Key.CONTROL, 'd'); await sleep(100); same('By key', await lines(), [...start, '•Shop'])
    await p.chord(Key.SHIFT, Key.ARROW_UP); await sleep(60); await p.chord(Key.CONTROL, 'd'); await sleep(100); same('Two lines', await lines(), [...start, '•Shop', '•Shop', '•Shop'])
    await p.reload(); same('After a reload', (await lines()).length, 7)
  }],
  ['fading: a bubble fades when its last task is ticked, comes back when selected or reopened, and notes stay as they are', async ({ p }) => {
    await p.paste('# Done\n- [x] One\n- [ ] Two\n# Open\n- [ ] Three\n# Notes\n- Four'); await p.press('Several bubbles'); await p.press('Add'); await p.until('three bubbles', async () => (await p.board()).length === 3); await sleep(200); await p.type(Key.ESCAPE)
    const faded = async () => { await sleep(300); return p.js<string[]>(`return [...document.querySelectorAll('.item')].filter(i => getComputedStyle(i).opacity < 1 && getComputedStyle(document.querySelector('[data-bubble-id="' + i.dataset.bubble + '"]')).opacity < 1).map(i => i.querySelector('.text').textContent).sort()`) }
    const tick = async (t: string) => { const l = await p.line(t); const at = await p.js<{ x: number; y: number }>(`const r = [...document.querySelectorAll('.item')].find(i => i.querySelector('.text').textContent === arguments[0]).querySelector('[role=checkbox]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }`, t); void l; await p.click(at.x, at.y) }
    await tick('Two'); same('Off to begin with', await faded(), []); await tick('Two')
    await p.press('Board settings'); await p.press('Fade bubbles with no open tasks'); await p.press('Close board settings'); same('One task still open', await faded(), [])
    await tick('Two'); same('All done', await faded(), ['Done', 'One', 'Two'])
    await p.reload(); same('After a reload', await faded(), ['Done', 'One', 'Two'])
    await pick(p, 'Done'); same('Selected', await faded(), []); await p.js(`document.activeElement.blur(); document.querySelector('.canvas').focus()`); await p.type(Key.ESCAPE); same('Let go', await faded(), ['Done', 'One', 'Two'])
    await tick('One'); same('Reopened', await faded(), [])
  }],
  ['text: every line starts on one straight left edge, in every shape, with the heading at the left or centred', async ({ p }) => {
    await p.paste('# A heading that is long\nplain words\n- bullet\n- [ ] task\n- a much longer bullet that has to wrap on to a second row of the bubble\nlast'); await p.press('One bubble'); await p.press('Add'); await p.until('the bubble', async () => (await p.lines())[0]?.length === 6); await sleep(200); await p.type('s')
    const edges = (skip: number) => p.js<number[]>(`const order = document.querySelector('.bubble').getAttribute('aria-owns').split(' ').slice(arguments[0]); return [...new Set(order.map(id => { const t = document.querySelector('#' + CSS.escape(id) + ' .text p'), r = document.createRange(); r.selectNodeContents(t); return Math.round(Math.min(...[...r.getClientRects()].map(q => q.left))) }))]`, skip)
    for (const shape of ['Rounded', 'Circle', 'Oval', 'Diamond', 'Cloud']) {
      await p.press(shape); await p.press('Align left'); await p.js(`document.activeElement.blur()`); await sleep(100); same(`${shape}: left edges, heading included`, (await edges(0)).length, 1)
      await p.press('Centre heading'); await p.js(`document.activeElement.blur()`); await sleep(100); same(`${shape}: left edges under a centred heading`, (await edges(1)).length, 1); same(`${shape}: outside`, await outside(p), [])
    }
  }],
  ['circle: text stays inside a circle with any outline, and it survives a reload', async ({ p }) => {
    await add(p, 'Plan'); await pick(p, 'Plan'); await p.type('s'); await p.press('Circle'); await p.press('Marker pen'); await p.js(`document.activeElement.blur()`); await sleep(100)
    const size = () => p.js<number[]>(`const r = document.querySelector('.bubble path[data-ring]').getBBox(); return [Math.round(r.width), Math.round(r.height)]`)
    const [w, h] = await size(); same('As wide as it is tall', w, h); same('Outside the outline', await outside(p), [])
    await p.press('Close style panel'); await p.reload(); same('After a reload', await size(), [w, h])
  }],
  ['dates: any format becomes one format, warns by colour and words, and can be changed, ticked off and undone', async ({ p }) => {
    const now = today(), [y, mo, d] = now.split('-').map(Number) as [number, number, number], far = formatDay(addDays(now, 40)), soon = addDays(now, 2)
    const slash = (day: string) => { const [a, b, c] = day.split('-').map(Number); return `${c}/${b}/${a}` }
    await p.type('n'); await p.type('Trip', Key.ENTER, `[] Pay ${d}/${mo} please`); await sleep(80)
    const [sy, sm, sd] = soon.split('-').map(Number) as [number, number, number], month = far.split(' ')[2]!
    await p.type(Key.ENTER, `Book ${sd}/${sm}/${sy}`, Key.ENTER, `Pack ${far.split(' ')[1]} ${month}`, Key.ENTER, `Late ${slash(addDays(now, -1))}`, Key.ESCAPE); await sleep(120)
    const shown = [`${formatDay(now)}|today|today`, `${formatDay(soon)}|soon|in 2 days`, `${far}|far|`, `${formatDay(addDays(now, -1))}|late|1 day over`]
    // Dates sit in the page in the order of their ids, not the order on screen.
    const sorted = async () => (await dates(p)).sort()
    same('Dates', await sorted(), [...shown].sort()); void y
    await p.reload(); same('After a reload', await sorted(), [...shown].sort())
    // Ticking a task clears its warning.
    const pay = await p.line(`Pay ${formatDay(now)} please`); await p.click(pay.x + 4, pay.y + pay.h / 2); await p.chord(Key.CONTROL, Key.ENTER); await sleep(100)
    ok(`Ticked off: ${await sorted()}`, (await sorted()).includes(`${formatDay(now)}|far|`)); await p.type(Key.ESCAPE)
    // Changing one by clicking it.
    const at = await p.js<{ x: number; y: number }>(`const r = document.querySelector('.date.late').getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2 }`)
    await p.click(at.x, at.y); await p.press('Tomorrow'); await sleep(120)
    ok(`Changed: ${await sorted()}`, (await sorted()).includes(`${formatDay(addDays(now, 1))}|soon|tomorrow`) && !(await sorted()).some(t => t.includes('|late|')))
    await p.type(Key.ESCAPE); await p.press('Board settings'); await p.press('Days of warning before a date'); await p.chord(Key.CONTROL, 'a'); await p.type('60', Key.ENTER); await sleep(100)
    ok(`Sixty days of warning: ${await sorted()}`, (await sorted()).includes(`${far}|soon|in 40 days`)); await p.press('Close board settings')
  }],
  ['dates: undo brings back what was typed for good, and ordinary numbers are left alone', async ({ p }) => {
    await p.type('n'); await p.type('Notes', Key.ENTER, 'open 24/7 and 5/1 '); await sleep(80)
    ok(`One date: ${await p.lines()}`, /^open 24\/7 and \w{3} 5 Jan \d{4} ?$/.test((await p.lines())[0]![1]!))
    await p.chord(Key.CONTROL, 'z'); await sleep(80); await p.type('x', Key.ESCAPE); await sleep(80)
    ok(`Typed text back: ${await p.lines()}`, /^open 24\/7 and 5\/1 ?x$/.test((await p.lines())[0]![1]!))
    await p.type('n'); await p.type('5 Jan 2031 is ok', Key.ESCAPE); await sleep(80); ok('The year typed is the year kept', (await p.lines()).some(l => l[0] === 'Sun 5 Jan 2031 is ok'))
  }],
  ['spacing: a dropped bubble slides clear, a growing one pushes, one undo restores both, and the keyboard steps over', async ({ p }) => {
    await add(p, 'Alpha', 'Beta', 'Gamma', 'Delta'); const [a, b] = [await named(p, 'Alpha'), await named(p, 'Beta')]
    const spots = async () => Object.fromEntries((await p.board()).map(x => [x.lines[0], [Math.round(x.x), Math.round(x.y)]]))
    const start = await spots()
    await p.drag(grab(b), [grab(a)[0] + 12, grab(a)[1] + 4]); await sleep(120)
    same('Overlaps after a drop', overlapping(await p.board()), []); const now = await spots()
    same('Only the dropped bubble moves', Object.keys(now).filter(k => String(now[k]) !== String(start[k])), ['Beta'])
    await p.chord(Key.CONTROL, 'z'); await sleep(100); same('One undo for the drop', await spots(), start)
    await p.chord(Key.CONTROL, Key.SHIFT, 'z'); await sleep(100); same('Redo', await spots(), now)
    await pick(p, 'Alpha'); await p.type(Key.ENTER)
    for (let i = 0; i < 9; i++) await p.type(Key.ENTER, `a line that makes the bubble bigger ${i}`)
    await sleep(150); same('Overlaps after growing', overlapping(await p.board()), []); await p.type(Key.ESCAPE)
    await pick(p, 'Delta'); for (let i = 0; i < 25; i++) await p.chord(Key.SHIFT, Key.ARROW_UP)
    await sleep(100); same('Overlaps after moving by keyboard', overlapping(await p.board()), [])
    await p.type('s'); await p.press('Burst'); await p.press('Large text'); await p.press('Wide marker pen'); await sleep(150); same('Overlaps after a style change', overlapping(await p.board()), [])
    const last = await spots(); await p.reload(); await p.type('f'); await sleep(100); same('Bubbles after a reload', Object.keys(await spots()).sort(), Object.keys(last).sort()); same('Overlaps after a reload', overlapping(await p.board()), [])
  }],
  ['spacing: bubbles of one colour are kept together when the board is set that way', async ({ p }) => {
    await add(p, 'R1', 'G1', 'R2', 'G2', 'Plain', 'R3')
    for (const [t, colour] of [['R1', 'Pastel red'], ['R2', 'Pastel red'], ['R3', 'Pastel red'], ['G1', 'Pastel green'], ['G2', 'Pastel green']] as const) { await pick(p, t); await p.type('s'); await p.press(colour); await p.press('Close style panel'); await p.type(Key.ESCAPE); await p.type('f'); await sleep(60) }
    const together = async (...titles: string[]) => {
      const all = (await p.board()).filter(b => titles.includes(b.lines[0]!)), z = (await p.js<number>(`return parseInt([...document.querySelectorAll('.zoom button')][1].textContent)`)) / 100, near = 76 * z, seen = new Set([all[0]!])
      for (const a of seen) for (const b of all) if (a.x < b.x + b.w + near && b.x < a.x + a.w + near && a.y < b.y + b.h + near && b.y < a.y + a.h + near) seen.add(b)
      return seen.size === titles.length
    }
    await p.press('Board settings'); await p.press('Keep bubbles of the same colour together'); await sleep(150); await p.press('Close board settings')
    ok('Reds together', await together('R1', 'R2', 'R3')); ok('Greens together', await together('G1', 'G2')); same('Overlaps', overlapping(await p.board()), [])
    await p.js(`document.querySelector('.canvas').focus()`); await p.type('f'); await sleep(80); const r = await named(p, 'R3'); await p.drag(grab(r), [1200, 640]); await sleep(150)
    ok('A red dragged away comes back', await together('R1', 'R2', 'R3')); same('Overlaps after the drag', overlapping(await p.board()), [])
    await p.type(Key.ESCAPE, 'f'); await sleep(80); await pick(p, 'G2'); await p.type('s'); await p.press('Pastel red'); await sleep(150); ok('A bubble that turns red joins the reds', await together('R1', 'R2', 'R3', 'G2')); same('Overlaps after a new colour', overlapping(await p.board()), [])
  }],
  ['arrows: drawn by dragging, changed, attached while bubbles move, and removed', async ({ p }) => {
    await add(p, 'Start', 'Finish'); await pick(p, 'Start')
    const h = await p.js<{ x: number; y: number }>(`const r = document.querySelector('.bubble.on .handle').getBoundingClientRect(); return { x: r.left + 13, y: r.top + 13 }`), f = await named(p, 'Finish')
    await p.drag([h.x, h.y], [f.x + f.w / 2, f.y + f.h / 2]); await p.until('an arrow', async () => (await links(p)).length === 1); same('Arrow', await links(p), ['Arrow from Start to Finish'])
    const path = () => p.js<string>(`return document.querySelector('[data-link] .stroke').getAttribute('d')`), before = await path()
    await p.press('Reverse'); await sleep(50); same('Reversed', await links(p), ['Arrow from Finish to Start']); await p.press('Two-way arrow'); await sleep(50); same('Two-way', await links(p), ['Two-way arrow from Finish to Start'])
    same('Two heads', await p.js(`return document.querySelectorAll('[data-link] .head').length`), 2); await p.press('Plain line'); await sleep(50); same('No heads', await p.js(`return document.querySelectorAll('[data-link] .head').length`), 0)
    await p.type(Key.ESCAPE); const g = await named(p, 'Finish'); await p.drag(grab(g), [grab(g)[0] + 60, grab(g)[1] + 220]); await sleep(100); ok('The arrow follows the bubble', (await path()) !== before)
    await p.reload(); same('After a reload', await links(p), ['Line from Finish to Start'])
    await pick(p, 'Start'); await p.type(Key.DELETE); await p.press('Delete'); await sleep(100); same('Hidden with a deleted bubble', await links(p), []); await p.press('Undo'); await sleep(100); same('Back with it', await links(p), ['Line from Finish to Start'])
    const mid = await p.js<{ x: number; y: number }>(`const l = document.querySelector('[data-link] .stroke'), q = l.getPointAtLength(l.getTotalLength() / 2).matrixTransform(l.getScreenCTM()); return { x: q.x, y: q.y }`)
    await p.click(mid.x, mid.y); await p.press('Remove arrow'); await sleep(80); same('Deleted', await links(p), []); await p.chord(Key.CONTROL, 'z'); await sleep(80); same('Undo', (await links(p)).length, 1)
  }],
  ['arrows: removed from the bubble as well as from the arrow, with undo', async ({ p }) => {
    await add(p, 'A1', 'B1', 'C1'); const link = async (a: string, b: string) => { await pick(p, a); await p.type('l'); await sleep(50); const t = await named(p, b); await p.click(...grab(t)); await sleep(100); await p.type(Key.ESCAPE) }
    await link('A1', 'B1'); await link('A1', 'C1'); same('Made', (await links(p)).length, 2)
    await pick(p, 'B1'); await p.press('Remove arrow'); await sleep(80); same('One removed', await links(p), ['Arrow from A1 to C1']); await p.chord(Key.CONTROL, 'z'); await sleep(80); same('Undone', (await links(p)).length, 2)
    await pick(p, 'A1'); await p.press('Remove 2 arrows'); await sleep(80); same('Both removed', await links(p), []); await p.press('Undo'); await sleep(80); same('Both back', (await links(p)).length, 2)
  }],
  ['arrows: made, opened and deleted by keyboard alone', async ({ p }) => {
    await add(p, 'Upper', 'Lower'); await p.type(Key.ARROW_RIGHT); await sleep(60)
    const from = await p.js<string>(`return document.querySelector('.bubble.on').dataset.bubbleId`); await p.type('l'); await sleep(60)
    const first = (await p.board()).find(b => b.id === from)!.lines[0]; await p.type(first === 'Upper' ? Key.ARROW_DOWN : Key.ARROW_UP); await sleep(60); await p.type(Key.ENTER); await sleep(100)
    same('Made', await links(p), [`Arrow from ${first} to ${first === 'Upper' ? 'Lower' : 'Upper'}`])
    await p.type(Key.ENTER); await sleep(60); ok('Enter goes to the options', await p.js(`return !!document.activeElement.closest('.link-bar')`)); await p.type(Key.ESCAPE); await sleep(60)
    await p.type(Key.DELETE); await sleep(80); same('Deleted', await links(p), [])
    await p.type(Key.ESCAPE); await p.type(Key.ARROW_RIGHT, 'l'); await sleep(60); await p.type(Key.ESCAPE); await sleep(50); ok('Escape cancels', !(await p.js(`return !!document.querySelector('.canvas.linking')`)))
  }],
)

async function measure({ p, note }: Ctx) {
  await p.paste(Array.from({ length: 60 }, (_, i) => `# Bubble ${i + 1}\n${Array.from({ length: 5 }, (_, j) => `- line ${j + 1}`).join('\n')}`).join('\n')); await p.press('Several bubbles'); await p.press('Add')
  await p.until('60 bubbles', async () => (await p.board()).length === 60, 20_000); await sleep(500); await p.type(Key.ESCAPE); await p.type('0'); await p.type('n'); await sleep(200)
  await p.js(`window.__t = []; document.addEventListener('keydown', e => { const s = performance.now(); requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => window.__t.push(performance.now() - s); c.port2.postMessage(0) }) }, true)`)
  for (const ch of 'the quick brown fox jumps over the lazy dog again') { await p.type(ch); await sleep(15) }
  const t = (await p.js<number[]>(`return window.__t`)).sort((a, b) => a - b)
  note(`61 bubbles, 300 lines: key press to frame median ${t[t.length >> 1]!.toFixed(0)} ms, 95th percentile ${t[Math.floor(t.length * 0.95)]!.toFixed(0)} ms, ${t.length} presses`)
  ok('Typing should stay under 100 ms', t[Math.floor(t.length * 0.95)]! < 100)
}
cases.push(['speed: typing on a board of 60 bubbles and 300 lines', measure])

cases.push(['accessibility: automated checks find nothing on the board, its panels or its dialogs', async ({ p, note }) => {
  const source = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
  const check = async (where: string) => {
    await p.js(source)
    const found = await p.d.executeAsyncScript<string[]>(`const done = arguments[arguments.length - 1]; axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }).then(r => done(r.violations.map(v => v.id + ': ' + v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | '))), e => done([String(e)]))`)
    ok(`${where}: ${found.join('\n     ')}`, !found.length)
  }
  await check('empty board')
  await p.paste('# Website\n- [ ] Homepage\n## Later\n- Fonts\n# Events\n- Venue'); await sleep(100); await check('paste'); await p.press('Add'); await sleep(400)
  await p.type('s'); await p.press('Questions'); await sleep(100); await check('styles')
  for (const palette of ['Fluoro', 'Bold', 'Greyscale']) { await p.press(palette); await p.press('Recolour whole board'); await sleep(80); await check(`${palette} board`) }
  await p.type(Key.ESCAPE)
  await p.press('Board settings'); await check('board settings'); await p.press('Close board settings')
  { const l = await p.line('Homepage'); await p.click(l.x + 5, l.y + l.h / 2); await p.type(Key.END, ' 5/1/2020 '); await sleep(80); await p.chord(Key.CONTROL, '.'); await sleep(60); await check('line options'); await p.press('Copy to…'); await sleep(60); await check('copy'); await p.type(Key.ESCAPE); await p.click(700, 700); await sleep(60) }
  await p.press('Categories'); await check('categories'); await p.press('Close categories')
  await p.press('Deleted'); await check('deleted'); await p.type(Key.ESCAPE)
  await p.press('Shortcuts'); await check('shortcuts'); await p.type(Key.ESCAPE)
  await p.press('Quick capture'); await sleep(200); await check('quick capture'); await p.type(Key.ESCAPE); await p.saved()
  await p.press('Your boards'); await p.until('the list', () => p.has('Create board')); await check('boards')
  note('axe-core, WCAG 2.2 A and AA rules, 14 screens')
}])
