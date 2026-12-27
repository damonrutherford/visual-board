export interface Config {
  databaseUrl: string
  baseUrl: string
  port: number
  secret: string
  /** Without this, account emails are saved as files in `outbox` and email addresses are not verified. */
  smtpUrl?: string
  mailFrom: string
  outbox: string
  poolSize: number
  rateLimit: boolean
  /** True when a reverse proxy adds the visitor's address as the last entry of X-Forwarded-For. */
  trustProxy: boolean
}

export function configFromEnv(env = process.env): Config {
  const need = (name: string) => {
    const value = env[name]
    if (!value) throw new Error(`${name} is not set. See .env.example.`)
    return value
  }
  const secret = need('AUTH_SECRET')
  if (secret.length < 32) throw new Error('AUTH_SECRET must be at least 32 characters.')
  const port = Number(env.PORT ?? 3000)
  const baseUrl = (env.BASE_URL ?? `http://localhost:${port}`).replace(/\/$/, '')
  if (!env.SMTP_URL && !/^http:\/\/localhost[:/]?/.test(baseUrl)) throw new Error('SMTP_URL is required when the app is not running on localhost.')
  return {
    databaseUrl: need('DATABASE_URL'), baseUrl, port, secret, smtpUrl: env.SMTP_URL || undefined,
    mailFrom: env.MAIL_FROM ?? 'Visual Board <no-reply@localhost>', outbox: env.OUTBOX_DIR ?? '.data/outbox', poolSize: Number(env.DB_POOL_SIZE ?? 10), rateLimit: env.RATE_LIMIT !== 'off', trustProxy: env.TRUST_PROXY === 'yes',
  }
}
