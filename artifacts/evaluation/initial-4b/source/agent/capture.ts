import { type Browser, type Page, type Locator } from 'playwright'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { PNG } from 'pngjs'
import pixelmatch from 'pixelmatch'
import type { Guide, Order, Control, Observation, Visual } from '../src/types.ts'
import { checkFile, matches, unknown, unreached } from './contract.ts'

export const view = { width: 1308, height: 736 }
export const session = {
  viewport: view,
  locale: 'en-US',
  timezoneId: 'UTC',
  deviceScaleFactor: 1,
  reducedMotion: 'reduce' as const,
}
export interface Input {
  previous: string
  current: string
  guide: Guide
  orders: Order[]
}
export interface Pair {
  previous: Observation
  current: Observation
  visual: Visual
  images: [Buffer, Buffer]
}

export async function controls(page: Page): Promise<Control[]> {
  const buttons = await page.getByRole('group', { name: 'Report actions' }).getByRole('button').all()
  return Promise.all(
    buttons.map(async (b) => {
      const label = (await b.innerText()).trim()
      const box = await b.boundingBox()
      if (!box) throw new Error('An export control was not visible')
      const accessible = (await b.ariaSnapshot()).match(/button "([^"]+)"/)?.[1] ?? ''
      return { label, accessible, box }
    }),
  )
}

export async function openReport(p: Page) {
  await p.getByRole('button', { name: 'Reports', exact: true }).click()
  await p
    .getByRole('combobox', { name: 'Report', exact: true })
    .selectOption({ label: 'Weekly sales' })
}
export async function setFilter(p: Page, g: Guide) {
  await p.getByRole('combobox', { name: 'Period', exact: true }).selectOption({ label: g.period })
  await p.getByRole('combobox', { name: 'Region', exact: true }).selectOption({ label: g.region })
  await p.mouse.move(10, 10)
  await p.getByRole('status').waitFor()
}
export async function download(page: Page, target: Locator, g: Guide, orders: Order[], save?: string) {
  try {
    const [dl] = await Promise.all([
      page.waitForEvent('download', { timeout: 5500 }),
      target.click({ timeout: 4500 }),
    ])
    const file = await dl.path()
    if (!file || (await dl.failure())) return unknown('The browser did not finish the download.')
    const b = await (await import('node:fs/promises')).readFile(file)
    if (save) await writeFile(save, b)
    return checkFile(b, dl.suggestedFilename(), g, orders)
  } catch (e) {
    if (e instanceof Error && e.name === 'TimeoutError')
      return unknown('Download timed out. Inspect the browser before drawing a conclusion.')
    throw e
  }
}
async function visit(
  browser: Browser,
  url: string,
  g: Guide,
  orders: Order[],
  allowProbe: boolean,
  folder?: string,
) {
  const ctx = await browser.newContext(session)
  try {
    const page = await ctx.newPage()
    page.setDefaultTimeout(5500)
    await page.goto(url)
    await openReport(page)
    await setFilter(page, g)
    const list = await controls(page)
    const image = await page.screenshot({
      animations: 'disabled',
      path: folder ? folder + '.png' : undefined,
    })
    const exact = list.filter((c) => matches(c, g))
    const originalMatched = exact.length === 1
    // Probing is confined to a single report action in the synthetic, read-only fixture.
    // It can diagnose the result but cannot change the recorded failure of the literal step.
    const chosen = originalMatched ? exact[0] : allowProbe && list.length === 1 ? list[0] : undefined
    let file = unreached(
      list.length > 1 ? 'There are multiple possible actions.' : 'No matching export control.',
    )
    if (chosen) {
      const button = page
        .getByRole('group', { name: 'Report actions' })
        .getByRole('button', { name: chosen.accessible, exact: true })
      if ((await button.count()) === 1)
        file = await download(page, button, g, orders, folder ? folder + '.csv' : undefined)
      else file = unknown('The control name did not identify one action.')
    }
    const observed: Observation = {
      controls: list,
      originalMatched,
      clicked: chosen?.label ?? null,
      file,
    }
    return { image, observed }
  } finally {
    await ctx.close()
  }
}
export function difference(before: Buffer, after: Buffer, left: Control[], right: Control[]) {
  const a = PNG.sync.read(before)
  const b = PNG.sync.read(after)
  if (a.width !== b.width || a.height !== b.height) throw new Error('Unmatched capture dimensions')
  const diff = new PNG({ width: a.width, height: a.height })
  const pixels = pixelmatch(a.data, b.data, diff.data, a.width, a.height, {
    threshold: 0.1,
    diffMask: true,
    diffColor: [248, 112, 63],
  })
  const start = left[0]?.box ?? null,
    finish = right.length === 1 ? right[0].box : null
  const moved = !!(
    finish &&
    start &&
    (Math.abs(finish.y - start.y) > 10 ||
      Math.abs(finish.x + finish.width - (start.x + start.width)) > 10)
  )
  return {
    visual: { pixels, fraction: pixels / (a.width * a.height), before: start, after: finish, moved },
    png: PNG.sync.write(diff),
  }
}
export async function capture(browser: Browser, input: Input, dir?: string): Promise<Pair> {
  const { guide, orders } = input
  const left = await visit(
    browser,
    input.previous,
    guide,
    orders,
    false,
    dir && path.join(dir, 'previous'),
  )
  if (!left.observed.originalMatched || left.observed.file.status !== 'passed')
    throw new Error('Baseline invalid. The old guide failed on the old release.')
  const right = await visit(
    browser,
    input.current,
    guide,
    orders,
    true,
    dir && path.join(dir, 'current'),
  )
  const { visual, png } = difference(
    left.image,
    right.image,
    left.observed.controls,
    right.observed.controls,
  )
  if (dir) await writeFile(path.join(dir, 'diff.png'), png)
  return {
    previous: left.observed,
    current: right.observed,
    visual,
    images: [left.image, right.image],
  }
}
