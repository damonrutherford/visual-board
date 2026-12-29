import { betterAuth } from 'better-auth'
import type pg from 'pg'
import type { Config } from './config'
import type { Mail } from './mail'

export const CLIENT_IP = 'x-visual-board-client-ip'

export function createAuth(config: Config, pool: pg.Pool, send: (mail: Mail) => Promise<void>) {
  return betterAuth({
    database: pool,
    baseURL: config.baseUrl,
    secret: config.secret,
    trustedOrigins: [config.baseUrl],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      requireEmailVerification: !!config.smtpUrl,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => send({ to: user.email, subject: 'Reset your Visual Board password', text: `Open this link to choose a new password. It works for one hour.\n\n${url}\n\nIf you did not ask for this, you can ignore it.` }),
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => send({ to: user.email, subject: 'Confirm your email for Visual Board', text: `Open this link to confirm your email address.\n\n${url}` }),
    },
    rateLimit: { enabled: config.rateLimit, storage: 'database' },
    // The server fills this header in itself, so a visitor cannot choose their own address.
    advanced: { ipAddress: { ipAddressHeaders: [CLIENT_IP] } },
    telemetry: { enabled: false },
  })
}
export type Auth = ReturnType<typeof createAuth>
