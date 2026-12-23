import { mkdir, writeFile, appendFile, readFile } from 'node:fs/promises'
import { cpus, totalmem, platform, release } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'
import { capture } from '../agent/capture.ts'
import { record } from '../agent/record.ts'
import { root } from '../agent/version.ts'
import { local, defaultModel, promptVersion, role } from '../agent/model.ts'
import { replaceStep, skipped } from '../agent/policy.ts'
import { verify } from '../agent/verify.ts'
import { servePair } from '../demo/host.ts'
import { catalog } from './catalog.ts'
import { fingerprint } from './freeze.ts'
import { plan, predict, type Trial } from './trial.ts'

const client = await local(process.env.GUIDE_LOCAL_MODEL ?? defaultModel)
const start = new Date()
const id = process.argv[2] ?? start.toISOString().replace(/[:.]/g, '-')
if (!/^[a-zA-Z0-9][a-zA-Z0-9-]{0,55}$/.test(id)) throw new Error('Use a short batch name.')
const dir = join(root, 'artifacts', 'evaluation', id)
const inputHash = fingerprint()
await mkdir(dir, { recursive: true })
const browser = await chromium.launch()
try {
  const meta = {
    model: client.model,
    digest: client.digest,
    promptVersion,
    role,
    started: start.toISOString(),
    inputHash,
    node: process.version,
    browser: browser.version(),
    platform: platform() + ' ' + release(),
    cpu: cpus()[0].model,
    memoryGiB: totalmem() / 2 ** 30,
    ollama: (await (await fetch('http://127.0.0.1:14578/api/version')).json()).version,
    seed: 7,
    temperature: 0,
  }
  const state = join(dir, 'freeze.json')
  const log = join(dir, 'trials.jsonl')
  let finished: Trial[] = []
  if (process.argv.includes('--resume')) {
    const saved = JSON.parse(await readFile(state, 'utf8'))
    if (
      saved.inputHash !== inputHash ||
      saved.digest !== client.digest ||
      saved.browser !== meta.browser ||
      saved.ollama !== meta.ollama
    )
      throw new Error('Evidence or versions changed. Start a new comparison.')
    finished = (await readFile(log, 'utf8'))
      .split('\n')
      .filter(Boolean)
      .map((s) => JSON.parse(s))
  } else {
    await writeFile(state, JSON.stringify(meta, null, 2), { flag: 'wx' })
    await writeFile(log, '', { flag: 'wx' })
  }
  console.log('Frozen', id, inputHash, client.model, client.digest)
  let count = finished.length
  for (const { id: sample, data } of catalog) {
    const saved = finished.filter((t) => t.id === sample)
    if (saved.length === plan.length) continue
    const server = await servePair(data)
    const folder = join(dir, sample)
    try {
      await mkdir(folder, { recursive: true })
      const { guide, orders } = data
      const t0 = performance.now()
      const pair = await capture(browser, { ...server, guide, orders }, folder)
      const captureMs = Math.round(performance.now() - t0)
      const timeline = await record({
        browser,
        url: server.previous,
        guide,
        orders,
        dir: folder,
        side: 'previous',
      })
      await writeFile(
        join(folder, 'input.json'),
        JSON.stringify({
          guide,
          orders,
          timeline,
          previous: pair.previous,
          current: pair.current,
          visual: pair.visual,
        }),
      )
      // Freeze every diagnosis on this pair before testing any proposed correction.
      const decisions = []
      for (const { method, round } of plan) {
        if (saved.some((t) => t.round === round && t.method === method)) continue
        const pred = await predict(client, pair, guide, timeline, method)
        decisions.push({ id: sample, method, round, pixels: pair.visual.pixels, captureMs, ...pred })
      }
      for (const initial of decisions) {
        const t = performance.now()
        const { notice } = initial
        const verification = notice.proposal
          ? await verify({ page: server.current, guide: replaceStep(guide, notice.proposal), orders })
          : skipped(notice)
        const result: Trial = { ...initial, verification, reviewMs: Math.round(performance.now() - t) }
        await appendFile(log, JSON.stringify(result) + '\n')
        count++
      }
      console.log(new Date().toISOString(), sample, count, '/ 320')
    } finally {
      server.close()
    }
  }
  if (fingerprint() !== inputHash)
    throw new Error('The experiment changed during collection. Refusing to grade.')
} finally {
  await browser.close()
}
// The grader loads the private answer table only after the checker has exited its browser.
execFileSync(process.execPath, ['--import', 'tsx', 'evaluation/grade.ts', id], { stdio: 'inherit' })
