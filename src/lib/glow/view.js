// Where things stand on the globe. The renderer and the tests use the same functions.
const RAD = Math.PI / 180
/** Distance of the camera from the centre, in Earth radii. */
export const DIST = 4.6

/** Unit vector of a place: x to 0° E, y to 90° E, z to the north pole. @param {number} lon @param {number} lat @returns {[number, number, number]} */
export function geoVec(lon, lat) {
  const l = lon * RAD, p = lat * RAD
  return [Math.cos(p) * Math.cos(l), Math.cos(p) * Math.sin(l), Math.sin(p)]
}
/**
 * Turns those vectors so that (lon0, lat0) faces the viewer: x right, y up, z towards the viewer.
 * Column by column, as WebGL wants it.
 * @param {number} lon0 @param {number} lat0
 */
export function viewMatrix(lon0, lat0) {
  const l = lon0 * RAD, p = lat0 * RAD, sl = Math.sin(l), cl = Math.cos(l), sp = Math.sin(p), cp = Math.cos(p)
  return new Float32Array([-sl, -cl * sp, cl * cp, cl, -sl * sp, sl * cp, 0, cp, sp])
}
/**
 * Screen position of a place on a globe of radius r px (its visible edge) centred at (cx, cy); null on the far side.
 * @param {Float32Array} m @param {number} lon @param {number} lat @param {{ cx: number, cy: number, r: number }} disc
 */
export function project(m, lon, lat, { cx, cy, r }) {
  const g = geoVec(lon, lat)
  const x = m[0] * g[0] + m[3] * g[1] + m[6] * g[2], y = m[1] * g[0] + m[4] * g[1] + m[7] * g[2], z = m[2] * g[0] + m[5] * g[1] + m[8] * g[2]
  if (z < 1 / DIST) return null
  const f = r * Math.sqrt(DIST * DIST - 1) / (DIST - z)
  return { x: cx + x * f, y: cy - y * f }
}
