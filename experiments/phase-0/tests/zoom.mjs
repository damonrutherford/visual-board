// Real clicks, drags and typing inside a bubble at three zoom levels in three engines.
import { open, server, load, js, until, charPoint, clickAt } from './browser.mjs'
import { Key } from 'selenium-webdriver'
import { writeFileSync } from 'node:fs'
const TEXT = 'Café notes: naïve résumé for Zoë', s = await server()

async function run(name) {
  const d = await open(name), out = []
  try {
    for (const zoom of [0.5, 1, 2]) {
      const c = {}
      await load(d, s.url(`board=${name}${zoom}&zoom=${zoom}`))
      await js(d, `vb.addBubble(40,40,'A');vb.addItem('A','Heading','h');vb.addItem('A',arguments[0],'t');vb.addItem('A','Last line','z')`, TEXT)
      await until(d, `return vb.editors.size===3`, 'items'); await new Promise(r => setTimeout(r, 250))
      const sel = () => js(d, `return vb.sel('t')`), at = (i, f) => charPoint(d, 't', i).then(p => ({ x: Math.round(p.x + p.w * f), y: Math.round(p.y), w: p.w }))
      let ok = 0; const misses = []
      const spots = [0, 3, 4, 7, 12, 14, 19, 23, 28, 31]
      for (const i of spots) { const p = await at(i, 0.2); await clickAt(d, p.x, p.y); const [a, b] = await sel(); a === b && a === i ? ok++ : misses.push([i, a, b, +p.w.toFixed(1)]) }
      c.clicksOnTarget = `${ok}/${spots.length}`; c.clicks = ok === spots.length; if (misses.length) c.misses = misses
      const m = await at(14, 0.5)
      await d.actions({ async: true }).move({ x: m.x, y: m.y, duration: 0 }).doubleClick().perform()
      const w = await sel(); c.doubleClickSelectsWord = TEXT.slice(...w).trim() === 'naïve'
      const p1 = await at(6, 0.1), p2 = await at(16, 0.1)
      await d.actions({ async: true }).move({ x: p1.x, y: p1.y, duration: 0 }).press().move({ x: p2.x, y: p2.y, duration: 60 }).release().perform()
      c.dragSelects = JSON.stringify(await sel()) === '[6,16]'; if (!c.dragSelects) c.dragGot = await sel()
      await js(d, `vb.editors.get('t').editor.commands.focus('end')`); await until(d, `return vb.focused('t')`, 'focus')
      await d.actions({ async: true }).sendKeys(' éüñ漢字').perform()
      c.accentsTyped = await js(d, `return vb.text('t')`) === TEXT + ' éüñ漢字'
      if (name === 'chrome') { // Only Chrome can drive a real input-method composition from a test.
        await d.sendDevToolsCommand('Input.imeSetComposition', { text: 'に', selectionStart: 1, selectionEnd: 1 })
        await js(d, `vb.move('t','A',0)`) // a colleague moves the line half way through a composed character
        await d.sendDevToolsCommand('Input.imeSetComposition', { text: 'にほ', selectionStart: 2, selectionEnd: 2 })
        await d.sendDevToolsCommand('Input.insertText', { text: '日本' })
        c.composedInputSurvivesMove = await js(d, `return vb.text('t')`) === TEXT + ' éüñ漢字日本'; await js(d, `vb.move('t','A',1)`)
      }
      await js(d, `vb.editors.get('t').editor.commands.setTextSelection(6)`)
      await d.actions({ async: true }).sendKeys(Key.ENTER).perform()
      const lines = await js(d, `return vb.snapshot().A`)
      c.enterSplitsLine = lines.length === 4 && lines[1] === TEXT.slice(0, 5) && lines[2].startsWith(TEXT.slice(5))
      await new Promise(r => setTimeout(r, 120)); await d.actions({ async: true }).sendKeys(Key.ARROW_UP).perform(); await new Promise(r => setTimeout(r, 120))
      c.arrowMovesToLineAbove = await js(d, `return vb.focused('t')`)
      // Known cost of one editor per line: can an ordinary drag select across two lines?
      const q1 = await charPoint(d, 'h', 2), q2 = await charPoint(d, 'z', 4)
      await d.actions({ async: true }).move({ x: Math.round(q1.x), y: Math.round(q1.y), duration: 0 }).press().move({ x: Math.round(q2.x), y: Math.round(q2.y), duration: 80 }).release().perform()
      const got = await js(d, `return getSelection().toString()`); c.info_dragAcrossLines = got.includes('Last') && got.includes('ading') ? 'selects' : 'does not select'
      if (zoom === 2) writeFileSync(new URL(`../results/zoom-${name}.png`, import.meta.url), await d.takeScreenshot(), 'base64')
      out.push({ browser: name, zoom, ...c })
    }
  } finally { await d.quit() }
  return out
}
const res = (await Promise.all(['chrome', 'firefox', 'webkit'].map(run))).flat(); await s.stop()
for (const r of res) console.log(Object.values(r).includes(false) ? 'FAIL' : 'pass', JSON.stringify(r))
writeFileSync(new URL('../results/zoom.json', import.meta.url), JSON.stringify(res, null, 2)); process.exit(res.some(r => Object.values(r).includes(false)) ? 1 : 0)
