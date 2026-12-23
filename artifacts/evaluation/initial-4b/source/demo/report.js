const read = (selector) => document.querySelector(selector)
const reports = JSON.parse(read('#data').textContent)
const form = read('form')
const display = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})
const tabs = [...document.querySelectorAll('nav button')]
function navigate(index) {
  tabs.forEach((button, i) => {
    if (index === i) button.setAttribute('aria-current', 'page')
    else button.removeAttribute('aria-current')
    read(['#home', 'main', '#stores'][i]).hidden = index !== i
  })
}
tabs.forEach((button, index) => (button.onclick = () => navigate(index)))
read('#go').onclick = () => navigate(1)
const period = read('[name=period]')
const report = read('.choose select')
const region = read('[name=region]')
function render() {
  const rows = period.selectedIndex ? reports[region.value].slice(-1) : reports[region.value]
  const total = rows.reduce((a, b) => a + b.cents, 0) / 100
  const count = rows.reduce((a, b) => a + b.orders, 0)
  const ceiling = Math.ceil(Math.max(...rows.map((x) => x.cents)) / 100000) * 1000
  const marks = [0, 0.5, 1]
    .map(
      (v) =>
        `<div class="rule" style="bottom:${v * 100}%"><span>${v === 1 ? '$' + ceiling / 1000 + 'k' : display.format(v * ceiling)}</span></div>`,
    )
    .join('')
  const bars = rows
    .map((x, i) => {
      const day = new Date(x.date).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })
      return `<div class="bar ${i === 3 ? 'active' : ''}" style="height:${x.cents / ceiling}%" title="${day} · ${display.format(x.cents / 100)}"><span>${day}</span></div>`
    })
    .join('')
  read('article').innerHTML =
    `<div><small>Net sales</small><output>${display.format(total)}</output><div class="orders">${count} orders</div><span class="area">${read('.filters svg').outerHTML}${region.value === 'All' ? 'All regions' : region.value + ' region'}</span></div><div class="chart" aria-label="Daily sales">${marks}${bars}</div>`
}
form.onchange = (event) => {
  if (event.target === period) report.selectedIndex = period.selectedIndex
  if (event.target === report) period.selectedIndex = report.selectedIndex
  render()
}
render()
