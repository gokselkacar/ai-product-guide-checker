import { mkdir, copyFile, readFile, writeFile, cp, mkdtemp } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, extname } from 'node:path'
import { digest, root } from '../agent/version.ts'
import { RunStore, files } from '../server/runs.ts'
import { state } from '../server/state.ts'
import { playbackFile, playbackFiles } from '../server/playback.ts'

import { caseEvidence } from '../server/study.ts'
import type { StudyArchive } from '../src/study.ts'
const store = new RunStore()
const data = state(store)
if (
  !data.benchmark ||
  data.benchmark.stale ||
  data.runs.length !== data.examples.length ||
  data.runs.some((r) => r.stale || !r.media || r.model.error)
)
  throw new Error('Export requires the five current runs and a matching completed evaluation.')
data.mode = 'replay'
for (const r of data.runs) {
  delete r.decision
  if (r.proposal && !r.verification.ok)
    throw new Error('A draft failed replay. Check the recorded evidence.')
}
data.examples.sort((a, b) => Number(b.key === 'wrong') - Number(a.key === 'wrong'))
const notices = await readFile(join(root, 'src/public/third-party.txt'), 'utf8')
const serialized = JSON.stringify(data)
if (
  /(?:\/Users\/|\/home\/|127\.0\.0\.1|localhost|https?:\/\/|Bearer |sk-[a-zA-Z0-9_-]{8,})/.test(
    serialized,
  )
)
  throw new Error('An unexpected link or private value was found in the viewer data.')
const source = join(root, 'dist')
const out = await mkdtemp(join(store.dir, 'viewer-'))
const site = join(out, 'site')
await cp(source, site, { recursive: true })
const paths: Record<string, string> = {}
const blobs: Record<string, [string, string]> = {}
const types: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.png': 'image/png',
  '.vtt': 'text/vtt',
  '.csv': 'text/csv',
}
for (const r of data.runs) {
  const folder = join(site, 'media', r.id)
  await mkdir(folder, { recursive: true })
  for (const file of [...files, ...playbackFiles]) {
    const from = playbackFiles.includes(file)
      ? await playbackFile(store, r.id, file)
      : join(store.folder(r.id), file)
    if (!existsSync(from)) continue
    const body = await readFile(from)
    const id = digest(body)
    const path = r.id + '/' + file
    paths[path] = id
    if (!blobs[id]) blobs[id] = [types[extname(file)], body.toString('base64')]
    await copyFile(from, join(folder, file))
  }
}
const archive: StudyArchive = { cases: {}, photos: {} }
for (const study of [data.benchmark, data.alternate]) {
  if (!study) continue
  const samples = join(site, 'study', study.id)
  if (!/^[a-zA-Z0-9-]+$/.test(study.id)) throw new Error('Invalid study ID.')
  await mkdir(samples, { recursive: true })
  for (const id of new Set(study.details.map((t) => t.id))) {
    const evidence = caseEvidence(store.dir, data, study.id, id)
    const clean = JSON.stringify({ ...evidence, images: [] })
    if (
      /(?:\/Users\/|\/home\/|127\.0\.0\.1|localhost|https?:\/\/|Bearer |sk-[a-zA-Z0-9_-]{8,})/.test(
        clean,
      )
    )
      throw new Error('Unexpected private value in case ' + id)
    await writeFile(join(samples, id + '.json'), JSON.stringify(evidence))
    const images = evidence.images.map((image) => {
      const key = digest(image)
      archive.photos[key] = image
      return key
    })
    archive.cases[study.id + '/' + id] = { ...evidence, images }
  }
}
const html = (await readFile(join(source, 'index.html'), 'utf8')).replace(
  '<html lang="en">',
  '<html lang="en" data-replay>',
)
await writeFile(join(site, 'index.html'), html)
await writeFile(join(site, 'record.json'), serialized)
await writeFile(join(site, '.nojekyll'), '')
const script = /<script type="module" crossorigin src="\.\/(assets\/[\w.-]+\.js)"><\/script>/
const css = /<link rel="stylesheet" crossorigin href="\.\/(assets\/[\w.-]+\.css)">/
const code = await readFile(join(source, html.match(script)![1]), 'utf8')
const styles = await readFile(join(source, html.match(css)![1]), 'utf8')
const mark = await readFile(join(source, 'mark.svg'))
const payload = (id: string, body: string) =>
  `<script type="application/json" id="${id}">${body.replaceAll('<', '\\u003c')}</script>`
const csp =
  "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; media-src blob:; img-src blob: data:; base-uri 'none'; form-action 'none'"
const standalone = (contents: string) =>
  html
    .replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="${csp}">`)
    .replace(script, '')
    .replace(css, () => `<style>${styles}</style>`)
    .replace('./mark.svg', () => `data:image/svg+xml;base64,${mark.toString('base64')}`)
    .replace(
      '</body>',
      () =>
        payload('third-party-notices', JSON.stringify(notices)) +
        contents +
        `<script type="module">${code.replace(/<\/script/gi, '<\\/script')}</script></body>`,
    )
await writeFile(
  join(out, 'Guide-Checker.html'),
  standalone(
    payload('recording', serialized) +
      payload('study-archive', JSON.stringify(archive)) +
      payload('offline-media', JSON.stringify({ paths, blobs })),
  ),
)
if (data.vision) {
  const comparison: StudyArchive = { cases: {}, photos: {} }
  for (const { id } of data.vision.groups.sol.rows) {
    const key = 'indexed-4b/' + id
    const record = archive.cases[key]
    comparison.cases[key] = { ...record, trials: [] }
    for (const image of record.images) comparison.photos[image] = archive.photos[image]
  }
  const html = standalone(
    payload('comparison-only', JSON.stringify(data.vision)) +
      payload('study-archive', JSON.stringify(comparison)),
  ).replace(
    '<title>Guide Checker · Rillmark</title>',
    '<title>Model comparison · Guide Checker</title>',
  )
  await writeFile(join(out, 'Guide-Checker-Models.html'), html)
}
console.log(out)
