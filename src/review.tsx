import { useState } from 'react'
import { chapters } from './playback'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  X,
  Film,
  Clock3,
  CircleAlert,
  ShieldCheck,
  Search,
  FileDown,
  ArrowUpRight,
  LockKeyhole,
  ExternalLink,
} from 'lucide-react'
import {
  Dialog,
  format,
  media,
  modelName,
  duration,
  EvidenceLink,
  when,
  stamp,
  isStatic,
  post,
} from './ui'
import { Mark } from './compare'
import type { Run } from './types'

function assessment(r: Run) {
  if (r.action === 'uncertain' || r.action === 'blocked') return 'Unresolved'
  if (r.action === 'revise') return r.verification.ok ? 'Verified by replay' : 'Unverified'
  return 'Direct observation'
}
export function Evidence({ r, close }: { r: Run; close: () => void }) {
  const a = r.model.answer,
    cue = r.cues.find((c) => c.step === r.step)
  const c = r.current.controls[0]
  const conflict = r.action === 'defect' && a && a.finding !== 'wrong_file'
  const test = r.current.file
  return (
    <Dialog title="Run evidence" close={close} style="evidence">
      <div className="meta">
        {r.id.slice(0, 8)} <i>/</i> {when(r.time)} <i>/</i> {duration(r.ms)}
      </div>
      <section>
        <div className="kicker mint">{assessment(r)}</div>
        <h3>{r.verification.ok ? r.verification.detail : r.why}</h3>
        <dl>
          <dt>Original step</dt>
          <dd>
            {r.guide.steps[2]} {r.current.originalMatched ? 'Matched' : 'No match'}
          </dd>
          <dt>Current button</dt>
          <dd>
            {c ? `${c.accessible} · (${Math.round(c.box.x)}, ${Math.round(c.box.y)})` : 'None found'}
          </dd>
          <dt>Image change</dt>
          <dd>
            {format(r.visual.pixels)} pixels · {(r.visual.fraction * 100).toFixed(2)}%
          </dd>
          <dt>{r.current.originalMatched ? 'Download' : 'Diagnostic click'}</dt>
          <dd>
            {r.current.clicked ?? 'None'} · {test.status}
          </dd>
        </dl>
        {test.status !== 'unreached' && (
          <p className={test.status === 'failed' ? 'red' : ''}>{test.reason}</p>
        )}
        <div className="resources">
          <EvidenceLink r={r} file="previous.csv">
            Previous CSV
          </EvidenceLink>
          {test.name && (
            <EvidenceLink r={r} file="current.csv">
              Current CSV
            </EvidenceLink>
          )}
          <EvidenceLink r={r} file="diff.png">
            Pixel mask
          </EvidenceLink>
        </div>
      </section>
      <section>
        <div className="kicker revise">Model inference</div>
        <h3>
          {modelName(r.model.model)} · {duration(r.model.ms)}
        </h3>
        <p>{a?.reason ?? r.model.error ?? 'No response.'}</p>
        {conflict && (
          <p className="red">
            The model missed the bad file. The CSV check takes priority and blocks an edit.
          </p>
        )}
        {a && (
          <dl>
            <dt>Finding</dt>
            <dd>
              {a.finding.replace('_', ' ')} · step {a.step}
            </dd>
            <dt>Cited evidence</dt>
            <dd>{a.source}</dd>
            <dt>Tokens in / out</dt>
            <dd>
              {format(r.model.input)} / {format(r.model.output)}
            </dd>
            <dt>Provider fee</dt>
            <dd>{r.model.cost === 0 ? '$0 · local inference' : 'Unknown'}</dd>
          </dl>
        )}
        <div className="finger">
          Model {r.model.digest.slice(0, 12) || 'unavailable'} · Build {r.build.slice(0, 12)}
        </div>
      </section>
      <section>
        <div className="kicker">Original guide</div>
        <ol>
          {r.guide.steps.map((s, i) => (
            <li className={i === r.step - 1 ? 'em' : ''} key={s}>
              <span>{stamp(r.cues[i].start)}</span>
              {s}
            </li>
          ))}
        </ol>
        <p>
          {cue?.pts === undefined
            ? 'No decoded cue for this step.'
            : `Step ${r.step} starts at ${stamp(cue.pts)} in the original recording, frame ${cue.frame}. The shorter replay shows it at ${stamp(chapters[r.step - 1].start)}.`}
        </p>
        <div className="resources">
          <EvidenceLink r={r} file="previous.mp4">
            Original clip
          </EvidenceLink>
          <EvidenceLink r={r} file="current.mp4">
            Current path
          </EvidenceLink>
          <EvidenceLink r={r} file="guide.vtt">
            Captions
          </EvidenceLink>
        </div>
      </section>
      <section>
        <div className="kicker">Independent replay</div>
        <h3>{r.verification.detail}</h3>
        {r.verification.file?.name && (
          <div className="resources">
            <EvidenceLink r={r} file="verified.csv">
              Fresh CSV
            </EvidenceLink>
            <EvidenceLink r={r} file="verified.png">
              Fresh screenshot
            </EvidenceLink>
          </div>
        )}
        {!isStatic && (
          <a className="subtle" href={`./sandbox/${r.key}/v19`} target="_blank" rel="noreferrer">
            Open Rillmark v1.9 <ExternalLink />
          </a>
        )}
        <div className="finger">Evidence {r.seal.slice(0, 18)}</div>
      </section>
    </Dialog>
  )
}

export function Review({ r, refresh }: { r: Run; refresh: () => Promise<void> }) {
  const [busy, setBusy] = useState(false),
    [inspect, expand] = useState(false),
    [error, setError] = useState('')
  const approved = r.decision?.result === 'approved'
  const verified = r.verification.ok
  const disabled = !!r.decision || !verified || r.stale || isStatic
  const cue = r.cues[2]
  const replay = chapters[cue.step - 1]
  const answer = r.model.answer
  const decide = async (result: 'approved' | 'rejected') => {
    if (busy || disabled) return
    setBusy(true)
    setError('')
    try {
      await post('review', { id: r.id, seal: r.seal, wording: r.proposal, result })
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not record decision.')
    } finally {
      setBusy(false)
    }
  }
  const download = () => {
    const article = [
      r.guide.name,
      '',
      ...r.guide.steps.map((t, i) => `${i + 1}. ${i === 2 ? r.proposal : t}`),
    ].join('\n')
    const url = URL.createObjectURL(new Blob([article], { type: 'text/plain' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'Export West sales.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 800)
  }
  const title = r.stale
    ? 'Rerun required'
    : approved
      ? 'Wording approved'
      : r.decision
        ? 'Edit rejected'
        : !verified
          ? 'Verification failed'
          : isStatic
            ? 'Recorded draft'
            : 'Awaiting approval'
  const stages = [
    ['Start again', 'Open a clean browser and select West.'],
    ['Follow the draft', `Find one button named ${answer?.label}.`],
    ['Read the new file', 'Match all seven dates, regions, order counts and sales.'],
    [
      r.decision ? title : isStatic ? 'Human review required' : 'Wait for human review',
      'Approval applies only to this wording and release.',
    ],
  ]
  return (
    <section className="page review">
      <div className="review-meta">
        <div className="kicker revise">
          Guide edit <i>/</i> Step {cue.step}
        </div>
        <div className="review-times">
          <span>
            <b>Edited replay</b> {stamp(replay.start)} to {stamp(replay.end)}
          </span>
          <span>
            <b>Original tutorial</b> {stamp(cue.start)} to {stamp(cue.end)}
          </span>
        </div>
      </div>
      <div className="title-line">
        <h1>Can a reader follow the new wording?</h1>
        <a href={'#/replay/' + r.key} className="text-btn">
          <ArrowLeft />
          Back to replay
        </a>
      </div>
      <div className="review-columns">
        <article>
          <div className="kicker">
            Article <i>/</i> {r.guide.name}
          </div>
          <div className="sentence" aria-label={`Replace “${r.guide.steps[2]}” with “${r.proposal}”`}>
            Choose <del>Export</del>
            <ArrowRight />
            <ins>{answer?.label}</ins>.
          </div>
          <p>
            {modelName(r.model.model)} proposed the label from the{' '}
            {answer?.source === 'controls' ? 'accessible controls' : 'report images'}.
          </p>
          <div className="kicker frame-label">
            Original frame <i>/</i> {cue.frame ?? 'Unknown'} <i>/</i>{' '}
            {cue.pts === undefined ? 'Unknown time' : stamp(cue.pts)}
          </div>
          <a
            className="frame"
            href={media(r, 'frame.png')}
            target="_blank"
            rel="noreferrer"
            aria-label="Open the original tutorial frame"
          >
            <div className="shot">
              <img src={media(r, 'frame.png')} alt="Original video frame showing the Export label" />
              <Mark box={r.visual.before} kind="was" />
            </div>
          </a>
          <p className="video-warn">
            <Film />
            The clip still shows Export. Replace the frame and caption separately.
          </p>
        </article>
        <aside>
          <div className="kicker">
            Independent replay <i>/</i> v1.9
          </div>
          <ol className="steps">
            {stages.map(([label, detail], i) => {
              const done = i < 3 ? verified : !!r.decision
              const Icon = done ? Check : !verified ? CircleAlert : Clock3
              return (
                <li key={label} className={done ? 'done' : !verified ? 'failed' : ''}>
                  <span>
                    <Icon />
                  </span>
                  <div>
                    <h3>{label}</h3>
                    <p>{detail}</p>
                  </div>
                </li>
              )
            })}
          </ol>
          <button className="text-btn evidence-btn" onClick={() => expand(true)}>
            <Search />
            Inspect run evidence <ArrowUpRight />
          </button>
        </aside>
      </div>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      <div className="bottom review-foot">
        <div role="status">
          {approved ? (
            <ShieldCheck className="mint" />
          ) : disabled ? (
            <LockKeyhole />
          ) : (
            <Clock3 className="amber" />
          )}
          <div>
            <h3>{title}</h3>
            <p>
              {r.stale
                ? 'The check has changed. Run it again.'
                : r.decision
                  ? `Saved locally on ${when(r.decision.at)}. Nothing was published.`
                  : !verified
                    ? r.verification.detail
                    : isStatic
                      ? 'Only the local application can record a decision.'
                      : 'This saves a local decision. The screenshot and video stay unchanged.'}
            </p>
          </div>
        </div>
        {disabled ? (
          <div className="actions">
            {approved && !isStatic && (
              <button onClick={download} className="subtle">
                <FileDown />
                Save article
              </button>
            )}
            <a className="primary" href={'#/replay/' + r.key}>
              <ArrowLeft />
              Back to replay
            </a>
          </div>
        ) : (
          <div className="actions">
            <button className="subtle reject" disabled={busy} onClick={() => decide('rejected')}>
              <X />
              Reject
            </button>
            <button className="primary" disabled={busy} onClick={() => decide('approved')}>
              <Check />
              Approve wording
            </button>
          </div>
        )}
      </div>
      {inspect && <Evidence r={r} close={() => expand(false)} />}
    </section>
  )
}
