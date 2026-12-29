import { spawn } from 'node:child_process'
import { Builder, Key, type WebDriver } from 'selenium-webdriver'
import chrome from 'selenium-webdriver/chrome.js'
import firefox from 'selenium-webdriver/firefox.js'

export type Browser = 'chrome' | 'firefox' | 'webkit'
const env = process.env

export async function launch(name: Browser, { downloads, profile }: { downloads?: string; profile?: string } = {}): Promise<WebDriver> {
  if (name === 'chrome') {
    const options = new chrome.Options().addArguments('--headless=new', '--no-sandbox', '--window-size=1400,900', '--lang=en-GB')
    if (downloads) options.setUserPreferences({ 'download.default_directory': downloads })
    if (profile) options.addArguments(`--user-data-dir=${profile}`)
    if (env.CHROME_BIN) options.setBinaryPath(env.CHROME_BIN)
    return new Builder().forBrowser('chrome').setChromeOptions(options as chrome.Options).setChromeService(new chrome.ServiceBuilder(env.CHROMEDRIVER)).build()
  }
  if (name === 'firefox') {
    const options = new firefox.Options().addArguments('-headless', '--width=1400', '--height=900')
    if (downloads) options.setPreference('browser.download.folderList', 2).setPreference('browser.download.dir', downloads)
    if (profile) options.addArguments('-profile', profile)
    if (env.FIREFOX_BIN) options.setBinary(env.FIREFOX_BIN)
    return new Builder().forBrowser('firefox').setFirefoxOptions(options).setFirefoxService(new firefox.ServiceBuilder(env.GECKODRIVER)).build()
  }
  // WebKitGTK has Safari's engine but is not Safari. It needs a display, for example from xvfb-run.
  const port = 20_000 + Math.floor(Math.random() * 20_000)
  const driver = spawn('WebKitWebDriver', [`--port=${port}`], { stdio: 'ignore' })
  await sleep(700)
  const d = await new Builder().usingServer(`http://127.0.0.1:${port}`).withCapabilities({
    browserName: 'MiniBrowser', 'webkitgtk:browserOptions': { binary: env.WEBKIT_BIN ?? '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation'] },
  }).build()
  await d.manage().window().setRect({ width: 1400, height: 900 }).catch(() => {})
  const quit = d.quit.bind(d)
  d.quit = async () => { await quit().catch(() => {}); driver.kill() }
  return d
}
export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

export interface BubbleSeen { id: string; x: number; y: number; w: number; h: number; lines: string[]; tag: string | null; ring: string }

/** Acts only through what a person can use: pointer, keyboard and visible controls. */
export class Page {
  constructor(readonly d: WebDriver, readonly name: Browser, readonly base: string) {}
  js = <T,>(code: string, ...args: unknown[]) => this.d.executeScript<T>(code, ...args)
  async until(what: string, check: () => Promise<unknown>, ms = 8000) {
    const end = Date.now() + ms
    let last: unknown
    for (;;) {
      try { if (await check()) return } catch (error) { last = error }
      if (Date.now() > end) throw new Error(`Timed out waiting for ${what}${last ? ` (${last})` : ''}`)
      await sleep(40)
    }
  }
  private find = (label: string) => `
    const want = ${JSON.stringify(label)}, root = document.querySelector('dialog[open]') ?? document
    const seen = [...root.querySelectorAll('button, [role^=menuitem], input, summary, a, label')].filter(e => e.checkVisibility()), text = e => (e.textContent ?? '').replace(/\\s+/g, ' ').trim()
    return seen.find(e => e.getAttribute('aria-label') === want || text(e) === want) ?? seen.find(e => text(e).startsWith(want) && e.matches('[role^=menuitem], label')) ?? null`
  async press(label: string) {
    // Found and measured in one step, because the page may redraw between two.
    let p: { x: number; y: number } | null = null
    await this.until(`"${label}"`, async () => (p = await this.js<{ x: number; y: number } | null>(this.find(label).replace('return', 'const f =') + `; if (!f || f.disabled) return null; f.scrollIntoView({ block: 'nearest' }); const r = f.getBoundingClientRect(); return { x: r.left + Math.min(r.width / 2, 40), y: r.top + r.height / 2 }`)))
    await this.click(p!.x, p!.y)
  }
  has = (label: string) => this.js<boolean>(this.find(label).replace('return', 'const f =') + '; return !!f')
  async click(x: number, y: number, times = 1) {
    const a = this.d.actions({ async: true }).move({ x: Math.round(x), y: Math.round(y), duration: 0 })
    await (times === 2 ? a.doubleClick() : a.click()).perform()
  }
  async drag(from: [number, number], to: [number, number], held?: string) {
    let a = this.d.actions({ async: true }).move({ x: Math.round(from[0]), y: Math.round(from[1]), duration: 0 })
    if (held) a = a.keyDown(held)
    a = a.press().move({ x: Math.round((from[0] + to[0]) / 2), y: Math.round((from[1] + to[1]) / 2), duration: 50 }).move({ x: Math.round(to[0]), y: Math.round(to[1]), duration: 50 }).release()
    if (held) a = a.keyUp(held)
    await a.perform()
  }
  /** Types into whatever has focus. */
  type = async (...keys: string[]) => { await this.d.actions({ async: true }).sendKeys(...keys).perform() }
  chord = async (...keys: string[]) => {
    let a = this.d.actions({ async: true })
    for (const k of keys.slice(0, -1)) a = a.keyDown(k)
    a = a.sendKeys(keys.at(-1)!)
    for (const k of keys.slice(0, -1).reverse()) a = a.keyUp(k)
    await a.perform()
  }
  async paste(text: string, html = '') {
    await this.js(`const t = new DataTransfer(); t.setData('text/plain', arguments[0]); if (arguments[1]) t.setData('text/html', arguments[1])
      const e = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: t })
      if (!e.clipboardData?.getData('text/plain')) Object.defineProperty(e, 'clipboardData', { value: t })
      ;(document.activeElement ?? document.body).dispatchEvent(e)`, text, html)
  }
  board = () => this.js<BubbleSeen[]>(`
    const text = e => (e.innerText ?? '').replace(/\\n$/, '')
    return [...document.querySelectorAll('.bubble')].map(b => { const r = b.querySelector('svg path[data-ring]:not(.halo)').getBoundingClientRect(); return {
      id: b.dataset.bubbleId, x: r.left, y: r.top, w: r.width, h: r.height, ring: b.querySelector('svg path[data-ring]:not(.halo)').getAttribute('d'),
      tag: b.querySelector('.tag')?.textContent ?? null,
      lines: b.getAttribute('aria-owns').split(' ').map(id => { const i = document.getElementById(id); return '>'.repeat(parseInt(i.style.paddingLeft || 0) / 22) + (i.querySelector('.mark.box') ? (i.querySelector('.mark.box').getAttribute('aria-checked') === 'true' ? '[x]' : '[ ]') : i.classList.contains('section') ? '#' : i.querySelector('.mark.plain')?.textContent ?? '') + text(i.querySelector('.text')) }) } })`)
  lines = async () => (await this.board()).map(b => b.lines)
  line = (text: string) => this.js<{ x: number; y: number; w: number; h: number }>(`const i = [...document.querySelectorAll('.item .text')].find(e => e.innerText.trim() === arguments[0]); if (!i) return null; const r = i.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }`, text)
  saved = () => this.until('Saved', () => this.js(`return document.querySelector('.save')?.textContent === 'Saved'`))
  ready = () => this.until('the board', () => this.js(`return !!document.querySelector('.canvas')`), 15_000)
  async reload() { await this.saved(); await this.d.navigate().refresh(); await this.ready(); await sleep(150) }
  async signUp(email: string) {
    await this.d.get(this.base)
    await this.press('Create an account')
    await this.type('Sam Field', Key.TAB, email, Key.TAB, 'correct horse battery', Key.ENTER)
    await this.until('the board list', () => this.js(`return document.querySelector('h1')?.textContent === 'Your boards'`))
  }
  async newBoard(name: string) {
    await this.d.get(this.base)
    await this.until('the board form', () => this.has('New board name'))
    await this.press('New board name')
    await this.type(name, Key.ENTER)
    await this.ready()
    await this.saved()
  }
}
export { Key }
