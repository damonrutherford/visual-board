import { createServer, type IncomingMessage, type Server as HttpServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { getRequestListener } from '@hono/node-server'
import pg from 'pg'
import { WebSocketServer } from 'ws'
import { RECOVERY_DAYS } from '../shared/model'
import { createApp } from './app'
import { createAuth } from './auth'
import type { Config } from './config'
import { createLive } from './live'
import { mailer } from './mail'

const DAY = 86_400_000

const webRequest = (req: IncomingMessage, base: string) => {
  const headers = new Headers()
  for (const [key, value] of Object.entries(req.headers)) if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(', ') : value)
  return new Request(new URL(req.url ?? '/', base), { headers })
}

export async function startServer(config: Config, { dist, http }: { dist?: string; http?: HttpServer } = {}) {
  const pool = new pg.Pool({ connectionString: config.databaseUrl, max: config.poolSize })
  pool.on('error', error => console.error('Database connection lost:', (error as { code?: string }).code ?? error.name))
  const auth = createAuth(config, pool, mailer(config))
  const live = createLive(pool, auth)
  const app = createApp({ config, pool, auth, live, dist })

  const server = http ?? createServer()
  server.on('request', getRequestListener(app.fetch))
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 * 1024 })
  server.on('upgrade', (req, socket, head) => {
    if (new URL(req.url ?? '/', config.baseUrl).pathname !== '/live') return
    if (req.headers.origin !== config.baseUrl) { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return }
    sockets.handleUpgrade(req, socket, head, ws => {
      const client = live.handleConnection(ws as never, webRequest(req, config.baseUrl), {} as never)
      ws.on('message', (data: Buffer) => client.handleMessage(new Uint8Array(data)))
      ws.on('close', (code, reason) => client.handleClose({ code, reason: reason.toString() } as CloseEvent))
      ws.on('error', () => ws.close())
    })
  })

  const cleanUp = () => pool.query('delete from boards where deleted_at < now() - make_interval(days => $1)', [RECOVERY_DAYS]).catch(error => console.error('Clean-up failed:', error.code ?? error.name))
  void cleanUp()
  const timer = setInterval(cleanUp, DAY)
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen({ port: config.port, host: config.host }, resolve) })

  return {
    port: (server.address() as AddressInfo).port, live, pool, auth,
    /** Saves every open board, then closes. */
    async stop() {
      clearInterval(timer)
      server.close()
      live.closeConnections()
      live.flushPendingStores()
      const end = Date.now() + 5000
      while (live.getDocumentsCount() && Date.now() < end) await new Promise(r => setTimeout(r, 50))
      sockets.clients.forEach(ws => ws.terminate())
      server.closeAllConnections()
      await pool.end()
    },
  }
}
export function stopOnSignal(stop: () => Promise<void>) {
  let stopping = false
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { if (!stopping) { stopping = true; void stop().finally(() => process.exit(0)) } })
}
