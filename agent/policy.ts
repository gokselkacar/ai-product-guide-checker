import type {
  Action,
  Control,
  Guide,
  Observation,
  Recommendation,
  Verification,
} from '../src/types.ts'
import { instruction, matches } from './contract.ts'
import type { Arm } from './model.ts'

export type Method = Arm | 'rules'
export type Diagnosis = { action: Action; step: number; why: string; proposal?: string }
const stop = (why: string): Diagnosis => ({ action: 'uncertain', step: 3, why })
const okay = (why: string): Diagnosis => ({ action: 'keep', step: 3, why })
const missing = (): Diagnosis => ({
  action: 'blocked',
  step: 3,
  why: 'The report has no export action. Stop after selecting the region and request a working path.',
})
const bad = (why: string): Diagnosis => ({ action: 'defect', step: 4, why })
function edit(g: Guide, label: string): Diagnosis {
  const proposal = `Choose ${label}.`
  try {
    const a = instruction(proposal)
    if (a.location || a.label !== label || !label.trim() || proposal === g.steps[2])
      return stop('The suggested instruction does not resolve the reported change.')
  } catch {
    return stop('The suggested label cannot be used in the article.')
  }
  return {
    action: 'revise',
    step: 3,
    proposal,
    why: 'The sentence no longer points to the visible action. Check the proposed wording in a fresh browser.',
  }
}
// This arm can see only the article and the model's image-based assessment.
export function byImage(g: Guide, a?: Recommendation): Diagnosis {
  if (!a || a.finding === 'unsure' || a.source === 'insufficient')
    return stop('The images alone do not settle the change.')
  if (a.finding === 'missing') return missing()
  if (a.finding === 'wrong_file') return stop('The file was not available for inspection.')
  if (a.finding === 'rename' || (a.finding === 'moved' && instruction(g.steps[2]).location))
    return edit(g, a.label)
  return okay('The model saw no need for a wording change. The file was not checked.')
}
export function byControls(
  g: Guide,
  list: Control[],
  a?: Recommendation,
  rulesOnly = false,
): Diagnosis {
  if (!list.length) return missing()
  const exact = list.filter((c) => matches(c, g))
  if (exact.length === 1) return okay('One control matches the name and any position in the guide.')
  if (list.length !== 1)
    return stop('Several possible controls remain. A reviewer needs to identify the intended action.')
  const c = list[0]
  if (c.accessible !== c.label || !c.label.trim())
    return stop('The visible and accessible names do not agree.')
  const original = instruction(g.steps[2])
  if (rulesOnly) {
    // Baseline recognises only the original name and conventional CSV actions.
    if (c.label !== original.label && !/^(Download|Export) CSV$/i.test(c.label))
      return stop('Unrecognised wording. No model used.')
    return edit(g, c.label)
  }
  if (
    !a ||
    a.source === 'insufficient' ||
    (a.finding !== 'rename' && a.finding !== 'moved') ||
    a.label !== c.label
  )
    return stop('The model did not propose the exact name of the visible action.')
  return edit(g, a.label)
}
export function byReplay(
  g: Guide,
  current: Observation,
  a?: Recommendation,
  rulesOnly = false,
): Diagnosis {
  if (current.file.status === 'failed') return bad(current.file.reason)
  if (current.file.status === 'unknown') return { ...stop(current.file.reason), step: 4 }
  const d = byControls(g, current.controls, a, rulesOnly)
  if (d.action === 'blocked' || d.action === 'uncertain') return d
  if (current.file.status !== 'passed' || !current.clicked)
    return stop('No validated download. Check the report before editing.')
  if (d.action === 'keep') {
    if (!current.originalMatched) return stop('The original step did not complete.')
    return okay('The original wording works. ' + current.file.reason)
  }
  return d
}
export function diagnose(method: Method, g: Guide, c: Observation, a?: Recommendation) {
  switch (method) {
    case 'pictures':
      return byImage(g, a)
    case 'controls':
      return byControls(g, c.controls, a)
    case 'rules':
      return byReplay(g, c, undefined, true)
    case 'replay':
      return byReplay(g, c, a)
  }
}
export function replaceStep(g: Guide, step: string): Guide {
  instruction(step)
  return { ...g, steps: [g.steps[0], g.steps[1], step, g.steps[3]] }
}
export function skipped(d: Diagnosis): Verification {
  const detail =
    d.action === 'defect'
      ? 'The file failed. Wording cannot fix its contents.'
      : d.action === 'keep'
        ? 'No wording change to verify.'
        : 'No safe edit to replay.'
  return { ok: false, attempted: false, detail }
}
