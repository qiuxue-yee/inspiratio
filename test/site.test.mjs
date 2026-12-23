import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describeBox, inBox, lonCentre, lonSpan, exampleFor } from '../src/lib/box.js'
import { introGlobe, gapTo } from '../src/lib/intro.js'
import { textMeasurer } from '../src/lib/textwidth.js'
import { gapBridges } from '../src/lib/bridge.js'
import { REPO, LINKS } from '../src/lib/links.js'
import { lastMonth, asOf } from '../src/lib/cutoff.js'

const root = new URL('../', import.meta.url)
const read = (p) => fs.readFileSync(new URL(p, root), 'utf8')
const admin1 = JSON.parse(read('public/geo/admin1.json')).filter((r) => r[0]).map((r) => ({ name: r[0], lon: r[1], lat: r[2], rank: r[3], country: r[4] }))

test('a box across 180° is described by its own side of the world', () => {
  const fiji = describeBox([176, -20, -178, -15], admin1)
  assert.match(fiji, /Fiji/)
  const open = describeBox([170, 50, -170, 60], admin1)
  assert.doesNotMatch(open, /Shetland|United Kingdom/)
  assert.match(describeBox([-124, 36, -118, 41], admin1), /California/)
})
test('box centre, span and membership work across 180°', () => {
  assert.equal(lonSpan([170, 0, -170, 1]), 20)
  assert.equal(lonSpan([-180, -90, 180, 90]), 360)
  assert.equal(lonCentre([170, 0, -160, 1]), -175)
  assert.equal(lonCentre([-124, 0, -114, 1]), -119)
  assert.equal(inBox([170, -1, -170, 1], 0, 179), true)
  assert.equal(inBox([170, -1, -170, 1], 0, -179), true)
  assert.equal(inBox([170, -1, -170, 1], 0, 0), false)
})
test('a shared example link gets its name back from its box', () => {
  const ex = [{ label: 'South-east Australia', bbox: [146, -38, 154, -28], name: 'South-east Australia' }, { label: 'California', region: 'california' }]
  assert.equal(exampleFor([146, -38, 154, -28], ex)?.name, 'South-east Australia')
  assert.equal(exampleFor([146, -38, 154, -27], ex), undefined)
})
test('a label is measured by its own text, not by its cache key', () => {
  const ctx = { font: '600 12px X', letterSpacing: '0px', measureText: (s) => ({ width: s.length * 10 }) }
  const w = textMeasurer()
  assert.equal(w('BRAZIL', ctx), 60)
  assert.equal(w('BRAZIL', ctx), 60)
  const wide = { ...ctx, letterSpacing: '0.12em', measureText: (s) => ({ width: s.length * 12 }) }
  assert.equal(w('BRAZIL', wide), 72)
})
test('the opening globe keeps clear of the title at every width', () => {
  // Title boxes as laid out by the page: 7vw type (56–108 px), 56 px from the left, above the lower edge.
  for (const [W, H] of [[375, 812], [768, 1024], [900, 800], [1024, 768], [1200, 800], [1300, 760], [1440, 900], [1920, 1080]]) {
    const fs = Math.max(56, Math.min(108, W * 0.07))
    const boxes = W < 900 ? [{ x0: 20, y0: H * 0.52, x1: 350, y1: H * 0.9 }] : [{ x0: 56, y0: H * 0.86 - 180 - fs * 4, x1: 56 + fs * 5.1, y1: H * 0.86 }]
    const g = introGlobe(W, H, boxes)
    assert.ok(gapTo(g, boxes) >= 15.5, `${W}: ${gapTo(g, boxes)}`)
    assert.ok(g.r > Math.min(W, H) * 0.15 && g.cx + g.r <= W, `${W}: r ${g.r}`)
  }
  assert.ok(introGlobe(1024, 0, []).r > 0)
})
test('the direct splice is joined across the sealed years, and only there', () => {
  const v = [1, 2, null, null, 5, 6, null, 8]
  assert.deepEqual(gapBridges(v, 2, 3), [[1, 4]])
  assert.deepEqual(gapBridges([null, null, null, null, 5], 2, 3), [])
})
test('every evidence link goes to the public repository', () => {
  assert.equal(REPO, 'https://github.com/qiuxue-yee/inspiratio')
  for (const url of Object.values(LINKS)) assert.ok(url.startsWith(REPO), url)
  const files = fs.readdirSync(new URL('src', root), { recursive: true }).filter((f) => /\.(svelte|ts|js)$/.test(f))
  for (const f of files) {
    const s = fs.readFileSync(path.join(new URL('src', root).pathname.replace(/^\/([A-Z]:)/i, '$1'), f), 'utf8')
    assert.ok(!s.includes('team-inspiratio/'), `${f} links to the private repository`)
    if (!f.endsWith('links.js')) assert.ok(!s.includes('github.com/'), `${f} has its own GitHub address`)
  }
})
test('the data cutoff comes from the data, not from the clock', () => {
  const months = JSON.parse(read('src/data/world.json')).months
  assert.equal(lastMonth(months), '2026-10')
  assert.equal(asOf(months), '2026-11-01')
  assert.equal(asOf(['2025-12']), '2026-01-01')
})
test('the tile index lists exactly the tiles that exist', () => {
  const idx = JSON.parse(read('public/tiles/index.json')).tiles.map((t) => `${t.ty}_${t.tx}.bin.gz`).sort()
  const files = fs.readdirSync(new URL('public/tiles', root)).filter((f) => f.endsWith('.bin.gz')).sort()
  assert.deepEqual(idx, files)
})
test('no path from the build machine is published', () => {
  assert.doesNotMatch(read('public/data/global-v1/ready.json'), /[A-Z]:[\\/]/)
})
test('the social preview image exists at the size the page promises', () => {
  const html = read('index.html')
  const img = html.match(/og:image" content="https:\/\/qiuxue-yee\.github\.io\/inspiratio\/([^"]+)"/)[1]
  const png = fs.readFileSync(new URL('public/' + img, root))
  assert.equal(png.readUInt32BE(16), +html.match(/og:image:width" content="(\d+)"/)[1])
  assert.equal(png.readUInt32BE(20), +html.match(/og:image:height" content="(\d+)"/)[1])
})
