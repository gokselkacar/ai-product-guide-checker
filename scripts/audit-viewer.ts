import { chromium, webkit } from 'playwright'
import { strict as assert } from 'node:assert'
import { pathToFileURL } from 'node:url'
import { resolve, join } from 'node:path'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
const folder = process.argv[2]
if (!folder) throw new Error('Pass the output folder from pnpm run export.')
const target = process.env.GUIDE_SCREENSHOTS
if (target) await mkdir(target, { recursive: true })
const offline = !/^http:\/\/127\.0\.0\.1:/.test(folder)
const source = offline ? resolve(folder, 'Guide-Checker.html') : folder
if (offline && !existsSync(source)) throw new Error('No standalone viewer in this folder.')
const browser = await (process.env.BROWSER_ENGINE === 'webkit' ? webkit : chromium).launch()
const page = await browser.newPage({
  offline,
  viewport: { width: 1440, height: 942 },
  reducedMotion: 'reduce',
  acceptDownloads: true,
})
const errors: string[] = []
page.setDefaultTimeout(8500)
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 280))
})
page.on('request', (r) => {
  if (
    /^https?:/.test(r.url()) &&
    (offline ||
      !r.url().startsWith(String(folder)) ||
      r.method() !== 'GET' ||
      r.url().includes('/api/'))
  )
    errors.push(r.url())
})
const button = (name: string) => page.getByRole('button', { name, exact: true })
const link = (name: string) => page.getByRole('link', { name, exact: true })
const picture = async (file: string) => {
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].map((x) => x.decode()))
  })
  if (target)
    await page.screenshot({
      path: join(target, file + '.png'),
      animations: 'disabled',
      fullPage: true,
    })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
}
try {
  await page.goto(offline ? pathToFileURL(source).href : source)
  await page.getByRole('heading', { name: /trust this export/ }).waitFor()
  assert.equal(await button('Run check').count(), 0)
  assert.doesNotMatch(await page.title(), /wrong|defect|error/i)
  await picture('a-start')
  await page.waitForFunction(
    () =>
      document.querySelectorAll('video').length === 2 &&
      [...document.querySelectorAll('video')].every(
        (v) => v.readyState >= 2 && Math.abs(v.currentTime - 9) < 0.08 && v.duration === 16,
      ),
  )
  await button('Watch all 16s').waitFor()
  await page.keyboard.press('Space')
  await page.waitForFunction(() =>
    [...document.querySelectorAll('video')].every(
      (v) => !v.paused && v.currentTime > 0 && v.currentTime < 2 && v.playbackRate === 1,
    ),
  )
  await page
    .locator('.segments button[aria-current="step"]')
    .filter({ hasText: 'Select West' })
    .waitFor()
  await button('Pause both clips').click()
  const positions = await page
    .locator('video')
    .evaluateAll((v) => v.map((el) => (el as HTMLVideoElement).currentTime))
  assert.ok(
    positions.every((t) => t >= 3.9 && t < 5.1) && Math.abs(positions[0] - positions[1]) < 0.16,
  )
  await button('03 Export').click()
  await button('Yes, I’d trust it').click()
  await link('Inspect row 4').waitFor()
  await picture('b-reveal')
  await link('Inspect row 4').click()
  await picture('c-detail')
  const [download] = await Promise.all([page.waitForEvent('download'), link('v1.9 CSV').click()])
  const stream = await download.createReadStream()
  let csv = ''
  for await (const part of stream) csv += part
  assert.match(csv, /2026-12-10,East,22,820\.00/)
  await link('See a guide edit').click()
  await link('Review edit').click()
  await page.getByText('Recorded draft', { exact: true }).waitFor()
  assert.equal(await button('Approve wording').count(), 0)
  await picture('d-review')
  await link('Cases').click()
  await page.getByRole('button', { name: /Missing button/ }).click()
  await link('Open replay').click()
  assert.ok(await button('Files').isDisabled())
  await link('Evaluation').click()
  await button('Verified fixes').click()
  await button('Case results').click()
  await page.getByRole('dialog').locator('tbody tr').first().waitFor()
  await page.getByLabel('Filter results').selectOption('all')
  assert.equal(await page.getByRole('dialog').locator('tbody tr').count(), 32)
  await page
    .getByRole('button', { name: /Open evidence for/ })
    .first()
    .click()
  const sample = page.getByLabel('Evidence case')
  const shots = page.locator('.trial-frames img')
  const show = async (id: string) => {
    await sample.selectOption(id)
    await page.getByRole('dialog', { name: 'Recorded evidence · ' + id }).waitFor()
    await shots.first().waitFor()
    await shots.evaluateAll(async (images) =>
      Promise.all(images.map((i) => (i as HTMLImageElement).decode())),
    )
    assert.equal(await shots.count(), 2)
    assert.ok(await page.getByRole('dialog').evaluate((d) => d.scrollWidth <= d.clientWidth))
  }
  await show('R14')
  await picture('g-move')
  await button('A Screenshots').click()
  await page.getByRole('combobox', { name: 'Trial number' }).selectOption('3')
  await show('R20')
  assert.equal(await button('A Screenshots').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.getByRole('combobox', { name: 'Trial number' }).inputValue(), '3')
  await picture('h-ambiguity')
  await button('D Rules only').click()
  assert.equal(await page.getByRole('combobox', { name: 'Trial number' }).count(), 0)
  await button('All results').click()
  await page.keyboard.press('Escape')
  const selector = page.getByRole('combobox', { name: 'Evaluation model' })
  if (await selector.count()) {
    await selector.selectOption('other')
    const selectedName = await selector.locator('option:checked').innerText()
    assert.match(selectedName, /VL/i)
    assert.equal(
      await page.getByRole('group', { name: selectedName + ' · Verified fixes' }).count(),
      1,
    )
    await button('Case results').click()
    await page.getByLabel('Filter results').selectOption('all')
    await page
      .getByRole('button', { name: /Open evidence for/ })
      .first()
      .click()
    await page.setViewportSize({ width: 360, height: 780 })
    await show('R04')
    assert.match(await page.locator('.trial-notes .kicker').first().innerText(), /VL/i)
    await page.keyboard.press('Escape')
    await selector.selectOption('main')
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await picture('e-metrics')
  const comparison = page.getByRole('link', { name: /Compare .* models/ })
  if (await comparison.count()) {
    await comparison.click()
    const pick = page.getByLabel('Screenshot model', { exact: true })
    await pick.waitFor()
    const models = await pick.locator('option').count()
    assert.equal(await page.locator('.model-family button').count(), 32)
    async function checkMatrixAlignment() {
      const header = await page.locator('.model-series > small').boundingBox()
      assert.ok(header && header.height > 0, 'Comparison method must be visible on a phone')
      for (const index of [0, models - 1]) {
        const boxes = await Promise.all([
          page.locator('.model-series > div').nth(index).boundingBox(),
          page.locator('.model-family button').first().locator('span').nth(index).boundingBox(),
          page.locator('.model-totals > div').nth(index).boundingBox(),
        ])
        const first = boxes[0]
        assert.ok(first)
        for (const box of boxes) {
          assert.ok(box && Math.abs(box.y - first.y) < 1, 'Score must line up with its result row')
        }
      }
    }
    await checkMatrixAlignment()
    await button('Cost & time').click()
    const rows = page.locator('.cost-row')
    assert.equal(await rows.count(), models - 2)
    await rows.last().click()
    assert.equal(
      await pick.locator('option:checked').textContent(),
      await rows.last().locator('strong').textContent(),
    )
    await picture('i-costs')
    await button('Add checks').click()
    assert.equal(await page.locator('.model-totals > div').count(), models)
    await checkMatrixAlignment()
    const described = await page
      .locator('.model-family button')
      .first()
      .getAttribute('aria-description')
    assert.match(described ?? '', /with saved checks/i)
    const totals = await page.locator('.model-totals > div').allTextContents()
    assert.ok(totals.every((text) => /with saved checks/i.test(text)))
    await page.locator('.model-page').getByRole('link', { name: 'Evaluation' }).click()
    await button('Case results').waitFor()
  }
  await page.locator('.brand').click()
  await button('Check the files').click()
  await picture('f-phone')
  assert.deepEqual(errors, [])
  console.log(
    'Pass.',
    offline ? 'Offline HTML' : 'Local subpath',
    'Paired edit, first chapter transition, prediction, actual CSV, read-only review, case switch, score drill-down and phone layout.',
  )
} finally {
  if (errors.length) console.error(errors.slice(0, 5))
  await browser.close()
}
