import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import type { Release } from './fixtures.ts'
import { html, csv } from './report.ts'

const css = readFileSync(new URL('./report.css', import.meta.url), 'utf8')
const js = readFileSync(new URL('./report.js', import.meta.url), 'utf8')
export function product(r: Release, base: string, url: URL) {
  if (url.pathname === base) return { data: html(r, base, css, js), type: 'text/html; charset=utf-8' }
  if (url.pathname !== base + '/sales.csv') return
  const region = url.searchParams.get('region')
  if (!region || (region !== 'All' && !r.orders.some((o) => o.region === region))) return
  const body = csv(r, region)
  const last = url.searchParams.get('period') === 'Last day'
  const rows = body.trim().split('\r\n')
  return {
    data: last ? [rows[0], rows.at(-1), ''].join('\r\n') : body,
    type: 'text/csv; charset=utf-8',
    file: 'sales.csv',
  }
}
// The checker receives only a URL, a guide and an independent read-only order ledger.
export async function servePair(r: Release) {
  const paths = ['/' + randomUUID(), '/' + randomUUID()]
  const server = createServer((req, res) => {
    const url = new URL(req.url!, 'http://127.0.0.1')
    const idx = paths.findIndex((p) => url.pathname.startsWith(p))
    const reply =
      idx === -1 ? null : product(idx === 0 ? { ...r, variant: 'original' } : r, paths[idx], url)
    if (!reply) {
      res.writeHead(404).end()
      return
    }
    res.setHeader('Cache-Control', 'no-store')
    if (reply.file) res.setHeader('Content-Disposition', 'attachment; filename="sales.csv"')
    res.setHeader('Content-Type', reply.type)
    res.end(reply.data)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const port = (server.address() as AddressInfo).port
  const [previous, current] = paths.map((path) => `http://127.0.0.1:${port}${path}`)
  return {
    previous,
    current,
    close: () => {
      server.close()
      server.closeAllConnections()
    },
  }
}
