import type { Shortcuts } from '../shared/shortcuts'
import { WEB } from './mode'
import { ApiError, type BoardInfo, type User } from './types'
import { storage } from './web/storage'

export { ApiError, type BoardInfo, type User } from './types'

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch('/api' + path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
  } catch { throw new ApiError('Cannot reach the server. Check your connection and try again.', 0) }
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(data?.message ?? 'Something went wrong. Please try again.', res.status)
  return data as T
}

/** Boards and preferences, from the server or, in the web version, from this browser. */
interface Boards {
  me(): Promise<User | null>
  boards(): Promise<BoardInfo[]>
  board(id: string): Promise<BoardInfo>
  createBoard(name: string): Promise<BoardInfo>
  renameBoard(id: string, name: string): Promise<BoardInfo>
  deleteBoard(id: string): Promise<BoardInfo>
  restoreBoard(id: string): Promise<BoardInfo>
  shortcuts(): Promise<Shortcuts>
  saveShortcuts(shortcuts: Shortcuts): Promise<Shortcuts>
}
const server: Boards = {
  me: async () => (await call<{ user: User } | null>('GET', '/auth/get-session'))?.user ?? null,
  boards: () => call<BoardInfo[]>('GET', '/boards'),
  board: (id: string) => call<BoardInfo>('GET', `/boards/${id}`),
  createBoard: (name: string) => call<BoardInfo>('POST', '/boards', { name }),
  renameBoard: (id: string, name: string) => call<BoardInfo>('PATCH', `/boards/${id}`, { name }),
  deleteBoard: (id: string) => call<BoardInfo>('DELETE', `/boards/${id}`),
  restoreBoard: (id: string) => call<BoardInfo>('POST', `/boards/${id}/restore`, {}),
  shortcuts: async () => (await call<{ shortcuts: Shortcuts }>('GET', '/preferences')).shortcuts,
  saveShortcuts: async (shortcuts: Shortcuts) => (await call<{ shortcuts: Shortcuts }>('PUT', '/preferences', { shortcuts })).shortcuts,
}
/** Accounts exist only where there is a server. */
export const accounts = {
  signIn: (email: string, password: string) => call('POST', '/auth/sign-in/email', { email, password }),
  signUp: (name: string, email: string, password: string) => call<{ token: string | null }>('POST', '/auth/sign-up/email', { name, email, password, callbackURL: '/' }),
  signOut: () => call('POST', '/auth/sign-out', {}),
  forgot: (email: string) => call('POST', '/auth/request-password-reset', { email, redirectTo: '/reset' }),
  reset: (token: string, newPassword: string) => call('POST', '/auth/reset-password', { token, newPassword }),
}
export const api: Boards = WEB ? storage : server
export const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Please try again.')
