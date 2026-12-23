// Layout check of a running preview at six widths, with a screenshot of every screen.
// Usage: URL=http://localhost:4173/ node tools/layout.mjs <outDir> [width ...]
// Fails when texts, map and floating cards overlap, when controls leave the screen, or on any console error.
import { chromium } from 'playwright-core'
import fs from 'node:fs'

const URL = process.env.URL ?? 'http://localhost:4173/'
const [outDir = 'out/layout', ...only] = process.argv.slice(2)
const SIZES = [[375, 812], [768, 1024], [900, 800], [1024, 768], [1200, 800], [1440, 900]].filter(([w]) => !only.length || only.includes(String(w)))
fs.mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
})
let failed = 0
const lines = []

/** Runs in the page: the visible box of each thing the checks compare. */
const measure = () => {
  const box = (r) => ({ x0: r.left, y0: r.top, x1: r.right, y1: r.bottom, w: r.width, h: r.height })
  const seen = (el) => {
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e)
      if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05) return false
    }
    return el.getClientRects().length > 0
  }
  const get = (sel) => {
    const el = document.querySelector(sel)
    return el && seen(el) ? box(el.getBoundingClientRect()) : null
  }
  const text = (sel) =>
    [...document.querySelectorAll(sel)].filter(seen).flatMap((el) => {
      const r = document.createRange()
      r.selectNodeContents(el)
      return [...r.getClientRects()].map(box)
    })
  return {
    W: innerWidth,
    H: innerHeight,
    overflow: document.documentElement.scrollWidth - innerWidth,
    title: text('.intro h1 span, .intro p, .intro .go'),
    step: text('.step.on > *'),
    cards: get('aside.cards'),
    timeline: get('.timeline'),
    track: get('.timeline .track'),
    legend: get('.maplegend'),
    search: get('.search'),
    header: get('header.top'),
    headerBg: getComputedStyle(document.querySelector('header.top')).backgroundColor,
    headerFill: +getComputedStyle(document.querySelector('header.top'), '::before').opacity || 0,
    switchText: text('.top [role=radio] span:not(:has(svg))').filter((t) => t.w > 24),
    thumbs: [...document.querySelectorAll('.switch')].filter(seen).every((s) => s.querySelector('.thumb').getBoundingClientRect().width > 20),
    zoom: get('.zoom'),
    harm: [...document.querySelectorAll('[role=radio]')].some((b) => b.textContent.includes('Direct splice') && seen(b)),
    method: get('.method'),
    glow: get('.glow'),
    glowText: text('.glow h2, .glow .words p, .glow .month'),
    glowPlay: get('.glow .play'),
    glowTrack: get('.glow .track'),
    glowTicks: text('.glow .ticks span'),
    glowDisc: document.querySelector('.glow .holder canvas')?.glow?.box.disc ?? null,
    brand: getComputedStyle(document.querySelector('.brand')).color,
  }
}
const hit = (a, b, m = 0) => a && b && a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.y0 < b.y1 + m && a.y1 > b.y0 - m

/** Radius and centre of the globe on the opening screen, from a screenshot without the text (map tiles make the canvas itself unreadable). */
const reader = await browser.newPage()
async function globe(page) {
  const style = await page.addStyleTag({ content: 'main, .top, .veil, .veil-b { visibility: hidden !important }' })
  const png = (await page.screenshot()).toString('base64')
  await style.evaluate((el) => el.remove())
  return reader.evaluate(disc, png)
}
const disc = async (png) => {
  const img = new Image()
  img.src = 'data:image/png;base64,' + png
  await img.decode()
  const cv = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height })
  const k = 1
  const g = cv.getContext('2d', { willReadFrequently: true })
  g.drawImage(img, 0, 0)
  const d = g.getImageData(0, 0, cv.width, cv.height).data
  // Columns and rows with plenty of ink, so stray labels outside the disc do not count.
  const ink = (i) => d[i + 3] > 200 && !(d[i] === 246 && d[i + 1] === 245 && d[i + 2] === 241)
  const cols = new Uint32Array(cv.width), rows = new Uint32Array(cv.height)
  for (let y = 0; y < cv.height; y++)
    for (let x = 0; x < cv.width; x++) if (ink((y * cv.width + x) * 4)) (cols[x]++, rows[y]++)
  const x0 = cols.findIndex((n) => n > 40), x1 = cols.findLastIndex((n) => n > 40)
  const y0 = rows.findIndex((n) => n > 40), y1 = rows.findLastIndex((n) => n > 40)
  return { cx: (x0 + x1) / 2 / k, cy: (y0 + y1) / 2 / k, r: Math.max(x1 - x0, y1 - y0) / 2 / k }
}

async function run([w, h]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } })
  const errors = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`))
  const ok = (name, cond, info = '') => {
    if (!cond) failed++
    lines.push(`${cond ? 'PASS' : 'FAIL'}  ${w}  ${name}${info !== '' ? '  — ' + info : ''}`)
  }
  const shot = (name) => page.screenshot({ path: `${outDir}/${w}-${name}.png` })
  try {
    await page.goto(URL, { waitUntil: 'networkidle' })
    await page.waitForTimeout(7000)
    let m = await page.evaluate(measure)
    const g = await globe(page)
    const gap = Math.min(...m.title.map((t) => Math.hypot(Math.max(t.x0 - g.cx, 0, g.cx - t.x1), Math.max(t.y0 - g.cy, 0, g.cy - t.y1)) - g.r))
    ok('opening title clear of the globe', gap >= 8, `${gap.toFixed(0)} px, globe r ${g.r.toFixed(0)}`)
    ok('no sideways scrolling', m.overflow <= 0, `${m.overflow} px`)
    await shot('0-hero')

    const n = await page.locator('.story .step').count()
    for (let i = 0; i < n; i++) {
      await page.evaluate(([i, narrow]) => {
        const r = document.querySelectorAll('.story .step')[i].getBoundingClientRect()
        const last = i === document.querySelectorAll('.story .step').length - 1
        window.scrollTo({ top: scrollY + (narrow && !last ? r.bottom - innerHeight : r.top + r.height / 2 - innerHeight / 2), behavior: 'instant' })
      }, [i, w < 900])
      await page.waitForTimeout(i === 1 ? 7500 : 4500)
      m = await page.evaluate(measure)
      const last = i === n - 1
      const name = last ? 'map' : `step ${i + 1}`
      await shot(last ? '8-map' : `${i + 1}-step`)
      const kids = [m.cards, m.timeline, m.legend].filter(Boolean)
      if (!last) ok(`${name}: text clear of cards and timeline`, !m.step.some((t) => kids.some((k) => hit(t, k))))
      ok(`${name}: cards clear of the timeline`, !hit(m.cards, m.timeline))
      if (w >= 900 || last) ok(`${name}: years readable on the timeline`, (m.track?.w ?? 0) >= 170, `${Math.round(m.track?.w ?? 0)} px`)
      ok(`${name}: timeline inside the screen`, !m.timeline || (m.timeline.x0 >= 0 && m.timeline.x1 <= w))
      ok(`${name}: search inside the screen`, !m.search || (m.search.x0 >= 8 && m.search.x1 <= w - 8), m.search ? `${m.search.x0.toFixed(0)}–${m.search.x1.toFixed(0)}` : '')
      ok(`${name}: series switch on one line`, m.switchText.every((t) => t.h < 24) && new Set(m.switchText.map((t) => Math.round(t.y0))).size <= 1)
      ok(`${name}: chosen option marked on every switch`, m.thumbs)
      if (last) ok('map: zoom buttons clear of the cards', !hit(m.zoom, m.cards))
      if (last) ok('map: Harmonized / Direct splice within reach', m.harm)
      // From the first step, a flat map and the explorer: back at the top, the globe is where it was at first.
      if (i === 0 || i === 3 || last) {
        const here = await page.evaluate(() => scrollY)
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
        await page.waitForTimeout(3000)
        const b = await globe(page)
        await shot(`${i + 1}-back-to-top`)
        ok(`${name}: opening globe back in place`, Math.hypot(b.cx - g.cx, b.cy - g.cy) < 4 && Math.abs(b.r - g.r) < 4, `r ${b.r.toFixed(0)} was ${g.r.toFixed(0)}, centre ${b.cx.toFixed(0)},${b.cy.toFixed(0)} was ${g.cx.toFixed(0)},${g.cy.toFixed(0)}`)
        await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), here)
        await page.waitForTimeout(3000)
      }
    }
    // The download menu must be whole and on screen.
    await page.click('button[aria-label="Download or share"]')
    await page.waitForTimeout(500)
    const menu = await page.evaluate(() => {
      const el = document.querySelector('.dl .menu')
      const r = el.getBoundingClientRect()
      const items = [...el.querySelectorAll('button, a')]
      const reach = items.filter((b) => {
        const q = b.getBoundingClientRect()
        const at = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2)
        return at && b.contains(at)
      })
      return { x0: r.left, x1: r.right, y0: r.top, y1: r.bottom, n: items.length, reach: reach.length }
    })
    await shot('9-menu')
    ok('download menu whole', menu.reach === menu.n && menu.x0 >= 0 && menu.x1 <= w && menu.y0 >= 0 && menu.y1 <= h, `${menu.reach}/${menu.n} items reachable`)
    await page.mouse.click(5, h / 2)

    // The dark globe: half way in, in place, and half way out.
    for (const [name, at] of [['globe arriving', 0.5], ['globe', 0], ['globe leaving', -0.6]]) {
      await page.evaluate((at) => window.scrollTo({ top: scrollY + document.querySelector('.glow').getBoundingClientRect().top - at * innerHeight, behavior: 'instant' }), at)
      await page.waitForTimeout(at === 0 ? 4000 : 1500)
      m = await page.evaluate(measure)
      await shot(`9-${name.replace(' ', '-')}`)
      ok(`${name}: floating cards out of the way`, !m.cards && !m.timeline && !m.legend)
      ok(`${name}: header readable`, at > 0 ? m.headerFill > 0.9 && m.brand === 'rgb(22, 25, 29)' : m.headerFill < 0.1 && m.brand === 'rgb(243, 240, 234)', `${m.brand}, bar ${m.headerFill}`)
      ok(`${name}: no sideways scrolling`, m.overflow <= 0, `${m.overflow} px`)
      if (at !== 0) continue
      const d = m.glowDisc, far = (t) => Math.hypot(Math.max(t.x0 - d.cx, 0, d.cx - t.x1), Math.max(t.y0 - d.cy, 0, d.cy - t.y1)) - d.r
      ok('globe: fills the screen', Math.abs(m.glow.y0) < 2 && m.glow.h >= h - 1)
      ok('globe: text and controls clear of the globe', !!d && [...m.glowText, m.glowPlay, m.glowTrack].every((t) => far(t) >= 4), d ? `r ${d.r.toFixed(0)}, ${Math.min(...m.glowText.map(far)).toFixed(0)} px` : 'no globe')
      ok('globe: text and controls inside the screen', [...m.glowText, m.glowPlay, m.glowTrack, ...m.glowTicks].every((t) => t.x0 >= 0 && t.x1 <= w && t.y0 >= 0 && t.y1 <= h))
      ok('globe: text clear of the header and of each other', !m.glowText.some((t) => t.y0 < m.header.y1) && !m.glowText.some((t) => hit(t, m.glowTrack) || hit(t, m.glowPlay)))
      ok('globe: years readable', m.glowTicks.every((t, i, a) => !i || t.x0 >= a[i - 1].x1 + 4))
    }

    for (const [name, sel, at] of [['method', '.method', 0], ['method-lower', '.method', 0.5], ['footer', 'footer.foot', 0]]) {
      await page.evaluate(([sel, at]) => {
        const r = document.querySelector(sel).getBoundingClientRect()
        window.scrollTo({ top: scrollY + r.top + r.height * at, behavior: 'instant' })
      }, [sel, at])
      await page.waitForTimeout(1800)
      m = await page.evaluate(measure)
      await shot('A-' + name)
      ok(`${name}: floating cards out of the way`, !m.cards && !m.timeline && !m.legend)
    }
    // Half way into Method & evidence, as a reader scrolling down meets it.
    await page.evaluate(() => window.scrollTo({ top: scrollY + document.querySelector('.method').getBoundingClientRect().top - innerHeight * 0.6, behavior: 'instant' }))
    await page.waitForTimeout(1200)
    m = await page.evaluate(measure)
    await shot('A-method-enter')
    ok('method arriving: cards out of the way', !hit(m.cards, m.method) && !hit(m.timeline, m.method) && !hit(m.legend, m.method))
  } catch (e) {
    ok('ran to the end', false, String(e).split('\n')[0])
  }
  ok('no console errors', !errors.length, [...new Set(errors)].slice(0, 6).join(' | ') + (errors.length ? ` (${errors.length})` : ''))
  await page.close()
}
// Two pages at a time.
const queue = [...SIZES]
await Promise.all([0, 1].map(async () => { while (queue.length) await run(queue.shift()) }))
await browser.close()
const show = process.env.ALL ? lines : lines.filter((l) => l.startsWith('FAIL'))
console.log(show.sort((a, b) => a.slice(6).localeCompare(b.slice(6), 'en', { numeric: true })).join('\n'))
console.log(`${lines.length - failed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
