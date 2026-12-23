import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { Browser, Page, Locator } from 'playwright'
import { controls, openReport, session, setFilter, download } from './capture.ts'
import { matches } from './contract.ts'
import { cues, vtt } from './cues.ts'
import type { Check, Guide, Order } from '../src/types.ts'
const exec = promisify(execFile)
type Point = [number, number, number]
const fps = 25
export async function indexClip(file: string, guide: Guide) {
  const { stdout } = await exec('ffprobe', [
    '-v',
    'error',
    '-select_streams',
    'v:0',
    '-show_frames',
    '-show_entries',
    'frame=best_effort_timestamp_time',
    '-of',
    'json',
    file,
  ])
  const frames: number[] = JSON.parse(stdout).frames.map((x: { best_effort_timestamp_time: string }) =>
    Number(x.best_effort_timestamp_time),
  )
  if (frames.length !== fps * 30 || frames.some((t, i) => Math.abs(t - i / fps) > 0.002))
    throw new Error('Unexpected frame timestamps.')
  return cues(guide).map((c) => {
    const frame = frames.findIndex((t) => t >= c.start && t < c.end)
    return frame === -1 ? c : { ...c, frame, pts: frames[frame] }
  })
}
export async function extract(file: string, at: number, target: string) {
  await exec('ffmpeg', [
    '-nostdin',
    '-loglevel',
    'error',
    '-y',
    '-ss',
    String(at),
    '-i',
    file,
    '-frames:v',
    '1',
    target,
  ])
}
async function presentFile(p: Page, file: Check) {
  // This preview uses only values in the bytes just saved by this browser.
  await p.evaluate(({ name, rows }) => {
    const sheet = document.createElement('div')
    sheet.setAttribute(
      'style',
      'position:fixed;inset:0;padding:46px 64px;background:#fcfcfd;color:#212338;font-size:25px;z-index:5',
    )
    const title = document.createElement('h1')
    title.style.cssText = 'font-size:38px;margin-bottom:14px'
    title.textContent = name + '   ·   ' + rows.length + ' rows'
    sheet.append(title)
    const csv = [
      ['', 'Date', 'Region', 'Orders', 'Net sales'],
      ...rows.map((r, i) => [
        String(i + 1),
        r.date,
        r.region,
        String(r.orders),
        '$' + (r.cents / 100).toFixed(2),
      ]),
    ]
    for (const [index, row] of csv.entries()) {
      const el = document.createElement('div')
      el.style.cssText =
        'display:grid;grid-template-columns:7% 28% 23% 19% 23%;padding:16px 18px;border-bottom:2px solid #e2e4ea;' +
        (index ? 'font-family:Menlo,monospace' : 'background:#eff0f6;color:#515873')
      for (const val of row) {
        const cell = document.createElement('span')
        cell.textContent = val
        el.append(cell)
      }
      sheet.append(el)
    }
    document.body.append(sheet)
  }, file)
}
async function cursor(p: Page, file: string) {
  await p.setViewportSize({ width: 52, height: 62 })
  await p.setContent(
    `<body style="background:transparent;margin:0"><svg width="52" height="62" xmlns="http://www.w3.org/2000/svg"><path d="M5 5L42 34H24L33 52L25 56L16 38L5 50Z" stroke="#fff" fill="#172027" stroke-width="3" stroke-linejoin="round"/></svg></body>`,
  )
  await p.screenshot({ path: file, omitBackground: true })
}
function trajectory(points: Point[], axis: 1 | 2) {
  // Ease only the annotation. Each page state is a native-resolution browser capture.
  return points.reduce((s, [time, x, y], i) => {
    const v = axis === 1 ? x : y
    if (i === 0) return String(v - 5)
    const prev = points[i - 1][axis]
    return s + `+(${v - prev})*(1-cos(PI*clip((t-${time})/0.72,0,1)))/2`
  }, '')
}
export interface ClipTask {
  browser: Browser
  url: string
  guide: Guide
  orders: Order[]
  dir: string
  side: 'previous' | 'current'
}
export async function record({ browser, url, guide, orders, dir, side }: ClipTask) {
  await mkdir(dir, { recursive: true })
  const work = await mkdtemp(join(dir, '.frames-'))
  const ctx = await browser.newContext(session)
  const path = join(dir, side + '.mp4')
  const at = guide.exportCue ?? 18
  try {
    const page = await ctx.newPage()
    page.setDefaultTimeout(5000)
    const points: Point[] = [[0, 970, 410]]
    const frames: string[] = []
    const hold = async (duration: number) => {
      const file = `frame-${frames.length}.png`
      await page.screenshot({ animations: 'disabled', path: join(work, file) })
      frames.push(`file '${file}'\nduration ${duration}`)
    }
    const target = async (t: number, el: Locator) => {
      const b = await el.boundingBox()
      if (!b) throw new Error('No target to annotate in the walkthrough.')
      points.push([t, Math.round(b.x + b.width * 0.62), Math.round(b.y + b.height * 0.64)])
    }
    await page.goto(url)
    await target(1, page.getByRole('button', { name: 'Reports', exact: true }))
    await hold(2.4)
    await openReport(page)
    await target(3.4, page.getByRole('combobox', { name: 'Report', exact: true }))
    await hold(5.6)
    const area = page.getByRole('combobox', { name: 'Region', exact: true })
    await target(8, area)
    await area.focus()
    await hold(1.8)
    await setFilter(page, guide)
    await area.blur()
    const period = page.getByRole('combobox', { name: 'Period', exact: true })
    await target(11, period)
    points.push([14, 435, 525])
    await hold(at - 9.8)
    const actions = await controls(page)
    const ok = actions.filter((c) => matches(c, guide))
    const candidate =
      ok.length === 1 ? ok[0] : side === 'current' && actions.length === 1 ? actions[0] : undefined
    if (!candidate && side === 'previous')
      throw new Error('The original tutorial could not be recorded.')
    if (candidate) {
      const btn = page
        .getByRole('group', { name: 'Report actions' })
        .getByRole('button', { name: candidate.accessible, exact: true })
      await target(at + 0.1, btn)
      await hold(1.6)
      const file = await download(page, btn, guide, orders)
      if (!['passed', 'failed'].includes(file.status) || !file.rows.length)
        throw new Error('No usable file for the recording.')
      if (side === 'previous' && file.status !== 'passed')
        throw new Error('The original tutorial is invalid.')
      await hold(2.4)
      await presentFile(page, file)
      points.push([at + 4.25, 650, 230], [at + 6.2, 615, 420], [27.5, 1070, 555])
      await hold(26 - at)
    } else {
      // Stop at the last reachable state. Never draw an export when none was recorded.
      await hold(30 - at)
    }
    await cursor(page, join(work, 'cursor.png'))
    frames.push(`file 'frame-${frames.length - 1}.png'`)
    await writeFile(join(work, 'edit.ffconcat'), 'ffconcat version 1.0\n' + frames.join('\n') + '\n')
    const filter = `[0:v]fps=${fps}[v];[v][1:v]overlay=x='${trajectory(points, 1)}':y='${trajectory(points, 2)}':eval=frame:format=auto,format=yuv420p`
    await exec('ffmpeg', [
      '-nostdin',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'concat',
      '-safe',
      '1',
      '-i',
      join(work, 'edit.ffconcat'),
      '-i',
      join(work, 'cursor.png'),
      '-filter_complex',
      filter,
      '-frames:v',
      String(30 * fps),
      '-an',
      '-c:v',
      'libx264',
      '-threads',
      '4',
      '-preset',
      'veryfast',
      '-crf',
      '15',
      '-g',
      '25',
      '-movflags',
      '+faststart',
      path,
    ])
    const timeline = await indexClip(path, guide)
    if (side === 'previous') await writeFile(join(dir, 'guide.vtt'), vtt(timeline))
    return timeline
  } finally {
    await ctx.close()
    await rm(work, { recursive: true, force: true })
  }
}
