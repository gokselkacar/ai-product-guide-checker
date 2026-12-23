import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { exhibits, exhibit } from '../demo/fixtures.ts'
import { servePair } from '../demo/host.ts'
import { capture } from '../agent/capture.ts'
import { hosted, local, localModels, infer, promptVersion } from '../agent/model.ts'

const useHosted = process.argv.includes('--hosted')
if (useHosted && process.env.GUIDE_ALLOW_HOSTED !== 'yes')
  throw new Error('Hosted calls are off. Read the cost notes first.')
const clients = useHosted
  ? [
      hosted(
        process.env.GUIDE_OPENAI_MODEL ?? 'gpt-5-mini',
        Number(process.env.GUIDE_MAX_CALLS),
        process.env.GUIDE_OPENAI_KEY ?? '',
      ),
    ]
  : await Promise.all(localModels.map(local))
const browser = await chromium.launch()
const results = []
try {
  for (const { key } of exhibits.slice(
    0,
    useHosted ? Number(process.env.GUIDE_MAX_CALLS) : exhibits.length,
  )) {
    const data = exhibit(key)
    const urls = await servePair(data)
    try {
      const pair = await capture(browser, { ...urls, guide: data.guide, orders: data.orders })
      for (const client of clients) {
        const result = await infer(client, pair, data.guide)
        results.push({ key, ...result })
        console.log(key, client.model, result.ms, result.answer ?? result.error)
      }
    } finally {
      urls.close()
    }
  }
} finally {
  await browser.close()
}
await mkdir('artifacts', { recursive: true })
await writeFile(
  `artifacts/${useHosted ? 'hosted' : 'comparison'}.json`,
  JSON.stringify({ generated: new Date().toISOString(), promptVersion, results }, null, 2),
)
if (results.some((r) => r.error)) process.exitCode = 1
