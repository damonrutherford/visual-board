import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import nodemailer from 'nodemailer'
import type { Config } from './config'

export interface Mail { to: string; subject: string; text: string }

/** Sends account emails. PROTOTYPE SUBSTITUTE: with no SMTP server set, each one is saved to a local file instead. */
export function mailer(config: Config): (mail: Mail) => Promise<void> {
  if (config.smtpUrl) {
    const transport = nodemailer.createTransport(config.smtpUrl)
    return async mail => { await transport.sendMail({ from: config.mailFrom, ...mail }) }
  }
  return async mail => {
    await mkdir(config.outbox, { recursive: true })
    await writeFile(join(config.outbox, `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.txt`), `To: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n`, { mode: 0o600 })
  }
}
