import type { ReaderTask } from './reader.ts'
import type { Verification } from '../src/types.ts'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export function verify(input: ReaderTask): Promise<Verification> {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      ['--import', 'tsx', fileURLToPath(new URL('./reader.ts', import.meta.url)), '--read-article'],
      {
        timeout: 30000,
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          TMPDIR: process.env.TMPDIR,
          PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH,
        },
      },
    )
    let data = '',
      log = ''
    child.stdout.on('data', (d) => (data += d))
    child.stderr.on('data', (d) => (log += d))
    const failure = () =>
      resolve({
        attempted: true,
        ok: false,
        detail: 'Independent replay could not finish. Approval is locked.',
      })
    child.on('error', failure)
    child.stdin.on('error', failure)
    child.on('close', (code) => {
      if (code !== 0) {
        console.error(log.slice(0, 700))
        return failure()
      }
      try {
        resolve(JSON.parse(data))
      } catch {
        failure()
      }
    })
    child.stdin.end(JSON.stringify(input))
  })
}
