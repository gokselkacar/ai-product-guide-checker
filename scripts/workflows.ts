import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { join } from 'node:path'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { root } from '../agent/version.ts'
import { exhibits } from '../demo/fixtures.ts'
import { appServer } from '../server/http.ts'
import { RunStore } from '../server/runs.ts'
const exec = promisify(execFile)
const key = process.argv[2] ?? 'rename'
if (!exhibits.some((e) => e.key === key))
  throw new Error('Choose rename, wrong, colour, missing or control.')
const local = join(root, '.local', 'n8n')
const cli = join(root, '.local', 'automation', 'node_modules', '.bin', 'n8n')
const job = join(local, 'examples', randomUUID())
await mkdir(job, { recursive: true })
const store = new RunStore(join(job, 'proof'))
const server = appServer(store)
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const port = (server.address() as AddressInfo).port
const env = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  TMPDIR: process.env.TMPDIR,
  NO_PROXY: '127.0.0.1,localhost',
  N8N_USER_FOLDER: local,
  N8N_HOST: '127.0.0.1',
  N8N_LISTEN_ADDRESS: '127.0.0.1',
  N8N_DIAGNOSTICS_ENABLED: 'false',
  N8N_VERSION_NOTIFICATIONS_ENABLED: 'false',
  N8N_TEMPLATES_ENABLED: 'false',
  N8N_PERSONALIZATION_ENABLED: 'false',
  N8N_COMMUNITY_PACKAGES_ENABLED: 'false',
  N8N_LICENSE_AUTO_RENEW_ENABLED: 'false',
  N8N_RUNNERS_BROKER_PORT: '17469',
  N8N_RUNNERS_BROKER_LISTEN_ADDRESS: '127.0.0.1',
  N8N_SSRF_PROTECTION_ENABLED: 'true',
  N8N_SSRF_ALLOWED_IP_RANGES: '127.0.0.1/32',
  N8N_ENFORCE_SETTINGS_FILE_PERMISSIONS: 'true',
  N8N_LOG_LEVEL: 'info',
}
async function call(file: string, args: string[]) {
  try {
    const { stdout, stderr } = await exec(cli, args, {
      env,
      maxBuffer: 8 * 1024 * 1024,
      timeout: 120000,
    })
    await writeFile(join(job, file), stdout + '\n' + stderr, { mode: 0o600 })
    return stdout
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string }
    await writeFile(join(job, file), [e.stdout, e.stderr].join('\n'), { mode: 0o600 })
    throw new Error('n8n failed. See the local log at ' + join(job, file))
  }
}
try {
  let run = ''
  for (const name of ['capture', 'review']) {
    const source = await readFile(join(root, 'workflows', name + '.json'), 'utf8')
    const edited = source
      .replaceAll('127.0.0.1:7469', '127.0.0.1:' + port)
      .replaceAll("'rename'", "'" + key + "'")
    const flow = JSON.parse(edited)
    if (
      flow.active ||
      flow.nodes.some(
        (n: { type: string; parameters: { url?: string } }) =>
          n.type === 'n8n-nodes-base.httpRequest' &&
          !['capture', 'pending', 'propose', 'verify'].some(
            (p) => n.parameters.url === `http://127.0.0.1:${port}/api/${p}`,
          ),
      )
    )
      throw new Error('Expected only inactive, local exercises.')
    const file = join(job, name + '.json')
    await writeFile(file, edited)
    await call(name + '-import.log', ['import:workflow', '--input=' + file])
    const output = await call(name + '-run.log', ['execute', '--id=' + flow.id, '--rawOutput'])
    const data = JSON.parse(output.slice(output.indexOf('{\n'), output.lastIndexOf('}') + 1))
    const result = data.data.resultData
    const last = result.lastNodeExecuted
    const item = result.runData[last][0].data.main[0][0].json
    if (
      data.status !== 'success' ||
      !item.id ||
      item.key !== key ||
      (name === 'review' && item.id !== run)
    )
      throw new Error('Unexpected workflow handoff.')
    run = item.id
    console.log(name, run, last)
  }
  const result = store.latest(key)
  if (!result || result.id !== run || result.decision || result.model.error)
    throw new Error('The check did not produce a fresh, undecided result.')
  const log = {
    id: run,
    key,
    action: result.action,
    verified: result.verification.ok,
    decision: null,
    job,
  }
  await writeFile(join(local, 'latest-' + key + '.json'), JSON.stringify(log, null, 2))
  console.log('Exercise finished.', result.action, result.verification.detail)
} finally {
  server.close()
  server.closeAllConnections()
}
