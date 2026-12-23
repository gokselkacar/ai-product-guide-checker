import { useState } from 'react'
import {
  CircleCheck,
  CircleAlert,
  ArrowLeft,
  ArrowRight,
  Download,
  LockKeyhole,
  MoveHorizontal,
  Columns2,
  ExternalLink,
} from 'lucide-react'
import type { Box, Run, Check } from './types'
import { Dialog, format, media, money, total, orders, isStatic } from './ui'

export function Mark({ box, kind }: { box: Box | null; kind: string }) {
  if (!box) return null
  return (
    <span
      aria-hidden="true"
      className={'mark ' + kind}
      style={{
        left: (box.x / 1308) * 100 + '%',
        top: (box.y / 736) * 100 + '%',
        width: (box.width / 1308) * 100 + '%',
        height: (box.height / 736) * 100 + '%',
      }}
    />
  )
}
export function CommonReport({ r, side }: { r: Run; side: 'previous' | 'current' }) {
  return (
    <img
      draggable={false}
      className="report"
      src={media(r, side + '.png')}
      alt={`${side === 'previous' ? 'Previous' : 'Current'} report. ${r[side].controls.map((c) => c.label).join(' or ') || 'No export control'}.`}
    />
  )
}
export function Wipe({ r, initial, close }: { r: Run; initial: string; close: () => void }) {
  const [position, setPosition] = useState(55)
  const [mode, change] = useState(initial)
  return (
    <Dialog title="Compare captures" style="wipe" close={close}>
      <div className="wipe-nav">
        <div className="segment">
          {[
            ['previous', 'v1.8'],
            ['split', 'Slider'],
            ['current', 'v1.9'],
            ['diff', 'Pixel diff'],
          ].map(([m, text]) => (
            <button key={m} aria-pressed={mode === m} onClick={() => change(m)}>
              {text}
            </button>
          ))}
        </div>
        <span>{format(r.visual.pixels)} pixels changed</span>
      </div>
      <div className="shot">
        <CommonReport r={r} side={mode === 'previous' ? 'previous' : 'current'} />
        {mode === 'split' && (
          <>
            <div className="split-panel" style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}>
              <CommonReport r={r} side="previous" />
            </div>
            <div className="divider" style={{ left: position + '%' }}>
              <MoveHorizontal />
            </div>
            <input
              aria-label="Reveal previous release"
              type="range"
              min={0}
              max={100}
              value={position}
              onChange={(e) => setPosition(+e.target.value)}
            />
          </>
        )}
        {mode === 'diff' && (
          <img className="diff" src={media(r, 'diff.png')} alt="Changed pixels in orange" />
        )}
      </div>
      <div className="wipe-foot">
        {mode === 'diff' ? (
          r.visual.pixels ? (
            'Orange marks show the changed pixels.'
          ) : (
            'Both images are identical. Inspect the files to check the outcome.'
          )
        ) : mode === 'split' ? (
          <>
            <Columns2 />
            Drag to compare v1.8 on the left with v1.9 on the right.
          </>
        ) : (
          'Screenshot after applying the West filter.'
        )}
        {!isStatic && ['previous', 'current'].includes(mode) && (
          <a
            href={`./sandbox/${r.key}/${mode === 'previous' ? 'v18' : 'v19'}`}
            target="_blank"
            rel="noreferrer"
          >
            Try Rillmark <ExternalLink />
          </a>
        )}
      </div>
    </Dialog>
  )
}
export function Sheet({ file, focus, after }: { file: Check; focus: number; after: boolean }) {
  const fail = file.issues.length > 0
  return (
    <div className="sheet">
      <div className="sheet-top">
        <span>
          <svg viewBox="0 0 16 18" aria-hidden="true">
            <path d="M2 1h8l4 4v12H2zM10 1v5h4M4 9h8m-8 3h8M7 8v7" stroke="currentColor" fill="none" />
          </svg>
          {file.name}
        </span>
        <span>
          {file.rows.length} rows <b>/</b> {money(total(file.rows))}
        </span>
      </div>
      <div className="gridrow gridhead">
        <span>#</span>
        <span>Date</span>
        <span>Region</span>
        <span>Orders</span>
        <span>Net sales</span>
      </div>
      {file.rows.slice(focus - 2, focus + 1).map((row, i) => {
        const active = focus - 1 + i === focus
        const failHere = active && fail
        const Icon = failHere ? CircleAlert : CircleCheck
        return (
          <div key={row.date} className={`gridrow data ${active ? (failHere ? 'bad' : 'good') : ''}`}>
            <span>{focus - 1 + i}</span>
            <span>{row.date}</span>
            <span>
              <b>
                {row.region}
                {active && <Icon />}
              </b>
            </span>
            <span>{row.orders}</span>
            <span>{money(row.cents)}</span>
          </div>
        )
      })}
      {after && fail && <span className="sr">{file.reason}</span>}
    </div>
  )
}
export function Rows({ r, back }: { r: Run; back: string }) {
  const a = r.previous.file,
    b = r.current.file
  const wrong = b.status === 'failed'
  return (
    <section className="page rows">
      <div className={`kicker ${wrong ? 'defect' : 'keep'}`}>
        Step 4 <i>/</i> File contents
      </div>
      <div className="title-line">
        <h1>{wrong ? 'Same total. Wrong region.' : 'All seven days match.'}</h1>
        <div className="downloads">
          {['previous', 'current'].map((s, i) => (
            <a key={s} href={media(r, s + '.csv')} download={s + '.csv'} className="subtle">
              <Download />
              v1.{i + 8} CSV
            </a>
          ))}
        </div>
      </div>
      <p className="meta">
        {b.name} <i>/</i> {b.rows.length} daily totals <i>/</i> {r.guide.period}
      </p>
      <div className="row-breakdown">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {['Row', 'Date', 'v1.8 region', 'v1.9 region', 'Orders', 'Net sales', ''].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((row, index) => {
                const fail = b.issues.some((e) => e.row === index + 1)
                const Icon = fail ? CircleAlert : CircleCheck
                return (
                  <tr key={row.date} className={fail ? 'mismatch' : ''}>
                    <td>{index + 1}</td>
                    <td>{row.date}</td>
                    <td>{a.rows.find((x) => x.date === row.date)?.region}</td>
                    <td>{row.region}</td>
                    <td>{row.orders}</td>
                    <td>{money(row.cents)}</td>
                    <td>
                      <Icon aria-label={fail ? 'Mismatch' : 'Matches'} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr>
                <th colSpan={4}>Both files</th>
                <td>{orders(b.rows)}</td>
                <td>{money(total(b.rows))}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <aside>
          <div className="kicker">Guide promise</div>
          <h2>Every day in the file must belong to {r.guide.region}.</h2>
          <div className="match-list">
            {[
              `${b.rows.length} rows`,
              `${orders(b.rows)} orders`,
              `${money(total(b.rows))} in sales`,
              r.guide.region + ' only',
            ].map((v, i) => (
              <div key={v}>
                {v}
                {i === 3 && wrong ? (
                  <span className="red">
                    Fails on row {b.issues[0]?.row} <CircleAlert />
                  </span>
                ) : (
                  <span>
                    Matches <CircleCheck />
                  </span>
                )}
              </div>
            ))}
          </div>
          <div className="kicker">Source check</div>
          <p>
            The checker compares dates, regions, order counts and sales in cents against the original
            order ledger.
          </p>
        </aside>
      </div>
      <div className="bottom">
        <p>
          {wrong ? (
            <>
              <LockKeyhole className="red" />A wording change cannot fix the data.
            </>
          ) : (
            <>
              <CircleCheck className="mint" />
              Both files match the source orders.
            </>
          )}
        </p>
        <div className="actions">
          <a href={back} className={isStatic && wrong ? 'text-btn' : 'primary'}>
            <ArrowLeft />
            Back to replay
          </a>
          {isStatic && wrong && (
            <a href="#/replay/rename" className="primary">
              See a guide edit <ArrowRight />
            </a>
          )}
        </div>
      </div>
    </section>
  )
}
