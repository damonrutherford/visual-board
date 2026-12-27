// Three real browsers on one board. Two people type in the same line while a third
// moves it to another bubble. One typist drops offline, keeps typing and reconnects.
// Then every page reloads, the server restarts, and a fresh browser opens the board.
import { open, server, load, js, until } from './browser.mjs'
import { writeFileSync } from 'node:fs'

const ROUNDS = 7, PAIRS = [['chrome', 'firefox', 'webkit'], ['webkit', 'chrome', 'firefox']]
const sleep = ms => new Promise(r => setTimeout(r, ms))
const A = 'abcdefghijkl', B = 'ABCDEFGHIJKL', mid = 6
const order = (hay, set) => [...hay].filter(c => set.includes(c)).join('')

async function rounds([one, two, mover]) {
  const s = await server(), [d1, d2, d3] = await Promise.all([one, two, mover].map(open)), all = [d1, d2, d3], out = []
  try {
    for (let r = 0; r < ROUNDS; r++) {
      const url = s.url('board=round' + r), checks = {}
      await Promise.all(all.map(d => load(d, url)))
      await js(d3, `vb.addBubble(60,60,'L');vb.addBubble(560,60,'R');vb.addItem('L','Left','lh');vb.addItem('R','Right','rh');vb.addItem('L','# ','line')`)
      await Promise.all(all.map(d => until(d, `return !!vb.editors.get('line')`, 'line arrives')))
      const focus = d => js(d, `vb.editors.get('line').editor.commands.focus('end')`)
      await Promise.all([focus(d1), focus(d2)])
      // Tiptap's focus command waits for the next frame, so a letter typed at once can be missed.
      await Promise.all([d1, d2].map(d => until(d, `return vb.focused('line')`, 'caret in line')))
      const offline = r % 2 === 1
      const type = async (d, chars) => { for (const c of chars) await d.actions({ async: true }).sendKeys(c).perform() }
      const move = async () => { for (const b of ['R', 'L', 'R']) { await sleep(60); await js(d3, `vb.move('line','${b}',1)`) } }
      await Promise.all([type(d1, A.slice(0, mid)), type(d2, B.slice(0, mid)), move()])
      if (offline) await js(d2, 'vb.offline()')
      await Promise.all([type(d1, A.slice(mid)), type(d2, B.slice(mid)), move()])
      if (offline) { checks.unsavedWhileOffline = (await js(d2, 'return vb.pending()')) > 0; await js(d2, 'vb.online()') }
      const snap = d => js(d, 'return JSON.stringify([vb.snapshot(),[...document.querySelectorAll(".item")].map(e=>[e.dataset.id,e.dataset.bubble,e.textContent]),[...document.querySelectorAll(".item")].map(e=>e.dataset.id).join()])')
      let v; const end = Date.now() + 8000
      do { await sleep(80); v = await Promise.all(all.map(snap)) } while ((new Set(v.map(x => JSON.stringify(JSON.parse(x)[0]))).size > 1 || v[0].length < 40 || ![...A, ...B].every(c => JSON.parse(v[0])[0].R?.[1]?.includes(c))) && Date.now() < end)
      // Page order of item elements depends on arrival order and carries no meaning, so compare them sorted.
      const domOrder = v.map(x => JSON.parse(x)[2]), clean = x => { const [data, dom] = JSON.parse(x); return JSON.stringify([data, dom.sort()]) }
      v = v.map(clean); if (new Set(domOrder).size > 1) checks.note = 'element order differed: ' + [...new Set(domOrder)].join(' / ')
      if (new Set(v).size > 1) console.log('DIFFERENT VIEWS', v)
      const line = JSON.parse(v[0])[0].R?.[1] ?? ''
      checks.sameOnAllThree = new Set(v).size === 1
      checks.everyLetterOnce = [...A, ...B].every(c => line.split(c).length === 2) && line.length === 2 + A.length + B.length
      checks.firstTypistInOrder = order(line, A) === A; checks.secondTypistInOrder = order(line, B) === B
      checks.lineExistsOnce = JSON.stringify(JSON.parse(v[0])[0]).split('# ').length === 2
      checks.caretKept = await js(d1, `return vb.focused('line')`) && await js(d2, `return vb.focused('line')`)
      await Promise.all(all.map(d => until(d, 'return vb.pending()===0', 'saved')))
      await Promise.all(all.map(d => load(d, url)))
      checks.sameAfterReload = (await Promise.all(all.map(snap))).every(x => clean(x) === v[0])
      out.push({ typists: `${one} + ${two}`, mover, round: r + 1, offline, line, ...checks, _v: v[0] })
    }
    // Restart the server and check that saved boards come back in a browser that never saw them.
    await sleep(1200); await s.stop('SIGTERM'); await server(s)
    const fresh = await open(one)
    for (const o of out) {
      await load(fresh, s.url('board=round' + (o.round - 1)))
      o.sameAfterServerRestart = JSON.stringify(await js(fresh, 'return vb.snapshot()')) === JSON.stringify(JSON.parse(o._v)[0]); delete o._v
    }
    await fresh.quit()
  } finally { await Promise.all(all.map(d => d.quit())); await s.stop() }
  return out
}
const res = (await Promise.all(PAIRS.map(rounds))).flat()
for (const r of res) { const bad = Object.entries(r).filter(([k, v]) => v === false && k !== 'offline').map(([k]) => k); console.log(bad.length ? 'FAIL' : 'pass', r.typists, 'round', r.round, r.offline ? 'offline' : '', r.line, bad.join(',')) }
writeFileSync(new URL(`../results/collab${process.argv[2] ?? ''}.json`, import.meta.url), JSON.stringify(res, null, 2))
process.exit(res.some(r => Object.entries(r).some(([k, v]) => v === false && k !== 'offline')) ? 1 : 0)
