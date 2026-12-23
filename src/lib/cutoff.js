// How far the data go: taken from the released months, never from today's date.
/** @param {string[]} months */
export const lastMonth = (months) => months[months.length - 1]
/** First day after the last released month, so that month counts as finished. @param {string[]} months */
export function asOf(months) {
  const [y, m] = lastMonth(months).split('-').map(Number)
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`
}
