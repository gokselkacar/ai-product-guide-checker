import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import type { CaseEvidence } from '../src/study.ts'
import type { Trial } from '../evaluation/trial.ts'
import type { State } from '../src/state.ts'
import { ReviewError } from './runs.ts'

// Only the published scorecard and its paired comparison can supply source material.
// Never serve the answer key, model configuration or a path from a query parameter.
export function caseEvidence(root: string, state: State, batch: string, id: string): CaseEvidence {
  const study = [state.benchmark, state.alternate].find((s) => s?.id === batch)
  const expected = study?.details.filter((t) => t.id === id)
  if (!study || !expected?.length || !/^[a-zA-Z0-9-]+$/.test(batch) || !/^R\d{2}$/.test(id))
    throw new ReviewError('No recorded case for this study.', 404)
  const folder = join(root, 'evaluation', batch)
  const source = join(folder, id, 'input.json')
  if (!existsSync(source))
    throw new ReviewError('The score is saved, but the source captures are unavailable.', 404)
  const input = JSON.parse(readFileSync(source, 'utf8'))
  const ledger = readFileSync(join(folder, 'trials.jsonl'), 'utf8')
  const trials = ledger
    .trim()
    .split('\n')
    .map((row) => JSON.parse(row) as Trial)
    .filter((t) => t.id === id)
  if (
    trials.length !== expected.length ||
    !expected.every((e) =>
      trials.some(
        (t) =>
          t.method === e.method &&
          t.round === e.round &&
          t.notice.action === e.actual &&
          t.notice.proposal === e.proposal &&
          t.verification.ok === e.verified &&
          t.inference?.answer?.finding === e.model &&
          (e.method === 'rules' ? !t.inference : t.inference?.digest === study.results.digest),
      ),
    )
  )
    throw new ReviewError('The saved trials no longer match the scorecard.')
  return {
    id,
    guide: input.guide,
    before: input.previous.controls,
    after: input.current.controls,
    fileResult: input.current.file.reason,
    fileIssues: input.current.file.issues,
    trials,
    images: ['previous', 'current'].map(
      (name) =>
        'data:image/png;base64,' + readFileSync(join(folder, id, name + '.png')).toString('base64'),
    ),
  }
}
