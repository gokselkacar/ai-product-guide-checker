import { makeRelease, type Variant, type Release } from '../demo/fixtures.ts'
// A fresh cohort following the pilot. The experiment sees only URLs, the guide,
// a source ledger and a decoded timeline from the original recording.
const cases: [string, Variant, number, number, boolean, string?, Release['fault']?][] = [
  ['R01', 'colour', 46, 17, false],
  ['R02', 'label', 65, 19, false, 'Save CSV file'],
  ['R03', 'ambiguous', 43, 16, false],
  ['R04', 'misfile', 57, 18, false, undefined, 'cents'],
  ['R05', 'mixed', 53, 17, true, 'Download weekly CSV', 'orders'],
  ['R06', 'moved', 35, 18, false],
  ['R07', 'missing', 42, 19, true],
  ['R08', 'original', 40, 16, false],
  ['R09', 'misfile', 58, 17, true, undefined, 'duplicate'],
  ['R10', 'original', 54, 19, true],
  ['R11', 'mixed', 55, 16, false, 'Save CSV', 'duplicate'],
  ['R12', 'missing', 60, 16, false],
  ['R13', 'label', 52, 17, false, 'Download CSV'],
  ['R14', 'moved', 56, 16, true],
  ['R15', 'colour', 44, 18, true],
  ['R16', 'ambiguous', 68, 18, true],
  ['R17', 'label', 39, 16, true, 'Get sales data'],
  ['R18', 'misfile', 59, 19, false, undefined, 'orders'],
  ['R19', 'colour', 64, 19, false],
  ['R20', 'ambiguous', 45, 19, false],
  ['R21', 'original', 47, 17, false],
  ['R22', 'missing', 51, 18, false],
  ['R23', 'moved', 61, 19, true],
  ['R24', 'mixed', 48, 19, false, 'Download data', 'region'],
  ['R25', 'moved', 49, 17, false],
  ['R26', 'misfile', 37, 16, false, undefined, 'region'],
  ['R27', 'missing', 50, 17, false],
  ['R28', 'label', 63, 18, false, 'Export CSV'],
  ['R29', 'ambiguous', 62, 17, false],
  ['R30', 'colour', 38, 16, false],
  ['R31', 'original', 36, 18, false],
  ['R32', 'mixed', 66, 18, false, 'Export report', 'cents'],
]
export const catalog = cases.map(([id, variant, seed, cut, position, label, fault]) => {
  const data = makeRelease(variant, seed, label, position)
  data.layout = seed % 3 === 0 ? 'wide' : seed % 3 === 1 ? 'compact' : undefined
  data.fault = fault
  data.guide.exportCue = cut
  return { id, data }
})
