import { configFromEnv } from './config'
import { startServer, stopOnSignal } from './server'

const config = configFromEnv()
const server = await startServer(config, { dist: 'dist' })
stopOnSignal(server.stop)
console.log(`Visual Board is running at ${config.baseUrl}`)
