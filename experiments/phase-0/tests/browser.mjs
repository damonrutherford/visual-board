// Starts each browser through its own WebDriver, and a throwaway copy of the server.
import { Builder } from 'selenium-webdriver'
import chrome from 'selenium-webdriver/chrome.js'
import firefox from 'selenium-webdriver/firefox.js'
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const E = process.env
export async function open(name) {
  let d
  if (name === 'chrome') {
    const o = new chrome.Options().addArguments('--headless=new', '--no-sandbox', '--window-size=1400,1000')
    if (E.CHROME_BIN) o.setChromeBinaryPath(E.CHROME_BIN)
    d = await new Builder().forBrowser('chrome').setChromeOptions(o).setChromeService(new chrome.ServiceBuilder(E.CHROMEDRIVER)).build()
  } else if (name === 'firefox') {
    const o = new firefox.Options().addArguments('-headless', '--width=1400', '--height=1000')
    if (E.FIREFOX_BIN) o.setBinary(E.FIREFOX_BIN)
    d = await new Builder().forBrowser('firefox').setFirefoxOptions(o).setFirefoxService(new firefox.ServiceBuilder(E.GECKODRIVER)).build()
  } else {
    // WebKitGTK shares Safari's engine but is not Safari. Needs a display, e.g. xvfb-run.
    const port = 20000 + Math.floor(Math.random() * 20000)
    const p = spawn('WebKitWebDriver', [`--port=${port}`], { stdio: 'ignore' })
    await new Promise(r => setTimeout(r, 700))
    d = await new Builder().usingServer(`http://127.0.0.1:${port}`).withCapabilities({
      browserName: 'MiniBrowser', 'webkitgtk:browserOptions': { binary: E.WEBKIT_BIN ?? '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation'] },
    }).build()
    await d.manage().window().setRect({ width: 1400, height: 1000 }).catch(() => {})
    const quit = d.quit.bind(d); d.quit = async () => { await quit().catch(() => {}); p.kill() }
  }
  return d
}

let next = 4400 + Math.floor(Math.random() * 400) * 4
export async function server(prev) {
  const s = prev ?? { http: next++, ws: next++, data: mkdtempSync(join(tmpdir(), 'vb-')) }
  s.proc = spawn('node', [new URL('../server.mjs', import.meta.url).pathname], { env: { ...E, HTTP_PORT: s.http, WS_PORT: s.ws, DATA_DIR: s.data }, stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((r, j) => { s.proc.stdout.once('data', r); s.proc.once('exit', c => j(new Error('server exit ' + c))) })
  s.stop = sig => new Promise(r => { s.proc.once('exit', r); s.proc.kill(sig) })
  s.url = p => `http://localhost:${s.http}/?ws=${s.ws}&${p}`
  return s
}
export const js = (d, code, ...a) => d.executeScript(code, ...a)
export async function until(d, code, what, ms = 8000, ...a) {
  const end = Date.now() + ms
  for (;;) { if (await js(d, code, ...a)) return; if (Date.now() > end) throw new Error('timed out: ' + what); await new Promise(r => setTimeout(r, 40)) }
}
export async function load(d, url) { await d.get(url); await until(d, 'return !!window.vb && vb.ready()', 'page ready', 15000) }
/** Real mouse click at a character position. `frac` picks a point inside the character box. */
export const charPoint = (d, id, i) => js(d, `
  const el=vb.editors.get(arguments[0]).el, w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT); let n,i=arguments[1]
  while((n=w.nextNode())){ if(i<n.length){const r=document.createRange();r.setStart(n,i);r.setEnd(n,i+1);const b=r.getBoundingClientRect();return {x:b.left,y:b.top+b.height/2,w:b.width,h:b.height}} i-=n.length }`, id, i)
export async function clickAt(d, x, y) { await d.actions({ async: true }).move({ x: Math.round(x), y: Math.round(y), duration: 0 }).click().perform() }
