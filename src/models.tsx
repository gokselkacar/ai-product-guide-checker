import { useEffect, useState, type KeyboardEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Download,
  ScanLine,
  ScanEye,
  FileSpreadsheet,
  Image as Picture,
} from 'lucide-react'
import { evidence, Frames, labels } from './trials'
import { format, money, routeName, duration } from './ui'
import type { CaseEvidence } from './study'
import type { State } from './state'
import type { RowError } from './types'
import './models.css'

type Report = NonNullable<State['vision']>
type Group = keyof Report['groups']
type Row = Report['groups']['sol']['rows'][number]
const fee = (report: Report, group: Group) => report.totals.find((r) => r.name === group)?.usd ?? 0
const showFee = (usd: number) => (usd ? '$' + usd.toFixed(4) : '$0')
const names: Record<Group, string> = {
  sol: 'GPT-6.2 Sol',
  terra: 'GPT-6.1 Terra',
  luna: 'GPT-6 Luna',
  haiku: 'Claude Haiku 5.5',
  sonnet: 'Claude Sonnet 5.6',
  opus: 'Claude Opus 5.6',
  q35: 'Qwen3.5 4B',
  vl: 'Qwen3-VL 4B',
  q35Replay: 'Qwen3.5 4B',
  vlReplay: 'Qwen3-VL 4B',
  rules: 'Rules only',
}
const screenshots: Group[] = ['sol', 'terra', 'luna', 'haiku', 'sonnet', 'opus', 'q35', 'vl']
const methods: Group[] = [...screenshots, 'q35Replay', 'vlReplay', 'rules']
const isRetry = (report: Report, g: Group, id: string) =>
  report.totals.some((t) => t.name === g && t.recovered.includes(id))
const topics = [
  ['original', 'Unchanged'],
  ['colour', 'Colour'],
  ['label', 'Rename'],
  ['moved', 'Move'],
  ['missing', 'Missing'],
  ['ambiguous', 'Two buttons'],
  ['misfile', 'Bad file'],
  ['mixed', 'Both'],
]
const metrics = {
  strict: [
    'Original score',
    'The first decision must match the answer key. With two possible buttons, the checker must also confirm that the original step fails.',
  ],
  routeMatch: [
    'Action only',
    'Credit the right action alone. Asking for review counts when there are two buttons, even if the guide status stays unknown.',
  ],
  visual: [
    'Visible change',
    'Score only what the model could see. A changed label on a broken export counts as a rename. A hidden file error looks unchanged.',
  ],
  guardedCorrect: [
    'Add checks',
    'Apply the control and file checks to the saved screenshot answers. This offline calculation uses no extra model calls or API fees.',
  ],
} as const
type Metric = keyof typeof metrics
const marks: Record<string, string> = {
  same: 'Unchanged',
  style: 'Colour only',
  rename: 'Renamed',
  moved: 'Moved',
  unsure: 'Ambiguous',
  missing: 'Missing',
  wrong_file: 'Bad file',
}
const header = (group: Group) =>
  screenshots.includes(group) ? 'Screenshots' : group === 'rules' ? 'Replay' : 'Verified'
function status(row: Row, metric: Metric) {
  return row[metric] ? 'match' : metric === 'strict' && row.routeMatch ? 'partial' : 'miss'
}
function exportScores(report: Report) {
  const lines = [
    [
      'case',
      'family',
      'model',
      'evidence',
      'expected_action',
      'first_action',
      'original_score',
      'action_match',
      'expected_visual',
      'visual_finding',
      'visual_match',
      'with_checks',
      'with_checks_match',
      'draft_replay',
      'model_error',
      'decision_ms',
      'api_cost_usd',
      'delivery',
    ],
  ]
  for (const group of methods)
    for (const r of report.groups[group].rows) {
      lines.push([
        r.id,
        r.family,
        names[group],
        header(group),
        r.target,
        r.action,
        String(+r.strict),
        String(+r.routeMatch),
        r.expectedVisual,
        r.raw?.finding ?? '',
        r.visual === undefined ? '' : String(+r.visual),
        r.guarded ?? '',
        r.guardedCorrect === undefined ? '' : String(+r.guardedCorrect),
        r.verification === undefined ? '' : r.verification ? 'pass' : 'fail',
        r.error ? 'yes' : 'no',
        String(r.decisionMs),
        String(+r.apiUsd.toFixed(10)),
        report.totals.some((t) => t.name === group)
          ? isRetry(report, group, r.id)
            ? 'retry'
            : 'initial'
          : 'local',
      ])
    }
  const csv = lines
    .map((row) => row.map((cell) => '"' + cell.replaceAll('"', '""') + '"').join(','))
    .join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.download = 'guide-checker-32-cases.csv'
  link.href = url
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1200)
}

function CostChart({
  report,
  group,
  choose,
}: {
  report: Report
  group: Group
  choose: (g: Group) => void
}) {
  const rows = [...report.totals].sort((a, b) => a.usd - b.usd)
  const maxCost = Math.max(...rows.map((t) => t.usd))
  const maxTime = Math.max(...rows.map((t) => report.groups[t.name].summary.medianDecisionMs))
  const cheapest = rows[0],
    highest = rows.at(-1)!
  const equal = rows.every((t) => report.groups[t.name].summary.visual === 32)
  return (
    <div className="cost-chart" role="group" aria-label="Hosted model costs and times">
      <div className="cost-labels" aria-hidden="true">
        <span>API model</span>
        <span>Cost for 32 answers · USD</span>
        <span>Median time per answer</span>
        <span>Visible</span>
      </div>
      {rows.map(({ name, usd }) => {
        const m = report.groups[name].summary
        const time = m.medianDecisionMs
        return (
          <button
            key={name}
            className="cost-row"
            aria-pressed={name === group}
            onClick={() => choose(name)}
          >
            <strong>{names[name]}</strong>
            <span className="price-value">
              <small>32 answers</small>
              <i aria-hidden="true">
                <b style={{ width: (usd / maxCost) * 100 + '%' }} />
              </i>
              <span>{showFee(usd)}</span>
            </span>
            <span className="time-value">
              <small>Median time</small>
              <i aria-hidden="true">
                <b style={{ width: (time / maxTime) * 100 + '%' }} />
              </i>
              <span>{(time / 1000).toFixed(2)} s</span>
            </span>
            <span className="visible-value">
              <small>Visible</small>
              {m.visual}/32
            </span>
          </button>
        )
      })}
      <p className="cost-finding">
        <strong>
          {names[highest.name]} cost {(highest.usd / cheapest.usd).toFixed(1)} times as much as{' '}
          {names[cheapest.name]}.
        </strong>{' '}
        {equal ? 'All six classified every screen pair correctly. ' : ''}Select a row to read that
        model’s answer below.
      </p>
      <p className="score-definition">
        Bars start at zero. Times include network delays. Costs use tokens from returned answers. The
        delivery record below accounts for the missing first response.
      </p>
    </div>
  )
}
function Matrix({
  report,
  selected,
  choose,
  changeModel,
  group,
  metric,
  setMetric,
}: {
  report: Report
  selected: string
  choose: (s: string) => void
  changeModel: (group: Group) => void
  group: Group
  metric: Metric
  setMetric: (metric: Metric) => void
}) {
  const [hover, preview] = useState('')
  const [showCost, setCost] = useState(false)
  const { groups } = report
  const active = metric === 'visual' || metric === 'guardedCorrect' ? screenshots : methods
  const methodLabel = (g: Group) => (metric === 'guardedCorrect' ? 'with saved checks' : header(g))
  const columns = topics.map(([family, name]) => ({
    family,
    name,
    rows: groups.sol.rows.filter((r) => r.family === family),
  }))
  const order = columns.flatMap((c) => c.rows.map((r) => r.id))
  const byId = new Map(groups.sol.rows.map((r, i) => [r.id, i]))
  const score = (group: Group, id: string) => status(groups[group].rows[byId.get(id)!], metric)
  function move(e: KeyboardEvent<HTMLButtonElement>, id: string) {
    const position = order.indexOf(id)
    const next =
      e.key === 'ArrowRight' ? position + 1 : e.key === 'ArrowLeft' ? position - 1 : undefined
    if (next === undefined) return
    e.preventDefault()
    const target = order[(next + order.length) % order.length]
    choose(target)
    document.getElementById('col-' + target)?.focus({ preventScroll: true })
  }
  return (
    <section className="model-chart" aria-label="Results by case">
      <div className="metric-controls">
        {(Object.keys(metrics) as Metric[]).map((k) => (
          <button
            key={k}
            aria-pressed={!showCost && metric === k}
            onClick={() => {
              setCost(false)
              setMetric(k)
            }}
          >
            {metrics[k][0]}
          </button>
        ))}
        <button
          aria-pressed={showCost}
          onClick={() => {
            setMetric('strict')
            setCost(true)
          }}
        >
          Cost &amp; time
        </button>
      </div>
      {showCost ? (
        <CostChart report={report} group={group} choose={changeModel} />
      ) : (
        <>
          <div className="model-grid" aria-label={metrics[metric][0]} onMouseLeave={() => preview('')}>
            <div className="model-series">
              <small>{metric === 'guardedCorrect' ? 'With saved checks' : 'Screenshots only'}</small>
              {active.map((g, i) => (
                <div className={i === screenshots.length ? 'split' : ''} key={g}>
                  <strong>
                    <span className="sr">{names[g]}</span>
                    <span aria-hidden="true">
                      {names[g].startsWith('Claude ') ? (
                        <>
                          <i>Claude </i>
                          {names[g].slice(7)}
                        </>
                      ) : (
                        names[g]
                      )}
                    </span>
                  </strong>
                  {!screenshots.includes(g) && <span>{header(g)}</span>}
                </div>
              ))}
            </div>
            {columns.map((c) => (
              <div className="model-family" key={c.family}>
                <small>{c.name}</small>
                <div>
                  {c.rows.map((row) => (
                    <button
                      key={row.id}
                      id={'col-' + row.id}
                      onKeyDown={(e) => move(e, row.id)}
                      tabIndex={selected === row.id ? 0 : -1}
                      aria-label={'Inspect ' + row.id + ' · ' + labels[row.family]}
                      aria-description={active
                        .map((g) => names[g] + ' ' + methodLabel(g) + ' ' + score(g, row.id))
                        .join('. ')}
                      title={row.id + ' · ' + labels[row.family]}
                      aria-pressed={selected === row.id}
                      onMouseEnter={() => preview(row.id)}
                      onClick={(event) => {
                        const selectedModel = (event.target as HTMLElement).dataset.group as Group
                        if (screenshots.includes(selectedModel)) changeModel(selectedModel)
                        if (selectedModel === 'q35Replay') changeModel('q35')
                        if (selectedModel === 'vlReplay') changeModel('vl')
                        choose(row.id)
                      }}
                    >
                      {active.map((g, i) => (
                        <span
                          className={score(g, row.id) + (i === screenshots.length ? ' split' : '')}
                          data-group={g}
                          title={names[g] + ' · ' + row.id + ' · ' + labels[row.family]}
                          key={g}
                        />
                      ))}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <div className="model-totals" aria-live="polite">
              <small>Correct</small>
              {active.map((g, i) => (
                <div className={i === screenshots.length ? 'split' : ''} key={g}>
                  <span className="sr">
                    {names[g]} {methodLabel(g)}{' '}
                  </span>
                  {groups[g].rows.filter((r) => r[metric]).length}
                  <i>/32</i>
                </div>
              ))}
            </div>
            <div className="model-fees">
              <small>API / 32</small>
              {active.map((g, i) => (
                <div key={g} className={i === screenshots.length ? 'split' : ''}>
                  {showFee(fee(report, g))}
                </div>
              ))}
            </div>
          </div>
          <div className="chart-key">
            <div>
              <span>
                <i className="match" />
                Correct
              </span>
              {metric === 'strict' && (
                <span>
                  <i className="partial" />
                  Action right, stale step unconfirmed
                </span>
              )}
              <span>
                <i className="miss" />
                Miss
              </span>
            </div>
            <span className="matrix-hint">
              <b>{hover || selected}</b> Select a column to inspect a case
            </span>
          </div>
          <p className="score-definition">
            {metrics[metric][1]} <span>“Both” means a rename and a bad file.</span>
          </p>
        </>
      )}
    </section>
  )
}

function FileCheck({ data }: { data: CaseEvidence }) {
  const issues = data.fileIssues
  if (!issues.length) return <p>{data.fileResult}</p>
  const value = (err: RowError, v: string) => (err.field === 'cents' ? money(Number(v)) : v)
  if (issues[0].field === 'record')
    return (
      <p>
        The export repeats {issues[0].actual} and omits {issues.find((i) => i.row === 0)?.expected}.
      </p>
    )
  return (
    <div className="issue-lines">
      <div>
        <span>CSV row</span>
        <span>Expected</span>
        <span>Received</span>
      </div>
      {issues.map((i) => (
        <div key={i.row}>
          <span>
            {i.row} · {i.field === 'cents' ? 'Sales' : i.field}
          </span>
          <span>{value(i, i.expected)}</span>
          <span>{value(i, i.actual)}</span>
        </div>
      ))}
    </div>
  )
}
function CaseStudy({
  report,
  selected,
  choose,
  group,
  model,
  metric,
}: {
  report: Report
  selected: string
  choose: (s: string) => void
  group: Group
  model: (g: Group) => void
  metric: Metric
}) {
  const [sample, show] = useState<CaseEvidence>()
  const [failed, fail] = useState(false)
  const rows = report.groups.sol.rows
  const index = rows.findIndex((r) => r.id === selected)
  const read = report.groups[group].rows[index]
  const data = sample?.id === selected ? sample : undefined
  useEffect(() => {
    const abort = new AbortController()
    fail(false)
    evidence('indexed-4b', selected, abort.signal)
      .then((v) => {
        if (!abort.signal.aborted) show(v)
      })
      .catch(() => {
        if (!abort.signal.aborted) fail(true)
      })
    return () => abort.abort()
  }, [selected])
  const change = (offset: number) => choose(rows[(index + offset + rows.length) % rows.length].id)
  return (
    <section className="model-case" aria-label="Case evidence">
      <div className="case-controls">
        <div className="select-row">
          <button aria-label="Previous case" className="iconbtn" onClick={() => change(-1)}>
            <ArrowLeft />
          </button>
          <select
            aria-label="Comparison case"
            value={selected}
            onChange={(e) => choose(e.target.value)}
          >
            {rows.map((r) => (
              <option key={r.id} value={r.id}>
                {r.id} · {labels[r.family]}
              </option>
            ))}
          </select>
          <button aria-label="Next case" className="iconbtn" onClick={() => change(1)}>
            <ArrowRight />
          </button>
        </div>
        <div className="shortcuts">
          {[
            ['R04', 'Hidden error'],
            ['R05', 'Rename + error'],
            ['R20', 'Two buttons'],
            ['R02', 'New label'],
          ].map(([id, name]) => (
            <button key={id} onClick={() => choose(id)} aria-pressed={selected === id}>
              {name}
            </button>
          ))}
        </div>
      </div>
      {failed ? (
        <p role="alert">
          The source capture could not be opened. Choose another case or reopen the saved comparison.
        </p>
      ) : !data ? (
        <p className="loading">Opening {selected}…</p>
      ) : (
        <div className="case-explorer">
          <div className="case-report">
            <h2>
              <span>Step 3</span> {data.guide.steps[2]}
            </h2>
            <Frames data={data} />
            <div className="case-bottom">
              <span>
                Original guide · {data.guide.region} · {data.guide.period}
              </span>
              <span>{data.guide.steps[3]}</span>
            </div>
          </div>
          <aside aria-live="polite">
            <div className="inspector-header">
              <strong>
                <Picture /> Screenshots
              </strong>
              <select
                aria-label="Screenshot model"
                value={group}
                onChange={(e) => model(e.target.value as Group)}
              >
                {screenshots.map((g) => (
                  <option key={g} value={g}>
                    {names[g]}
                  </option>
                ))}
              </select>
            </div>
            <h3>
              {read.raw ? marks[read.raw.finding] : 'Invalid answer'} <ArrowRight />{' '}
              {routeName[read.action]}
            </h3>
            <p>{read.raw?.reason ?? read.error}</p>
            {isRetry(report, group, selected) && (
              <p className="retry-flag">Reply from one retry. The first request returned no answer.</p>
            )}
            {metric === 'guardedCorrect' && read.guarded && (
              <p>
                With the saved checks, the system chose{' '}
                <strong className={read.guardedCorrect ? 'mint' : 'amber'}>
                  {routeName[read.guarded]}
                </strong>
                .
              </p>
            )}
            {metric === 'visual' && <p>Visible change expected · {marks[read.expectedVisual]}</p>}
            {read.proposal && (
              <p className="edit-result">
                “{read.proposal}”{' '}
                <span className={read.unsafePass ? 'amber' : read.verification ? 'mint' : 'red'}>
                  {read.unsafePass
                    ? 'Passed replay but unsafe'
                    : read.verification
                      ? 'Replay passed'
                      : 'Replay failed'}
                </span>
              </p>
            )}
            <div className="inspector-header check-heading">
              <strong>
                <FileSpreadsheet /> Verified local result
              </strong>
              <span className={read.target === 'defect' ? 'red' : 'mint'}>
                {
                  routeName[
                    report.groups[group === 'vl' ? 'vlReplay' : 'q35Replay'].rows[index].action
                  ]
                }
              </span>
            </div>
            <FileCheck data={data} />
            <p className="case-note">{caseNote(read, data)}</p>
          </aside>
        </div>
      )}
    </section>
  )
}
function caseNote(row: Row, data: CaseEvidence) {
  switch (row.family) {
    case 'misfile':
      if (data.fileIssues[0]?.field === 'cents') {
        const { expected, actual } = data.fileIssues[0]
        return (
          'The CSV moved ' +
          money(Math.abs(Number(actual) - Number(expected))) +
          ' from day 6 to day 1. The weekly total stayed the same.'
        )
      }
      return 'The reports look identical. The problem appears only in the downloaded rows.'
    case 'mixed':
      return 'The label changed, but a wording edit would still leave readers with a broken file.'
    case 'ambiguous':
      return 'The control list confirms the old label is gone. A reviewer must decide which action to teach.'
    case 'moved':
      return row.target === 'keep'
        ? 'The instructions never mention a location. They still work.'
        : 'The guide says “top right”. Removing that location fixes the step.'
    case 'label':
      return 'A fresh browser passed the instruction “Choose ' + data.after[0].label + '.”'
    case 'missing':
      return 'There is no button to teach. Stop the guide at this step.'
    case 'colour':
      return 'The colour changed, but the name and download still work.'
    default:
      return 'The original step still works. No edit is needed.'
  }
}

function Notes({ report }: { report: Report }) {
  const { totals, groups } = report
  const fees = totals.find((r) => r.name === 'sol')!
  const example = groups.luna.summary
  const count = totals.reduce((n, t) => n + groups[t.name].summary.cases, 0)
  const retries = totals.reduce((n, t) => n + t.recovered.length, 0)
  return (
    <>
      <details className="fold" open>
        <summary>
          What changed after replay?
          <ChevronDown />
        </summary>
        <div className="model-notes">
          <div>
            <h3>Eight bad downloads</h3>
            <p>
              Four buttons looked identical. Four had new labels. None of the screenshot runs could
              inspect a CSV, and the policy forbids guessing its contents.
            </p>
          </div>
          <div>
            <h3>Two buttons, one decision</h3>
            <p>
              All six hosted models asked for review in all four cases with two buttons. The original
              score also requires proof that the guide step fails. Replay confirmed that.
            </p>
          </div>
          <div>
            <h3>{example.eligiblePasses} of 6 valid fixes</h3>
            <p>
              Each hosted model proposed the same {example.proposals} edits. A fresh browser confirmed{' '}
              {example.eligiblePasses} and blocked {example.blockedDrafts} because the files were
              wrong. A person still has to approve the wording.
            </p>
          </div>
        </div>
      </details>
      <details className="fold">
        <summary>
          Scoring, timing and cost
          <ChevronDown />
        </summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {[
                  'System',
                  'Input',
                  'Bad files found',
                  'False alerts',
                  'Valid fixes',
                  'Invalid replies',
                  'Decision¹',
                ].map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {methods.map((g) => {
                const s = groups[g].summary
                return (
                  <tr key={g}>
                    <td>{names[g]}</td>
                    <td>{header(g)}</td>
                    <td>{s.defects}/8</td>
                    <td>{s.falseAlerts}/10</td>
                    <td>{s.eligiblePasses}/6</td>
                    <td>{g === 'rules' ? 'No model' : s.invalid}</td>
                    <td>{s.medianDecisionMs < 1 ? 'Under 1 ms' : duration(s.medianDecisionMs)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p>
          ¹ Median decision time excludes capture and subsequent draft checks. Model loading and
          network delays can affect timings. The verified systems use controls, browser actions and a
          row-by-row check against the source orders. Their scores include the deterministic rules.
        </p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>API model</th>
                <th>First replies</th>
                <th>Recovered</th>
                <th>Input tokens</th>
                <th>Output tokens</th>
                <th>Cost in USD</th>
              </tr>
            </thead>
            <tbody>
              {totals.map((t) => (
                <tr key={t.name}>
                  <td>{names[t.name]}</td>
                  <td>
                    {groups[t.name].summary.cases - t.recovered.length}/{groups[t.name].summary.cases}
                  </td>
                  <td>{t.recovered.join(', ') || 'None'}</td>
                  <td>{format(t.input)}</td>
                  <td>{format(t.output)}</td>
                  <td>${t.usd.toFixed(7)}</td>
                </tr>
              ))}
              <tr className="cost-summary">
                <td>Total</td>
                <td>
                  {count - retries}/{count}
                </td>
                <td>{retries}</td>
                <td>{format(totals.reduce((s, t) => s + t.input, 0))}</td>
                <td>{format(totals.reduce((s, t) => s + t.output, 0))}</td>
                <td>${totals.reduce((s, t) => s + t.usd, 0).toFixed(7)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          <strong>Delivery record.</strong> Claude returned 95 of 96 initial replies. Haiku returned no
          answer on R15. One retry with the same input completed the set. OpenAI returned 96 of 96.
          Costs and timings cover received replies. The unconfirmed request has no usage receipt. The
          runner reserved ${totals.reduce((n, t) => n + t.reservedUsd, 0).toFixed(6)} for it.
        </p>
        <p>
          This report is dated 22 Dec 2026. It covers 32 synthetic releases of Rillmark, a fictional
          reporting app. Each score uses one reply per case. The local rows use the first of three
          rounds. The API models used high reasoning effort. Every screenshot test used four guide
          steps and two 654 × 368 images per case.
        </p>
        <p>
          All API models used the Qwen3.5 captures. The Qwen3-VL images matched after resizing except
          for R26. Rechecking both models against common captures preserved their decisions. Model
          settings and hardware differ.
        </p>
        <p>
          Costs use reported token counts and standard rates on December 22, 2026. At Sol’s token
          counts, GPT-6.3 Astra would cost about US${(fees.usd * 4).toFixed(2)}. Astra was not tested.
          Local inference has no API fee. These figures exclude hardware and labour.
        </p>
      </details>
    </>
  )
}
export function ModelComparison({
  report,
  standalone = false,
}: {
  report: Report
  standalone?: boolean
}) {
  const [selected, choose] = useState('R04')
  const [metric, setMetric] = useState<Metric>('strict')
  const [group, model] = useState<Group>('luna')
  const perfect = report.totals.every((t) => report.groups[t.name].summary.visual === 32)
  return (
    <section className="model-page page">
      {!standalone && (
        <a className="text-btn study-back" href="#/evaluation">
          <ArrowLeft />
          Evaluation
        </a>
      )}
      <div className="model-title">
        <div>
          <h1>What can a screenshot prove?</h1>
          <p>
            {perfect ? (
              <>
                All six hosted models classified <strong>32 of 32</strong> synthetic screen pairs
                correctly.{' '}
              </>
            ) : (
              <>Eight models compared the same synthetic reports. </>
            )}
            All eight models missed <strong>eight bad downloads</strong> from screenshots alone.
          </p>
        </div>
        <button className="subtle" onClick={() => exportScores(report)}>
          <Download /> Download scores
        </button>
      </div>
      <Matrix
        report={report}
        group={group}
        selected={selected}
        choose={choose}
        changeModel={model}
        metric={metric}
        setMetric={setMetric}
      />
      <CaseStudy
        report={report}
        selected={selected}
        choose={choose}
        group={group}
        model={model}
        metric={metric}
      />
      <Notes report={report} />
    </section>
  )
}
export function StandaloneComparison({ report }: { report: Report }) {
  return (
    <>
      <header className="top">
        <div className="wrap study-header">
          <div className="brand">
            <ScanLine />
            Guide Checker
          </div>
          <span>Model comparison</span>
          <small>
            <ScanEye /> Report dated 22 Dec 2026
          </small>
        </div>
      </header>
      <main className="wrap">
        <ModelComparison report={report} standalone />
      </main>
    </>
  )
}
