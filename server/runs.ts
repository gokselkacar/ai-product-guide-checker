import {
  existsSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  mkdirSync,
  unlinkSync,
  renameSync,
} from 'node:fs'
import { copyFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright'
import type { Guide, Run } from '../src/types.ts'
import { exhibit, exhibits } from '../demo/fixtures.ts'
import { servePair } from '../demo/host.ts'
import { capture, type Pair } from '../agent/capture.ts'
import { byReplay, replaceStep, skipped } from '../agent/policy.ts'
import { defaultModel, local, infer } from '../agent/model.ts'
import { verify } from '../agent/verify.ts'
import { record, indexClip, extract } from '../agent/record.ts'
import { engine, version, digest, root } from '../agent/version.ts'

export class ReviewError extends Error {
  constructor(
    message: string,
    public status = 409,
  ) {
    super(message)
  }
}
export const dataRoot = process.env.GUIDE_DATA_DIR ?? join(root, 'artifacts')
const stages = [...engine, 'server/runs.ts']
export const currentBuild = () => version(stages)
const build = currentBuild()
export const preferredModel = process.env.GUIDE_LOCAL_MODEL ?? defaultModel
export const runId = /^[a-f0-9]{24}$/
export const files = [
  'previous.png',
  'current.png',
  'previous.csv',
  'current.csv',
  'diff.png',
  'previous.mp4',
  'current.mp4',
  'guide.vtt',
  'frame.png',
  'verified.png',
  'verified.csv',
]
type Saved = Run & {
  stage: 'captured' | 'proposed' | 'finished'
  source: 'manual' | 'workflow'
  browser: string
}
type Decision = {
  id: string
  seal: string
  wording: string
  result: 'approved' | 'rejected'
  at: string
  article?: Guide
}
const parse = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8'))
const write = (file: string, x: unknown) => {
  const tmp = file + '.' + randomUUID() + '.tmp'
  writeFileSync(tmp, JSON.stringify(x, null, 2), { flag: 'wx' })
  renameSync(tmp, file)
}
export function asPublic(saved: Saved, stale: boolean, decision?: Decision): Run {
  const { stage: _step, source: _source, browser: _browser, ...run } = saved
  if (decision && !stale) run.decision = { result: decision.result, at: decision.at }
  run.stale = stale
  return run
}
function stillCurrent() {
  if (currentBuild() !== build)
    throw new ReviewError('The checker changed. Restart the local process and run this release again.')
}
export function canReview(r: Run) {
  return !!(
    r.action === 'revise' &&
    r.proposal &&
    r.model.answer &&
    r.verification.attempted &&
    r.verification.ok &&
    r.verification.file?.status === 'passed' &&
    r.current.file.status === 'passed' &&
    r.current.controls.length === 1 &&
    r.current.controls[0].label === r.model.answer.label &&
    r.proposal === `Choose ${r.model.answer.label}.` &&
    r.verification.label === r.model.answer.label &&
    !r.stale &&
    !r.decision
  )
}
export class RunStore {
  constructor(public dir = dataRoot) {
    mkdirSync(join(this.dir, 'runs'), { recursive: true })
  }
  folder(id: string) {
    if (!runId.test(id)) throw new ReviewError('Unknown run.', 404)
    return join(this.dir, 'runs', id)
  }
  private seal(run: Saved) {
    const { seal: _, ...manifest } = run
    const paths = files.map((name) => join(this.folder(run.id), name))
    return digest(
      JSON.stringify([manifest, paths.map((p) => (existsSync(p) ? digest(readFileSync(p)) : null))]),
    )
  }
  private save(r: Saved) {
    stillCurrent()
    r.seal = this.seal(r)
    write(join(this.folder(r.id), 'run.json'), r)
  }
  private get(id: string) {
    const file = join(this.folder(id), 'run.json')
    if (!existsSync(file)) throw new ReviewError('Run not found.', 404)
    let record: Saved
    try {
      record = parse<Saved>(file)
    } catch (e) {
      if (e instanceof SyntaxError) throw new ReviewError('The run record cannot be read. Run again.')
      throw e
    }
    if (!record || record.id !== id || record.seal !== this.seal(record))
      throw new ReviewError('Evidence changed on disk. Run the check again.')
    return record
  }
  private async transition<T>(id: string, stage: Saved['stage'], next: (r: Saved) => Promise<T>) {
    stillCurrent()
    const lock = join(this.folder(id), 'transition')
    if (!existsSync(this.folder(id))) throw new ReviewError('Run not found.', 404)
    try {
      writeFileSync(lock, String(process.pid), { flag: 'wx' })
    } catch {
      throw new ReviewError('This run is already processing.')
    }
    try {
      const r = this.get(id)
      if (r.stage !== stage) throw new ReviewError('This stage has already run or is out of sequence.')
      if (r.build !== build) throw new ReviewError('Release changed. Start a new check.')
      return await next(r)
    } finally {
      unlinkSync(lock)
    }
  }
  private pointer(key: string) {
    if (!exhibits.some((e) => e.key === key)) throw new ReviewError('Unknown release.', 404)
    return join(this.dir, 'runs', 'latest-' + key + '.json')
  }
  latest(key: string): Run | undefined {
    const path = this.pointer(key)
    if (!existsSync(path)) return
    const r = this.get(parse<string>(path))
    if (r.stage !== 'finished' || r.key !== key) throw new ReviewError('Incomplete run.')
    const saved = join(this.folder(r.id), 'decision.json')
    const d = existsSync(saved) ? parse<Decision>(saved) : undefined
    if (d && (d.id !== r.id || d.seal !== r.seal || d.wording !== r.proposal))
      throw new ReviewError('The review does not match this evidence.')
    return asPublic(r, r.build !== currentBuild(), d)
  }
  // A damaged record must never be reviewable. Other releases and fresh runs remain available.
  inspect(key: string) {
    try {
      return { run: this.latest(key), invalid: false }
    } catch (e) {
      if (e instanceof ReviewError || e instanceof SyntaxError)
        return { run: undefined, invalid: true }
      throw e
    }
  }
  list() {
    const statuses = exhibits.map((e) => ({ key: e.key, ...this.inspect(e.key) }))
    return {
      runs: statuses.flatMap((s) => (s.run ? [s.run] : [])),
      invalid: statuses.filter((s) => s.invalid).map((s) => s.key),
    }
  }
  async start(
    key: string,
    request: string,
    source: Saved['source'] = 'manual',
    modelName = preferredModel,
  ) {
    stillCurrent()
    const item = exhibits.find((e) => e.key === key)
    if (!item) throw new ReviewError('Unknown release.', 404)
    const id = digest(request).slice(0, 24)
    const dir = this.folder(id)
    if (existsSync(dir)) throw new ReviewError('This release request was already recorded.')
    try {
      await mkdir(dir)
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST')
        throw new ReviewError('This release request was already recorded.')
      throw e
    }
    const data = exhibit(key)
    const { guide, orders } = data
    const start = new Date()
    const browser = await chromium.launch()
    const urls = await servePair(data)
    try {
      const pair = await capture(browser, { ...urls, guide, orders }, dir)
      const before = join(dir, 'previous.mp4')
      const archive = join(
        this.dir,
        'tutorials',
        digest(JSON.stringify([build, browser.version(), guide, orders])),
      )
      // Only the original tutorial is reusable. A new run always reopens both releases and downloads.
      if (
        existsSync(join(archive, 'hashes.json')) &&
        ['previous.mp4', 'guide.vtt'].every(
          (name) =>
            existsSync(join(archive, name)) &&
            parse<Record<string, string>>(join(archive, 'hashes.json'))[name] ===
              digest(readFileSync(join(archive, name))),
        )
      ) {
        for (const name of ['previous.mp4', 'guide.vtt'])
          await copyFile(join(archive, name), join(dir, name))
      } else {
        await record({ browser, url: urls.previous, guide, orders, dir, side: 'previous' })
        await mkdir(archive, { recursive: true })
        const sums: Record<string, string> = {}
        for (const name of ['previous.mp4', 'guide.vtt']) {
          await copyFile(join(dir, name), join(archive, name))
          sums[name] = digest(readFileSync(join(dir, name)))
        }
        write(join(archive, 'hashes.json'), sums)
      }
      const cues = await indexClip(before, guide)
      await record({ browser, url: urls.current, guide, orders, dir, side: 'current' })
      await extract(before, cues[2].pts!, join(dir, 'frame.png'))
      const r: Saved = {
        stage: 'captured',
        source,
        browser: browser.version(),
        id,
        key,
        title: item.name,
        time: start.toISOString(),
        build,
        ms: Date.now() - start.valueOf(),
        guide,
        previous: pair.previous,
        current: pair.current,
        visual: pair.visual,
        action: 'uncertain',
        why: 'Waiting for analysis.',
        step: 3,
        model: {
          provider: 'ollama',
          model: modelName,
          digest: '',
          input: 0,
          output: 0,
          ms: 0,
          cost: 0,
        },
        verification: { attempted: false, ok: false, detail: 'Pending analysis.' },
        cues,
        media: true,
        seal: '',
      }
      this.save(r)
      return { id, key, stage: r.stage }
    } finally {
      urls.close()
      await browser.close()
    }
  }
  pending() {
    const candidates = readdirSync(join(this.dir, 'runs'))
      .filter((id) => runId.test(id) && existsSync(join(this.folder(id), 'run.json')))
      .map((id) => parse<Saved>(join(this.folder(id), 'run.json')))
      .filter((r) => r.source === 'workflow' && r.stage === 'captured' && r.build === build)
    if (candidates.length !== 1)
      throw new ReviewError(
        candidates.length
          ? 'Multiple pending releases. Supply an explicit run ID.'
          : 'No pending capture.',
      )
    return { id: candidates[0].id }
  }
  async propose(id: string) {
    return this.transition(id, 'captured', async (r) => {
      const start = Date.now()
      const pair: Pair = {
        previous: r.previous,
        current: r.current,
        visual: r.visual,
        images: [
          readFileSync(join(this.folder(id), 'previous.png')),
          readFileSync(join(this.folder(id), 'current.png')),
        ],
      }
      try {
        const client = await local(r.model.model)
        r.model = await infer(client, pair, r.guide)
      } catch (e) {
        r.model.error = e instanceof Error ? e.message : 'The local model is unavailable.'
        r.model.ms = Date.now() - start
      }
      const result = byReplay(r.guide, r.current, r.model.answer)
      Object.assign(r, result)
      r.verification = skipped(result)
      r.ms += Date.now() - start
      r.stage = 'proposed'
      this.save(r)
      return { id, stage: r.stage, action: r.action, hasDraft: Boolean(r.proposal) }
    })
  }
  async finish(id: string) {
    return this.transition(id, 'proposed', async (r) => {
      const start = Date.now()
      if (r.proposal) {
        const data = exhibit(r.key)
        const urls = await servePair(data)
        try {
          r.verification = await verify({
            page: urls.current,
            guide: replaceStep(r.guide, r.proposal),
            orders: data.orders,
            out: this.folder(r.id),
          })
        } finally {
          urls.close()
        }
      }
      r.ms += Date.now() - start
      r.stage = 'finished'
      this.save(r)
      const old = this.inspect(r.key).run
      if (old && old.time > r.time) throw new ReviewError('A more recent run has already finished.')
      write(this.pointer(r.key), id)
      return asPublic(r, false)
    })
  }
  async run(key: string, request: string = randomUUID()) {
    const { id } = await this.start(key, request)
    await this.propose(id)
    return this.finish(id)
  }
  decide(id: string, seal: string, wording: string, result: Decision['result']) {
    stillCurrent()
    const r = this.get(id)
    const record = this.latest(r.key)
    if (
      !record ||
      record.id !== id ||
      record.seal !== seal ||
      record.proposal !== wording ||
      !canReview(record)
    )
      throw new ReviewError('Only a current, verified, unreviewed draft can be decided.')
    const d: Decision = { id, seal, wording, result, at: new Date().toISOString() }
    if (result === 'approved') d.article = replaceStep(record.guide, wording)
    try {
      writeFileSync(join(this.folder(id), 'decision.json'), JSON.stringify(d, null, 2), { flag: 'wx' })
    } catch {
      throw new ReviewError('This draft has already been decided.')
    }
    return asPublic(r, false, d)
  }
}
