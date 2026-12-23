import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

export const root = fileURLToPath(new URL('../', import.meta.url))
export const digest = (body: string | Buffer) => createHash('sha256').update(body).digest('hex')
export const engine = [
  'agent/capture.ts',
  'agent/contract.ts',
  'agent/model.ts',
  'agent/policy.ts',
  'agent/reader.ts',
  'agent/verify.ts',
  'agent/cues.ts',
  'agent/record.ts',
  'agent/version.ts',
  'demo/report.ts',
  'demo/fixtures.ts',
  'demo/host.ts',
  'demo/report.js',
  'demo/report.css',
  'pnpm-lock.yaml',
]
export function version(files = engine) {
  return digest(JSON.stringify(files.map((f) => [f, digest(readFileSync(join(root, f)))])))
}
