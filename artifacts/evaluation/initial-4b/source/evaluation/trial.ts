import { performance } from 'node:perf_hooks'
import type { Pair } from '../agent/capture.ts'
import { cueFor } from '../agent/cues.ts'
import { infer, type Client } from '../agent/model.ts'
import { diagnose, type Diagnosis, type Method } from '../agent/policy.ts'
import { instruction } from '../agent/contract.ts'
import type { Cue, Guide, Inference, Verification } from '../src/types.ts'

export type Trial = {
  id: string
  method: Method
  round: number
  notice: Diagnosis
  stale: boolean | null
  inference?: Inference
  cue?: Cue
  decisionMs: number
  captureMs: number
  reviewMs: number
  verification: Verification
  pixels: number
}
export const methods: Method[] = ['pictures', 'controls', 'replay', 'rules']
export const rounds = 3
export const plan = Array.from({ length: rounds }, (_, i) =>
  methods.slice(0, i ? 3 : 4).map((method) => ({ method, round: i + 1 })),
).flat()
export async function predict(
  client: Client,
  pair: Pair,
  guide: Guide,
  timeline: Cue[],
  method: Method,
) {
  const started = performance.now()
  const inference = method === 'rules' ? undefined : await infer(client, pair, guide, method)
  const a = inference?.answer
  const notice = diagnose(method, guide, pair.current, a)
  const stale =
    method !== 'pictures'
      ? !pair.current.originalMatched
      : !a || a.finding === 'unsure'
        ? null
        : a.finding === 'missing' ||
          a.finding === 'rename' ||
          (a.finding === 'moved' && instruction(guide.steps[2]).location)
  const cue = notice.action === 'keep' ? undefined : cueFor(timeline, notice.step)
  return { inference, notice, stale, cue, decisionMs: Math.round(performance.now() - started) }
}
