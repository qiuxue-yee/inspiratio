/** Pairs of indices to join with a dashed line: the values either side of a gap that covers from…to.
 * @param {(number | null)[]} v @param {number} from @param {number} to @returns {[number, number][]} */
export function gapBridges(v, from, to) {
  if (v.slice(from, to + 1).some((x) => x != null)) return []
  let a = from - 1, b = to + 1
  while (a >= 0 && v[a] == null) a--
  while (b < v.length && v[b] == null) b++
  return a >= 0 && b < v.length ? [[a, b]] : []
}
