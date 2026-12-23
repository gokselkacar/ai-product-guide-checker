import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { exhibits } from '../demo/fixtures.ts'
import { fingerprint } from '../evaluation/freeze.ts'
import { defaultModel } from '../agent/model.ts'
import type { State } from '../src/state.ts'
import type { RunStore } from './runs.ts'

export function state(store: RunStore): State {
  const load = (name: string) => {
    const p = join(store.dir, name)
    return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : undefined
  }
  let benchmark: State['benchmark'] = load('score.json')
  let alternate: State['benchmark']
  const evaluation = join(store.dir, 'evaluation')
  if (benchmark) {
    benchmark.stale = benchmark.results.inputHash !== fingerprint()
    if (!benchmark.stale && existsSync(evaluation)) {
      for (const id of readdirSync(evaluation)) {
        if (!/^[a-zA-Z0-9-]+$/.test(id) || id === benchmark.id) continue
        const results = load('evaluation/' + id + '/results.json')
        if (
          !results ||
          results.inputHash !== benchmark.results.inputHash ||
          results.digest === benchmark.results.digest
        )
          continue
        const details = load('evaluation/' + id + '/scored.json')
        if (
          details?.length === results.trials &&
          (!alternate || alternate.results.started < results.started)
        )
          alternate = { id, results, details }
      }
      if (alternate?.results.model === defaultModel) [benchmark, alternate] = [alternate, benchmark]
    }
  }
  const pilot = load('pilot.json')
  // The hosted addendum uses only these two immutable first rounds. Do not
  // combine it with a fresh local study or silently substitute a different cohort.
  const measured =
    benchmark?.id === 'indexed-4b' && !benchmark.stale && alternate?.id === 'indexed-vl'
      ? load('evaluation/vision-results.json')
      : undefined
  return {
    mode: 'local',
    examples: exhibits.map(({ key, name }) => ({ key, name })),
    ...store.list(),
    benchmark,
    alternate,
    vision: measured?.sourceHash === benchmark?.results.inputHash ? measured : undefined,
    comparison: load('comparison.json'),
    pilot: pilot && {
      errors: pilot.results.methods.pictures.errors,
      attempts: pilot.results.methods.pictures.cases,
      missingSources: pilot.details.filter(
        (d: { method: string; reason: string }) =>
          d.method === 'pictures' && d.reason === 'The answer cites evidence it did not receive.',
      ).length,
    },
  }
}
