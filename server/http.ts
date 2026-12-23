import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'
import { z } from 'zod'
import { RunStore, ReviewError, files, canReview, runId, preferredModel } from './runs.ts'
import { exhibit, exhibits } from '../demo/fixtures.ts'
import { product } from '../demo/host.ts'
import { root } from '../agent/version.ts'
import { localModels } from '../agent/model.ts'
import { state } from './state.ts'
import { caseEvidence } from './study.ts'
import { playbackFile, playbackFiles } from './playback.ts'

function json(res: ServerResponse, data: unknown, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(data))
}
const byId = z.strictObject({ id: z.string().regex(runId) })
const launch = z.strictObject({
  model: z.enum(localModels).optional(),
  key: z.enum(exhibits.map((x) => x.key)),
  request: z.string().regex(/^[a-zA-Z0-9_-]{5,100}$/),
})
const review = byId.extend({
  seal: z.string().regex(/^[a-f0-9]{64}$/),
  wording: z.string().max(90),
  result: z.enum(['approved', 'rejected']),
})
async function body(req: IncomingMessage) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json')
    throw new ReviewError('Use JSON for this operation.', 415)
  let raw = ''
  for await (const chunk of req) {
    raw += chunk
    if (raw.length > 2048) throw new ReviewError('Request too large.', 413)
  }
  try {
    return JSON.parse(raw)
  } catch {
    throw new ReviewError('Expected JSON.', 400)
  }
}
const types: Record<string, string> = {
  '.png': 'image/png',
  '.mp4': 'video/mp4',
  '.vtt': 'text/vtt; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
}
function stream(file: string, req: IncomingMessage, res: ServerResponse) {
  if (!existsSync(file) || !statSync(file).isFile()) throw new ReviewError('File unavailable.', 404)
  const size = statSync(file).size
  const ext = extname(file)
  res.setHeader('Content-Type', types[ext] ?? 'application/octet-stream')
  if (ext === '.csv')
    res.setHeader('Content-Disposition', 'attachment; filename="' + file.split('/').at(-1) + '"')
  const range = req.headers.range
  let start = 0,
    end = size - 1
  res.setHeader('Accept-Ranges', 'bytes')
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range)
    if (m?.[1]) {
      start = Number(m[1])
      if (m[2]) end = Math.min(Number(m[2]), size - 1)
    } else if (m?.[2]) start = Math.max(0, size - Number(m[2]))
    if (!m || (!m[1] && !m[2]) || start > end || start >= size) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` })
      res.end()
      return
    }
    res.statusCode = 206
    res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`)
  }
  res.setHeader('Content-Length', end - start + 1)
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  const reader = createReadStream(file, { start, end })
  reader.on('error', () => res.destroy())
  res.on('close', () => reader.destroy())
  reader.pipe(res)
}
type Fallback = (req: IncomingMessage, res: ServerResponse) => void
export function appServer(store: RunStore, dev?: Fallback) {
  return createServer(async (req, res) => {
    try {
      const address = '127.0.0.1:' + req.socket.localPort
      const origin = 'http://' + address
      if (req.headers.host !== address || (req.headers.origin && req.headers.origin !== origin))
        throw new ReviewError('This server accepts local requests only.', 403)
      const url = new URL(req.url!, origin)
      const path = url.pathname
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Referrer-Policy', 'no-referrer')
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
      res.setHeader('X-Frame-Options', 'DENY')
      if (req.method === 'POST') {
        if (
          req.headers['sec-fetch-site'] &&
          !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])
        )
          throw new ReviewError('Request denied.', 403)
        const data = await body(req)
        if (path === '/api/review') {
          if (req.headers.origin !== origin || req.headers['x-guide-review'] !== 'wording')
            throw new ReviewError('Review this wording in the local dashboard.', 403)
          const x = review.parse(data)
          return json(res, store.decide(x.id, x.seal, x.wording, x.result))
        }
        if (path === '/api/capture') {
          const x = launch.parse(data)
          return json(
            res,
            await store.start(x.key, x.request, req.headers.origin ? 'manual' : 'workflow', x.model),
            201,
          )
        }
        if (path === '/api/propose') return json(res, await store.propose(byId.parse(data).id))
        if (path === '/api/verify') {
          const r = await store.finish(byId.parse(data).id)
          return json(res, { id: r.id, action: r.action, ready: canReview(r), key: r.key })
        }
        throw new ReviewError('Unknown operation.', 404)
      }
      if (req.method !== 'GET' && req.method !== 'HEAD')
        throw new ReviewError('Method unavailable.', 405)
      if (path === '/api/models') {
        try {
          const response = await fetch('http://127.0.0.1:14578/api/tags', {
            signal: AbortSignal.timeout(1800),
            redirect: 'error',
          })
          const tags = (await response.json()).models
          return json(res, {
            preferredModel,
            models: localModels.filter((name) => tags.some((m: { name: string }) => m.name === name)),
          })
        } catch {
          return json(res, { preferredModel, models: [], offline: true })
        }
      }
      if (path === '/api/state') return json(res, state(store))
      if (path === '/api/pending') return json(res, store.pending())
      if (path.startsWith('/api/')) throw new ReviewError('Unknown operation.', 404)
      const sample = /^\/study\/([a-zA-Z0-9-]+)\/(R\d{2})\.json$/.exec(path)
      if (sample) return json(res, caseEvidence(store.dir, state(store), sample[1], sample[2]))
      if (path.startsWith('/media/')) {
        const match = /^\/media\/([a-f0-9]{24})\/([a-z]+\.[a-z0-9]+)$/.exec(path)
        if (match && playbackFiles.includes(match[2]))
          return stream(await playbackFile(store, match[1], match[2]), req, res)
        if (!match || !files.includes(match[2])) throw new ReviewError('Unknown evidence file.', 404)
        return stream(join(store.folder(match[1]), match[2]), req, res)
      }
      if (path.startsWith('/sandbox/')) {
        const m = /^(\/sandbox\/([a-z]+)\/(v18|v19))(\/sales\.csv)?$/.exec(path)
        if (!m || !exhibits.some((e) => e.key === m[2])) throw new ReviewError('Unknown release.', 404)
        const data = exhibit(m[2])
        if (m[3] === 'v18') data.variant = 'original'
        const reply = product(data, m[1], url)
        if (!reply) throw new ReviewError('Unknown report.', 404)
        if (reply.file) res.setHeader('Content-Disposition', 'attachment; filename="sales.csv"')
        res.setHeader('Content-Type', reply.type)
        res.end(reply.data)
        return
      }
      if (dev) {
        dev(req, res)
        return
      }
      if (!/^\/(assets\/[a-zA-Z0-9_.-]+|index\.html|mark\.svg)?$/.test(path))
        throw new ReviewError('Page not found.', 404)
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
      )
      return stream(join(root, 'dist', path === '/' ? 'index.html' : path), req, res)
    } catch (e) {
      if (res.headersSent) {
        res.destroy()
        return
      }
      if (e instanceof z.ZodError) return json(res, { error: 'Invalid request.' }, 400)
      if (e instanceof ReviewError) return json(res, { error: e.message }, e.status)
      console.error(e instanceof Error ? e.message : 'Unexpected error')
      json(
        res,
        { error: 'The local check could not finish. Inspect the server log and try a fresh run.' },
        500,
      )
    }
  })
}
export function listen(dev?: Fallback) {
  const port = Number(process.env.GUIDE_PORT ?? 7469)
  const server = appServer(new RunStore(), dev)
  server.listen(port, '127.0.0.1', () =>
    console.log(`Guide Checker running at http://127.0.0.1:${port}/`),
  )
  return server
}
