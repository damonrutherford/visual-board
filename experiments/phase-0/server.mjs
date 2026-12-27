// Throwaway Phase 0 server: static files plus live sync, saved to disk.
import { Server } from '@hocuspocus/server'
import * as Y from 'yjs'
import { createServer } from 'node:http'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'

const HTTP = Number(process.env.HTTP_PORT ?? 4300), WS = Number(process.env.WS_PORT ?? 4301)
const DATA = process.env.DATA_DIR ?? './data'
const DIST = new URL('./dist/', import.meta.url).pathname
await mkdir(DATA, { recursive: true })
const fileFor = name => join(DATA, encodeURIComponent(name) + '.yjs')

const sync = new Server({
  port: WS, quiet: true, debounce: 300, maxDebounce: 1000,
  async onLoadDocument({ document, documentName }) {
    try { Y.applyUpdate(document, await readFile(fileFor(documentName))) } catch (e) { if (e.code !== 'ENOENT') throw e }
  },
  async onStoreDocument({ document, documentName }) {
    await writeFile(fileFor(documentName), Y.encodeStateAsUpdate(document))
  },
})
await sync.listen()

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf' }
createServer(async (req, res) => {
  const path = normalize(new URL(req.url, 'http://x').pathname).replace(/^\/$/, '/index.html')
  try {
    const body = await readFile(join(DIST, path))
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch { res.writeHead(404).end() }
}).listen(HTTP, () => console.log(`ready http://localhost:${HTTP}`))
