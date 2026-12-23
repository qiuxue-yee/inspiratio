// The numbers behind the glowing globe: where each light stands and how many detections it shows.
// Plain functions, no DOM: test/glow.test.mjs checks them against the released data.
// Files (made by prep/build_glow.mjs): cells.bin.gz holds the positions, <year>.bin.gz one byte per cell and month.

/** A stored byte is log1p(value) on 0..LEVELS; 0 means no detections. One level is a step of about 7.5%. */
export const LEVELS = 127
export const COLS = 720
/** @param {number} v @param {number} vmax */
export const toLevel = (v, vmax) => (v > 0 ? Math.max(1, Math.min(LEVELS, Math.round((Math.log1p(v) / Math.log1p(vmax)) * LEVELS))) : 0)
/** @param {number} q @param {number} vmax */
export const toValue = (q, vmax) => Math.expm1((q / LEVELS) * Math.log1p(vmax))

/** Detections per light that read as full brightness. Brightness grows with the square root, and only ever upwards. */
export const FULL = 420
/** The same for phones, where one light stands for a whole cell. */
export const FULL_FEW = 1500
/** Brightness of a light, 0..1.4: the same formula as the shader. @param {number} v @param {number} [full] */
export const lightOf = (v, full = FULL) => Math.sqrt(Math.min(1.96, v / full))

/**
 * @param {number[]} keys cells, sorted: row * COLS + column, from 90° S and 180° W
 * @param {number[]} quarters which 0.25° squares of the cell have ever burned: bits SW, SE, NW, NE
 */
export function encodeCells(keys, quarters) {
  const n = keys.length, b = new Uint8Array(n * 3), d = new DataView(b.buffer)
  let last = 0
  keys.forEach((k, i) => {
    d.setUint16(i * 2, k - last, true)
    last = k
    b[n * 2 + i] = quarters[i]
  })
  return b
}

/** A fixed pseudo-random number in [0, 1). @param {number} i */
const rnd = (i) => {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}
/** The same, kept off the edges, so that rounding never moves a light into the next cell. @param {number} i */
const inside = (i) => 0.02 + 0.96 * rnd(i)
/**
 * The lights. Every cell is shown by one light in each of its quarters that has ever burned, and its detections are
 * shared equally among them; with `few` it is one light per cell. Inside its quarter a light stands anywhere, so the
 * grid of the data does not show.
 * @param {Uint8Array} b @param {number} n number of cells @param {boolean} [few]
 */
export function decodeCells(b, n, few = false) {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const key = new Int32Array(n), parent = new Int32Array(n)
  const lon = [], lat = [], cell = [], share = []
  let k = 0
  for (let i = 0; i < n; i++) {
    k += d.getUint16(i * 2, true)
    const row = Math.floor(k / COLS), col = k % COLS
    key[i] = k
    parent[i] = (row >> 1) * 360 + (col >> 1)
    let qs = [0, 1, 2, 3].filter((q) => b[n * 2 + i] & (1 << q))
    if (few) qs = [qs[Math.floor(rnd(k + 0.13) * qs.length)]]
    for (const q of qs) {
      lon.push((col + ((q & 1) + inside(k * 4 + q + 0.37)) / 2) / 2 - 180)
      lat.push((row + ((q >> 1) + inside(k * 4 + q + 0.71)) / 2) / 2 - 90)
      cell.push(i)
      share.push(1 / qs.length)
    }
  }
  /** key and parent: one per cell. lon, lat, cell and share: one per light. */
  return { n, key, parent, count: lon.length, lon: Float32Array.from(lon), lat: Float32Array.from(lat), cell: Int32Array.from(cell), share: Float32Array.from(share) }
}

/** The file of a month and its place in it. @param {string[]} months @param {number} m */
export function chunkOf(months, m) {
  const year = months[m].slice(0, 4)
  return { year, at: m - months.findIndex((x) => x.startsWith(year)) }
}
/** What the renderer is given for one month: one byte per cell. @param {Uint8Array} chunk @param {number} at @param {number} n */
export const monthLevels = (chunk, at, n) => chunk.subarray(at * n, (at + 1) * n)

/**
 * Until a year has arrived: the 1° value of the month, shared equally by the cells of that degree.
 * @param {{ n: number, parent: Int32Array }} cells
 * @param {{ T: number, harm: Uint8Array, vmax: number, index: Int32Array }} world
 * @param {number} m @param {number} vmax
 */
export function coarseLevels(cells, world, m, vmax) {
  const share = new Uint8Array(180 * 360)
  for (const p of cells.parent) share[p]++
  const out = new Uint8Array(cells.n)
  for (let i = 0; i < cells.n; i++) {
    const p = cells.parent[i], c = world.index[p]
    if (c < 0) continue
    out[i] = toLevel(Math.expm1((world.harm[c * world.T + m] / 254) * Math.log1p(world.vmax)) / share[p], vmax)
  }
  return out
}
