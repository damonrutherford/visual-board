import { readdir, readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import pg from 'pg'

const DIR = new URL('../../migrations/', import.meta.url)

/** Applies every new migration, or undoes the latest one. Each runs in its own transaction. */
export async function migrate(pool: pg.Pool, direction: 'up' | 'down' = 'up'): Promise<string[]> {
  const client = await pool.connect()
  const ran: string[] = []
  try {
    await client.query('select pg_advisory_lock(727001)')
    await client.query('create table if not exists migrations (name text primary key, applied_at timestamptz not null default now())')
    const done = new Set((await client.query<{ name: string }>('select name from migrations')).rows.map(r => r.name))
    const names = (await readdir(DIR)).filter(f => f.endsWith('.up.sql')).map(f => f.slice(0, -7)).sort()
    const todo = direction === 'up' ? names.filter(n => !done.has(n)) : names.filter(n => done.has(n)).slice(-1)
    for (const name of todo) {
      await client.query('begin')
      try {
        await client.query(await readFile(new URL(`${name}.${direction}.sql`, DIR), 'utf8'))
        await client.query(direction === 'up' ? 'insert into migrations (name) values ($1)' : 'delete from migrations where name = $1', [name])
        await client.query('commit')
      } catch (error) { await client.query('rollback'); throw error }
      ran.push(name)
    }
  } finally {
    await client.query('select pg_advisory_unlock(727001)').catch(() => {})
    client.release()
  }
  return ran
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set.')
  const direction = process.argv[2] === 'down' ? 'down' : 'up'
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
  const ran = await migrate(pool, direction)
  console.log(ran.length ? `${direction}: ${ran.join(', ')}` : 'Nothing to do.')
  await pool.end()
}
