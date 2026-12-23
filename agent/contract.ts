import { parse } from 'csv-parse/sync'
import type { Check, Guide, Order, SalesRow, RowError, Control } from '../src/types.ts'

export const unreached = (reason: string): Check => ({
  status: 'unreached',
  reason,
  rows: [],
  issues: [],
})
export const unknown = (reason: string): Check => ({ ...unreached(reason), status: 'unknown' })
export function instruction(step: string) {
  const parsed = /^Choose ([A-Za-z][A-Za-z0-9 -]{0,46}?)( in the top right)?\.$/.exec(step)
  if (!parsed) throw new Error('The export instruction is outside the supported grammar.')
  return { label: parsed[1], location: Boolean(parsed[2]) }
}
export function matches(c: Control, guide: Guide) {
  const { label, location } = instruction(guide.steps[2])
  return c.label === label && c.accessible === label && (!location || (c.box.x > 650 && c.box.y < 300))
}
export function expected(guide: Guide, orders: Order[]): SalesRow[] {
  // Only the input orders and the reader's filters are authoritative, never an earlier CSV.
  return guide.dates.map((date) => {
    const subset = orders.filter((o) => o.region === guide.region && o.date === date)
    return {
      date,
      region: guide.region,
      orders: subset.length,
      cents: subset.reduce((sum, order) => sum + order.cents, 0),
    }
  })
}
export function checkFile(bytes: Buffer, name: string, guide: Guide, orders: Order[]): Check {
  const info = { name, bytes: bytes.length }
  const bad = (reason: string): Check => ({ ...unreached(reason), ...info, status: 'failed' })
  if (!name.toLowerCase().endsWith('.csv') || !bytes.length)
    return bad('Expected a nonempty CSV download.')
  const rows: SalesRow[] = []
  try {
    const [head, ...data] = parse(bytes, {
      bom: true,
      skip_empty_lines: true,
      record_delimiter: ['\r\n', '\n', '\r'],
    }) as string[][]
    if (head?.length !== 4 || head.join(',') !== 'date,region,orders,net_sales')
      return bad('The CSV header does not match the guide.')
    for (const [date, region, quantity, amount] of data) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d+$/.test(quantity) || !/^\d+\.\d{2}$/.test(amount))
        return bad('A date, sales value or order count is malformed.')
      const cents = Number(amount.replace('.', ''))
      if (!Number.isSafeInteger(cents) || !Number.isSafeInteger(Number(quantity)))
        return bad('An amount or count is out of range.')
      rows.push({ date, region, orders: Number(quantity), cents })
    }
  } catch {
    return bad('The file could not be parsed as a rectangular CSV.')
  }
  const problems: RowError[] = []
  const remaining = new Map(expected(guide, orders).map((r) => [r.date, r]))
  rows.forEach((row, i) => {
    const want = remaining.get(row.date)
    if (!want) {
      problems.push({
        row: i + 1,
        field: 'record',
        expected: 'One row for each requested date',
        actual: row.date,
      })
      return
    }
    remaining.delete(row.date)
    for (const field of ['region', 'orders', 'cents'] as const) {
      if (row[field] !== want[field])
        problems.push({ row: i + 1, field, expected: String(want[field]), actual: String(row[field]) })
    }
  })
  for (const date of remaining.keys())
    problems.push({ row: 0, field: 'record', expected: date, actual: 'Missing' })
  const p = problems[0]
  const reason = p
    ? p.row
      ? `Row ${p.row} · ${p.field} should be ${p.expected}, found ${p.actual}.`
      : `Missing ${p.expected}.`
    : `All ${rows.length} days match the ${guide.region} source orders.`
  return { ...info, status: p ? 'failed' : 'passed', reason, issues: problems, rows }
}
