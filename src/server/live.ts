import { Hocuspocus } from '@hocuspocus/server'
import type pg from 'pg'
import * as Y from 'yjs'
import { metaMap, purge, SCHEMA_VERSION } from '../shared/model'
import { roleFor } from './access'
import type { Auth } from './auth'

interface Context { userId: string; checkedAt: number }
const RECHECK_MS = 2000

/** Live boards. A change counts as saved only after PostgreSQL has committed it. */
export function createLive(pool: pg.Pool, auth: Auth) {
  /** Changes received per open board, and how many of them the database holds. */
  const received = new Map<string, number>()
  const saved = new Map<string, number>()

  const live = new Hocuspocus<Context>({
    quiet: true,
    debounce: 300,
    maxDebounce: 1000,
    async onAuthenticate({ request, documentName, context }) {
      const session = await auth.api.getSession({ headers: request.headers })
      if (!session || !(await roleFor(pool, session.user.id, documentName))) throw new Error('No access')
      Object.assign(context, { userId: session.user.id, checkedAt: Date.now() })
    },
    async beforeHandleMessage({ context, documentName, requestHeaders }) {
      if (Date.now() - context.checkedAt < RECHECK_MS) return
      const session = await auth.api.getSession({ headers: requestHeaders })
      if (session?.user.id !== context.userId || !(await roleFor(pool, context.userId, documentName))) throw Object.assign(new Error('No access'), { code: 4403, reason: 'No access' })
      context.checkedAt = Date.now()
    },
    async onLoadDocument({ document, documentName }) {
      const { rows } = await pool.query<{ state: Buffer }>('select state from board_documents where board_id = $1', [documentName])
      if (rows[0]) Y.applyUpdate(document, rows[0].state)
      const meta = metaMap(document)
      if (!meta.has('schema')) meta.set('schema', SCHEMA_VERSION)
      purge(document)
      received.set(documentName, 0)
      saved.set(documentName, 0)
    },
    async onChange({ documentName }) { received.set(documentName, (received.get(documentName) ?? 0) + 1) },
    async onStoreDocument({ document, documentName }) {
      const upTo = received.get(documentName) ?? 0
      const { rowCount } = await pool.query(
        `with kept as (update boards set updated_at = now() where id = $1 returning id)
         insert into board_documents (board_id, state) select id, $2 from kept
         on conflict (board_id) do update set state = excluded.state, revision = board_documents.revision + 1, updated_at = now()`,
        [documentName, Buffer.from(Y.encodeStateAsUpdate(document))],
      )
      if (!rowCount) return
      saved.set(documentName, upTo)
      document.broadcastStateless(JSON.stringify({ saved: upTo }))
    },
    // A browser asks this once the server has all its changes. The answer says which save to wait for.
    async onStateless({ connection, documentName, payload }) {
      if (payload === 'saved?') connection.sendStateless(JSON.stringify({ received: received.get(documentName) ?? 0, saved: saved.get(documentName) ?? 0 }))
    },
    async afterUnloadDocument({ documentName }) { received.delete(documentName); saved.delete(documentName) },
  })
  return live
}
export type Live = ReturnType<typeof createLive>
