import type { Guide, Order } from '../src/types.ts'

export type Variant =
  'original' | 'colour' | 'label' | 'missing' | 'misfile' | 'moved' | 'ambiguous' | 'mixed'
export interface Release {
  variant: Variant
  newLabel: string
  alternate: string
  fault?: 'region' | 'duplicate' | 'cents' | 'orders'
  layout?: 'wide' | 'compact'
  guide: Guide
  orders: Order[]
}

export const exhibits = [
  { key: 'rename', name: 'New label', variant: 'label' },
  { key: 'wrong', name: 'Wrong file', variant: 'misfile' },
  { key: 'colour', name: 'Colour change', variant: 'colour' },
  { key: 'missing', name: 'Missing button', variant: 'missing' },
  { key: 'control', name: 'Unchanged', variant: 'original' },
] as const
export type Exhibit = (typeof exhibits)[number]['key']

export function makeRelease(
  variant: Variant,
  seed = 0,
  newLabel = 'Download CSV',
  position = false,
): Release {
  const start = Date.UTC(2026, 11, 7) - seed * 7 * 86400000
  const dates = Array.from({ length: 7 }, (_, i) =>
    new Date(start + i * 86400000).toISOString().slice(0, 10),
  )
  const fmt = (d: string) =>
    new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
  const period = `${fmt(dates[0])} - ${dates[0].slice(5, 7) === dates[6].slice(5, 7) ? Number(dates[6].slice(-2)) : fmt(dates[6])}, ${dates[6].slice(0, 4)}`
  const areas = ['West', 'East', 'North', 'South']
  const region = areas[seed % areas.length]
  const orders: Order[] = []
  for (const [area, zone] of areas.entries())
    dates.forEach((date, i) => {
      const count = [12, 19, 14, 22, 15, 26, 20][i] + ((seed + area * 3 + i * seed) % 8)
      const cents =
        ([460, 690, 540, 820, 600, 980, 730][i] + ((seed * 71 + area * 117 + seed * i * 13) % 207)) *
        100
      // Separate order ledger lets the reader independently check each exported day.
      for (let j = 0; j < count; j++) {
        const amount = Math.floor(cents / count) + (j < cents % count ? 1 : 0)
        orders.push({ date, region: zone, cents: amount })
      }
    })
  const target = ['Export', 'Export CSV', 'Save report', 'Get file', 'Export'][seed % 5]
  const guide: Guide = {
    name: `Export ${region} sales`,
    dates,
    region,
    period,
    steps: [
      'Open Reports and choose Weekly sales.',
      `Set the region to ${region} for ${period}.`,
      `Choose ${target}${position ? ' in the top right' : ''}.`,
      `Check that the file contains one daily total for each date, all for ${region}.`,
    ],
  }
  return { variant, newLabel, alternate: 'Save filtered CSV', guide, orders }
}
export function exhibit(key: string) {
  const f = exhibits.find((v) => v.key === key)
  if (!f) throw new Error('Unknown example')
  return makeRelease(f.variant)
}
