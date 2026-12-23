import { createServer } from 'vite'
import { listen } from './http.ts'
const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'spa' })
const server = listen(vite.middlewares)
server.on('close', () => void vite.close())
