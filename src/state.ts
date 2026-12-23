import type { Inference, Run, Scorecard } from './types'
import type { VisionReport } from '../scripts/grade-vision'
export type Summary = {
  id: string
  family: string
  round: number
  expected: string
  actual: string
  method: string
  model?: string
  proposal?: string
  reason: string
  correct: boolean
  verified: boolean
  missed: boolean
  alarm: boolean
  unsafe: boolean
  staleMiss: boolean
  unnecessary: boolean
}
export interface State {
  mode: 'local' | 'replay'
  examples: { key: string; name: string }[]
  runs: Run[]
  invalid: string[]
  benchmark?: { results: Scorecard; details: Summary[]; id: string; stale?: boolean }
  alternate?: State['benchmark']
  vision?: VisionReport
  pilot?: { errors: number; attempts: number; missingSources: number }
  comparison?: { generated: string; promptVersion: string; results: (Inference & { key: string })[] }
}
