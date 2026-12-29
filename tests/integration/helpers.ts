import { mkdtemp, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider'
import pg from 'pg'
import WebSocket from 'ws'
import * as Y from 'yjs'
import { migrate } from '../../src/server/migrate'
import { startServer } from '../../src/server/server'

const ADMIN = process.env.TEST_DATABASE_URL
if (!ADMIN) throw new Error('Set TEST_DATABASE_URL to a PostgreSQL server where tests may create databases.')

export async function freshDatabase() {
  const name = 'vb_test_' + crypto.randomUUID().slice(0, 8)
  const admin = new pg.Client({ connectionString: ADMIN })
  await admin.connect()
  await admin.query(`create database ${name}`)
  await admin.end()
  const url = new URL(ADMIN!)
  url.pathname = '/' + name
  return {
    url: url.href,
    async drop() {
      const c = new pg.Client({ connectionString: ADMIN })
      await c.connect(); await c.query(`drop database ${name} with (force)`); await c.end()
    },
  }
}

export async function start(databaseUrl: string, port: number, { dist, ...extra }: { dist?: string; smtpUrl?: string; rateLimit?: boolean; trustProxy?: boolean } = {}) {
  const pool = new pg.Pool({ connectionString: databaseUrl })
  await migrate(pool); await pool.end()
  const outbox = await mkdtemp(join(tmpdir(), 'vb-mail-'))
  const baseUrl = `http://localhost:${port}`
  const server = await startServer({ databaseUrl, baseUrl, port, secret: 'x'.repeat(40), mailFrom: 'test@example.com', outbox, poolSize: 5, rateLimit: false, trustProxy: false, ...extra }, { dist })
  return { ...server, baseUrl, mail: async () => Promise.all((await readdir(outbox)).sort().map(f => readFile(join(outbox, f), 'utf8'))) }
}

export function person(baseUrl: string) {
  let cookie = ''
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(baseUrl + path, { method, redirect: 'manual', headers: { origin: baseUrl, cookie, ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
    const set = res.headers.getSetCookie()
    if (set.length) cookie = set.map(c => c.split(';')[0]).join('; ')
    return { status: res.status, body: await res.json().catch(() => null), headers: res.headers }
  }
  return {
    call,
    signUp: (email: string) => call('POST', '/api/auth/sign-up/email', { email, name: email.split('@')[0], password: 'correct horse battery' }),
    signIn: (email: string, password = 'correct horse battery') => call('POST', '/api/auth/sign-in/email', { email, password }),
    /** Opens a live board the way a browser does, with this person's cookie. */
    open(board: string, doc = new Y.Doc(), origin = baseUrl) {
      class Socket extends WebSocket { constructor(url: string) { super(url, { headers: { cookie, origin } }) } }
      const socket = new HocuspocusProviderWebsocket({ url: baseUrl.replace('http', 'ws') + '/live', WebSocketPolyfill: Socket as never, delay: 100, minDelay: 100 })
      const state = { synced: false, refused: false, closed: false, messages: [] as { saved?: number; received?: number }[] }
      const provider = new HocuspocusProvider({
        websocketProvider: socket, name: board, document: doc,
        onSynced: () => { state.synced = true }, onAuthenticationFailed: () => { state.refused = true }, onClose: () => { state.closed = true }, onStateless: ({ payload }) => { state.messages.push(JSON.parse(payload)) },
      })
      provider.attach()
      return { doc, state, provider, close: () => { provider.destroy(); socket.destroy() } }
    },
  }
}
export async function until(check: () => unknown, what: string, ms = 4000) {
  const end = Date.now() + ms
  while (!(await check())) { if (Date.now() > end) throw new Error('Timed out: ' + what); await new Promise(r => setTimeout(r, 20)) }
}
