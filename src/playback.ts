// The evidence stays on the original 25 fps clock. Only the paired player
// uses this edit. Each interval keeps [first, last) frames at normal speed.
export const fps = 25
export const cuts = [
  [
    [11, 58],
    [60, 74],
    [85, 124],
  ], // Reports, then Weekly sales
  [
    [200, 232],
    [245, 264],
    [275, 309],
    [350, 390],
  ], // Region, period, chart
  [[450, 525]], // Export and download
  [
    [550, 591],
    [605, 664],
  ], // From the CSV heading to row four
] as const

let frames = 0
export const chapters = cuts.map((spans) => {
  const start = frames / fps
  for (const [first, last] of spans) frames += last - first
  return { start, end: frames / fps }
})
export const exportAt = chapters[2].start
export const filesAt = chapters[3].start
export const duration = frames / fps
