import type { Cue, Guide } from '../src/types.ts'
export function cues(guide: Guide): Cue[] {
  const at = guide.exportCue ?? 18
  const start = [0, 8, at, at + 4, 30]
  return guide.steps.map((text, i) => ({ step: i + 1, start: start[i], end: start[i + 1], text }))
}
export function cueFor(timeline: Cue[], step: number) {
  return timeline.find(
    (c) =>
      c.step === step &&
      c.end > c.start &&
      c.frame !== undefined &&
      c.pts !== undefined &&
      c.pts >= c.start &&
      c.pts < c.end,
  )
}
export function vtt(timeline: Cue[]) {
  const time = (s: number) => new Date(s * 1000).toISOString().slice(11, 23)
  return (
    'WEBVTT\n\n' + timeline.map((t) => `${time(t.start)} --> ${time(t.end)}\n${t.text}\n`).join('\n')
  )
}
