import { getConnInfo } from '@hono/node-server/conninfo'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import { secureHeaders } from 'hono/secure-headers'
import type pg from 'pg'
import { RECOVERY_DAYS } from '../shared/model'
import { cleanShortcuts } from '../shared/shortcuts'
import { CLIENT_IP, type Auth } from './auth'
import type { Config } from './config'
import type { Live } from './live'

const body = async (c: Context): Promise<Record<string, unknown>> => {
  const value: unknown = await c.req.json().catch(() => null)
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
}
const boardName = (value: unknown) => {
  const name = typeof value === 'string' ? value.trim() : ''
  if (!name || name.length > 120) throw new HTTPException(400, { message: 'Give the board a name of up to 120 characters.' })
  return name
}
const COLUMNS = 'id, name, created_at as "createdAt", updated_at as "updatedAt", deleted_at as "deletedAt"'

export function createApp({ config, pool, auth, live, dist }: { config: Config; pool: pg.Pool; auth: Auth; live: Live; dist?: string }) {
  const app = new Hono<{ Variables: { userId: string } }>()
  app.use(secureHeaders({
    contentSecurityPolicy: { defaultSrc: ["'self'"], objectSrc: ["'none'"], baseUri: ["'none'"], frameAncestors: ["'none'"], imgSrc: ["'self'", 'data:'], formAction: ["'self'"] },
    referrerPolicy: 'no-referrer',
  }))
  app.get('/healthz', async c => { await pool.query('select 1'); return c.text('ok') })
  app.on(['GET', 'POST'], '/api/auth/*', c => {
    const headers = new Headers(c.req.raw.headers)
    const forwarded = config.trustProxy ? headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() : undefined
    headers.set(CLIENT_IP, forwarded || getConnInfo(c).remote.address || '0.0.0.0')
    return auth.handler(new Request(c.req.raw, { headers }))
  })

  const api = new Hono<{ Variables: { userId: string } }>()
  api.use(bodyLimit({ maxSize: 32 * 1024 }))
  api.use(async (c, next) => {
    // Browsers send Origin with every write, so another site cannot act with this person's cookie.
    if (c.req.method !== 'GET' && c.req.header('origin') !== config.baseUrl) throw new HTTPException(403, { message: 'Wrong origin.' })
    const session = await auth.api.getSession({ headers: c.req.raw.headers })
    if (!session) throw new HTTPException(401, { message: 'Please sign in.' })
    c.set('userId', session.user.id)
    c.header('Cache-Control', 'no-store')
    await next()
  })

  api.get('/boards', async c => {
    const { rows } = await pool.query(`select ${COLUMNS} from boards where owner_id = $1 and (deleted_at is null or deleted_at > now() - make_interval(days => $2)) order by updated_at desc`, [c.get('userId'), RECOVERY_DAYS])
    return c.json(rows)
  })
  api.post('/boards', async c => {
    const name = boardName((await body(c)).name)
    const { rows } = await pool.query(`insert into boards (id, owner_id, name) values ($1, $2, $3) returning ${COLUMNS}`, [crypto.randomUUID(), c.get('userId'), name])
    return c.json(rows[0], 201)
  })
  const uuid = ':id{[0-9a-f-]{36}}'
  // Each statement checks ownership itself, so there is no gap between the check and the change.
  const own = async (sql: string, params: unknown[]) => {
    const { rows } = await pool.query(`${sql} returning ${COLUMNS}`, params)
    if (!rows[0]) throw new HTTPException(404, { message: 'This board does not exist, or you cannot open it.' })
    return rows[0]
  }
  api.get(`/boards/${uuid}`, async c => {
    const { rows } = await pool.query(`select ${COLUMNS} from boards where id = $1 and owner_id = $2 and deleted_at is null`, [c.req.param('id'), c.get('userId')])
    if (!rows[0]) throw new HTTPException(404, { message: 'This board does not exist, or you cannot open it.' })
    return c.json(rows[0])
  })
  api.patch(`/boards/${uuid}`, async c => c.json(await own('update boards set name = $3, updated_at = now() where id = $1 and owner_id = $2 and deleted_at is null', [c.req.param('id'), c.get('userId'), boardName((await body(c)).name)])))
  api.delete(`/boards/${uuid}`, async c => {
    const board = await own('update boards set deleted_at = now() where id = $1 and owner_id = $2 and deleted_at is null', [c.req.param('id'), c.get('userId')])
    live.closeConnections(board.id)
    return c.json(board)
  })
  api.post(`/boards/${uuid}/restore`, async c => c.json(await own('update boards set deleted_at = null where id = $1 and owner_id = $2 and deleted_at is not null', [c.req.param('id'), c.get('userId')])))

  api.get('/preferences', async c => {
    const { rows } = await pool.query('select shortcuts from preferences where user_id = $1', [c.get('userId')])
    return c.json({ shortcuts: cleanShortcuts(rows[0]?.shortcuts) })
  })
  api.put('/preferences', async c => {
    const shortcuts = cleanShortcuts((await body(c)).shortcuts)
    await pool.query('insert into preferences (user_id, shortcuts) values ($1, $2) on conflict (user_id) do update set shortcuts = excluded.shortcuts', [c.get('userId'), shortcuts])
    return c.json({ shortcuts })
  })
  app.route('/api', api)
  app.all('/api/*', c => c.json({ message: 'Not found.' }, 404))

  if (dist) {
    app.use('/assets/*', serveStatic({ root: dist, onFound: (_, c) => c.header('Cache-Control', 'public, max-age=31536000, immutable') }))
    app.use('/fonts/*', serveStatic({ root: dist, onFound: (_, c) => c.header('Cache-Control', 'public, max-age=86400') }))
    app.get('*', serveStatic({ root: dist, path: 'index.html', onFound: (_, c) => c.header('Cache-Control', 'no-cache') }))
  }
  app.onError((error, c) => {
    if (error instanceof HTTPException) return c.json({ message: error.message }, error.status)
    // Only the kind of failure is logged. Messages can contain what somebody typed.
    console.error('Request failed:', c.req.method, error.name, (error as { code?: string }).code ?? '')
    return c.json({ message: 'Something went wrong. Please try again.' }, 500)
  })
  return app
}
