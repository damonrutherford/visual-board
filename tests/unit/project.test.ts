import { readdirSync } from 'node:fs'
import { expect, it } from 'vitest'
import { configFromEnv } from '../../src/server/config'

it('has no two modules whose names differ only in capitals, which Windows and Mac cannot tell apart', () => {
  const names = ['src', 'tests'].flatMap(d => readdirSync(d, { recursive: true, encoding: 'utf8' }).filter(f => /\.tsx?$/.test(f)).map(f => `${d}/${f}`.replace(/(\.test)?\.tsx?$/, '$1').toLowerCase()))
  expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([])
})

it('answers only this computer when it runs at localhost', () => {
  const env = { DATABASE_URL: 'postgres://x', AUTH_SECRET: 'x'.repeat(40) }
  expect(configFromEnv(env).host).toBe('localhost')
  expect(configFromEnv({ ...env, HOST: '0.0.0.0' }).host).toBe('0.0.0.0')
  expect(configFromEnv({ ...env, BASE_URL: 'https://board.example.com', SMTP_URL: 'smtp://x' }).host).toBeUndefined()
  expect(() => configFromEnv({ ...env, BASE_URL: 'http://localhost.example.com' })).toThrow('SMTP_URL')
})
