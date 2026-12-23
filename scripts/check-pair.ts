// Compare two measurements of the same fixtures. Recheck any changed image pair
// on both checkpoints, using the same saved bytes. Never amend the scored trials.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { PNG } from 'pngjs'
import { root, digest } from '../agent/version.ts'
import { predict } from '../evaluation/trial.ts'
import { local } from '../agent/model.ts'
import { fingerprint } from '../evaluation/freeze.ts'
import type { Pair } from '../agent/capture.ts'
const names = process.argv.slice(2)
if (names.length !== 2 || names.some((n) => !/^[a-zA-Z0-9-]+$/.test(n)))
  throw new Error('Pass two batch names')
const folder = join(root, 'artifacts', 'evaluation')
const clients = await Promise.all(
  names.map(async (name) => {
    const config = JSON.parse(await readFile(join(folder, name, 'freeze.json'), 'utf8'))
    const c = await local(config.model)
    if (c.digest !== config.digest || config.inputHash !== fingerprint())
      throw new Error('Inputs changed.')
    return c
  }),
)
const records = await Promise.all(
  names.map(
    async (name) =>
      JSON.parse(await readFile(join(folder, name, 'scored.json'), 'utf8')) as {
        id: string
        method: string
        actual: string
        proposal?: string
      }[],
  ),
)
const ids = [...new Set(records[0].map((t) => t.id))]
if (ids.length !== 32) throw new Error('Expected 32 paired cases')
const drift = []
for (const id of ids) {
  const versions = await Promise.all(
    names.map(async (name) => {
      const dir = join(folder, name, id)
      const info = JSON.parse(await readFile(join(dir, 'input.json'), 'utf8'))
      const images: [Buffer, Buffer] = [
        await readFile(join(dir, 'previous.png')),
        await readFile(join(dir, 'current.png')),
      ]
      return { dir, info, images }
    }),
  )
  if (!isDeepStrictEqual(versions[0].info, versions[1].info))
    throw new Error(id + ' changed guide, orders, controls, cue or file results.')
  for (const name of ['previous.csv', 'current.csv', 'guide.vtt']) {
    if (name === 'current.csv' && !versions[0].info.current.file.name) continue
    const [x, y] = await Promise.all(versions.map((v) => readFile(join(v.dir, name))))
    if (!x.equals(y)) throw new Error('Different evidence for ' + id)
  }
  let pixels = 0,
    max = 0
  for (let side = 0; side < 2; side++) {
    const [a, b] = versions.map((v) => PNG.sync.read(v.images[side]).data)
    for (let i = 0; i < a.length; i += 4) {
      const d = Math.max(...[0, 1, 2].map((k) => Math.abs(a[i + k] - b[i + k])))
      if (d > 0) {
        pixels++
        max = Math.max(max, d)
      }
    }
  }
  if (pixels === 0) continue
  const choice = versions.find((v) => v.images[0].equals(v.images[1])) ?? versions[0]
  const { guide, timeline, previous, current, visual } = choice.info
  const pair: Pair = { images: choice.images, previous, current, visual }
  const results = []
  for (const [i, c] of clients.entries()) {
    for (const method of ['pictures', 'controls', 'replay'] as const) {
      const res = await predict(c, pair, guide, timeline, method)
      const same = records[i]
        .filter((r) => r.id === id && r.method === method)
        .every((r) => r.actual === res.notice.action && r.proposal === res.notice.proposal)
      results.push({ model: c.model, method, action: res.notice.action, same, reply: res.inference })
    }
  }
  drift.push({ id, pixels, max, hashes: pair.images.map(digest), results })
  console.log(
    id,
    pixels,
    'differing pixels.',
    results.filter((r) => r.same).length,
    'of',
    results.length,
    'decisions replicated.',
  )
}
const report = {
  names,
  generated: new Date().toISOString(),
  inputHash: fingerprint(),
  pairs: ids.length,
  drift,
}
await writeFile(join(folder, 'comparison-check.json'), JSON.stringify(report, null, 2))
console.log(ids.length - drift.length, 'of', ids.length, 'pairs matched pixel for pixel.')
