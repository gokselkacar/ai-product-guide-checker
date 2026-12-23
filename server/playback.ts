import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { promisify } from 'node:util'
import { vtt } from '../agent/cues.ts'
import { digest } from '../agent/version.ts'
import { chapters, cuts, fps } from '../src/playback.ts'
import type { Run } from '../src/types.ts'
import { ReviewError, type RunStore } from './runs.ts'

const exec = promisify(execFile)
export const playbackFiles = ['previouscut.mp4', 'currentcut.mp4', 'cut.vtt']
const keep = cuts
  .flat()
  .map(([a, b]) => `between(n,${a},${b - 1})`)
  .join('+')
const filter = `select='${keep}',setpts=N/(${fps}*TB)`

// The two players can request the same resource at once. Only complete
// files are visible to byte-range reads. The sealed originals stay intact.
async function cached(cache: string, name: string, render: (path: string) => Promise<unknown>) {
  const output = join(cache, name)
  if (existsSync(output)) return output
  await mkdir(cache, { recursive: true })
  const temp = join(cache, randomUUID() + extname(name))
  try {
    await render(temp)
    await rename(temp, output)
    return output
  } finally {
    await rm(temp, { force: true })
  }
}

export async function playbackFile(store: RunStore, id: string, file: string) {
  const dir = store.folder(id)
  const cache = join(store.dir, 'playback')
  const source = file === 'cut.vtt' ? 'run.json' : file.replace('cut.mp4', '.mp4')
  const input = join(dir, source)
  if (!playbackFiles.includes(file) || !existsSync(input))
    throw new ReviewError('File unavailable.', 404)
  if (file === 'cut.vtt') {
    const run: Run = JSON.parse(await readFile(input, 'utf8'))
    const data = vtt(run.cues.map(({ step, text }, i) => ({ step, text, ...chapters[i] })))
    return cached(cache, digest(data) + '.vtt', (temp) => writeFile(temp, data))
  }
  const key = digest(filter + digest(await readFile(input)))
  return cached(cache, key + '.mp4', (temp) =>
    exec('ffmpeg', [
      '-nostdin',
      '-v',
      'error',
      '-i',
      input,
      '-an',
      '-vf',
      filter,
      '-c:v',
      'libx264',
      '-crf',
      '13',
      '-preset',
      'veryfast',
      '-threads',
      '3',
      '-g',
      String(fps),
      '-force_key_frames',
      chapters.map((c) => c.start).join(','),
      '-movflags',
      '+faststart',
      temp,
    ]),
  )
}
