// Types 40 lines into one bubble on a 100-bubble board, checking the ring after every line.
import { open, server, load, js, until } from './browser.mjs'
import { Key } from 'selenium-webdriver'
import { writeFileSync } from 'node:fs'
const WORDS = ['Budget', 'Ask Zoë about the venue and the catering order', 'Größe prüfen', 'Superlongunbrokenwordwithoutanyspacesinitatallok', 'Next steps?', '14 March', 'Draft copy for the homepage banner', 'OK']
const s = await server()
const CHECK = `
  const path=vb.ring('A'), m=path.getScreenCTM().inverse(); let out=0,n=0,area=0
  for(const e of document.querySelectorAll('.item[data-bubble=A]')){ const w=document.createTreeWalker(e,NodeFilter.SHOW_TEXT); let t
    while((t=w.nextNode())){ const r=document.createRange(); r.selectNodeContents(t); for(const b of r.getClientRects()) for(const [x,y] of [[b.left,b.top],[b.right,b.top],[b.left,b.bottom],[b.right,b.bottom]]){ n++; if(!path.isPointInFill(new DOMPoint(x,y).matrixTransform(m))) out++ } } }
  const h=vb.editors.get('h').el.getBoundingClientRect(), b=path.getBBox()
  return {n,out,x:h.left+scrollX+document.body.scrollLeft,y:h.top+scrollY+document.body.scrollTop,scrolled:scrollY>0||document.body.scrollTop>0||document.documentElement.scrollTop>0,font:getComputedStyle(vb.editors.get('h').el).fontSize,ratio:b.width/b.height,items:vb.snapshot().A.length}`

async function run(browser, style, live) {
  const d = await open(browser)
  try {
    await load(d, s.url(`board=${browser}${style}${live}&style=${style}&zoom=0.6${live ? '&live=A' : ''}`))
    await js(d, `vb.addBubble(200,60,'A');vb.addItem('A','Ideas','h');for(let i=0;i<99;i++){const b=vb.addBubble(700+(i%11)*420,(i/11|0)*330,'b'+i);vb.addItem(b,'Topic '+i);for(let k=0;k<4;k++)vb.addItem(b,'Item '+k+' with some text')}`)
    await until(d, `return document.querySelectorAll('.item').length===496`, 'board', 20000); await new Promise(r => setTimeout(r, 400))
    await js(d, `window.lat=[];addEventListener('keydown',e=>{const t=performance.now();requestAnimationFrame(()=>{const c=new MessageChannel();c.port1.onmessage=()=>lat.push(performance.now()-t);c.port2.postMessage(0)})},true);vb.editors.get('h').editor.commands.focus('end')`)
    await until(d, `return vb.focused('h')`, 'focus')
    const first = await js(d, CHECK), shapes = [first.ratio]; let pageScrolled = false, outside = first.out, corners = first.n, moved = 0, items = 1
    for (let i = 1; i < 40; i++) {
      await d.actions({ async: true }).sendKeys(Key.ENTER).perform(); await new Promise(r => setTimeout(r, 25))
      // Lines 1-29 go in fast to build the bubble. Lines 30-39 are timed at a quick human pace (about 25 keys a second).
      if (i === 30) await js(d, 'lat.length=0')
      if (i < 30) await d.actions({ async: true }).sendKeys(WORDS[i % WORDS.length]).perform()
      else { let a = d.actions({ async: true }); for (const ch of WORDS[i % WORDS.length]) a = a.sendKeys(ch).pause(40); await a.perform() }
      await new Promise(r => setTimeout(r, 25))
      const c = await js(d, CHECK); outside += c.out; corners += c.n; items = c.items; pageScrolled ||= c.scrolled; shapes.push(c.ratio)
      if (Math.abs(c.x - first.x) > 0.5 || Math.abs(c.y - first.y) > 0.5 || c.font !== first.font) moved++
    }
    const lat = (await js(d, 'return lat')).sort((a, b) => a - b), pc = p => +lat[Math.floor(lat.length * p)].toFixed(1)
    if (browser === 'chrome') { await js(d, 'vb.setZoom(0.5)'); await new Promise(r => setTimeout(r, 200)); writeFileSync(new URL(`../results/ring-${style}.png`, import.meta.url), await d.takeScreenshot(), 'base64') }
    const typed = (await js(d, 'return vb.snapshot().A')).slice(1).every((t, i) => t === WORDS[(i + 1) % WORDS.length])
    return { browser, style, otherBubbles: live ? 'plain text' : 'live editors', items, pageScrolled, textCornersChecked: corners, cornersOutsideRing: outside, stepsWhereTextJumped: moved, allTextTyped: typed, keys: lat.length, medianMs: pc(0.5), p95Ms: pc(0.95), over50ms: lat.filter(x => x > 50).length, maxMs: pc(0.9999), widthToHeightAtOneLine: +shapes[0].toFixed(2), at40: +shapes[39].toFixed(2) }
  } finally { await d.quit() }
}
const res = [], only = process.argv[2]
// One browser at a time, so that timings are not competing with each other.
const PLAN = { live: [['chrome', 'default', false]], styles: [['chrome', 'default', true], ['chrome', 'whiteboard', true], ['chrome', 'sketchbook', true]], engines: [['firefox', 'default', true], ['webkit', 'default', true]] }
for (const c of only ? PLAN[only] : Object.values(PLAN).flat()) res.push(await run(...c))
await s.stop(); console.table(res)
writeFileSync(new URL(`../results/ring${only ? '-' + only : ''}.json`, import.meta.url), JSON.stringify(res, null, 2))
process.exit(res.some(r => r.cornersOutsideRing || r.stepsWhereTextJumped || !r.allTextTyped || (r.otherBubbles === 'plain text' && r.p95Ms > 50)) ? 1 : 0)
