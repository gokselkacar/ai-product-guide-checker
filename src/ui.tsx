import { useEffect, useRef, type ReactNode } from 'react'
import {
  X,
  Check,
  ChevronDown,
  CircleCheck,
  FilePenLine,
  OctagonAlert,
  CircleHelp,
  TriangleAlert,
  ArrowUpRight,
  ScanLine,
  RotateCcw,
  LoaderCircle,
} from 'lucide-react'
import type { Action, Run, SalesRow } from './types'
import type { State } from './state'

export const icon = {
  keep: CircleCheck,
  revise: FilePenLine,
  defect: OctagonAlert,
  uncertain: CircleHelp,
  blocked: TriangleAlert,
}
export const routeName: Record<Action, string> = {
  keep: 'Keep guide',
  revise: 'Review wording',
  defect: 'Product issue',
  blocked: 'Blocked',
  uncertain: 'Investigate',
}
export const isStatic = document.documentElement.hasAttribute('data-replay')
const node = document.getElementById('offline-media')
type Archive = { paths: Record<string, string>; blobs: Record<string, [string, string]> }
const archive: Archive | null = node ? JSON.parse(node.textContent!) : null
const urls = new Map<string, string>()
export function media(r: Run, file: string) {
  const path = r.id + '/' + file
  if (!archive) return './media/' + path
  const id = archive.paths[path]
  if (!id) return ''
  if (!urls.has(id)) {
    const [type, bytes] = archive.blobs[id]
    const chars = atob(bytes)
    const data = new Uint8Array(chars.length)
    for (let i = 0; i < data.length; i++) data[i] = chars.charCodeAt(i)
    urls.set(id, URL.createObjectURL(new Blob([data], { type })))
  }
  return urls.get(id)!
}
export const format = (value: number) => new Intl.NumberFormat('en-US').format(value)
export const money = (cents: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: cents % 100 ? 2 : 0,
  }).format(cents / 100)
export const total = (rows: SalesRow[]) => rows.reduce((n, r) => n + r.cents, 0)
export const orders = (rows: SalesRow[]) => rows.reduce((n, r) => n + r.orders, 0)
export const pad = (v: number) => String(v).padStart(2, '0')
export const stamp = (v: number) => `00:${pad(Math.floor(v))}`
export const when = (d: string) =>
  new Date(d).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
export const duration = (ms: number) =>
  ms < 1000 ? Math.round(ms) + ' ms' : (ms / 1000).toFixed(1) + ' s'
export const modelName = (name: string) =>
  name.replace('qwen3.5:4b', 'Qwen3.5 4B').replace('qwen3-vl:4b-instruct', 'Qwen3-VL 4B Instruct')
export function outcome(r: Run) {
  if (r.stale) return 'Needs rerun'
  if (r.decision) return r.decision.result === 'approved' ? 'Wording approved' : 'Edit rejected'
  if (r.action === 'revise' && !r.verification.ok) return 'Verification failed'
  return routeName[r.action]
}
export function ActionText({ r }: { r: Run }) {
  const Icon = r.decision ? CircleCheck : icon[r.action]
  return (
    <span className={`result ${r.decision ? 'decided' : r.action}`}>
      <Icon />
      {outcome(r)}
    </span>
  )
}
export function Dialog({
  title,
  close,
  children,
  style = '',
}: {
  title: string
  close: () => void
  children: ReactNode
  style?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={style}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-body">
        <div className="dialog-top">
          <h2>{title}</h2>
          <button className="iconbtn" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export async function post<T>(url: string, body: unknown): Promise<T> {
  if (isStatic) throw new Error('This recording is read only.')
  const response = await fetch('./api/' + url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(url === 'review' ? { 'X-Guide-Review': 'wording' } : {}),
    },
    body: JSON.stringify(body),
  })
  const payload = await response.json()
  if (!response.ok) throw new Error(payload.error ?? 'Could not complete this action.')
  return payload
}
export function Header({
  active,
  busy,
  onCheck,
}: {
  active: string
  busy: string
  onCheck: () => void
}) {
  return (
    <header className="top">
      <div className="wrap nav">
        <a className="brand" href={isStatic ? '#/replay/wrong' : '#/replay/rename'}>
          <ScanLine />
          Guide Checker
        </a>
        <div className="crumb">
          <span>Rillmark</span>
          <i>›</i>Export West sales
        </div>
        <nav>
          {['Replay', 'Cases', 'Evaluation'].map((label) => (
            <a
              key={label}
              href={
                label === 'Replay'
                  ? '#/replay/' + (active.split('/')[1] || 'rename')
                  : '#/' + label.toLowerCase()
              }
              aria-current={active.startsWith(label.toLowerCase()) ? 'page' : undefined}
            >
              {label}
            </a>
          ))}
        </nav>
        <div className="right">
          {isStatic ? (
            <span className="saved">Recorded replay</span>
          ) : (
            <>
              <span className="local">
                <i />
                Local
              </span>
              <button className="subtle" onClick={onCheck} disabled={!!busy}>
                {busy ? <LoaderCircle className="spin" /> : <RotateCcw />}
                <span>Run check</span>
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
export function Switcher({ state, r, pick }: { state: State; r: Run; pick: (key: string) => void }) {
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const outside = (e: Event) => {
      if (ref.current && !ref.current.contains(e.target as Node)) ref.current.open = false
    }
    window.addEventListener('pointerdown', outside)
    window.addEventListener('focusin', outside)
    return () => {
      window.removeEventListener('pointerdown', outside)
      window.removeEventListener('focusin', outside)
    }
  }, [])
  return (
    <details
      className="switcher"
      ref={ref}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          ref.current!.open = false
          ref.current?.querySelector('summary')?.focus()
        }
      }}
    >
      <summary title="Change case">
        <span>{pad(state.examples.findIndex((e) => e.key === r.key) + 1)}</span>
        {isStatic && r.key === 'wrong' ? 'File check' : r.title}
        <ChevronDown />
      </summary>
      <div className="menu">
        {state.examples.map(({ key, name }, i) => (
          <button
            key={key}
            className={key === r.key ? 'selected' : ''}
            onClick={() => {
              ref.current!.open = false
              pick(key)
            }}
          >
            <span>{pad(i + 1)}</span>
            {isStatic && key === 'wrong' ? 'File check' : name}
            {r.key === key && <Check />}
          </button>
        ))}
      </div>
    </details>
  )
}
export function EvidenceLink({ r, file, children }: { r: Run; file: string; children: ReactNode }) {
  return (
    <a className="resource" href={media(r, file)} target="_blank" rel="noreferrer">
      {children}
      <ArrowUpRight />
    </a>
  )
}
