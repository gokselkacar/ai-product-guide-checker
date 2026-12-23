import { useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  ArrowRight,
  ImageIcon,
  MousePointerClick,
  FileSpreadsheet,
  Film,
  Table2,
  ArrowUpRight,
  Download,
} from 'lucide-react'
import type { State } from './state'
import { ActionText, format, pad, Dialog, modelName, duration } from './ui'

export function Cases({
  data,
  initial,
  run,
}: {
  data: State
  initial: string
  run: (key: string) => void
}) {
  const [pick, set] = useState(initial)
  const r = data.runs.find((x) => x.key === pick)
  return (
    <section className="page cases">
      <h1>Export West sales</h1>
      <p>
        Compare v1.8 with v1.9 across four changes and one unchanged control. Select a case to see the
        checks.
      </p>
      <div className="case-table">
        <div className="case-header">
          {['Release', 'On screen', 'Button name', 'File check', 'Review decision', ''].map((h) => (
            <span key={h}>{h}</span>
          ))}
        </div>
        {data.examples.map(({ key, name }, i) => {
          const a = data.runs.find((t) => t.key === key)
          const current = pick === key
          return a ? (
            <button key={key} className="case-line" aria-pressed={current} onClick={() => set(key)}>
              <strong>
                <span>{pad(i + 1)}</span>
                {name}
              </strong>
              <span>
                {!a.visual.pixels
                  ? 'No change'
                  : a.visual.moved
                    ? 'Moved'
                    : !a.current.controls.length
                      ? 'Button gone'
                      : a.current.originalMatched
                        ? 'Colour changed'
                        : 'Label changed'}
              </span>
              <span>{a.current.clicked || 'None found'}</span>
              <span>
                {
                  {
                    passed: 'Matches',
                    failed: 'Wrong region',
                    unreached: 'Not reached',
                    unknown: 'Unresolved',
                  }[a.current.file.status]
                }
              </span>
              <ActionText r={a} />
              {current ? <ChevronDown /> : <ChevronRight />}
            </button>
          ) : (
            <button className="case-line missing-run" onClick={() => run(key)} key={key}>
              {name} · Run this case <ArrowRight />
            </button>
          )
        })}
      </div>
      {r && (
        <div className="case-info">
          <div>
            <h2>{r.title}</h2>
            <a className="primary" href={'#/replay/' + r.key}>
              <Film />
              Open replay
            </a>
          </div>
          <div>
            <ImageIcon />
            <h3>{format(r.visual.pixels)} changed pixels</h3>
            <p>
              {r.visual.pixels
                ? 'Inspect the highlighted button in both captures.'
                : 'Both report screenshots are identical.'}
            </p>
          </div>
          <div>
            <MousePointerClick />
            <h3>{r.current.originalMatched ? 'Original step works' : 'Original step fails'}</h3>
            <p>
              {r.current.originalMatched
                ? 'The button matches the guide.'
                : r.current.clicked
                  ? 'The checker tried the only alternative, ' + r.current.clicked + '.'
                  : 'The checker stopped after choosing West.'}
            </p>
          </div>
          <div>
            <FileSpreadsheet className={r.action === 'defect' ? 'red' : ''} />
            <h3>
              {r.current.file.status === 'passed'
                ? 'File verified'
                : r.current.file.status === 'failed'
                  ? 'Wrong file'
                  : 'No file'}
            </h3>
            <p>{r.current.file.reason}</p>
          </div>
        </div>
      )}
    </section>
  )
}

import type { TrialMetrics } from './types'
import type { Summary } from './state'
type Dataset = NonNullable<State['benchmark']>
import { methods, names, labels, ModelResults, TrialView } from './trials'
const options = [
  {
    name: 'Missed failures',
    key: 'misses',
    den: 'failures',
    negative: true,
    definition:
      'A missing action or a bad download that the method failed to identify. Lower is better.',
  },
  {
    name: 'False alerts',
    key: 'falseAlerts',
    den: 'clean',
    negative: true,
    definition:
      'A warning or unnecessary change on a working guide with a valid file. Lower is better.',
  },
  {
    name: 'Verified fixes',
    key: 'fixed',
    den: 'fixable',
    negative: false,
    definition: 'An edit on a fixable guide that passed in a clean browser. Higher is better.',
  },
  {
    name: 'Right decision',
    key: 'correct',
    den: 'cases',
    negative: false,
    definition:
      'The initial action matches the answer key, before independent verification. Higher is better.',
  },
] as const
function saveDetails(data: Dataset) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = `${data.id}-scores.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 800)
}
function Disagreements({ data, close }: { data: Dataset; close: () => void }) {
  const [filter, set] = useState('failures')
  const [id, choose] = useState('')
  const list = data.details.filter((d) =>
    filter === 'failures' ? !d.correct : filter === 'all' || d.method === filter,
  )
  const ids = [...new Set(list.map((t) => t.id))]
  const group = (id: string, m: string) => data.details.filter((t) => t.id === id && t.method === m)
  if (id)
    return (
      <Dialog key="evidence" style="disagreements" title={'Recorded evidence · ' + id} close={close}>
        <TrialView study={data} id={id} choose={choose} back={() => choose('')} />
      </Dialog>
    )
  return (
    <Dialog key="table" style="disagreements" title="Case results" close={close}>
      <div className="exam">
        <p>
          Open a case to see both screenshots and the model’s answer. Expand a decision for the
          individual runs.
        </p>
        <select aria-label="Filter results" value={filter} onChange={(e) => set(e.target.value)}>
          <option value="failures">Disagreements</option>
          <option value="all">All cases</option>
        </select>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Case</th>
              <th>Key</th>
              {methods.map((m) => (
                <th key={m}>{names[m]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ids.map((id) => {
              const item = list.find((d) => d.id === id)!
              return (
                <tr key={id}>
                  <td>
                    <button
                      className="sample-link"
                      aria-label={'Open evidence for ' + id}
                      onClick={() => choose(id)}
                    >
                      {id} <ArrowUpRight />
                    </button>
                    <small>{labels[item.family]}</small>
                  </td>
                  <td>{labels[item.expected]}</td>
                  {methods.map((m) => (
                    <Cell key={m} group={group(id, m)} />
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {!ids.length && <p>No disagreements were recorded.</p>}
    </Dialog>
  )
}
function Cell({ group }: { group: Summary[] }) {
  const count = group.filter((t) => t.correct).length
  const label = [...new Set(group.map((t) => labels[t.actual]))].join(' / ')
  return (
    <td>
      <details>
        <summary className={count === group.length ? 'mint' : 'red'}>
          {label}
          <small>
            {count} / {group.length}
          </small>
        </summary>
        {group.map((t) => (
          <p key={t.round}>
            #{t.round} {t.reason}{' '}
            {t.proposal && `${t.proposal} Replay ${t.verified ? 'passed' : 'failed'}.`}
          </p>
        ))}
      </details>
    </td>
  )
}
function Comparison({ data }: { data: State }) {
  const group = data.comparison
  if (!group) return null
  const models = [...new Set(group.results.map((t) => t.model))]
  return (
    <details className="fold">
      <summary>
        Five development cases <ChevronDown />
      </summary>
      <p>
        Five development cases with the same evidence and prompt. These are the raw model findings
        before the file and control checks decide what to do. Times include loading and cache effects.
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Case</th>
              {models.map((m) => (
                <th key={m}>{modelName(m)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.examples.map((e) => (
              <tr key={e.key}>
                <td>{e.name}</td>
                {models.map((m) => {
                  const t = group.results.find((x) => x.key === e.key && x.model === m)
                  return (
                    <td key={m}>
                      {t ? (
                        <>
                          {t.answer?.finding.replace('_', ' ') ?? 'No answer'}{' '}
                          <small>{duration(t.ms)}</small>
                        </>
                      ) : (
                        'No run'
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>Open each case’s evidence to see why a file error can override a model answer.</p>
    </details>
  )
}
const stats: [string, (d: TrialMetrics) => string][] = [
  ['Correct on first run', (d) => d.firstPass + ' / 32'],
  ['Guide issues missed', (d) => d.guideMiss + ' / ' + d.guideProblems],
  ['Product failures missed', (d) => d.misses + ' / ' + d.failures],
  ['False alerts', (d) => d.falseAlerts + ' / ' + d.clean],
  ['Unsafe keep decisions', (d) => String(d.unsafe)],
  ['Verified edits / proposals', (d) => (d.edits ? d.fixed + ' / ' + d.edits : 'No edits')],
  ['Drafts blocked by replay', (d) => String(d.blockedEdits)],
  ['Unsafe edits that passed', (d) => String(d.unsafeApproval)],
  ['Sent for investigation', (d) => String(d.abstained)],
  ['Step and frame hits', (d) => d.timeHits + ' / ' + d.timed],
  [
    'Mean error on matched cues',
    (d) => (d.timeHits ? (d.timeError / d.timeHits).toFixed(2) + ' s' : 'No hits'),
  ],
  ['Invalid model outputs', (d) => (d.calls ? String(d.errors) : 'No model')],
  ['Decisions that varied', (d) => (d.calls ? d.unstable + ' / 32' : 'One run')],
  ['Median / slowest', (d) => duration(d.median) + ' / ' + duration(d.slowest)],
  ['Model calls', (d) => format(d.calls)],
  ['Input / output tokens', (d) => format(d.input) + ' / ' + format(d.output)],
  ['API cost', (d) => (d.cost === null ? 'Unknown' : '$' + d.cost.toFixed(2))],
]
export function Evaluation({ data }: { data: State }) {
  const [focus, switchTo] = useState(0),
    [inspect, show] = useState(false)
  const [other, selectModel] = useState(false)
  const bench = other ? data.alternate : data.benchmark
  if (!bench)
    return (
      <section className="page">
        <h1>Evaluation</h1>
        <p>
          There is no completed comparison yet. Run the local evaluation to measure these methods on 32
          separate cases.
        </p>
        <Comparison data={data} />
      </section>
    )
  const { results: r } = bench
  const { name, key, den, definition, negative } = options[focus]
  const vals = r.methods
  const faulty = bench.details.filter((x) => x.method === 'replay' && x.expected === 'defect')
  const noticed = faulty.filter((x) => x.model === 'wrong_file')
  const caught = faulty.filter((x) => x.actual === 'defect')
  const unsafe = bench.details.filter((x) => x.method === 'pictures' && x.verified && x.unnecessary)
  return (
    <section className="page eval">
      <div className="title-line">
        <h1>What does replay catch?</h1>
        <div className="actions">
          {data.alternate && data.benchmark && (
            <select
              aria-label="Evaluation model"
              value={other ? 'other' : 'main'}
              onChange={(e) => selectModel(e.target.value === 'other')}
            >
              <option value="main">{modelName(data.benchmark.results.model)}</option>
              <option value="other">{modelName(data.alternate.results.model)}</option>
            </select>
          )}
          <button className="text-btn" onClick={() => saveDetails(bench)}>
            <Download />
            Scores
          </button>
          <button className="subtle" onClick={() => show(true)}>
            <Table2 />
            Case results
          </button>
        </div>
      </div>
      <p>
        {r.cases} synthetic cases · {r.trials} trials · Three runs per AI method and one rules-only run
        per case
      </p>
      {bench.stale && (
        <p className="notice">
          Archived experiment. The local checker has changed since these results were captured.
        </p>
      )}
      {data.vision && (
        <a className="vision-link" href="#/evaluation/models">
          <strong>
            Compare eight models <ArrowRight />
          </strong>
        </a>
      )}
      <div className="chart-block">
        <div className="metric-controls">
          {options.map((o, i) => (
            <button key={o.key} onClick={() => switchTo(i)} aria-pressed={focus === i}>
              {o.name}
            </button>
          ))}
        </div>
        <div className="graph">
          <div className="bars" role="group" aria-label={modelName(r.model) + ' · ' + name}>
            {methods.map((m, i) => {
              const s = vals[m],
                fraction = s[den] ? s[key] / s[den] : 0
              return (
                <div key={m} className={`bar-line ${m === 'replay' ? 'strong' : ''}`}>
                  <span>
                    <b>{'ABCD'[i]}</b>
                    {names[m]}
                  </span>
                  <div className="bar-track">
                    <div
                      className={'fill ' + (negative ? 'loss' : 'win')}
                      style={{ width: fraction * 100 + '%' }}
                    />
                  </div>
                  <span className="numbers">
                    {s[den] ? (
                      <>
                        {s[key]} <i>/ {s[den]}</i>
                      </>
                    ) : (
                      'N/A'
                    )}
                  </span>
                </div>
              )
            })}
          </div>
          <aside>
            <p>{definition}</p>
            <p>
              {vals.replay.misses + vals.rules.misses === 0
                ? 'Both replay methods identified every product failure.'
                : `The AI replay missed ${vals.replay.misses} of ${vals.replay.failures} product failures.`}{' '}
              {vals.replay.fixed} of {vals.replay.fixable} fixable trials passed fresh verification
              with AI. Rules alone fixed {vals.rules.fixed} of {vals.rules.fixable}.
            </p>
            <button className="text-btn" onClick={() => show(true)}>
              Inspect disagreements <ArrowUpRight />
            </button>
          </aside>
        </div>
      </div>
      <div className="finding-strip">
        <div>
          <h3>
            The model flagged {noticed.length} of {faulty.length} file defects
          </h3>
          <p>The model saw the file check. Its wording was advisory.</p>
        </div>
        <div>
          <h3 className="mint">
            Replay caught {caught.length} of {faulty.length} file defects
          </h3>
          <p>A failed file check blocks any wording change.</p>
        </div>
        <div>
          <h3 className="revise">
            {vals.replay.errors} invalid replies in {vals.replay.calls} replay trials
          </h3>
          <p>With no reliable label, the reviewer gets no draft.</p>
        </div>
      </div>
      <ModelResults data={data} />
      <details className="fold" open>
        <summary>
          Measurements <ChevronDown />
        </summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Measure</th>
                {methods.map((m) => (
                  <th key={m}>{names[m]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {stats.map(([label, value]) => (
                <tr key={label}>
                  <td>{label}</td>
                  {methods.map((m) => (
                    <td key={m}>{value(vals[m])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <details className="fold">
        <summary>
          How to read the results <ChevronDown />
        </summary>
        <p>
          A gets the guide and two pre-click images. B adds the names and positions of buttons. C also
          clicks the action and checks the actual file against the order ledger. D runs the same
          browser checks with a short list of known labels and no model.
        </p>
        <p>
          Every proposed change gets a new browser session. A bad download blocks the correction.
          Repeated trials use the same case and may share cached inputs. A request for investigation is
          the right decision when the controls are ambiguous.
        </p>
        {!!unsafe.length && (
          <p>
            On {unsafe.length} screenshot trials, a guessed label passed a fresh download despite
            ambiguity. The full checker holds these cases because it sees multiple possible buttons. A
            passed replay alone cannot establish intent.
          </p>
        )}
        <p>
          Video matching uses indexed cues and decoded timestamps. These results measure one synthetic
          product and one browser. API cost excludes hardware, power and human review.
        </p>
        {r.notes.map((t) => (
          <p key={t}>{t}</p>
        ))}
        <div className="finger">
          Study {bench.id} · Model {r.digest.slice(0, 14)} · Inputs {r.inputHash.slice(0, 14)}
        </div>
      </details>
      {data.pilot && (
        <details className="fold">
          <summary>
            What failed in the pilot <ChevronDown />
          </summary>
          <p>
            The first image-only test rejected {data.pilot.errors} of {data.pilot.attempts} answers. In{' '}
            {data.pilot.missingSources}, the model cited evidence it had never received. The response
            schema now lists only the available sources. A separate set of cases tests the change.
            Pilot results are excluded from the chart.
          </p>
        </details>
      )}
      <Comparison data={data} />
      {inspect && <Disagreements data={bench} close={() => show(false)} />}
    </section>
  )
}
