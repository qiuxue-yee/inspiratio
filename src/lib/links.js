// Every address that points into the project's public repository.
export const REPO = 'https://github.com/qiuxue-yee/inspiratio'
const file = (/** @type {string} */ path) => `${REPO}/blob/main/${path}`
export const LINKS = {
  repo: REPO,
  dataset: `${REPO}/releases/tag/global-v1`,
  finalTest: file('reports/final-test.md'),
  validation: file('reports/validation.md'),
  globalScores: file('reports/global-scores.md'),
  dataCard: file('docs/data-card.md'),
  aiUsage: file('docs/ai-usage.md'),
  preregistration: file('docs/preregistration.md'),
}
