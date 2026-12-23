import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import {
  Columns2,
  FileSpreadsheet,
  Maximize2,
  Link2,
  Play,
  Pause,
  ScanLine,
  PanelsTopLeft,
  FilePenLine,
  BookOpen,
  Search,
  ArrowRight,
  RotateCcw,
  ChevronRight,
  Info,
} from 'lucide-react'
import { CommonReport, Mark, Sheet, Wipe } from './compare'
import { format, media, stamp, pad, icon, money, total, Switcher, isStatic } from './ui'
import type { Run } from './types'
import type { State } from './state'
import { Evidence } from './review'
import { chapters, duration, exportAt, filesAt, fps } from './playback'

function summary(r: Run, files: boolean) {
  const issue = r.current.file.issues[0]
  const label = r.current.clicked
  const visual = r.visual.pixels > 0
  if (files && r.current.file.status === 'failed')
    return {
      style: 'defect',
      title: `The ${r.guide.region} export includes an ${issue?.actual} row.`,
      caption: 'Hold the guide update',
      body: `Both files total ${money(total(r.current.file.rows))}. Row ${issue?.row} fails the ${r.guide.region} filter. Changing the guide would hide the defect.`,
    }
  if (r.action === 'defect')
    return {
      style: 'promise',
      title: 'Would you trust this export?',
      caption: 'What the guide promises',
      body: 'Select West, then choose Export. The file should contain one West total for each day of the week.',
    }
  if (r.action === 'blocked')
    return {
      style: 'blocked',
      title: 'The Export button is missing.',
      caption: 'Stop at step 3',
      body: 'The old instruction has no visible target. The checker stopped before downloading a file.',
    }
  if (r.action === 'uncertain')
    return {
      style: 'uncertain',
      title: 'The path needs a closer look.',
      caption: 'Hold the guide update',
      body: r.why,
    }
  if (files)
    return {
      style: 'keep',
      title: 'Both files match the West orders.',
      caption: r.proposal ? 'The new wording worked' : 'The file check passed',
      body: `The download contains ${r.current.file.rows.length} daily totals and ${money(total(r.current.file.rows))} in West sales. Every row matches the source orders.`,
    }
  if (r.action === 'revise')
    return {
      style: 'revise',
      title: `Export is now called ${label}.`,
      caption: r.decision
        ? r.decision.result === 'approved'
          ? 'Wording approved'
          : 'Edit rejected'
        : r.verification.ok
          ? 'Review the wording'
          : 'Hold the edit',
      body: r.decision
        ? 'The decision applies to this wording and release. The original tutorial is unchanged.'
        : r.verification.ok
          ? `A fresh browser followed “${r.proposal}” All seven rows matched the West orders.`
          : r.verification.detail,
    }
  return {
    style: 'keep',
    title: visual ? 'New colour. Same export.' : 'The guide still works.',
    caption: 'Keep the guide',
    body: visual
      ? `${format(r.visual.pixels)} pixels changed. The guide names the button, and the original instruction still downloads the right file.`
      : 'The screen, label and file all match. This unchanged release is the control.',
  }
}

// A basic static file server can return the whole clip without supporting seeks.
// Buffer the two short recordings for the selected case. Offline clips already
// use object URLs, and the local checker supports byte ranges directly.
// Keep the static viewer's ten possible URLs for the document lifetime.
// WebKit may still be reading the old clip after React detaches its video.
const recordingURLs = new Map<string, string>()
function useClipURL(path: string, onFailure: (flag: boolean) => void) {
  const buffer = isStatic && !path.startsWith('blob:')
  const [url, assign] = useState<string | undefined>(buffer ? recordingURLs.get(path) : path)
  useEffect(() => {
    if (!buffer || recordingURLs.has(path)) return
    const abort = new AbortController()
    fetch(path, { signal: abort.signal, mode: 'same-origin' })
      .then((response) => {
        if (!response.ok) throw new Error('Missing clip')
        return response.blob()
      })
      .then((blob) => {
        if (abort.signal.aborted) return
        const source = URL.createObjectURL(blob)
        recordingURLs.set(path, source)
        assign(source)
      })
      .catch(() => {
        if (!abort.signal.aborted) onFailure(true)
      })
    return () => abort.abort()
  }, [path, buffer, onFailure])
  return url
}

function useClips(preview: number) {
  const old = useRef<HTMLVideoElement>(null),
    current = useRef<HTMLVideoElement>(null)
  // A preview is not a seek. Only resume once the viewer has chosen a position.
  const [position, setPosition] = useState<number | null>(null),
    [playing, play] = useState(false)
  const time = position ?? preview
  const [speed, rate] = useState(1)
  const [error, setError] = useState(false)
  const [ready, prepare] = useState(false)
  const loaded = () => {
    if (old.current?.readyState && current.current?.readyState) prepare(true)
  }
  const jump = (value: number, resume = false) => {
    const next = Math.max(0, Math.min(value, duration))
    play(resume)
    for (const v of [old.current, current.current])
      if (v) {
        if (!resume) v.pause()
        if (v.readyState) v.currentTime = next
      }
    setPosition(next)
  }
  const toggle = () => {
    if (!ready || error) return
    if (position === null || (time >= duration && !playing)) jump(0, true)
    else play((v) => !v)
  }
  useEffect(() => {
    const a = old.current!,
      b = current.current!
    let disposed = false,
      frame = 0
    for (const v of [a, b]) v.playbackRate = speed
    if (!playing) {
      a.pause()
      b.pause()
      return
    }
    const tick = () => {
      if (disposed) return
      if (a.ended || a.currentTime >= duration) {
        play(false)
        setPosition(duration)
        return
      }
      if (Math.abs(a.currentTime - b.currentTime) > 0.09 && !b.seeking && !a.seeking)
        b.currentTime = a.currentTime
      setPosition(a.currentTime)
      frame = requestAnimationFrame(tick)
    }
    Promise.all([a.play(), b.play()])
      .then(() => {
        if (!disposed) frame = requestAnimationFrame(tick)
      })
      .catch((e) => {
        if (!disposed && e.name !== 'AbortError') {
          play(false)
          setError(true)
        }
      })
    return () => {
      disposed = true
      cancelAnimationFrame(frame)
    }
  }, [playing, speed])
  useEffect(() => {
    const stop = () => {
      if (document.hidden) play(false)
    }
    document.addEventListener('visibilitychange', stop)
    return () => document.removeEventListener('visibilitychange', stop)
  }, [])
  return {
    old,
    current,
    time,
    previewing: position === null,
    playing,
    play,
    jump,
    toggle,
    speed,
    rate,
    error,
    setError,
    ready,
    loaded,
  }
}
type Player = ReturnType<typeof useClips>
function FullReplay({ player, header = false }: { player: Player; header?: boolean }) {
  return (
    <button
      className="watch-all"
      disabled={!player.ready}
      onClick={() => player.jump(0, true)}
      title="Play both clips from the beginning"
    >
      {header && player.previewing ? <Play /> : <RotateCcw />}
      Watch all {duration}s
    </button>
  )
}

function Track({
  r,
  player,
  step,
  style,
  marked,
  toggleMarks,
}: {
  r: Run
  player: Player
  step: number
  style: string
  marked: boolean
  toggleMarks: () => void
}) {
  const { playing, toggle, time, jump, rate, speed } = player
  const names = ['Open reports', 'Select West', 'Export', 'Check file']
  const finished = time >= duration
  return (
    <div className="track">
      <div className="tools">
        <button
          className="play"
          disabled={!player.ready}
          aria-label={
            playing ? 'Pause both clips' : finished ? 'Replay both clips' : 'Play both clips'
          }
          title={player.previewing ? 'Play both clips from the beginning' : undefined}
          onClick={toggle}
        >
          {playing ? <Pause /> : finished ? <RotateCcw /> : <Play />}
        </button>
        <span className="clock">
          {stamp(time)}
          <span>/ {stamp(duration)}</span>
        </span>
        <FullReplay player={player} />
        <div className="flex-spacer" />
        <button
          className="text-btn speed"
          title="Playback speed"
          onClick={() => rate(speed === 1 ? 1.5 : speed === 1.5 ? 2 : speed === 2 ? 0.5 : 1)}
        >
          {speed}×
        </button>
        <button
          className="text-btn accents"
          aria-pressed={marked}
          onClick={toggleMarks}
          title="Toggle outlines on the export controls"
        >
          <ScanLine />
          Highlights
        </button>
        <span className="linked">
          <Link2 />
          Linked by step
        </span>
      </div>
      <div className={'ruler ' + style}>
        <div className="labels">
          {Array.from({ length: 5 }, (_, i) => (duration * i) / 4).map((t) => (
            <span key={t} style={{ left: (t / duration) * 100 + '%' }}>
              {stamp(t)}
            </span>
          ))}
        </div>
        <div className="ticks" />
        <input
          type="range"
          min="0"
          max={duration}
          step={1 / fps}
          aria-label="Seek both clips"
          aria-valuetext={stamp(time)}
          value={time}
          onChange={(e) => jump(Number(e.target.value))}
        />
        <div className="segments">
          {chapters.map(({ start, end }, i) => (
            <button
              key={i}
              style={{ flex: end - start + ' 1 0%' }}
              title={r.cues[i].text}
              aria-current={step === i + 1 ? 'step' : undefined}
              onClick={() => jump(start, playing)}
            >
              <span>{pad(i + 1)}</span>
              <b>{names[i]}</b>
            </button>
          ))}
        </div>
        <span className="head" style={{ left: (time / duration) * 100 + '%' }} />
      </div>
    </div>
  )
}

function Panel({
  r,
  side,
  player,
  vid,
  marked,
  files,
  expand,
}: {
  r: Run
  side: 'previous' | 'current'
  player: Player
  vid: RefObject<HTMLVideoElement | null>
  marked: boolean
  files: boolean
  expand: () => void
}) {
  const url = useClipURL(media(r, side + 'cut.mp4'), player.setError)
  const before = side === 'previous'
  const sideLabel = before ? 'Previous release' : 'Current release'
  const showStills = files || player.error || (!player.playing && player.time === exportAt)
  const box = before ? r.visual.before : (r.visual.after ?? r.visual.before)
  const cue = r.action === 'revise' || r.action === 'blocked' || r.visual.pixels > 0
  const highlight =
    marked &&
    cue &&
    !files &&
    player.time >= exportAt &&
    (player.time < filesAt || r.action === 'blocked')
  const issue = r.current.file.issues[0]?.row ?? 4
  // The recorded click lands 1.6 s into Export. Place a brief cue at the
  // pointer tip only on a side that actually downloaded a file.
  const click = (player.time - exportAt - 1.6) / 0.55
  return (
    <div className={'pane ' + side}>
      <div className="pane-label">
        <span>
          <i />
          {sideLabel}
        </span>
        <button className="text-btn" aria-label={'Expand ' + sideLabel.toLowerCase() + (before ? ' v1.8' : ' v1.9')} onClick={expand}>
          {before ? 'v1.8' : 'v1.9'}
          <Maximize2 />
        </button>
      </div>
      <div
        className={'shot ' + (files ? 'file-mode' : '')}
        style={
          files && player.playing
            ? ({ '--row-time': filesAt - player.time + 's' } as CSSProperties)
            : undefined
        }
      >
        <video
          ref={vid}
          muted
          preload="auto"
          playsInline
          aria-label={sideLabel + ' walkthrough'}
          src={url}
          poster={media(r, side + '.png')}
          onLoadedMetadata={(e) => {
            e.currentTarget.currentTime = player.time
            e.currentTarget.playbackRate = player.speed
            player.loaded()
          }}
          onError={() => player.setError(true)}
        >
          <track kind="captions" label="Replay" srcLang="en" src={media(r, 'cut.vtt')} />
        </video>
        {showStills && <CommonReport r={r} side={side} />}
        {highlight && (
          <Mark
            box={box}
            kind={before ? 'was' : !r.visual.after ? 'gone' : r.action === 'revise' ? 'now' : 'was'}
          />
        )}
        {player.playing && marked && box && r[side].clicked && click >= 0 && click < 1 && (
          <span
            className="click-ring"
            aria-hidden="true"
            style={{
              left: ((box.x + box.width * 0.62) / 1308) * 100 + '%',
              top: ((box.y + box.height * 0.64) / 736) * 100 + '%',
              opacity: 1 - click,
              transform: `translate(-50%, -50%) scale(${0.36 + 0.88 * click})`,
            }}
          />
        )}
        {files && <Sheet file={r[side].file} focus={issue} after={!before} />}
        {side === 'current' && player.time >= filesAt && r.current.file.status === 'unreached' && (
          <span className="stopped">Stopped at step 3 · No download</span>
        )}
      </div>
    </div>
  )
}
export function Replay({
  r,
  state,
  startFiles,
  pick,
}: {
  r: Run
  state: State
  startFiles: boolean
  pick: (key: string) => void
}) {
  const [marked, setMarks] = useState(true)
  const [prediction, guess] = useState('')
  const [popup, overlay] = useState('')
  const available = r.current.file.rows.length > 0
  const player = useClips(startFiles && available ? filesAt : exportAt)
  const { time, jump, play, playing } = player
  const showFiles = time >= filesAt && available
  const chapter = chapters.findIndex(({ end }) => time < end)
  const step = !available && time >= exportAt ? 3 : chapter < 0 ? chapters.length : chapter + 1
  const note = summary(r, showFiles)
  const challenge = isStatic && r.action === 'defect' && !showFiles && time >= exportAt
  if (showFiles && prediction) {
    note.caption =
      prediction === 'trust'
        ? 'The screen looked right. Row 4 is wrong.'
        : 'Checking the file caught the error.'
  }
  const early = time < exportAt
  if (early) {
    note.style = 'promise'
    note.title = step === 1 ? 'Open the weekly sales report.' : 'Filter the report to West.'
    note.caption = 'Original guide · Step ' + step
    note.body = r.guide.steps[step - 1]
  }
  const theme = note.style
  const Icon = theme === 'promise' ? BookOpen : theme === 'keep' ? icon.keep : icon[r.action]
  const show = (which: string) => {
    play(false)
    overlay(which)
  }
  const to = (files: boolean) => {
    if (!files) guess('')
    jump(files ? filesAt : exportAt)
    const hash = '#/replay/' + r.key + (files ? '/files' : '')
    history.replaceState(null, '', hash)
  }
  const navigate = (key: string) => {
    if (key !== r.key) pick(key)
    else to(false)
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        popup ||
        document.querySelector('dialog[open]') ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        (e.target instanceof Element && e.target.closest('button,a,summary,input,select,textarea'))
      )
        return
      if (e.code === 'Space') {
        e.preventDefault()
        player.toggle()
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        jump(time + (e.key === 'ArrowRight' ? 1 : -1))
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [time, playing, popup, player.ready, player.error, player.previewing])
  useEffect(() => {
    const pause = () => play(false)
    window.addEventListener('guide:pause', pause)
    return () => window.removeEventListener('guide:pause', pause)
  }, [])
  const primary = early ? (
    <button className="primary" onClick={() => to(false)}>
      Jump to Export <ArrowRight />
    </button>
  ) : challenge ? (
    <button
      className="primary"
      onClick={() => {
        guess('check')
        to(true)
      }}
    >
      <FileSpreadsheet />
      Check the files
    </button>
  ) : r.action === 'revise' && !showFiles ? (
    <a href={'#/review/' + r.key} className="primary">
      <FilePenLine />
      {r.decision ? 'View decision' : 'Review edit'}
    </a>
  ) : showFiles ? (
    <a href={'#/rows/' + r.key} className="primary">
      <Search />
      {r.current.file.issues.length
        ? 'Inspect row ' + r.current.file.issues[0].row
        : 'Inspect all rows'}
    </a>
  ) : available ? (
    <button className="primary" onClick={() => to(true)}>
      <FileSpreadsheet />
      Compare files
    </button>
  ) : (
    <button className="primary" onClick={() => show('evidence')}>
      <Search />
      Inspect evidence
    </button>
  )
  return (
    <section className="replay page" aria-label="Release replay">
      <div className="stage-head">
        <div className="lead">
          <div className="stage-meta">
            <div className={'kicker ' + theme}>
              Step {step}
              {theme !== 'promise' && (
                <>
                  <i aria-hidden="true">·</i>
                  {
                    (
                      {
                        defect: 'Product issue',
                        revise: 'Guide edit',
                        keep: 'Guide intact',
                        blocked: 'Blocked path',
                        uncertain: 'Unresolved',
                      } as Record<string, string>
                    )[theme]
                  }
                </>
              )}
            </div>
            {!player.error && <FullReplay player={player} header />}
          </div>
          <h1>{note.title}</h1>
        </div>
        <div className="switches">
          <Switcher state={state} r={r} pick={navigate} />
          <div className="segment">
            <button aria-pressed={!showFiles} onClick={() => to(false)}>
              <PanelsTopLeft />
              Reports
            </button>
            <button
              disabled={!available}
              title={available ? 'Compare downloaded files' : 'No current download'}
              aria-pressed={showFiles}
              onClick={() => to(true)}
            >
              <FileSpreadsheet />
              Files
            </button>
          </div>
        </div>
      </div>
      {r.stale && (
        <div className="notice">The checker has changed. Run this case again before review.</div>
      )}
      <div className="pair">
        <Panel
          r={r}
          player={player}
          side="previous"
          files={showFiles}
          vid={player.old}
          marked={marked}
          expand={() => show('previous')}
        />
        <button
          onClick={() => show('split')}
          title="Open comparison slider"
          aria-label="Open comparison slider"
          className="chain"
        >
          <Link2 />
          <Columns2 />
        </button>
        <Panel
          r={r}
          player={player}
          side="current"
          files={showFiles}
          vid={player.current}
          marked={marked}
          expand={() => show('current')}
        />
      </div>
      {player.error ? (
        <div role="alert" className="notice">
          The video could not load. The screenshots and saved files are still available.
        </div>
      ) : (
        <Track
          r={r}
          player={player}
          step={step}
          style={theme}
          marked={marked}
          toggleMarks={() => setMarks(!marked)}
        />
      )}
      <div className={'verdict ' + theme}>
        <Icon />
        <div className="conclusion">
          <h2>{note.caption}</h2>
          <p>{note.body}</p>
        </div>
        <div className="actions">
          {challenge ? (
            <button
              className="text-btn"
              onClick={() => {
                guess('trust')
                to(true)
              }}
            >
              Yes, I’d trust it
            </button>
          ) : available ? (
            <button className="text-btn" onClick={() => show('evidence')}>
              <Info />
              Evidence
            </button>
          ) : (
            <a className="text-btn" href="#/cases">
              All cases <ArrowRight />
            </a>
          )}
          {primary}
        </div>
      </div>
      <div className="case-walk">
        <span>
          Synthetic data <i>/</i> {format(r.visual.pixels)} changed pixels
        </span>
        <a
          href={
            '#/replay/' +
            state.examples[
              (state.examples.findIndex((e) => e.key === r.key) + 1) % state.examples.length
            ].key
          }
        >
          Next case <ChevronRight />
        </a>
      </div>
      {popup === 'evidence' ? (
        <Evidence r={r} close={() => overlay('')} />
      ) : popup ? (
        <Wipe r={r} initial={popup} close={() => overlay('')} />
      ) : null}
    </section>
  )
}
