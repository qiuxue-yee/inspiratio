// Longitude boxes [west, south, east, north]; west > east means the box crosses 180°.
/** @typedef {[number, number, number, number]} Box */

/** Longitude brought into −180…180. @param {number} lon */
export const wrapLon = (lon) => ((((lon + 180) % 360) + 360) % 360) - 180
/** Width in degrees of longitude. @param {Box} b */
export const lonSpan = (b) => (b[2] < b[0] ? b[2] + 360 : b[2]) - b[0]
/** Middle longitude. @param {Box} b */
export const lonCentre = (b) => wrapLon(b[0] + lonSpan(b) / 2)
/** @param {Box} b @param {number} lat @param {number} lon */
export const inBox = (b, lat, lon) => lat >= b[1] && lat <= b[3] && (b[0] <= b[2] ? lon >= b[0] && lon <= b[2] : lon >= b[0] || lon <= b[2])

/** The built-in example with exactly this box, so a shared link keeps its name.
 * @template {{ bbox?: Box }} E @param {Box} b @param {E[]} examples @returns {E | undefined} */
export const exampleFor = (b, examples) => examples.find((e) => e.bbox?.every((v, i) => Math.abs(v - b[i]) < 1e-6))

/** A short "where is this" for a box, e.g. "Georgia & South Carolina, United States".
 * @param {Box} b @param {{ name: string; lon: number; lat: number; rank: number; country?: string }[]} admin1 */
export function describeBox(b, admin1) {
  const cx = lonCentre(b), cy = (b[1] + b[3]) / 2
  /** @param {{ lon: number; lat: number }} p */
  const far = (p) => Math.hypot(wrapLon(p.lon - cx) * Math.cos((cy * Math.PI) / 180), p.lat - cy)
  const inside = admin1.filter((p) => inBox(b, p.lat, p.lon))
  const pick = inside.length
    ? inside.sort((p, q) => p.rank - q.rank || far(p) - far(q)).slice(0, 2)
    : [...admin1].sort((p, q) => far(p) - far(q)).slice(0, 1)
  if (!pick.length) return ''
  const countries = [...new Set(pick.map((p) => p.country).filter(Boolean))]
  const names = pick.length === 2 && pick[0].country === pick[1].country ? `${pick[0].name} & ${pick[1].name}` : pick[0].name
  return `${inside.length ? '' : 'near '}${names}${countries.length ? ', ' + countries.join(' / ') : ''}`
}
