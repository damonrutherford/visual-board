import type pg from 'pg'

export type Role = 'owner'

/**
 * The only place that decides who can open a board. Every route and every live connection asks here.
 * Phase 1 boards are private to their owner. Phase 2 adds editors and viewers.
 */
export async function roleFor(pool: pg.Pool, userId: string, boardId: string): Promise<Role | null> {
  if (!/^[0-9a-f-]{36}$/i.test(boardId)) return null
  const { rowCount } = await pool.query('select 1 from boards where id = $1 and owner_id = $2 and deleted_at is null', [boardId, userId])
  return rowCount ? 'owner' : null
}
