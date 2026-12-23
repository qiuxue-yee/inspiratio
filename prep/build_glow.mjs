// Data for the glowing globe (src/components/Glow.svelte), summed from the released 0.25° files of the 17 regions.
// Usage: node prep/build_glow.mjs            -> public/glow/index.json, cells.bin.gz, <year>.bin.gz
// Each 0.5° cell holds the sum of the harmonized detections of its four 0.25° cells, month by month.
// (The map tiles would be smaller to read, but they are cut off at the brightest cells.)
import fs from 'node:fs'
import zlib from 'node:zlib'
import { encodeCells, toLevel, LEVELS } from '../src/lib/glow/data.js'

const root = new URL('../public/', import.meta.url)
const file = (p) => new URL(p, root)
const COLS = 720
const { units } = JSON.parse(fs.readFileSync(file('data/global-v1/index.json'), 'utf8'))
let months = []
const cells = new Map()
// The "box" files repeat cells of the regions around them.
for (const u of units.filter((u) => u.kind === 'region')) {
  const d = JSON.parse(zlib.gunzipSync(fs.readFileSync(file(`data/global-v1/${u.file}`))))
  if (months.length && months.join() !== d.months.join()) throw Error(`${u.name}: other months`)
  months = d.months
  d.cells.lat_idx.forEach((y, i) => {
    const x = d.cells.lon_idx[i], key = (y >> 1) * COLS + (x >> 1)
    let c = cells.get(key)
    if (!c) cells.set(key, (c = { v: new Float64Array(months.length), part: [0, 0, 0, 0] }))
    let sum = 0
    for (let m = 0; m < months.length; m++) {
      const v = d.est[i][m] ?? 0
      c.v[m] += v
      sum += v
    }
    c.part[(y & 1) * 2 + (x & 1)] += sum
  })
}
const list = [...cells].filter(([, c]) => c.v.some((v) => v > 0)).sort((a, b) => a[0] - b[0])
let vmax = 0
for (const [, c] of list) for (const v of c.v) vmax = Math.max(vmax, v)

// Which quarters of the cell (0.25° squares) have ever burned: lights stand only there, never in open water.
const keys = list.map(([key]) => key)
const quarters = list.map(([, { part }]) => {
  const all = part.reduce((a, b) => a + b, 0)
  return part.reduce((bits, p, q) => bits | (p > all * 0.02 ? 1 << q : 0), 0)
})

const out = file('glow/')
fs.mkdirSync(out, { recursive: true })
const gz = (b) => zlib.gzipSync(b, { level: 9 })
let total = 0
const put = (name, b) => {
  fs.writeFileSync(new URL(name, out), b)
  total += b.length
}
put('cells.bin.gz', gz(encodeCells(keys, quarters)))
const years = [...new Set(months.map((m) => m.slice(0, 4)))]
for (const y of years) {
  const ms = months.flatMap((m, i) => (m.startsWith(y) ? [i] : []))
  const b = Buffer.alloc(ms.length * list.length)
  let o = 0
  for (const m of ms) for (const [, c] of list) b[o++] = toLevel(c.v[m], vmax)
  put(`${y}.bin.gz`, gz(b))
}
put('index.json', Buffer.from(JSON.stringify({ about: 'Harmonized detections per 0.5° cell and month; made by prep/build_glow.mjs from ../data/global-v1', step: 0.5, n: list.length, vmax, levels: LEVELS, months }) + '\n'))
console.log(`${list.length} cells, max ${Math.round(vmax)}, ${(total / 1e6).toFixed(2)} MB, about ${Math.round(total / years.length / 1000)} kB a year`)
