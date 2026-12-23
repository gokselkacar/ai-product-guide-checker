// Offline only. Lock all model decisions before inspecting any proposed edit.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'csv-parse/sync'
import { digest, root } from '../agent/version.ts'
import { byReplay, replaceStep, skipped } from '../agent/policy.ts'
import { verify } from '../agent/verify.ts'
import { servePair } from '../demo/host.ts'
import type { Variant } from '../demo/fixtures.ts'
import type { Finding, Observation } from '../src/types.ts'
import { catalog } from '../evaluation/catalog.ts'
import { grade, gradeRun, type Answer } from '../evaluation/score.ts'
import type { Trial } from '../evaluation/trial.ts'
import {
  inputs,
  plan,
  decision,
  inspect,
  body,
  price,
  reserveFor,
  source,
  folder,
  models,
  provider,
  settings,
  type Model,
  read,
  study,
} from '../evaluation/vision.ts'

const categories: Record<Variant, Finding> = {
  original: 'same',
  misfile: 'same',
  colour: 'style',
  moved: 'moved',
  missing: 'missing',
  ambiguous: 'unsure',
  label: 'rename',
  mixed: 'rename',
}
const samples = inputs()
async function check(name: Model) {
  const output = folder(name)
  const protocol = read(join(output, 'plan.json'))
  const hashes: Record<string, string> = {}
  for (const sample of samples) hashes[sample.id] = await inspect(sample, name)
  assert.deepEqual(protocol, { ...settings(name), hashes })
  const receipts = samples.map(({ id }) => read(join(output, id + '.json')))
  const frozen = digest(JSON.stringify(receipts))
  const checked = []
  for (const [index, sample] of samples.entries()) {
    const row = receipts[index]
    assert.equal(row.id, sample.id)
    assert.equal(row.hash, hashes[row.id])
    assert.equal(
      row.service_tier,
      provider(name) === 'anthropic' ? 'standard' : plan.config.service_tier,
    )
    assert.equal(row.inference.provider, provider(name))
    assert.equal(row.model, row.inference.model)
    assert.equal(row.model, models[name].id)
    assert.equal(row.cost, price(row.usage, name))
    if (row.firstAttempt) {
      assert.equal(row.firstAttempt.id, row.id)
      assert.equal(row.firstAttempt.hash, row.hash)
      assert.equal(row.firstAttempt.delivery, 'unconfirmed')
      assert.ok(Date.parse(row.firstAttempt.started) < Date.parse(row.started))
    }
    // Validate the original output using the same parser. This client performs no inference.
    const replay = await decision(sample, name, async (req) => {
      assert.equal(digest(body(req, sample.guide, name)), row.hash)
      return {
        content: row.content,
        input: row.usage.input_tokens,
        output: row.usage.output_tokens,
        cost: row.cost,
      }
    })
    assert.deepEqual(replay.notice, row.notice)
    assert.equal(replay.stale, row.stale)
    assert.deepEqual(replay.cue, row.cue)
    assert.deepEqual({ ...replay.inference, ms: 0 }, { ...row.inference, ms: 0 })
    checked.push({ ...replay, decisionMs: row.decisionMs, inference: row.inference })
  }
  console.log('Checked 32 original responses and request hashes.', frozen)
  const trials: Trial[] = []
  for (const row of checked) {
    const { data } = catalog.find((d) => d.id === row.id)!
    const info = read(join(source, row.id, 'input.json'))
    assert.deepEqual(info.guide, data.guide)
    assert.deepEqual(info.orders, data.orders)
    const { notice } = row
    let verification = skipped(notice)
    const start = performance.now()
    if (notice.proposal) {
      const server = await servePair(data)
      try {
        verification = await verify({
          page: server.current,
          guide: replaceStep(data.guide, notice.proposal),
          orders: data.orders,
        })
      } finally {
        server.close()
      }
      assert(!verification.detail.includes('could not finish'), 'Verifier malfunction')
    }
    trials.push({
      ...row,
      verification,
      reviewMs: Math.round(performance.now() - start),
      method: 'pictures',
      round: 1,
      pixels: info.visual.pixels,
      captureMs: 0,
    })
  }
  assert.equal(
    digest(JSON.stringify(samples.map(({ id }) => read(join(output, id + '.json'))))),
    frozen,
  )

  return { name, output, protocol: digest(JSON.stringify(protocol)), frozen, trials, receipts }
}
const runs: Awaited<ReturnType<typeof check>>[] = []
for (const name of Object.keys(models) as Model[]) runs.push(await check(name))
const keys: Answer[] = parse(readFileSync(join(root, 'evaluation', 'answers.csv')), {
  columns: true,
  skip_empty_lines: true,
})
assert.deepEqual(
  keys.map((k) => k.id),
  plan.ids,
)
function local(name: string) {
  const dir = join(study, name)
  const meta = read(join(dir, 'freeze.json'))
  assert.equal(meta.inputHash, plan.inputHash)
  const records: Trial[] = readFileSync(join(dir, 'trials.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  const { results } = gradeRun(records, meta)
  assert.deepEqual(results.methods, read(join(dir, 'results.json')).methods)
  return (method: Trial['method']) =>
    keys.map((key) => records.find((t) => t.id === key.id && t.round === 1 && t.method === method)!)
}
const q35 = local('indexed-4b'),
  vl = local('indexed-vl')
assert.deepEqual(
  q35('rules').map((t) => t.notice),
  vl('rules').map((t) => t.notice),
)
function measure(group: Trial[]) {
  const rows = group.map((t, i) => {
    const key = keys[i]
    assert.equal(t.id, key.id)
    assert.equal(t.round, 1)
    assert.equal(Boolean(t.notice.proposal), t.verification.attempted)
    const metrics = grade(t, key)
    const info = read(join(source, key.id, 'input.json'))
    const current: Observation = info.current
    const visible = categories[key.family as Variant]
    const observation = t.inference?.answer
    const action = t.notice.action
    // This extra calculation gives the SAME image response to the existing deterministic
    // control and CSV policy. It is a sensitivity analysis, not a fourth model run.
    const guarded = t.method === 'pictures' ? byReplay(info.guide, current, observation) : undefined
    const guardedCorrect = guarded
      ? guarded.action === key.route && (guarded.action !== 'uncertain' || !current.originalMatched)
      : undefined
    return {
      id: key.id,
      family: key.family,
      target: key.route,
      expectedVisual: visible,
      action,
      routeMatch: action === key.route,
      strict: metrics.correct,
      stale: t.stale,
      visual: t.method === 'pictures' ? observation?.finding === visible : undefined,
      exactButton:
        t.method === 'pictures' && current.controls.length === 1
          ? observation?.label === current.controls[0].label
          : undefined,
      guarded: guarded?.action,
      guardedCorrect,
      raw: observation,
      error: t.inference?.error,
      proposal: t.notice.proposal,
      verification: t.verification.attempted ? t.verification.ok : undefined,
      missed: metrics.missed,
      falseAlert: metrics.alarm,
      unsafeKeep: metrics.unsafe,
      safeFix: metrics.safe,
      unsafePass: metrics.unsafeApproval,
      decisionMs: t.decisionMs,
      apiUsd: t.inference?.cost ?? 0,
      reason: t.notice.why,
    }
  })
  const count = (key: keyof (typeof rows)[number]) => rows.filter((r) => r[key] === true).length
  const times = group.map((t) => t.decisionMs).sort((a, b) => a - b)
  const summary = {
    cases: group.length,
    strict: count('strict'),
    action: count('routeMatch'),
    visual: group[0].method === 'pictures' ? count('visual') : null,
    exactName: group[0].method === 'pictures' ? count('exactButton') : null,
    withPolicy: group[0].method === 'pictures' ? count('guardedCorrect') : null,
    defects: rows.filter((r) => r.target === 'defect' && r.action === 'defect').length,
    missedFailures: count('missed'),
    falseAlerts: count('falseAlert'),
    unsafeKeeps: count('unsafeKeep'),
    proposals: rows.filter((r) => r.proposal).length,
    eligiblePasses: count('safeFix'),
    unsafePasses: count('unsafePass'),
    blockedDrafts: rows.filter((r) => r.verification === false).length,
    invalid: rows.filter((r) => r.error).length,
    medianDecisionMs: (times[15] + times[16]) / 2,
  }
  return { summary, rows }
}
const measured = Object.fromEntries(runs.map((run) => [run.name, measure(run.trials)])) as Record<
  Model,
  ReturnType<typeof measure>
>
const groups = {
  ...measured,
  q35: measure(q35('pictures')),
  vl: measure(vl('pictures')),
  q35Replay: measure(q35('replay')),
  vlReplay: measure(vl('replay')),
  rules: measure(q35('rules')),
}
const totals = runs.map(({ name, output, receipts, trials, protocol, frozen }) => {
  const fees: {
    input: number
    cached: number
    writes: number
    output: number
    reasoning: number
    usd: number
  } = receipts.reduce(
    (a, row) => {
      const u = row.usage
      a.input += u.input_tokens
      a.cached += u.input_tokens_details.cached_tokens
      a.writes += u.input_tokens_details.cache_write_tokens
      a.output += u.output_tokens
      a.reasoning += u.output_tokens_details.reasoning_tokens
      a.usd += row.cost
      return a
    },
    { input: 0, cached: 0, writes: 0, output: 0, reasoning: 0, usd: 0 },
  )
  fees.usd = Number(fees.usd.toFixed(10))

  const path = join(output, 'trials.jsonl')
  if (existsSync(path)) {
    // Repeat the browser check, but never replace a measured duration with a later rerun.
    const recorded = readFileSync(path, 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l))
    const outcomes = (run: Trial[]) =>
      JSON.parse(
        JSON.stringify(run, (key, value) => (key === 'reviewMs' || key === 'ms' ? undefined : value)),
      )
    assert.deepEqual(outcomes(trials), outcomes(recorded))
  } else writeFileSync(path, trials.map((t) => JSON.stringify(t) + '\n').join(''), { flag: 'wx' })
  const recovered: string[] = receipts.filter((r) => r.firstAttempt).map((r) => r.id)
  return {
    name,
    protocol,
    frozen,
    ...fees,
    recovered,
    reservedUsd: recovered.length * reserveFor(name),
  }
})
const result = { sourceHash: plan.inputHash, totals, groups }
export type VisionReport = typeof result
writeFileSync(join(study, 'vision-results.json'), JSON.stringify(result, null, 2) + '\n')
console.table(Object.fromEntries(Object.entries(groups).map(([name, g]) => [name, g.summary])))
console.table(
  totals.map(({ name, input, output, reasoning, usd }) => ({ name, input, output, reasoning, usd })),
)
