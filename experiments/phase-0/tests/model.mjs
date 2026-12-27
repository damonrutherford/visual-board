// Compares two ways of storing text when one person moves a line while others type in it.
// Random interleavings, no browser: this isolates the data model from the editor.
import * as Y from 'yjs'
import { addBubble, addItem, moveItem, itemsOf, bubblesOf, textOf } from '../model.mjs'
import { writeFileSync } from 'node:fs'

const RUNS = 2000
let seed = 7
const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n }
const sync = docs => {
  const ups = docs.map(d => Y.encodeStateAsUpdate(d))
  docs.forEach(d => { for (const i of [...ups.keys()].sort(() => rnd(2) - 0.5)) Y.applyUpdate(d, ups[i]) })
}
const fork = (base, n) => Array.from({ length: n }, () => { const d = new Y.Doc(); Y.applyUpdate(d, Y.encodeStateAsUpdate(base)); return d })

function perItem(movers) {
  const base = new Y.Doc()
  const a = addBubble(base, 0, 0, 'A'); addBubble(base, 1, 0, 'B'); addBubble(base, 2, 0, 'C')
  addItem(base, a, 'other'); const id = addItem(base, a, 'START')
  const docs = fork(base, 2 + movers)
  const text = d => itemsOf(d).get(id).get('body').get(0).get(0)
  const typed = []
  for (let k = 0; k < 6; k++) for (const w of [0, 1]) {
    const s = `<${w}${k}>`; typed.push(s)
    // Whole tokens go in at the start or end, so each one can be searched for afterwards.
    text(docs[w]).insert(rnd(2) ? 0 : text(docs[w]).length, s)
    if (rnd(4) === 0) sync(docs)
    if (k === 2 && w) for (let m = 0; m < movers; m++) moveItem(docs[2 + m], id, m ? 'C' : 'B', rnd(2))
  }
  sync(docs); sync(docs)
  const views = docs.map(d => JSON.stringify([...itemsOf(d)].map(([i, m]) => [i, m.get('place'), textOf(m)]).sort()))
  const all = [...itemsOf(docs[0]).values()].map(textOf).join('\n')
  return { all, typed, same: new Set(views).size === 1 }
}

function perBubble(movers) {
  const base = new Y.Doc()
  for (const b of ['A', 'B', 'C']) base.getXmlFragment(b)
  const para = s => { const p = new Y.XmlElement('paragraph'); p.insert(0, [new Y.XmlText(s)]); return p }
  base.getXmlFragment('A').insert(0, [para('other'), para('START')])
  const docs = fork(base, 2 + movers); docs.forEach(d => ['A', 'B', 'C'].forEach(b => d.getXmlFragment(b)))
  const read = p => p.toArray().map(t => t.toDelta().map(x => x.insert).join('')).join('')
  // Follow the line wherever this browser now sees it, as an editor would.
  const find = d => { for (const b of ['A', 'B', 'C']) for (const p of d.getXmlFragment(b).toArray()) if (read(p).includes('START')) return p }
  const typed = []
  for (let k = 0; k < 6; k++) for (const w of [0, 1]) {
    const s = `<${w}${k}>`; const t = find(docs[w])?.get(0)
    if (t) { typed.push(s); t.insert(rnd(2) ? 0 : t.length, s) }
    if (rnd(4) === 0) sync(docs)
    if (k === 2 && w) for (let m = 0; m < movers; m++) {
      const d = docs[2 + m], line = find(d); if (!line) continue
      const s2 = read(line), from = line.parent
      d.transact(() => { from.delete(from.toArray().indexOf(line), 1); d.getXmlFragment(m ? 'C' : 'B').insert(0, [para(s2)]) })
    }
  }
  sync(docs); sync(docs)
  const dump = d => ['A', 'B', 'C'].map(b => d.getXmlFragment(b).toArray().map(read).join('\n')).join('\n')
  return { all: dump(docs[0]), typed, same: new Set(docs.map(dump)).size === 1 }
}

const count = (s, x) => s.split(x).length - 1
const rows = []
for (const [name, run] of [['One text per item, move changes its place', perItem], ['One text per bubble, move cuts and pastes', perBubble]])
  for (const movers of [1, 2]) {
    let lost = 0, dup = 0, diverged = 0
    for (let i = 0; i < RUNS; i++) {
      const r = run(movers)
      if (r.typed.some(t => count(r.all, t) === 0)) lost++
      if (count(r.all, 'START') > 1 || r.typed.some(t => count(r.all, t) > 1)) dup++
      if (!r.same) diverged++
    }
    rows.push({ storage: name, movers, runs: RUNS, runsWithLostText: lost, runsWithDuplicates: dup, runsWhereBrowsersDisagree: diverged })
  }
console.table(rows)
writeFileSync(new URL('../results/model.json', import.meta.url), JSON.stringify(rows, null, 2))
if (rows.slice(0, 2).some(r => r.runsWithLostText || r.runsWithDuplicates || r.runsWhereBrowsersDisagree)) process.exit(1)
