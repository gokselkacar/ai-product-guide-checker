import type { Release } from './fixtures.ts'
import type { SalesRow } from '../src/types.ts'

export function sales(data: Release, region: string): SalesRow[] {
  const totals = new Map<string, SalesRow>()
  for (const order of data.orders) {
    if (region !== 'All' && order.region !== region) continue
    const row = totals.get(order.date) ?? { date: order.date, region, orders: 0, cents: 0 }
    row.cents += order.cents
    row.orders++
    totals.set(order.date, row)
  }
  return [...totals.values()]
}
export function csv(data: Release, region: string) {
  const rows = sales(data, region)
  if ((data.variant === 'misfile' || data.variant === 'mixed') && rows.length) {
    switch (data.fault) {
      case 'duplicate':
        rows[5].date = rows[1].date
        break
      case 'cents':
        rows[0].cents += 1350
        rows[5].cents -= 1350
        break
      case 'orders':
        rows[2].orders += 1
        rows[6].orders -= 1
        break
      default:
        rows[3].region = region === 'West' ? 'East' : 'West'
    }
  }
  return (
    [
      'date,region,orders,net_sales',
      ...rows.map((row) => [row.date, row.region, row.orders, (row.cents / 100).toFixed(2)].join(',')),
    ].join('\r\n') + '\r\n'
  )
}
const safe = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
const icons = {
  mark: '<path d="m3 4 13 3 5-3-2 8 2 8-9-4-5 4H3l5-8zM3 4l16 8m-11 0 4 4"/>',
  save: '<path d="M5 16v3h14v-3M12 3v12m-5-5 5 5 5-5"/>',
  pin: '<path d="M19 10c0 5-7 11-7 11s-7-6-7-11a7 7 0 0 1 14 0"/><circle cx="12" cy="10" r="2.2"/>',
  clock: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  more: '<path d="m6 9 6 6 6-6"/>',
}
const svg = (name: keyof typeof icons) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.85">${icons[name]}</svg>`
export function html(r: Release, root: string, css: string, script: string) {
  const { guide, variant } = r
  const original = guide.steps[2].slice(7, -1).split(' in the top right')[0]
  const text = variant === 'label' || variant === 'mixed' ? r.newLabel : original
  const layout =
    r.layout === 'compact'
      ? '.filters{flex-direction:row-reverse;justify-content:flex-end}'
      : r.layout === 'wide'
        ? 'main{padding-inline:37rem}'
        : ''
  const regions = ['All', ...new Set(r.orders.map((x) => x.region))]
  const exportButton = (name: string) => `<button type="submit">${svg('save')}${safe(name)}</button>`
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Rillmark | Sales</title>
 <meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><style>${css}${layout}</style></head><body>
 <header><strong>${svg('mark')} Rillmark</strong><nav><button aria-current="page">Overview</button><button>Reports</button><button>Stores</button></nav><b>RM</b></header>
 <section id="home"><h1>Sales overview</h1><p>Review daily sales by region, then download a report.</p><button id="go">View reports</button></section>
 <section id="stores" hidden><h1>Store regions</h1><p>West · East · North · South</p></section>
 <main hidden>
 <form action="${root}/sales.csv">
 <div class="heading"><label class="choose"><select aria-label="Report"><option>Weekly sales</option><option>Daily sales</option></select></label>
 <div role="group" aria-label="Report actions" style="${variant === 'moved' ? 'position:absolute;bottom:21rem;left:26rem' : ''}${variant === 'colour' ? ';--accent:#137F71' : ''}">${variant === 'missing' ? '' : variant === 'ambiguous' ? exportButton('Get CSV') + exportButton(r.alternate) : exportButton(text)}</div></div>
 <div class="filters">
 <label>${svg('pin')}<select name="region" aria-label="Region">${regions.map((z) => `<option>${z}</option>`).join('')}</select>${svg('more')}</label>
 <label>${svg('clock')}<select name="period" aria-label="Period"><option>${safe(guide.period)}</option><option>Last day</option></select>${svg('more')}</label></div>
 </form>
 <article aria-live="polite"></article>
 </main>
 <script type="application/json" id="data">${JSON.stringify(Object.fromEntries(regions.map((k) => [k, sales(r, k)])))}</script><script>${script}</script></body></html>`
}
