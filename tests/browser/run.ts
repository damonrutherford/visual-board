import { createRequire } from 'node:module'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { spawn, type ChildProcess } from 'node:child_process'
import { freshDatabase, start, until as wait } from '../integration/helpers'
import { SHAPES } from '../../src/shared/styles'
import { Key, launch, Page, sleep, type Browser } from './harness'

/*
 * Runs the built app in real browsers against a real server and database.
 *   npm run test:browser                      every browser, every case
 *   npm run test:browser -- firefox undo      one browser, cases whose name matches "undo"
 */
const all: Browser[] = ['chrome', 'firefox', 'webkit']
const args = process.argv.slice(2)
const browsers = all.filter(b => args.includes(b))
const pattern = args.find(a => !all.includes(a as Browser))
const only = pattern ? new RegExp(pattern) : null
// Several runs can go at once.
const PORT = 38_000 + (process.pid % 500) * 10
const out = process.env.SCREENSHOTS

interface Ctx { p: Page; base: string; mail: () => Promise<string[]>; note: (text: string) => void }
type Case = [string, (x: Ctx) => Promise<void>]
const same = (what: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}\n     got ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`) }
const ok = (what: string, value: unknown) => { if (!value) throw new Error(what) }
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

const cases: Case[] = [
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
    for (const shape of ['Rounded', 'Hand-drawn', 'Cloud', 'Burst', 'Sticky note', 'Speech bubble']) for (const size of ['Small text', 'Medium text', 'Large text']) {
      await p.press(shape); await p.press(size); await p.press(checks % 2 ? 'Centre' : 'Align left'); await p.js(`document.activeElement.blur()`); await sleep(120)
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

cases.push(['accounts: another person cannot open the board, and a forgotten password can be reset', async ({ p, base, mail }) => {
  await p.type('n'); await p.type('Private words', Key.ESCAPE); await p.saved()
  const url = await p.d.getCurrentUrl()
  await p.press('Your boards'); await p.press('Sign out'); await p.until('sign in', () => p.has('Forgotten your password?'))
  await p.d.get(url); await p.until('sign in', () => p.has('Forgotten your password?'))
  ok('Signed out, nothing should show', !(await p.d.getPageSource()).includes('Private words'))
  const other = `other${Date.now()}@example.com`
  await p.signUp(other); await p.d.get(url)
  await p.until('a refusal', () => p.js(`return document.querySelector('h1')?.textContent === 'Cannot open this board'`))
  ok('Nothing should leak', !(await p.d.getPageSource()).includes('Private words'))
  await p.press('Go to your boards'); await p.press('Sign out'); await p.press('Forgotten your password?')
  await p.press('Email').catch(() => {}); await p.type(other, Key.ENTER)
  await p.until('a message', () => p.js(`return /reset link is on its way/.test(document.body.innerText)`))
  let link = ''
  await p.until('the email', async () => { link = (await mail()).filter(m => m.includes(other)).join('\n').match(/http:\/\/localhost\S+reset\S*/)?.[0] ?? ''; return link })
  await p.d.get(link); await p.until('the new password form', () => p.js(`return !!document.querySelector('[autocomplete=new-password]')`))
  await p.js(`document.querySelector('[name=password]').focus()`); await p.type('another long password', Key.ENTER)
  await p.until('the change', () => p.js(`return /password has changed/.test(document.body.innerText)`))
  await p.js(`document.querySelector('[name=email]').focus()`); await p.type(other, Key.TAB, 'another long password', Key.ENTER)
  await p.until('the board list', () => p.js(`return document.querySelector('h1')?.textContent === 'Your boards'`)); void base
}])

cases.push(['accessibility: automated checks find nothing on the board, its panels or its dialogs', async ({ p, note }) => {
  const source = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
  const check = async (where: string) => {
    await p.js(source)
    const found = await p.d.executeAsyncScript<string[]>(`const done = arguments[arguments.length - 1]; axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }).then(r => done(r.violations.map(v => v.id + ': ' + v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | '))), e => done([String(e)]))`)
    ok(`${where}: ${found.join('\n     ')}`, !found.length)
  }
  await check('empty board')
  await p.paste('# Website\n- [ ] Homepage\n## Later\n- Fonts\n# Events\n- Venue'); await sleep(100); await check('paste'); await p.press('Add'); await sleep(400)
  await p.type('s'); await p.press('Questions'); await sleep(100); await check('styles'); await p.type(Key.ESCAPE)
  await p.press('Categories'); await check('categories'); await p.press('Close categories')
  await p.press('Deleted'); await check('deleted'); await p.type(Key.ESCAPE)
  await p.press('Shortcuts'); await check('shortcuts'); await p.type(Key.ESCAPE)
  await p.press('Quick capture'); await sleep(200); await check('quick capture'); await p.type(Key.ESCAPE); await p.saved()
  await p.press('Your boards'); await p.until('the list', () => p.has('Create board')); await check('boards')
  note('axe-core, WCAG 2.2 A and AA rules, 8 screens')
}])

/** Kills the server without warning just after the page says Saved, then starts it again. */
async function crash(browser: Browser, port: number) {
  const db = await freshDatabase()
  await (await start(db.url, port)).stop()
  const env = { ...process.env, DATABASE_URL: db.url, BASE_URL: `http://localhost:${port}`, PORT: String(port), AUTH_SECRET: 'y'.repeat(48), MAIL_FROM: 'test@example.com', NODE_ENV: 'production' }
  let child: ChildProcess
  const run = async () => { child = spawn(process.execPath, ['--import', 'tsx', 'src/server/main.ts'], { env, stdio: 'ignore' }); await wait(() => fetch(env.BASE_URL).then(r => r.ok, () => false), 'server', 15_000) }
  await run()
  const d = await launch(browser)
  try {
    const p = new Page(d, browser, env.BASE_URL)
    await p.signUp('crash@example.com'); await p.newBoard('Crash')
    await p.type('n'); await p.type('Saved words'); await sleep(30); await p.saved()
    child!.kill('SIGKILL'); await sleep(300)
    await p.type(' and offline words'); await p.until('an offline warning', () => p.js(`return /Offline/.test(document.querySelector('.save').textContent)`), 20_000)
    await run(); await p.until('Saved again', () => p.js(`return document.querySelector('.save').textContent === 'Saved'`), 30_000)
    await p.reload(); same('Text after a crash', await p.lines(), [['Saved words and offline words']])
  } finally { await d.quit(); child!.kill(); await sleep(200); await db.drop() }
}

async function runBrowser(browser: Browser, index: number) {
  const results: { name: string; ok: boolean; note: string }[] = []
  const db = await freshDatabase()
  const server = await start(db.url, PORT + index, { dist: 'dist' })
  const d = await launch(browser)
  const p = new Page(d, browser, server.baseUrl)
  const version = (await d.getCapabilities()).getBrowserVersion()
  try {
    await p.signUp('sam@example.com')
    for (const [name, run] of cases.filter(([n]) => !only || only.test(n))) {
      const notes: string[] = []
      const record = (ok: boolean, note = '') => { results.push({ name, ok, note }); console.log(`${ok ? '✓' : '✗'} ${browser.padEnd(7)} ${name}${note ? `\n    ${note}` : ''}`) }
      try {
        await p.newBoard('Test'); await p.js(`document.querySelector('.canvas').focus()`)
        await run({ p, base: server.baseUrl, mail: server.mail, note: t => notes.push(t) }); record(true, notes.join('; '))
      } catch (error) {
        record(false, [(error as Error).message, ...notes].join('\n    '))
        if (out) await writeFile(`${out}/${browser}-${results.length}.png`, await d.takeScreenshot(), 'base64').catch(() => {})
      }
    }
  } finally { await d.quit(); await server.stop(); await db.drop() }
  if (!only || only.test('crash')) await crash(browser, PORT + 5 + index).then(() => { results.push({ name: 'crash', ok: true, note: '' }); console.log(`✓ ${browser.padEnd(7)} crash: Saved text and offline typing survive the server being killed`) }, e => { results.push({ name: 'crash', ok: false, note: e.message }); console.log(`✗ ${browser.padEnd(7)} crash: ${e.message}`) })
  return { browser, version, results }
}

if (out) await mkdir(out, { recursive: true })
const done = await Promise.all((browsers.length ? browsers : all).map(runBrowser))
for (const { browser, version, results } of done) console.log(`${browser} ${version}: ${results.filter(r => r.ok).length} of ${results.length} passed`)
process.exit(done.every(d => d.results.every(r => r.ok)) ? 0 : 1)
