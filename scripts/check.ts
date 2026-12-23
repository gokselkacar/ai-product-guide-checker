import { RunStore } from '../server/runs.ts'
import { exhibits } from '../demo/fixtures.ts'
const store = new RunStore()
const keys = process.argv.length > 2 ? process.argv.slice(2) : exhibits.map((e) => e.key)
for (const key of keys) {
  const r = await store.run(key)
  console.log(
    r.key,
    r.id,
    r.action,
    `${r.ms}ms`,
    r.model.error ?? r.model.answer?.finding,
    r.current.file.reason,
    r.proposal ?? '',
    r.verification.detail,
  )
  if (r.model.error || (r.proposal && !r.verification.ok)) process.exitCode = 1
}
