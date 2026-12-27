// Runs the whole app on one computer with nothing else to install.
// The database is PGlite, which is PostgreSQL itself, saved in .data/try.
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import pg from 'pg'
import { configFromEnv } from './config'
import { migrate } from './migrate'
import { startServer, stopOnSignal } from './server'

const DIR = process.env.TRY_DIR ?? '.data/try'
await mkdir(DIR, { recursive: true })
const secret = await readFile(`${DIR}/secret`, 'utf8').catch(async () => {
  const made = randomBytes(32).toString('hex')
  await writeFile(`${DIR}/secret`, made, { mode: 0o600 })
  return made
})
const db = await PGlite.create(`${DIR}/database`)
const dbPort = Number(process.env.TRY_DB_PORT ?? 54329)
const socket = new PGLiteSocketServer({ db, port: dbPort, host: '127.0.0.1', maxConnections: 4 })
await socket.start()
const databaseUrl = `postgres://postgres@127.0.0.1:${dbPort}/postgres`
const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 })
await migrate(pool)
await pool.end()

const config = { ...configFromEnv({ ...process.env, DATABASE_URL: databaseUrl, AUTH_SECRET: secret, OUTBOX_DIR: `${DIR}/outbox` }), poolSize: 1 }
const server = await startServer(config, { dist: 'dist' })
stopOnSignal(async () => { await server.stop(); await socket.stop(); await db.close() })
console.log(`\nVisual Board is ready. Open ${config.baseUrl}\nYour boards are saved in ${DIR}. Press Ctrl+C to stop.\n`)
