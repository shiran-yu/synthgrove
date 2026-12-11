import { spawn } from 'node:child_process'
import { startPgliteServer } from './dev-pglite-server.mjs'

const pglite = await startPgliteServer({ port: Number(process.env.PGLITE_PORT || 3001) })
console.log(`[dev:local] Local PGlite (PostgreSQL 19.0 WASM; cloud target PG17) backend ready at ${pglite.endpoint}`)

const vite = spawn('npx', ['vite', '--port', '5173', '--host', '127.0.0.1'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    AMPLIFY_BACKEND_URL: pglite.endpoint,
    AMPLIFY_BACKEND_PUBLISHABLE_KEY: 'hpk_v1.local',
  },
})

const shutdown = async () => {
  vite.kill('SIGTERM')
  await pglite.close()
  process.exit(0)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
vite.on('exit', async (code) => {
  await pglite.close()
  process.exit(code ?? 0)
})
