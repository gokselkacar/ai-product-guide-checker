import { chromium } from 'playwright'
import type { Guide, Order, Verification } from '../src/types.ts'
import { instruction, checkFile } from './contract.ts'
import { readFile, writeFile } from 'node:fs/promises'

export interface ReaderTask {
  page: string
  guide: Guide
  orders: Order[]
  out?: string
}
// This process receives the published sentence, never a candidate selector, the first file,
// the model's explanation, the original browser state or an expected verdict.
export async function readAgain(task: ReaderTask): Promise<Verification> {
  const start = performance.now()
  const { guide, orders } = task
  const { label, location } = instruction(guide.steps[2])
  if (
    guide.steps[0] !== 'Open Reports and choose Weekly sales.' ||
    guide.steps[1] !== `Set the region to ${guide.region} for ${guide.period}.` ||
    guide.steps[3] !==
      `Check that the file contains one daily total for each date, all for ${guide.region}.`
  )
    throw new Error('The reader does not recognise this article')
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({
      viewport: { width: 1308, height: 736 },
      timezoneId: 'UTC',
      locale: 'en-US',
    })
    page.setDefaultTimeout(5000)
    await page.goto(task.page)
    await page.getByRole('button', { name: 'Reports', exact: true }).click()
    const select = async (name: string, value: string) => {
      const menu = page.getByRole('combobox', { name, exact: true })
      await menu.selectOption({ label: value })
      if ((await menu.locator('option:checked').innerText()).trim() !== value)
        throw new Error('The report filter did not stick.')
    }
    await select('Report', 'Weekly sales')
    await select('Period', guide.period)
    await select('Region', guide.region)
    const button = page.getByRole('main').getByRole('button', { name: label, exact: true })
    if (
      (await button.count()) !== 1 ||
      !(await button.isVisible()) ||
      (await button.innerText()).trim() !== label
    )
      return {
        attempted: true,
        ok: false,
        detail: 'The edited step does not resolve to exactly one visible, correctly named button.',
      }
    const bounds = await button.boundingBox()
    if (location && (!bounds || bounds.x < 650 || bounds.y >= 300))
      return { attempted: true, ok: false, detail: 'The stated position is wrong.' }
    await page.mouse.move(0, 0)
    if (task.out) await page.screenshot({ path: task.out + '/verified.png' })
    const [file] = await Promise.all([page.waitForEvent('download'), button.click()])
    const bytes = await readFile(await file.path())
    if (task.out) await writeFile(task.out + '/verified.csv', bytes)
    const evidence = checkFile(bytes, file.suggestedFilename(), guide, orders)
    return {
      attempted: true,
      ok: evidence.status === 'passed',
      file: evidence,
      label,
      detail: evidence.reason,
      ms: Math.round(performance.now() - start),
    }
  } finally {
    await browser.close()
  }
}

if (process.argv[2] === '--read-article') {
  let data = ''
  for await (const part of process.stdin) data += part
  process.stdout.write(JSON.stringify(await readAgain(JSON.parse(data))))
}
