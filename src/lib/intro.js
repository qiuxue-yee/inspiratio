// Where the globe sits on the opening screen: as large as the page allows without touching the title.
/** @typedef {{ x0: number; y0: number; x1: number; y1: number }} TextBox */
/** @typedef {{ r: number; cx: number; cy: number }} Disc */

/** Distance from the disc's edge to the nearest text box. @param {Disc} g @param {TextBox[]} boxes */
export const gapTo = (g, boxes) =>
  Math.min(Infinity, ...boxes.map((b) => Math.hypot(Math.max(b.x0 - g.cx, 0, g.cx - b.x1), Math.max(b.y0 - g.cy, 0, g.cy - b.y1)) - g.r))

const GAP = 16
/** @param {number} W @param {number} H @param {TextBox[]} text @returns {Disc} */
export function introGlobe(W, H, text) {
  const wide = W >= 900
  /** @param {number} r */
  const at = (r) => ({ r, cx: wide ? W - r - Math.max(40, W * 0.06) : W * 0.5, cy: H * (wide ? 0.53 : 0.3) })
  let r = Math.max(60, wide ? Math.min(H * 0.43, W * 0.28) : Math.min(W * 0.4, H * 0.24))
  while (r > 60 && gapTo(at(r), text) < GAP) r -= 1
  return at(r)
}
