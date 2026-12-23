import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { LoaderCircle, Check, RotateCcw, ScanLine, CircleAlert } from 'lucide-react'
import { Replay } from './replay'
import { Rows } from './compare'
import { Review } from './review'
import { Cases, Evaluation } from './scores'
import { ModelComparison, StandaloneComparison } from './models'
import { Header, Dialog, isStatic, post, modelName } from './ui'
import type { State } from './state'
import './styles.css'

const current = () =>
  location.hash.length > 2
    ? location.hash.slice(2).split('/')
    : ['replay', isStatic ? 'wrong' : 'rename']
const go = (key: string) => {
  location.hash = '#/replay/' + key
}
function App() {
  const [route, setRoute] = useState(current)
  const [state, setState] = useState<State>()
  const [error, fail] = useState('')
  const [choosing, choose] = useState(false)
  const [selected, select] = useState('rename')
  const [model, setModel] = useState('')
  const [models, setModels] = useState<string[]>()
  const [progress, setProgress] = useState('')
  const [last, setLast] = useState('rename')
  const [view, key, section] = route
  const r = state?.runs.find((x) => x.key === (key || 'rename'))
  const active = state?.examples.find((e) => e.key === key)?.key ?? last
  async function refresh() {
    const saved = document.getElementById('recording')
    if (saved && isStatic) {
      setState(JSON.parse(saved.textContent!))
      return
    }
    const res = await fetch(isStatic ? './record.json' : './api/state', { cache: 'no-store' })
    if (!res.ok)
      throw new Error(
        (await res.json().catch(() => null))?.error ?? 'The saved run could not be opened.',
      )
    const json: State = await res.json()
    setState(json)
  }
  useEffect(() => {
    const read = () => {
      setRoute(current())
      fail('')
      choose(false)
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', read)
    refresh().catch((e) => fail(e.message))
    return () => window.removeEventListener('hashchange', read)
  }, [])
  useEffect(() => {
    if (key && r) setLast(r.key)
    document.title =
      (view === 'cases'
        ? 'Cases'
        : view === 'evaluation'
          ? key === 'models'
            ? 'Model comparison'
            : 'Evaluation'
          : view === 'review'
            ? 'Review edit'
            : view === 'rows' || (isStatic && r?.key === 'wrong')
              ? 'File check'
              : (r?.title ?? 'Replay')) + ' · Guide Checker'
  }, [view, key, r])
  function open(name = active) {
    setModels(undefined)
    setModel('')
    fetch('./api/models')
      .then((r) => r.json())
      .then((data) => {
        setModels(data.models)
        setModel(
          data.models.includes(data.preferredModel) ? data.preferredModel : (data.models[0] ?? ''),
        )
      })
      .catch(() => setModels([]))
    window.dispatchEvent(new Event('guide:pause'))
    fail('')
    select(name)
    choose(true)
  }
  async function run() {
    if (progress) return
    fail('')
    setProgress('Capture')
    try {
      const { id } = await post<{ id: string }>('capture', {
        key: selected,
        model: model || undefined,
        request: crypto.randomUUID(),
      })
      setProgress('Analyze')
      await post('propose', { id })
      setProgress('Verify')
      await post('verify', { id })
      await refresh()
      choose(false)
      go(selected)
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Local run failed.')
    } finally {
      setProgress('')
    }
  }
  const screen = ['cases', 'evaluation'].includes(view) ? view : 'replay'
  return (
    <>
      <Header active={screen + '/' + active} busy={progress} onCheck={() => open()} />
      <main className="wrap">
        {!!state?.invalid.length && (
          <div className="notice" role="alert">
            Some evidence changed. Run {state.invalid.join(', ')} again to restore review.
          </div>
        )}
        {error && !choosing && (
          <div role="alert" className="notice">
            {error}
            <button onClick={() => location.reload()}>Reload</button>
          </div>
        )}
        {!state ? (
          !error && (
            <p className="loading">
              <LoaderCircle className="spin" />
              Opening evidence…
            </p>
          )
        ) : view === 'cases' ? (
          <Cases data={state} initial={last} run={open} />
        ) : view === 'evaluation' && key === 'models' && state.vision ? (
          <ModelComparison report={state.vision} />
        ) : view === 'evaluation' ? (
          <Evaluation data={state} />
        ) : !r ? (
          <section className="page empty">
            <ScanLine />
            <h1>Check the guide against a release.</h1>
            <p>Rillmark is a fictional reporting app. Each case uses synthetic sales orders.</p>
            {!isStatic && (
              <button className="primary" onClick={() => open(active)}>
                Run check
              </button>
            )}
          </section>
        ) : view === 'review' && r.proposal ? (
          <Review r={r} key={r.id} refresh={refresh} />
        ) : view === 'rows' && r.current.file.rows.length ? (
          <Rows r={r} back={'#/replay/' + r.key + '/files'} />
        ) : (
          <Replay
            key={r.id + '-' + section}
            r={r}
            state={state}
            pick={go}
            startFiles={section === 'files'}
          />
        )}
      </main>
      {choosing && state && (
        <Dialog
          title="Run a local check"
          close={() => {
            if (!progress) {
              choose(false)
              fail('')
            }
          }}
          style={'start ' + (progress ? 'working' : '')}
        >
          <p>
            Replay the West sales guide in Chromium and check the downloads. The local model will
            review the evidence. Nothing is published.
          </p>
          <label>
            Release case
            <select value={selected} onChange={(e) => select(e.target.value)} disabled={!!progress}>
              {state.examples.map((e) => (
                <option key={e.key} value={e.key}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
          {models === undefined ? (
            <p>Checking available local models…</p>
          ) : models.length ? (
            <label>
              Local vision model
              <select value={model} onChange={(e) => setModel(e.target.value)} disabled={!!progress}>
                {models.map((m) => (
                  <option key={m} value={m}>
                    {modelName(m)}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="notice">
              The local model is unavailable. Browser and file checks can run, but no edit can be
              proposed.
            </p>
          )}
          <div className="run-track" aria-live="polite">
            {['Capture', 'Analyze', 'Verify'].map((name, i, stages) => {
              const finished = stages.indexOf(progress) > i
              return (
                <span key={name} className={finished ? 'mint' : progress === name ? 'amber' : ''}>
                  {finished ? (
                    <Check />
                  ) : progress === name ? (
                    <LoaderCircle className="spin" />
                  ) : (
                    i + 1
                  )}{' '}
                  {name}
                </span>
              )
            })}
          </div>
          {error && (
            <div className="notice" role="alert">
              <CircleAlert />
              {error}
            </div>
          )}
          <button className="primary" onClick={run} disabled={!!progress || models === undefined}>
            <RotateCcw />
            {progress ? 'Checking…' : 'Start check'}
          </button>
        </Dialog>
      )}
    </>
  )
}
const standalone = document.getElementById('comparison-only')
createRoot(document.getElementById('root')!).render(
  standalone ? <StandaloneComparison report={JSON.parse(standalone.textContent!)} /> : <App />,
)
