/** Cached text widths, per font and letter spacing. The context must already have both set. */
export function textMeasurer() {
  /** @type {Map<string, number>} */
  const seen = new Map()
  /** @param {string} text @param {CanvasRenderingContext2D} c */
  return (text, c) => {
    const key = `${c.font}|${c.letterSpacing}|${text}`
    let w = seen.get(key)
    if (w == null) seen.set(key, (w = c.measureText(text).width))
    return w
  }
}
