import { engine, version } from '../agent/version.ts'
export function fingerprint() {
  return version([
    ...engine,
    'evaluation/catalog.ts',
    'evaluation/answers.csv',
    'evaluation/score.ts',
    'evaluation/trial.ts',
    'evaluation/freeze.ts',
    'evaluation/run.ts',
    'evaluation/grade.ts',
  ])
}
