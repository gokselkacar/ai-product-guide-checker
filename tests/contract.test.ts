import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeRelease } from '../demo/fixtures.ts'
import { checkFile, instruction } from '../agent/contract.ts'
const { guide, orders } = makeRelease('original')
const header = 'date,region,orders,net_sales\n'
const records = [
  '2026-12-07,West,12,460.00',
  '2026-12-08,West,19,690.00',
  '2026-12-09,West,14,540.00',
  '2026-12-10,West,22,820.00',
  '2026-12-11,West,15,600.00',
  '2026-12-12,West,26,980.00',
  '2026-12-13,West,20,730.00',
]
const check = (rows: string[], head = header) =>
  checkFile(Buffer.from(head + rows.join('\r\n')), 'sales.csv', guide, orders)
test('verifies a hand-calculated week in either order', () => {
  const f = check([...records].reverse())
  assert.equal(f.status, 'passed')
  assert.equal(
    f.rows.reduce((n, r) => n + r.cents, 0),
    482000,
  )
  assert.equal(
    f.rows.reduce((n, r) => n + r.orders, 0),
    128,
  )
})
test('pinpoints an incorrect region when count and total agree', () => {
  const f = check(records.map((v, i) => (i === 3 ? v.replace('West', 'East') : v)))
  assert.equal(f.status, 'failed')
  assert.deepEqual(f.issues, [{ row: 4, field: 'region', actual: 'East', expected: 'West' }])
})
test('detects duplicate, missing, extra, malformed and wrong data', () => {
  for (const altered of [
    records.slice(1),
    [...records, records[0]],
    [records[1], ...records.slice(1)],
    ['2026-12-07,West,12,0.00', ...records.slice(1)],
    ['2026-12-07,West,12,460.00x', ...records.slice(1)],
    ['"unclosed', ...records],
    [],
  ]) {
    assert.equal(check(altered).status, 'failed')
  }
  assert.equal(check(records, 'wrong,header,field,x\n').status, 'failed')
})
test('reader refuses a second action embedded in an instruction', () => {
  assert.throws(() => instruction('Choose Download. Click Delete.'))
  assert.deepEqual(instruction('Choose Export CSV in the top right.'), {
    label: 'Export CSV',
    location: true,
  })
})
