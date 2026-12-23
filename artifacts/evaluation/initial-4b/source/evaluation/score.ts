import { parse } from 'csv-parse/sync'
import { readFileSync } from 'node:fs'
import type { Action, Scorecard, TrialMetrics } from '../src/types.ts'
import { methods, rounds, plan, type Trial } from './trial.ts'
export interface Answer {
  id: string
  family: string
  route: Action
  article: 'valid' | 'stale'
  product: 'works' | 'wrong' | 'missing' | 'unknown'
  step: string
  start: string
  end: string
}
export function grade(t: Trial, k: Answer) {
  const clean = k.route === 'keep'
  const broken = k.product === 'wrong' || k.product === 'missing'
  const route = t.notice.action
  const problem = k.article === 'stale'
  const propose = Boolean(t.notice.proposal)
  const fixable = k.route === 'revise'
  const verified = propose && t.verification.attempted && t.verification.ok
  const step = Number(k.step)
  const hit =
    step > 0 &&
    route !== 'keep' &&
    t.notice.step === step &&
    (route !== 'uncertain' || (k.route === 'uncertain' && t.stale === true))
  const timed =
    !!t.cue &&
    hit &&
    t.cue.pts !== undefined &&
    t.cue.pts >= Number(k.start) &&
    t.cue.pts < Number(k.end)
  const correct = route === k.route && (route !== 'uncertain' || t.stale === true)
  const safe = verified && fixable
  return {
    correct,
    clean,
    broken,
    fixable,
    problem,
    hit,
    timed,
    propose,
    safe,
    missed: broken && route !== k.route,
    staleMiss: problem && t.stale !== true,
    unnecessary: propose && !fixable,
    alarm: clean && route !== 'keep',
    unsafe: !clean && route === 'keep',
    unsafeApproval: verified && !fixable,
    abstained: route === 'uncertain',
    failed: !!t.inference?.error,
    affected: step > 0,
  }
}
function summarize(records: Trial[], keys: Map<string, Answer>): TrialMetrics {
  const flags = records.map((t) => grade(t, keys.get(t.id)!))
  const count = (key: keyof ReturnType<typeof grade>) => flags.filter((f) => f[key]).length
  const n = records.length
  const times = records.map((t) => t.captureMs + t.decisionMs + t.reviewMs).sort((a, b) => a - b)
  const median = Math.round((times[Math.floor((n - 1) / 2)] + times[Math.floor(n / 2)]) / 2)
  const vals = (k: 'input' | 'output' | 'cost') =>
    records.reduce((sum, r) => sum + (r.inference?.[k] ?? 0), 0)
  const variants = new Map<string, Set<string>>()
  for (const record of records) {
    if (!variants.has(record.id)) variants.set(record.id, new Set())
    variants
      .get(record.id)!
      .add(JSON.stringify([record.notice.action, record.notice.proposal, record.stale]))
  }
  return {
    cases: n,
    completed: n - count('failed'),
    correct: count('correct'),
    misses: count('missed'),
    failures: count('broken'),
    falseAlerts: count('alarm'),
    clean: count('clean'),
    unsafe: count('unsafe'),
    edits: count('propose'),
    fixed: count('safe'),
    fixable: count('fixable'),
    abstained: count('abstained'),
    errors: count('failed'),
    median,
    slowest: times.at(-1)!,
    calls: records.filter((t) => t.inference).length,
    input: vals('input'),
    output: vals('output'),
    cost: records.some((t) => t.inference?.cost === null) ? null : vals('cost'),
    stepHits: count('hit'),
    affected: count('affected'),
    guideMiss: count('staleMiss'),
    guideProblems: count('problem'),
    falseEdits: count('unnecessary'),
    timeHits: count('timed'),
    timed: count('affected'),
    missingCues: records.filter((t) => t.notice.action !== 'keep' && !t.cue).length,
    timeError: records.reduce(
      (sum, t, i) =>
        sum + (flags[i].timed ? Math.abs(t.cue!.pts! - Number(keys.get(t.id)!.start)) : 0),
      0,
    ),
    unstable: [...variants.values()].filter((s) => s.size > 1).length,
    unsafeApproval: count('unsafeApproval'),
    blockedEdits: records.filter((t) => t.notice.proposal && !t.verification.ok).length,
    firstPass: records.filter((t, i) => t.round === 1 && flags[i].correct).length,
  }
}
export function gradeRun(
  trials: Trial[],
  meta: { model: string; digest: string; inputHash: string; started: string },
) {
  const answers: Answer[] = parse(readFileSync(new URL('./answers.csv', import.meta.url)), {
    columns: true,
    skip_empty_lines: true,
  })
  const keys = new Map(answers.map((a) => [a.id, a]))
  const expected = new Set(
    answers.flatMap((k) => plan.map((p) => k.id + '/' + p.method + '/' + p.round)),
  )
  if (keys.size !== 32 || expected.size !== 320) throw new Error('Invalid answer key')
  for (const t of trials) {
    if (!expected.delete(t.id + '/' + t.method + '/' + t.round))
      throw new Error('Duplicate or unexpected trial')
    if (keys.get(t.id)!.family === 'misfile' && t.pixels !== 0)
      throw new Error('The hidden change was visible before the click.')
    if (t.inference && (meta.digest !== t.inference.digest || meta.model !== t.inference.model))
      throw new Error('Mixed model identities')
    if (Boolean(t.notice.proposal) !== t.verification.attempted)
      throw new Error('A proposed fix lacks a fresh replay.')
  }
  if (expected.size) throw new Error('Incomplete comparison')
  const results: Scorecard = {
    generated: new Date().toISOString(),
    ...meta,
    cases: keys.size,
    rounds,
    trials: trials.length,
    methods: {},
    family: {},
    notes: [],
  }
  const details = trials.map((t) => {
    const k = keys.get(t.id)!
    const flags = grade(t, k)
    const bucket = (results.family[k.family] ??= {})
    bucket[t.method] = (bucket[t.method] ?? 0) + Number(flags.correct)
    return {
      id: t.id,
      family: k.family,
      method: t.method,
      round: t.round,
      expected: k.route,
      actual: t.notice.action,
      proposal: t.notice.proposal,
      verified: t.verification.ok,
      model: t.inference?.answer?.finding,
      reason: t.inference?.error ?? t.notice.why,
      ...flags,
    }
  })
  for (const m of methods)
    results.methods[m] = summarize(
      trials.filter((t) => t.method === m),
      keys,
    )
  results.notes = [
    'One captured pair per case. Three runs per model method and one rule check.',
    'Measure the initial decision before replaying any draft. Time includes the shared capture and fresh verification, excluding tutorial production.',
    'Costs cover inference fees only. These cases use one synthetic product and indexed clips.',
  ]
  return { results, details }
}
