import { join } from 'node:path'
import { writeFile, readFile, rename } from 'node:fs/promises'
import { root } from '../agent/version.ts'
import { fingerprint } from './freeze.ts'
import { gradeRun } from './score.ts'
const id = process.argv[2]
if (!id || !/^[a-zA-Z0-9][a-zA-Z0-9-]{0,55}$/.test(id)) throw new Error('Supply the batch name.')
const folder = join(root, 'artifacts', 'evaluation', id)
const { model, digest, started, inputHash } = JSON.parse(
  await readFile(join(folder, 'freeze.json'), 'utf8'),
)
if (inputHash !== fingerprint())
  throw new Error('Scoring or checker inputs have changed since the run.')
const rows = (await readFile(join(folder, 'trials.jsonl'), 'utf8'))
  .trim()
  .split('\n')
  .map((s) => JSON.parse(s))
const { results, details } = gradeRun(rows, { model, digest, started, inputHash })
await writeFile(join(folder, 'results.json'), JSON.stringify(results, null, 2))
await writeFile(join(folder, 'scored.json'), JSON.stringify(details, null, 2))
const temp = join(root, 'artifacts', 'score-' + id + '.tmp')
await writeFile(temp, JSON.stringify({ results, details, id }))
await rename(temp, join(root, 'artifacts', 'score.json'))
console.table(
  Object.fromEntries(
    Object.entries(results.methods).map(([k, r]) => [
      k,
      {
        trials: r.cases,
        errors: r.errors,
        correct: r.correct,
        misses: r.misses,
        alerts: r.falseAlerts,
        verified: r.fixed,
        eligible: r.fixable,
        unsafeApprovals: r.unsafeApproval,
      },
    ]),
  ),
)
