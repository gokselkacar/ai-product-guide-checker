import { test as base, expect } from '@playwright/test'
import { cp, mkdir, mkdtemp, rm, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import { once } from 'node:events'
import { root } from '../agent/version.ts'
import { appServer } from '../server/http.ts'
import { RunStore, canReview, dataRoot } from '../server/runs.ts'
import { exhibits } from '../demo/fixtures.ts'
import type { Run } from '../src/types.ts'

const test = base.extend<{ instance: { url: string; store: RunStore } }>({
  instance: async ({ page }, use) => {
    const path = join(root, '.local')
    await mkdir(path, { recursive: true })
    const folder = await mkdtemp(join(path, 'ui-test-'))
    const store = new RunStore(folder)
    const source = new RunStore()
    const server = appServer(store)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (msg) => {
      if (['error', 'warning'].includes(msg.type())) errors.push(msg.text())
    })
    try {
      for (const e of exhibits) {
        const r = source.latest(e.key)
        if (!r || r.stale || r.model.error) {
          await store.run(e.key)
          continue
        }
        const file = 'latest-' + e.key + '.json'
        await cp(join(dataRoot, 'runs', file), join(folder, 'runs', file))
        await cp(source.folder(r.id), store.folder(r.id), {
          recursive: true,
          filter: (s) => !s.endsWith('decision.json'),
        })
      }
      for (const name of ['comparison.json', 'score.json', 'alternative.json', 'pilot.json']) {
        if (existsSync(join(dataRoot, name))) await cp(join(dataRoot, name), join(folder, name))
      }
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
      await use({ url, store })
      expect(errors).toEqual([])
    } finally {
      server.close()
      server.closeAllConnections()
      await rm(folder, { recursive: true, force: true })
    }
  },
})
function review(
  url: string,
  r: Run,
  data: Partial<{ wording: string; seal: string; result: string }> = {},
  origin = url,
) {
  return fetch(url + '/api/review', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin, 'X-Guide-Review': 'wording' },
    body: JSON.stringify({ id: r.id, seal: r.seal, wording: r.proposal, result: 'approved', ...data }),
  })
}
test('both clips play, follow the time ruler and open the row that contradicts West', async ({
  page,
  instance: { url },
}) => {
  await page.goto(url + '/#/replay/wrong')
  const videos = page.locator('video')
  await expect(videos).toHaveCount(2)
  await expect
    .poll(async () =>
      videos.evaluateAll((els) => els.map((v) => Math.round((v as HTMLVideoElement).currentTime))),
    )
    .toEqual([9, 9])
  await page.getByRole('button', { name: 'Play both clips' }).click()
  const positions = () =>
    videos.evaluateAll((els) => els.map((v) => (v as HTMLVideoElement).currentTime))
  await expect.poll(async () => (await positions()).every((time) => time > 0.3 && time < 3)).toBe(true)
  await page.getByRole('button', { name: 'Pause both clips' }).click()
  const [a, b] = await positions()
  expect(Math.abs(a - b)).toBeLessThan(0.16)
  await page.getByRole('button', { name: 'Play both clips' }).click()
  expect(Math.min(...(await positions()))).toBeGreaterThanOrEqual(Math.min(a, b) - 0.04)
  await expect.poll(async () => Math.min(...(await positions()))).toBeGreaterThan(a + 0.2)
  await page.getByRole('button', { name: 'Pause both clips' }).click()
  const seek = page.getByRole('slider', { name: 'Seek both clips' })
  await seek.press('Home')
  await expect.poll(async () => Math.max(...(await positions()))).toBeLessThan(0.1)
  await page.getByRole('button', { name: '02 Select West' }).click()
  await expect.poll(positions).toEqual([4, 4])
  await expect(page.getByRole('heading', { name: /Filter the report/ })).toBeVisible()
  await page.getByRole('button', { name: '03 Export' }).click()
  await page.getByRole('button', { name: 'Play both clips' }).click()
  await expect.poll(async () => Math.min(...(await positions()))).toBeGreaterThan(9.65)
  await page.getByRole('button', { name: 'Pause both clips' }).click()
  await page.getByRole('button', { name: 'Compare files' }).click()
  await expect(page.locator('.current .bad')).toContainText('East')
  await expect(page.locator('.previous .good')).toContainText('West')
  await page.getByRole('link', { name: 'Inspect row 4' }).click()
  const row = page.getByRole('row').filter({ hasText: '2026-12-10' })
  await expect(row.getByRole('cell').nth(2)).toHaveText('West')
  await expect(row.getByRole('cell').nth(3)).toHaveText('East')
  await page.getByRole('link', { name: 'Back to replay' }).click()
  await expect(page.locator('.current .bad')).toBeVisible()
  await page.getByRole('button', { name: 'Evidence' }).click()
  await expect(page.getByRole('dialog')).toContainText('Row 4')
  const source = await page.getByRole('link', { name: 'Original clip' }).getAttribute('href')
  expect(source).toBeTruthy()
  const original = await page.evaluate(async (path) => {
    const clip = document.createElement('video')
    clip.preload = 'metadata'
    clip.src = path!
    await new Promise((resolve, reject) => {
      clip.onloadedmetadata = resolve
      clip.onerror = reject
    })
    return clip.duration
  }, source)
  expect(original).toBe(30)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
test('only verified wording is saved, while the original recording and guide stay intact', async ({
  page,
  instance: { url, store },
}) => {
  const r = store.latest('rename')!
  expect(r.verification.ok).toBeTruthy()
  await page.goto(url)
  await expect(page.getByRole('button', { name: 'Watch all 16s' })).toBeEnabled()
  await page.getByRole('link', { name: 'Review edit' }).click()
  await expect(page.getByText('Original tutorial 00:18 to 00:22')).toBeVisible()
  await expect(page.getByText('Edited replay 00:09 to 00:12')).toBeVisible()
  expect((await review(url, r, { wording: 'Choose Delete.' })).status).toBe(409)
  expect((await review(url, r, { seal: 'a'.repeat(64) })).status).toBe(409)
  expect((await review(url, r, {}, 'https://example.invalid')).status).toBe(403)
  await page.getByRole('button', { name: 'Approve wording' }).click()
  await expect(page.getByRole('status')).toContainText('Wording approved')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Save article' })).toBeVisible()
  const d = JSON.parse(await readFile(join(store.folder(r.id), 'decision.json'), 'utf8'))
  expect(d.article.steps[2]).toEqual(r.proposal)
  expect(d.article.steps[3]).toEqual(r.guide.steps[3])
  expect(store.latest('rename')!.guide).toEqual(r.guide)
  expect((await review(url, r, { result: 'rejected' })).status).toBe(409)
})
test('a new check retires the previous proof and rejection produces no approved article', async ({
  page,
  instance: { url, store },
}) => {
  const first = store.latest('rename')!
  await page.goto(url + '/#/replay/rename')
  await page.getByRole('button', { name: 'Run check' }).click()
  await page.getByRole('button', { name: 'Start check' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 70000 })
  const r = store.latest('rename')!
  expect(r.id).not.toBe(first.id)
  expect(canReview(r)).toBeTruthy()
  await expect(page.locator('.current video')).toHaveAttribute(
    'src',
    './media/' + r.id + '/currentcut.mp4',
  )
  await expect(page.getByRole('button', { name: 'Watch all 16s' })).toBeEnabled()
  expect((await review(url, first)).status).toBe(409)
  await page.getByRole('link', { name: 'Review edit' }).click()
  await page.getByRole('button', { name: 'Reject' }).click()
  await expect(page.getByRole('status')).toContainText('Edit rejected')
  const d = JSON.parse(await readFile(join(store.folder(r.id), 'decision.json'), 'utf8'))
  expect(d.article).toBeUndefined()
  expect((await review(url, r)).status).toBe(409)
})
test('tampered proof, an unverified run, duplicate stages and wrong files cannot be accepted', async ({
  instance: { url, store },
}) => {
  const r = store.latest('rename')!
  await expect(store.finish(r.id)).rejects.toThrow(/stage/)
  await expect(store.propose(r.id)).rejects.toThrow(/stage/)
  for (const k of ['wrong', 'missing', 'control', 'colour']) {
    const x = store.latest(k)!
    expect((await review(url, x, { wording: 'Choose Download CSV.' })).status).toBe(409)
  }
  expect(
    canReview({ ...r, verification: { ok: false, attempted: true, detail: 'Check failed' } }),
  ).toBe(false)
  expect(canReview({ ...r, stale: true })).toBe(false)
  const media = await fetch(url + `/media/${r.id}/current.mp4`, {
    headers: { range: 'bytes=100-199' },
  })
  expect(media.status).toBe(206)
  expect((await media.arrayBuffer()).byteLength).toBe(100)
  expect((await fetch(url + `/media/${r.id}/run.json`)).status).toBe(404)
  await writeFile(join(store.folder(r.id), 'verified.csv'), 'unrelated proof')
  expect((await review(url, r)).status).toBe(409)
  expect(existsSync(join(store.folder(r.id), 'decision.json'))).toBeFalsy()
  const after = await fetch(url + '/api/state')
  expect(after.status).toBe(200)
  const state = await after.json()
  expect(state.invalid).toEqual(['rename'])
  expect(state.runs).toHaveLength(4)
  const fresh = await store.run('rename')
  expect(store.latest('rename')?.id).toEqual(fresh.id)
  expect(canReview(fresh)).toBe(true)
})
test('case selection, overlays and matrix retain evidence on a phone', async ({
  page,
  instance: { url },
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(url)
  const fullReplay = page.getByRole('button', { name: 'Watch all 16s' })
  await expect(fullReplay).toBeInViewport({ ratio: 1 })
  await fullReplay.click()
  await expect(page.getByRole('button', { name: /Open reports/ })).toHaveAttribute(
    'aria-current',
    'step',
  )
  await page.getByRole('button', { name: 'Pause both clips' }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByRole('button', { name: 'Open comparison slider' }).click()
  await page.getByRole('slider', { name: 'Reveal previous release' }).press('ArrowLeft')
  await page.getByRole('button', { name: 'Pixel diff' }).click()
  await expect(page.getByAltText('Changed pixels in orange')).toBeVisible()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await page.locator('.switcher summary').click()
  await page.getByRole('button', { name: /Missing button/ }).click()
  await expect(page.getByRole('button', { name: 'Files' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Play both clips' })).toBeEnabled()
  await page.getByRole('button', { name: /Check file/ }).click()
  await expect(page.locator('.current .stopped')).toBeVisible()
  await expect(page.locator('.current .sheet')).toHaveCount(0)
  await page.getByRole('link', { name: 'Cases', exact: true }).click()
  await page.getByRole('button', { name: /Colour change/ }).click()
  await page.getByRole('link', { name: 'Open replay' }).click()
  await expect(fullReplay).toBeEnabled()
  await expect(page.locator('.conclusion')).toContainText('Keep the guide')
  const panel = page.locator('.current .shot')
  const y = await panel.evaluate((el) => el.getBoundingClientRect().top + scrollY)
  await page.getByRole('button', { name: /Check file/ }).click()
  await expect(page.locator('.current .sheet')).toBeVisible()
  expect(await panel.evaluate((el) => el.getBoundingClientRect().top + scrollY)).toBeCloseTo(y, 0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
})
