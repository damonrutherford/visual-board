import { createServer } from 'node:http'
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import type { WebDriver } from 'selenium-webdriver'
import * as Y from 'yjs'
import { writeBackup } from '../../src/client/backup'
import * as m from '../../src/shared/model'
import { cases, ok, overlapping, same } from './cases'
import { Key, launch, Page, sleep, type Browser } from './harness'

/*
 * Runs the built web version from a plain file server that behaves like GitHub Pages: files only, under /visual-board/.
 *   npm run build:web && npm run test:web -- chrome backup
 */
const all: Browser[] = ['chrome', 'firefox', 'webkit']
const args = process.argv.slice(2)
const browsers = all.filter(b => args.includes(b))
const pattern = args.find(a => !all.includes(a as Browser))
const only = pattern ? new RegExp(pattern) : null

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' }
const asked: string[] = []
const server = createServer(async (req, res) => {
  const path = normalize(new URL(req.url!, 'http://x').pathname)
  asked.push(`${req.method} ${path}`)
  const file = path.startsWith('/visual-board/') ? path.slice(14) || 'index.html' : null
  const data = file && await readFile(join('dist-web', file)).catch(() => null)
  if (data) res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(data)
  else res.writeHead(404).end('Not found')
})
await new Promise<void>(r => server.listen(0, 'localhost', r))
const base = `http://localhost:${(server.address() as AddressInfo).port}/visual-board/`

const atList = (p: Page) => p.until('the board list', () => p.js(`return document.querySelector('h1')?.textContent === 'Your boards'`))
const toast = (p: Page, words: string) => p.until(words, () => p.js(`return document.querySelector('.toasts').textContent.includes(arguments[0])`, words))
const openFile = async (p: Page, path: string) => { await (await p.d.findElement({ css: 'input[type=file]' })).sendKeys(path) }
const openBoard = async (p: Page, name: string) => {
  const at = await p.js<{ x: number; y: number } | null>(`const a = [...document.querySelectorAll('.list a')].find(a => a.textContent.startsWith(arguments[0])), r = a?.getBoundingClientRect(); return r ? { x: r.left + 20, y: r.top + 10 } : null`, name)
  ok(`${name} should be listed`, at); await p.click(at!.x, at!.y); await p.ready()
}
const listed = (p: Page, name: string) => p.until(name, () => p.js(`return [...document.querySelectorAll('.list a')].some(a => a.textContent.startsWith(arguments[0]))`, name))
const newTab = async (d: WebDriver, url: string) => { await d.switchTo().newWindow('tab'); await d.get(url) }

interface Own { p: Page; downloads: string; browser: Browser }
const own: [string, (x: Own) => Promise<void>][] = [
  ['web: opens straight on the boards with no sign-in, and a board address works when opened directly', async ({ p }) => {
    await p.d.get(base); await atList(p); ok('No sign-in or sign-out', !(await p.has('Sign out')) && !(await p.has('Sign in')))
    await p.newBoard('Direct'); await p.type('n'); await p.type('Hello', Key.ESCAPE); await p.saved()
    const url = await p.d.getCurrentUrl(); ok(url, url.startsWith(base + '#/board/'))
    await p.d.get('about:blank'); await p.d.get(url); await p.ready(); same('Text', await p.lines(), [['Hello']])
    await p.d.navigate().back(); await sleep(200); await p.d.get(base); await atList(p)
    await listed(p, 'Direct'); await openBoard(p, 'Direct'); await p.d.navigate().back(); await atList(p)
    await p.d.get(base + '#/board/' + crypto.randomUUID()); await p.d.navigate().refresh()
    await p.until('a clear refusal', () => p.js(`return document.querySelector('h1')?.textContent === 'Cannot open this board'`))
  }],
  ['web: a name given once is used on answers and is remembered', async ({ p }) => {
    await p.d.get(base); await atList(p); await p.press('Your name'); await p.type('Sam Field', Key.ENTER); await sleep(200)
    await p.newBoard('Named'); await p.type('n'); await p.type('Top', Key.ENTER, 'Which date?'); await p.chord(Key.CONTROL, '.'); await p.press('Question'); await sleep(80)
    await p.press('Add answer'); await p.type('12 May', Key.ENTER); await p.reload()
    ok('The answer should show the name', /12 May\s+Sam Field/.test(await p.js<string>(`return document.querySelector('.world').innerText`)))
  }],
  ['web: two tabs on one board keep each other’s work, and both survive a reload', async ({ p }) => {
    await p.newBoard('Two tabs'); await p.type('n'); await p.type('First', Key.ESCAPE); await p.saved()
    const [url, first] = [await p.d.getCurrentUrl(), await p.d.getWindowHandle()]
    await newTab(p.d, url); await p.ready(); await p.until('the first bubble', async () => (await p.board()).length === 1)
    await p.js(`document.querySelector('.canvas').focus()`); await p.type('n'); await p.type('Second', Key.ESCAPE); await p.saved()
    const second = await p.d.getWindowHandle(); await p.d.switchTo().window(first)
    await p.until('the second bubble to arrive', async () => (await p.board()).length === 2)
    await p.js(`document.querySelector('.canvas').focus()`); await p.type('n'); await p.type('Third', Key.ESCAPE); await p.reload()
    same('After a reload', (await p.lines()).map(l => l.join()).sort(), ['First', 'Second', 'Third'])
    await p.press('Your boards'); await p.press('Delete Two tabs'); await p.press('Delete'); await sleep(200)
    await p.d.switchTo().window(second); await p.js(`document.querySelector('.canvas').focus()`); await p.type('n'); await p.type('Late')
    await p.until('the other tab to say the board has gone', () => p.js(`return /no longer available/.test(document.body.innerText)`))
    await p.d.close(); await p.d.switchTo().window(first)
    // Put back, so that later cases start with no deleted boards.
    await p.press('Deleted boards (1)'); await p.press('Restore Two tabs'); await listed(p, 'Two tabs')
  }],
  ['web: a long session is joined into one record when reopened, with nothing lost', async ({ p }) => {
    await p.newBoard('Long'); await p.type('n'); let want = ''
    for (let i = 0; i < 70; i++) { await p.type('ab'); want += 'ab'; await sleep(12) }
    await p.type(Key.ESCAPE); await p.saved()
    const id = (await p.d.getCurrentUrl()).split('/').at(-1)
    const records = () => p.d.executeAsyncScript<number>(`const done = arguments[1]; indexedDB.open('visual-board').onsuccess = e => { const db = e.target.result, r = db.transaction('changes').objectStore('changes').index('board').count(arguments[0]); r.onsuccess = () => { db.close(); done(r.result) } }`, id)
    const before = await records(); ok(`More than 50 records are needed for this test, found ${before}`, before > 50)
    await p.reload(); await p.reload(); ok('Records should be joined', (await records()) < 5); same('Text', await p.lines(), [[want]])
  }],
  ['web: when the browser refuses to save, the page says so, keeps the text and saves once it can', async ({ p }) => {
    await p.newBoard('Full'); await p.type('n'); await p.type('Before')
    await p.saved(); await p.js(`window.__add = IDBObjectStore.prototype.add; IDBObjectStore.prototype.add = () => { throw new DOMException('full', 'QuotaExceededError') }`)
    await p.type(' and after'); await p.until('a warning', () => p.js(`return /Not saved/.test(document.querySelector('.save').textContent)`))
    await p.js(`IDBObjectStore.prototype.add = window.__add`); await p.saved(); await p.reload(); same('Text', await p.lines(), [['Before and after']])
  }],
  ['web: a backup is downloaded and opens in another browser with nothing in it, then combines on a second opening', async ({ p, downloads, browser }) => {
    await p.newBoard('Moving house'); await p.paste('# Kitchen\n- [ ] Pack plates\n# Garden\n- Shed'); await p.press('Several bubbles'); await p.press('Add'); await p.until('two', async () => (await p.board()).length === 2)
    await p.type(Key.ESCAPE); await p.saved(); await p.press('Your boards'); await atList(p); await p.press('Save a backup')
    // WebKitGTK offers no choice of folder and saves in the home folder.
    const from = browser === 'webkit' ? homedir() : downloads
    let file = ''; await p.until('the download', async () => (file = (await readdir(from)).find(f => /^visual-board-backup-\d{4}-\d\d-\d\d\.json$/.test(f)) ?? ''), 15_000)
    await sleep(300); const path = join(downloads, file)
    if (from !== downloads) { await cp(join(from, file), path); await rm(join(from, file)) }
    const other = new Page(await launch(browser), browser, base)
    try {
      await other.d.get(base); await atList(other); ok('The other browser starts empty', await other.js(`return document.body.innerText.includes('You have no boards yet')`))
      const bad = join(downloads, 'holiday.json'); await writeFile(bad, '{"hello":1}'); await openFile(other, bad); await toast(other, 'not a Visual Board backup')
      await openFile(other, path); await toast(other, 'opened from the backup'); await listed(other, 'Moving house'); await openBoard(other, 'Moving house')
      same('Restored', (await other.lines()).sort(), [['Garden', '•Shed'], ['Kitchen', '[ ]Pack plates']])
      await other.js(`document.querySelector('.canvas').focus()`); await other.type('n'); await other.type('Newer', Key.ESCAPE); await other.saved(); await other.press('Your boards'); await atList(other)
      await openFile(other, path); await toast(other, 'both sets of changes were kept'); await listed(other, 'Moving house'); await openBoard(other, 'Moving house')
      await other.until('all three bubbles', async () => (await other.board()).length === 3)
    } finally { await other.d.quit() }
  }],
  ['web: a board from before bubbles kept apart opens, is sorted out once, and can be put back', async ({ p, downloads }) => {
    // Written the way version 1 wrote it: no colours, arrows or settings, and bubbles on top of each other.
    const doc = new Y.Doc(), me = { id: 'x', name: 'Sam' }
    m.metaMap(doc).set('schema', 1)
    ;[['Old one', 0, 0], ['Old two', 40, 20], ['Old three', 60, 40], ['Far away', 700, 0]].forEach(([t, x, y], i) => { const { bubble, heading } = m.createBubble(doc, me, { x: Number(x), y: Number(y), at: 1000 + i, runs: [{ text: String(t) }], ...(i ? {} : { category: 'red' as const }) }); m.addLines(doc, me, bubble, heading, [{ depth: 0, runs: [{ text: 'a line' }] }]) })
    const path = join(downloads, 'old.json'); await writeFile(path, writeBackup([{ id: crypto.randomUUID(), name: 'Old board', data: Y.encodeStateAsUpdate(doc) }]))
    await p.d.get(base); await atList(p); await openFile(p, path); await listed(p, 'Old board'); await openBoard(p, 'Old board'); await toast(p, 'moved apart')
    same('Text', (await p.lines()).map(l => l.join()).sort(), ['Far away,a line', 'Old one,a line', 'Old three,a line', 'Old two,a line']); same('Overlaps', overlapping(await p.board()), [])
    await p.press('Undo'); await sleep(150); same('Undo puts them all back', overlapping(await p.board()).length, 3)
    await p.reload(); await toast(p, 'moved apart'); await p.reload(); await sleep(300); same('Settled', overlapping(await p.board()), []); ok('Nothing more to say', !(await p.js<string>(`return document.querySelector('.toasts').textContent`)).includes('moved apart'))
  }],
]

/** Boards must outlive the browser itself, including one that is killed just after the page says Saved. */
async function restart(browser: Browser) {
  const profile = await mkdtemp(join(tmpdir(), 'vb-profile-')), copy = profile + '-copy'
  let d = await launch(browser, { profile })
  try {
    let p = new Page(d, browser, base)
    await p.newBoard('Lasting'); await p.type('n'); await p.type('Still here', Key.ESCAPE); await p.saved()
    const url = await d.getCurrentUrl()
    // A copy taken while the browser is running holds only what has reached the disk, as after a crash.
    await cp(profile, copy, { recursive: true, filter: f => !/Singleton|lock$/.test(f) }); await d.quit()
    d = await launch(browser, { profile: copy }); p = new Page(d, browser, base)
    await d.get(url); await p.ready(); same('After a crash', await p.lines(), [['Still here']])
  } finally { await d.quit().catch(() => {}); await rm(profile, { recursive: true, force: true }); await rm(copy, { recursive: true, force: true }) }
}

async function runBrowser(browser: Browser) {
  const downloads = await mkdtemp(join(tmpdir(), 'vb-down-'))
  const d = await launch(browser, { downloads }), p = new Page(d, browser, base), version = (await d.getCapabilities()).getBrowserVersion()
  const results: boolean[] = []
  const attempt = async (name: string, run: (notes: string[]) => Promise<void>) => {
    if (only && !only.test(name)) return
    const notes: string[] = []
    try { await run(notes); results.push(true); console.log(`✓ ${browser.padEnd(7)} ${name}${notes.length ? `\n    ${notes.join('; ')}` : ''}`) } catch (error) {
      results.push(false); console.log(`✗ ${browser.padEnd(7)} ${name}\n    ${(error as Error).message}`)
      if (process.env.SCREENSHOTS) await writeFile(`${process.env.SCREENSHOTS}/web-${browser}-${results.length}.png`, await d.takeScreenshot(), 'base64').catch(() => {})
    }
  }
  try {
    for (const [name, run] of own) await attempt(name, () => run({ p, downloads, browser }))
    await d.get(base); await atList(p); await p.js(`const i = document.querySelector('.who input'); i.focus(); i.select()`); await p.type('Sam Field', Key.ENTER); await sleep(200)
    for (const [name, run] of cases) await attempt(name, async notes => { await p.newBoard('Test'); await p.js(`document.querySelector('.canvas').focus()`); await run({ p, base, mail: async () => [], note: t => notes.push(t) }) })
    if (browser !== 'webkit') await attempt('web: boards survive the browser being killed just after Saved', () => restart(browser))
  } finally { await d.quit(); await rm(downloads, { recursive: true, force: true }) }
  console.log(`${browser} ${version}: ${results.filter(Boolean).length} of ${results.length} passed`)
  return results.every(Boolean)
}
const passed: boolean[] = []
for (const b of browsers.length ? browsers : all) passed.push(await runBrowser(b))
const odd = [...new Set(asked)].filter(a => !/^GET \/visual-board\/($|assets\/|fonts\/|icon\.svg$)/.test(a) && a !== 'GET /favicon.ico')
console.log(odd.length ? `✗ Unexpected requests: ${odd.join(', ')}` : `✓ ${asked.length} requests, all for the page's own files`)
process.exit(passed.every(Boolean) && !odd.length ? 0 : 1)
