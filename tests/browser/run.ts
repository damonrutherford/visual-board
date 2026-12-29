import { mkdir, writeFile } from 'node:fs/promises'
import { spawn, type ChildProcess } from 'node:child_process'
import { freshDatabase, start, until as wait } from '../integration/helpers'
import { cases, ok, same } from './cases'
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
