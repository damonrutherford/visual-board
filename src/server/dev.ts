import { createServer } from 'node:http'
import { createServer as createVite } from 'vite'
import { configFromEnv } from './config'
import { startServer, stopOnSignal } from './server'

// Vite serves the interface with live reload, and passes API calls and board connections to the server.
const config = configFromEnv()
const apiPort = config.port + 1
const vite = await createVite({ server: { port: config.port, strictPort: true, proxy: { '/api': `http://localhost:${apiPort}`, '/live': { target: `ws://localhost:${apiPort}`, ws: true } } } })
await vite.listen()
const server = await startServer({ ...config, port: apiPort }, { http: createServer() })
stopOnSignal(async () => { await vite.close(); await server.stop() })
console.log(`Visual Board (development) is running at ${config.baseUrl}`)
