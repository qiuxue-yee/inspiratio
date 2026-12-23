// The glowing globe: what the renderer is given must be the released numbers, in the right places.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import zlib from 'node:zlib'
import { chunkOf, coarseLevels, decodeCells, lightOf, monthLevels, toLevel, toValue, COLS, FULL_FEW } from '../src/lib/glow/data.js'
import { project, viewMatrix } from '../src/lib/glow/view.js'

const root = new URL('../public/', import.meta.url)
const file = (p) => fs.readFileSync(new URL(p, root))
const json = (p) => JSON.parse(file(p))
const gz = (p) => zlib.gunzipSync(file(p))

const meta = json('glow/index.json')
const packed = gz('glow/cells.bin.gz')
const cells = decodeCells(packed, meta.n)
const chunks = new Map()
/** Exactly what setMonth() in the renderer receives. */
const given = (month) => {
  const { year, at } = chunkOf(meta.months, meta.months.indexOf(month))
  if (!chunks.has(year)) chunks.set(year, new Uint8Array(gz(`glow/${year}.bin.gz`)))
  return monthLevels(chunks.get(year), at, meta.n)
}
const total = (month, [w, s, e, n]) => {
  const q = given(month)
  let sum = 0
  for (let i = 0; i < meta.n; i++) {
    const lat = Math.floor(cells.key[i] / COLS) / 2 - 90, lon = (cells.key[i] % COLS) / 2 - 180
    if (lon >= w && lon < e && lat >= s && lat < n) sum += toValue(q[i], meta.vmax)
  }
  return sum
}
// The 1° data the big map draws.
const stage = json('stage/cells.json'), harm = file('stage/harm.bin'), T = stage.months.length
const map1 = (month, [w, s, e, n]) => {
  const m = stage.months.indexOf(month)
  let sum = 0
  for (let i = 0; i < stage.n; i++)
    if (stage.lon[i] > w && stage.lon[i] < e && stage.lat[i] > s && stage.lat[i] < n) {
      // 254 is the top of its scale: the true value may be higher, so such a cell cannot be compared.
      if (harm[i * T + m] === 254) return null
      sum += Math.expm1((harm[i * T + m] / 254) * Math.log1p(stage.vmax))
    }
  return sum
}
// The released totals of the demonstration boxes, at full precision.
const released = (name, month) => {
  const d = JSON.parse(gz(`data/global-v1/${name}.json.gz`))
  return { v: d.totals.est[d.months.indexOf(month)], box: units.find((u) => u.name === name).bbox }
}
const units = json('data/global-v1/index.json').units
const PLACES = [
  ['southern Africa', '2019-08', [12, -20, 36, -4]],
  ['southern Africa', '2005-08', [12, -20, 36, -4]],
  ['northern Australia', '2015-10', [122, -20, 146, -10]],
  ['northern Australia', '2001-09', [122, -20, 146, -10]],
  ['California', '2018-08', [-125, 32, -114, 42]],
  ['south-east Australia', '2019-12', [146, -38, 154, -28]],
  ['the Amazon', '2024-09', [-65, -14, -48, -3]],
  ['the Sahel', '2026-01', [-15, 5, 35, 13]],
]

test('the months of the globe are the months of the site, and every file is whole', () => {
  assert.deepEqual(meta.months, stage.months)
  assert.equal(meta.months.length, 312)
  for (const y of new Set(meta.months.map((m) => m.slice(0, 4)))) assert.equal(gz(`glow/${y}.bin.gz`).length, meta.n * meta.months.filter((m) => m.startsWith(y)).length, y)
})
test('places and months: the light given to the renderer is the data of the map', () => {
  let compared = 0
  for (const [name, month, box] of PLACES) {
    const a = total(month, box), b = map1(month, box)
    if (b === null) continue
    compared++
    assert.ok(b > 1000 && Math.abs(a / b - 1) < 0.03, `${name} ${month}: ${Math.round(a)} against ${Math.round(b)}`)
  }
  assert.ok(compared >= 6, `${compared} places compared`)
  for (const [name, month] of [['california', '2020-09'], ['california', '2003-10'], ['southern_africa', '2019-08'], ['north_australia', '2015-10'], ['cordoba', '2008-09'], ['central_siberia', '2003-07']]) {
    const { v, box } = released(name, month), a = total(month, box)
    assert.ok(v > 500 && Math.abs(a / v - 1) < 0.02, `${name} ${month}: ${Math.round(a)} against the released ${Math.round(v)}`)
  }
  // The seasons and the events are where they belong.
  assert.ok(total('2019-08', [12, -20, 36, -4]) > 20 * total('2019-01', [12, -20, 36, -4]))
  assert.ok(total('2020-09', [-125, 32, -114, 42]) > 10 * total('2019-09', [-125, 32, -114, 42]))
  assert.ok(total('2020-09', [114, 32, 125, 42]) < 0.2 * total('2020-09', [-125, 32, -114, 42]), 'a mirrored longitude would put California in China')
})
test('every cell matches the four 0.25° cells of the map tiles', () => {
  // A second route to the same numbers: the tiles behind the zoomed-in map. They stop at vmax, so brighter cells may only be higher.
  const idx = json('tiles/index.json'), months = ['2000-11', '2009-08', '2012-01', '2019-12', '2020-09', '2026-10'], at = months.map((m) => idx.months.indexOf(m))
  const sums = new Map()
  for (const { ty, tx } of idx.tiles) {
    const b = gz(`tiles/${ty}_${tx}.bin.gz`), n = b.readUInt32LE(4), rows = 12 + n * 2
    for (let i = 0; i < n; i++) {
      const k = b.readUInt16LE(12 + i * 2)
      const key = ((ty * 40 + Math.floor(k / 40)) >> 1) * COLS + ((tx * 40 + (k % 40)) >> 1)
      if (!sums.has(key)) sums.set(key, at.map(() => ({ v: 0, cut: false })))
      at.forEach((m, j) => {
        const q = b[rows + i * T + m], c = sums.get(key)[j]
        c.v += Math.expm1((q / 254) * Math.log1p(idx.vmax))
        c.cut ||= q === 254
      })
    }
  }
  const known = new Set(cells.key)
  for (const [key, v] of sums) if (!known.has(key)) assert.ok(v.every((c) => c.v === 0), 'a burning cell has no light')
  let lit = 0
  months.forEach((month, j) => {
    const q = given(month)
    for (let i = 0; i < meta.n; i++) {
      const c = sums.get(cells.key[i])[j], want = toLevel(c.v, meta.vmax)
      if (c.v > 1.5) lit++
      assert.ok(c.cut ? q[i] >= want - 1 : Math.abs(q[i] - want) <= 1, `${month}, cell ${cells.key[i]}: ${q[i]} against ${want}`)
    }
  })
  assert.ok(lit > 30000)
})
test('California, September 2020 matches the released file, cell by cell', () => {
  const d = JSON.parse(gz('data/global-v1/california.json.gz')), m = d.months.indexOf('2020-09'), q = given('2020-09')
  const sum = new Map(), parts = new Map()
  d.cells.lat_idx.forEach((la, i) => {
    const key = (la >> 1) * COLS + (d.cells.lon_idx[i] >> 1)
    sum.set(key, (sum.get(key) ?? 0) + (d.est[i][m] ?? 0))
    parts.set(key, (parts.get(key) ?? 0) + 1)
  })
  const row = new Map([...cells.key].map((k, i) => [k, i]))
  let checked = 0
  for (const [key, v] of sum) {
    // Whole cells inside the region with enough detections for a relative comparison.
    if (parts.get(key) < 4 || v < 100) continue
    const got = toValue(q[row.get(key)], meta.vmax)
    assert.ok(Math.abs(got / v - 1) < 0.06, `${key}: ${got} against ${v}`)
    checked++
  }
  assert.ok(checked >= 20, `${checked} cells`)
})
test('every light stands inside a quarter of its cell that has burned, and its cell is fully shared out', () => {
  for (const few of [false, true]) {
    const c = decodeCells(packed, meta.n, few), shares = new Float64Array(meta.n)
    for (let i = 0; i < c.count; i++) {
      const y = Math.floor((c.lat[i] + 90) * 4), x = Math.floor((c.lon[i] + 180) * 4)
      assert.equal((y >> 1) * COLS + (x >> 1), c.key[c.cell[i]])
      assert.ok(packed[meta.n * 2 + c.cell[i]] & (1 << ((y & 1) * 2 + (x & 1))))
      shares[c.cell[i]] += c.share[i]
    }
    assert.ok(shares.every((s) => Math.abs(s - 1) < 1e-6))
    if (few) assert.equal(c.count, meta.n)
  }
})
test('more detections are always more light', () => {
  let last = 0
  for (let q = 1; q <= 127; q++) {
    const l = lightOf(toValue(q, meta.vmax) / 4)
    assert.ok(l >= last && l > 0)
    last = l
  }
  // Only the very largest cells reach the ceiling.
  const q = given('2019-08')
  const full = q.filter((x) => lightOf(toValue(x, meta.vmax), FULL_FEW) >= 1.399).length
  assert.ok(full < q.filter((x) => x > 0).length * 0.005, `${full} at the ceiling`)
  const shader = fs.readFileSync(new URL('../src/lib/glow/renderer.ts', import.meta.url), 'utf8')
  assert.ok(shader.includes('sqrt(min(1.96, (exp(q * uVmax) - 1.) * seed.y / uFull))'), 'lightOf() and the shader must stay the same')
})
test('until a year arrives, the 1° stand-in carries the same detections', () => {
  const index = new Int32Array(180 * 360).fill(-1)
  stage.lat.forEach((la, i) => (index[Math.floor(la + 90) * 360 + Math.floor(stage.lon[i] + 180)] = i))
  const world = { T, harm, vmax: stage.vmax, index }
  const q = coarseLevels(cells, world, stage.months.indexOf('2019-08'), meta.vmax)
  const box = [12, -20, 36, -4]
  let sum = 0
  for (let i = 0; i < meta.n; i++) {
    const lat = Math.floor(cells.key[i] / COLS) / 2 - 90, lon = (cells.key[i] % COLS) / 2 - 180
    if (lon >= box[0] && lon < box[2] && lat >= box[1] && lat < box[3]) sum += toValue(q[i], meta.vmax)
  }
  assert.ok(Math.abs(sum / map1('2019-08', box) - 1) < 0.03)
})
test('the globe is not mirrored: east is right, north is up, the far side is hidden', () => {
  const disc = { cx: 500, cy: 400, r: 300 }
  for (const [lon, lat] of [[18, 4], [-120, 38], [134, -25], [179, 10]]) {
    const m = viewMatrix(lon, lat), mid = project(m, lon, lat, disc)
    assert.ok(Math.abs(mid.x - 500) < 1e-3 && Math.abs(mid.y - 400) < 1e-3)
    assert.ok(project(m, lon + 10, lat, disc).x > 510)
    assert.ok(project(m, lon, lat + 10, disc).y < 390)
    assert.equal(project(m, lon + 180, -lat, disc), null)
  }
  // Cape Town stands below and to the right of Dakar when Africa faces the viewer.
  const m = viewMatrix(18, 4), dakar = project(m, -17.4, 14.7, disc), cape = project(m, 18.4, -33.9, disc)
  assert.ok(cape.x > dakar.x && cape.y > dakar.y)
})
