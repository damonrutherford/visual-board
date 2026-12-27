import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import pg from 'pg'
import * as Y from 'yjs'
import { migrate } from '../../src/server/migrate'
import { createBubble, readBoard } from '../../src/shared/model'
import { plain, textOf } from '../../src/shared/richtext'
import { freshDatabase, person, start, until } from './helpers'

const PORT = 36100 + Math.floor(Math.random() * 500)
const me = { id: 'x', name: 'Sam' }
let db: Awaited<ReturnType<typeof freshDatabase>>
let server: Awaited<ReturnType<typeof start>>
beforeAll(async () => { db = await freshDatabase(); server = await start(db.url, PORT) })
afterAll(async () => { await server.stop(); await db.drop() })
const titles = (doc: Y.Doc) => readBoard(doc).bubbles.map(b => textOf(b.items[0]!.body)).sort()
const signedUp = async (email: string) => { const p = person(server.baseUrl); expect((await p.signUp(email)).status).toBe(200); return p }
const newBoard = async (p: ReturnType<typeof person>, name = 'Board') => (await p.call('POST', '/api/boards', { name })).body.id as string

describe('accounts', () => {
  it('refuses short passwords and duplicate or wrong sign-ins', async () => {
    const p = await signedUp('ana@example.com')
    expect((await person(server.baseUrl).call('POST', '/api/auth/sign-up/email', { email: 'b@example.com', name: 'b', password: 'short' })).status).toBe(400)
    expect((await person(server.baseUrl).signUp('ana@example.com')).status).toBeGreaterThanOrEqual(400)
    expect((await person(server.baseUrl).signIn('ana@example.com', 'wrong password')).status).toBe(401)
    expect((await p.call('GET', '/api/boards')).status).toBe(200)
    await p.call('POST', '/api/auth/sign-out', {})
    expect((await p.call('GET', '/api/boards')).status).toBe(401)
  })
  it('resets a password by email and signs out other sessions', async () => {
    const p = await signedUp('reset@example.com')
    await person(server.baseUrl).call('POST', '/api/auth/request-password-reset', { email: 'reset@example.com', redirectTo: server.baseUrl + '/reset' })
    let mail = ''
    await until(async () => (mail = (await server.mail()).find(m => m.includes('reset@example.com') && m.includes('Reset your')) ?? ''), 'reset email')
    const token = mail.match(/reset-password\/([^?\s]+)/)![1]
    expect((await person(server.baseUrl).call('POST', '/api/auth/reset-password', { newPassword: 'a brand new password', token })).status).toBe(200)
    expect((await p.call('GET', '/api/boards')).status).toBe(401)
    expect((await person(server.baseUrl).signIn('reset@example.com', 'a brand new password')).status).toBe(200)
  })
})

describe('private boards', () => {
  it('hides a board from everyone but its owner, on every route', async () => {
    const [ana, ben] = [await signedUp('owner@example.com'), await signedUp('other@example.com')]
    const id = await newBoard(ana)
    for (const who of [ben, person(server.baseUrl)]) for (const [method, path, body] of [['GET', ''], ['PATCH', '', { name: 'x' }], ['DELETE', ''], ['POST', '/restore', {}]] as const) {
      expect([401, 404]).toContain((await who.call(method, `/api/boards/${id}${path}`, body)).status)
    }
    expect((await ben.call('GET', '/api/boards')).body).toEqual([])
    expect((await ana.call('GET', `/api/boards/${id}`)).body.name).toBe('Board')
    for (const who of [ben, person(server.baseUrl)]) {
      const live = who.open(id)
      await until(() => live.state.refused, 'refusal')
      expect(live.state.synced).toBe(false)
      live.close()
    }
  })
  it('refuses writes and live connections that come from another site', async () => {
    const p = await signedUp('origin@example.com')
    expect((await p.call('POST', '/api/boards', { name: 'x' }, { origin: 'https://evil.example' })).status).toBe(403)
    const live = p.open(await newBoard(p), undefined, 'https://evil.example')
    await new Promise(r => setTimeout(r, 400))
    expect(live.state.synced).toBe(false)
    live.close()
  })
  it('checks names, renames, deletes, disconnects and restores', async () => {
    const p = await signedUp('names@example.com')
    for (const name of ['', '   ', 'x'.repeat(121), 7]) expect((await p.call('POST', '/api/boards', { name })).status).toBe(400)
    const id = await newBoard(p)
    expect((await p.call('PATCH', `/api/boards/${id}`, { name: ' New ' })).body.name).toBe('New')
    const live = p.open(id)
    await until(() => live.state.synced, 'sync')
    await p.call('DELETE', `/api/boards/${id}`)
    await until(() => live.state.closed, 'live board to close after deletion')
    expect((await p.call('GET', `/api/boards/${id}`)).status).toBe(404)
    expect((await p.call('GET', '/api/boards')).body[0].deletedAt).toBeTruthy()
    expect((await p.call('POST', `/api/boards/${id}/restore`, {})).status).toBe(200)
    live.close()
  })
  it('stops live writes after signing out', async () => {
    const p = await signedUp('leaver@example.com')
    const id = await newBoard(p)
    const live = p.open(id)
    await until(() => live.state.synced, 'sync')
    await server.pool.query('delete from session where "userId" = (select id from "user" where email = $1)', ['leaver@example.com'])
    await new Promise(r => setTimeout(r, 2100))
    createBubble(live.doc, me, { x: 0, y: 0, runs: plain('too late') })
    await until(() => live.state.closed || live.state.refused, 'the live board to close')
    await new Promise(r => setTimeout(r, 500))
    expect((await server.pool.query('select state from board_documents where board_id = $1', [id])).rows.every(r => { const d = new Y.Doc(); Y.applyUpdate(d, r.state); return titles(d).length === 0 })).toBe(true)
    live.close()
  })
  it('sends protective headers and keeps private answers out of caches', async () => {
    const p = await signedUp('headers@example.com')
    const { headers } = await p.call('GET', '/api/boards')
    expect(headers.get('content-security-policy')).toContain("default-src 'self'")
    expect(headers.get('cache-control')).toBe('no-store')
  })
  it('saves shortcuts, dropping clashes and nonsense', async () => {
    const p = await signedUp('keys@example.com')
    expect((await p.call('PUT', '/api/preferences', { shortcuts: { newBubble: 'b', bogus: 'x' } })).body.shortcuts).toMatchObject({ newBubble: 'b', fit: 'f' })
    expect((await p.call('GET', '/api/preferences')).body.shortcuts.newBubble).toBe('b')
    expect((await p.call('PUT', '/api/preferences', { shortcuts: { newBubble: 'f' } })).body.shortcuts.newBubble).toBe('n')
  })
})

describe('saving', () => {
  it('says "saved" only when the database has the change', async () => {
    const p = await signedUp('save@example.com')
    const id = await newBoard(p)
    const live = p.open(id)
    await until(() => live.state.synced, 'sync')
    createBubble(live.doc, me, { x: 1, y: 2, runs: plain('Kept') })
    await until(() => live.provider.unsyncedChanges === 0, 'server to receive it')
    live.provider.sendStateless('saved?')
    let want = Infinity
    await until(() => { want = live.state.messages.find(m => m.received)?.received ?? Infinity; return want < Infinity }, 'answer')
    await until(() => live.state.messages.some(m => (m.saved ?? 0) >= want), 'saved message')
    // Read the row directly, through a separate connection.
    const client = new pg.Client({ connectionString: db.url })
    await client.connect()
    const { rows } = await client.query('select state from board_documents where board_id = $1', [id])
    await client.end()
    const doc = new Y.Doc()
    Y.applyUpdate(doc, rows[0].state)
    expect(titles(doc)).toEqual(['Kept'])
    live.close()
  })
  it('keeps every board through a restart, including changes made just before it', async () => {
    const p = await signedUp('restart@example.com')
    const id = await newBoard(p)
    const live = p.open(id)
    await until(() => live.state.synced, 'sync')
    createBubble(live.doc, me, { x: 0, y: 0, runs: plain('Last second') })
    await until(() => live.provider.unsyncedChanges === 0, 'server to receive it')
    await server.stop()
    server = await start(db.url, PORT)
    live.close()
    const again = p.open(id)
    await until(() => again.state.synced, 'sync after restart')
    expect(titles(again.doc)).toEqual(['Last second'])
    again.close()
  })
})

it('can undo and redo its migrations', async () => {
  const other = await freshDatabase()
  const pool = new pg.Pool({ connectionString: other.url })
  const tables = async () => (await pool.query("select table_name from information_schema.tables where table_schema = 'public' order by 1")).rows.map(r => r.table_name)
  await migrate(pool)
  const before = await tables()
  await migrate(pool, 'down')
  expect(await tables()).toEqual(['migrations'])
  await migrate(pool)
  expect(await tables()).toEqual(before)
  await pool.end()
  await other.drop()
})

it('slows down password guessing, and a made-up address does not get around it', async () => {
  const other = await freshDatabase()
  for (const trustProxy of [false, true]) {
    const s = await start(other.url, PORT + 600 + Number(trustProxy), { rateLimit: true, trustProxy })
    const guess = async (forwarded: string) => (await person(s.baseUrl).call('POST', '/api/auth/sign-in/email', { email: 'a@example.com', password: 'wrong password' }, { 'x-forwarded-for': forwarded, 'x-visual-board-client-ip': forwarded })).status
    const results: number[] = []
    for (let i = 0; i < 6; i++) results.push(await guess(`198.51.100.${i}, 203.0.113.9`))
    expect(results.slice(0, 3)).toEqual([401, 401, 401])
    expect(results.at(-1)).toBe(429)
    if (trustProxy) expect(await guess('198.51.100.1, 203.0.113.10')).toBe(401)
    await s.stop()
  }
  await other.drop()
})
