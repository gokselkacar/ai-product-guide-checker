import { useEffect, useState, useRef } from 'react'
import { ArrowLeft, ArrowRight, ChevronRight, ChevronDown } from 'lucide-react'
import type { CaseEvidence, StudyArchive } from './study'
import type { State } from './state'
import { Mark } from './compare'
import { duration, modelName, routeName, stamp, format } from './ui'

type Study = NonNullable<State['benchmark']>
export const methods = ['pictures', 'controls', 'replay', 'rules']
export const names: Record<string, string> = {
  pictures: 'Screenshots',
  controls: 'Add controls',
  replay: 'Add replay',
  rules: 'Rules only',
}
export const labels: Record<string, string> = {
  original: 'Unchanged',
  colour: 'Colour',
  moved: 'Moved',
  label: 'Renamed',
  misfile: 'Wrong file',
  missing: 'Missing',
  ambiguous: 'Ambiguous',
  mixed: 'Rename + bad file',
  ...routeName,
}
let archive: StudyArchive | undefined
export async function evidence(batch: string, id: string, signal: AbortSignal): Promise<CaseEvidence> {
  const packed = document.getElementById('study-archive')
  if (packed) {
    const data: StudyArchive = (archive ??= JSON.parse(packed.textContent!))
    const sample = data.cases[batch + '/' + id]
    if (!sample) throw new Error('Missing source evidence for this case.')
    return { ...sample, images: sample.images.map((key) => data.photos[key]) }
  }
  const res = await fetch('./study/' + batch + '/' + id + '.json', { signal })
  if (!res.ok)
    throw new Error('Source evidence is unavailable for this case. The scorecard is still readable.')
  return res.json()
}
export function Frames({ data }: { data: CaseEvidence }) {
  return (
    <div className="trial-frames">
      {[data.before, data.after].map((items, i) => {
        const controls = items.map((c) => c.label).join(' or ') || 'No export button'
        const title = i === 0 ? 'Previous' : 'Current'
        return (
          <div key={title}>
            <p>
              <span>{title}</span>
              {controls}
            </p>
            <div className="shot">
              <img src={data.images[i]} alt={title + ' report with ' + controls} />
              {items.map((c) => (
                <Mark key={c.label} box={c.box} kind={i ? 'now' : 'was'} />
              ))}
              {!items.length && <Mark box={data.before[0]?.box} kind="gone" />}
            </div>
          </div>
        )
      })}
    </div>
  )
}
export function TrialView({
  study,
  id,
  choose,
  back,
}: {
  study: Study
  id: string
  choose: (id: string) => void
  back: () => void
}) {
  const [loaded, store] = useState<CaseEvidence>()
  const proof = loaded?.id === id ? loaded : undefined
  const [error, fail] = useState('')
  const [method, setMethod] = useState('replay'),
    [round, selectRound] = useState(1)
  const ref = useRef<HTMLDivElement>(null)
  const ids = [...new Set(study.details.map((r) => r.id))]
  const index = ids.indexOf(id)
  const scored = study.details.find((x) => x.id === id && x.method === method && x.round === round)!
  useEffect(() => {
    ref.current?.focus({ preventScroll: true })
  }, [])
  useEffect(() => {
    fail('')
    const controller = new AbortController()
    ref.current?.closest('dialog')?.scrollTo(0, 0)
    evidence(study.id, id, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) store(data)
      })
      .catch((e) => {
        if (!controller.signal.aborted) fail(e.message)
      })
    return () => controller.abort()
  }, [study.id, id])
  const row = proof?.trials.find((t) => t.method === method && t.round === round)
  const answer = row?.inference?.answer
  const count = proof?.trials.filter((t) => t.method === method).length ?? 0
  return (
    <div className="trial" tabIndex={-1} ref={ref}>
      <div className="trial-top">
        <button className="text-btn" onClick={back}>
          <ArrowLeft />
          All results
        </button>
        <div className="actions">
          <button
            className="iconbtn"
            aria-label="Previous case"
            disabled={index < 1}
            onClick={() => choose(ids[index - 1])}
          >
            <ArrowLeft />
          </button>
          <select aria-label="Evidence case" value={id} onChange={(e) => choose(e.target.value)}>
            {ids.map((n) => (
              <option key={n} value={n}>
                {n} · {labels[study.details.find((x) => x.id === n)!.family]}
              </option>
            ))}
          </select>
          <button
            className="iconbtn"
            aria-label="Next case"
            disabled={index + 1 >= ids.length}
            onClick={() => choose(ids[index + 1])}
          >
            <ArrowRight />
          </button>
        </div>
      </div>
      {error ? (
        <p role="alert" className="notice">
          {error}
        </p>
      ) : !row || !proof ? (
        <p role="status">Loading the recorded trial…</p>
      ) : (
        <>
          <div className="trial-guide">
            <h3>{proof.guide.steps[2]}</h3>
            <span>
              {proof.guide.name} · {format(row.pixels)} changed pixels
            </span>
          </div>
          <Frames data={proof} />
          <div className="trial-tools">
            <div className="segment" role="group" aria-label="Evidence used">
              {methods.map((m, i) => (
                <button
                  key={m}
                  aria-pressed={method === m}
                  onClick={() => {
                    setMethod(m)
                    selectRound(1)
                  }}
                >
                  <span>{'ABCD'[i]}</span>
                  {names[m]}
                </button>
              ))}
            </div>
            {count > 1 ? (
              <select
                aria-label="Trial number"
                value={round}
                onChange={(e) => selectRound(+e.target.value)}
              >
                {Array.from({ length: count }, (_, i) => (
                  <option key={i} value={i + 1}>
                    Run {i + 1} of {count}
                  </option>
                ))}
              </select>
            ) : (
              <span>One run</span>
            )}
          </div>
          <div className="trial-notes">
            <div>
              <div className="kicker">
                {row.inference ? modelName(row.inference.model) : 'No model'}
              </div>
              <h3>
                {row.inference
                  ? (answer?.finding.replace('_', ' ') ?? 'Invalid answer')
                  : 'Label rules'}
              </h3>
              <p>
                {answer
                  ? '“' + answer.reason + '”'
                  : (row.inference?.error ??
                    'The browser uses the original name and a short list of known CSV labels.')}
              </p>
              <small>
                {row.inference
                  ? (answer ? 'Cites ' + answer.source + ' · ' : '') + duration(row.inference.ms)
                  : 'Deterministic check'}
              </small>
            </div>
            <div>
              <div className="kicker">
                Decision <ChevronRight /> Step {row.notice.step}
              </div>
              <h3 className={scored.correct ? 'mint' : 'red'}>{labels[scored.actual]}</h3>
              <p>{row.notice.why}</p>
              {row.notice.proposal && <p className="trial-quote">{row.notice.proposal}</p>}
              <small>
                {row.cue ? stamp(row.cue.start) + ' · Frame ' + row.cue.frame : 'No cue flagged'}
              </small>
            </div>
            <div>
              <div className="kicker">Independent replay</div>
              <h3>
                {row.verification.attempted
                  ? row.verification.ok
                    ? 'File passed'
                    : 'Edit blocked'
                  : 'No draft'}
              </h3>
              <p>{row.verification.detail}</p>
              {scored.verified && scored.unnecessary && (
                <p className="red">
                  A click passed even though this action was ambiguous. Hold the edit.
                </p>
              )}
              <small>Answer key · {labels[scored.expected]}</small>
            </div>
          </div>
          <div className="trial-source">
            <span>Source check</span>
            <p>{proof.fileResult}</p>
            <small>
              {['replay', 'rules'].includes(method)
                ? 'Used for this decision'
                : 'Hidden from this method'}
            </small>
          </div>
        </>
      )}
    </div>
  )
}
export function ModelResults({ data }: { data: State }) {
  if (!data.benchmark || !data.alternate) return null
  const sets = [data.benchmark, data.alternate]
  const raw = [
    ['Renames recognised', 'label', 'rename'],
    ['Moves recognised', 'moved', 'moved'],
    ['Colour changes recognised', 'colour', 'style'],
    ['Missing buttons recognised', 'missing', 'missing'],
    ['Bad files identified', 'defect', 'wrong_file'],
  ]
  const matched = (study: Study, family: string, label: string) => {
    const rows = study.details.filter(
      (r) =>
        r.method === 'replay' && (family === 'defect' ? r.expected === 'defect' : r.family === family),
    )
    return rows.filter((r) => r.model === label).length + ' / ' + rows.length
  }
  return (
    <details className="fold" open>
      <summary>
        What did each model notice?
        <ChevronDown />
      </summary>
      <p>
        Each row counts the model’s own findings with all the evidence available. The checker can still
        catch a mistake by inspecting the controls and the file.
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Replay trials</th>
              {sets.map((s) => (
                <th key={s.id}>{modelName(s.results.model)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {raw.map(([label, key, value]) => (
              <tr key={key}>
                <td>{label}</td>
                {sets.map((s) => (
                  <td key={s.id}>{matched(s, key, value)}</td>
                ))}
              </tr>
            ))}
            <tr>
              <td>Invalid replies</td>
              {sets.map((s) => (
                <td key={s.id}>
                  {s.results.methods.replay.errors} / {s.results.methods.replay.calls}
                </td>
              ))}
            </tr>
            <tr>
              <td>Median check time</td>
              {sets.map((s) => (
                <td key={s.id}>{(s.results.methods.replay.median / 1000).toFixed(2)} s</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  )
}
