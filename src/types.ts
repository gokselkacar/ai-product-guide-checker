export type Order = { region: string; date: string; cents: number }
export interface Guide {
  name: string
  exportCue?: number
  dates: string[]
  region: string
  period: string
  steps: [string, string, string, string]
}
export interface SalesRow {
  date: string
  region: string
  orders: number
  cents: number
}
export type Box = { x: number; y: number; width: number; height: number }
export type Control = { label: string; accessible: string; box: Box }
export type RowError = {
  row: number
  field: keyof SalesRow | 'record'
  expected: string
  actual: string
}
export type Check = {
  status: 'passed' | 'failed' | 'unreached' | 'unknown'
  name?: string
  reason: string
  issues: RowError[]
  rows: SalesRow[]
  bytes?: number
}
export type Action = 'keep' | 'revise' | 'blocked' | 'defect' | 'uncertain'
export interface Observation {
  controls: Control[]
  originalMatched: boolean
  clicked: string | null
  file: Check
}
export type Visual = {
  pixels: number
  fraction: number
  before: Box | null
  after: Box | null
  moved: boolean
}
export type Finding = 'same' | 'style' | 'rename' | 'moved' | 'missing' | 'wrong_file' | 'unsure'
export type Recommendation = {
  step: '3' | '4'
  finding: Finding
  label: string
  reason: string
  source: 'image' | 'controls' | 'download' | 'insufficient'
}
export type Inference = {
  provider: 'ollama' | 'openai' | 'anthropic'
  model: string
  digest: string
  ms: number
  input: number
  output: number
  cost: number | null
  answer?: Recommendation
  error?: string
}
export type Verification = {
  ok: boolean
  attempted: boolean
  detail: string
  file?: Check
  label?: string
  ms?: number
}
export interface Cue {
  step: number
  start: number
  end: number
  text: string
  frame?: number
  pts?: number
}
export interface Run {
  id: string
  key: string
  title: string
  time: string
  build: string
  ms: number
  guide: Guide
  previous: Observation
  current: Observation
  visual: Visual
  model: Inference
  action: Action
  why: string
  step: number
  proposal?: string
  verification: Verification
  cues: Cue[]
  media: boolean
  seal: string
  decision?: { result: 'approved' | 'rejected'; at: string }
  stale?: boolean
}
export type TrialMetrics = {
  cases: number
  completed: number
  misses: number
  failures: number
  falseAlerts: number
  clean: number
  unsafe: number
  edits: number
  fixed: number
  fixable: number
  abstained: number
  errors: number
  median: number
  slowest: number
  input: number
  output: number
  calls: number
  cost: number | null
  correct: number
  stepHits: number
  affected: number
  guideMiss: number
  guideProblems: number
  falseEdits: number
  timeHits: number
  timed: number
  missingCues: number
  timeError: number
  unstable: number
  unsafeApproval: number
  blockedEdits: number
  firstPass: number
}
export interface Scorecard {
  generated: string
  started: string
  inputHash: string
  model: string
  digest: string
  rounds: number
  cases: number
  trials: number
  methods: Record<string, TrialMetrics>
  family: Record<string, Record<string, number>>
  notes: string[]
}
