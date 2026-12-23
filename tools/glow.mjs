// Check of the glowing globe in a running site, with real mouse, touch and keyboard input.
// Usage: URL=http://localhost:4173/ node tools/glow.mjs [outDir]     (with outDir: also screenshots at five sizes)
import { chromium } from 'playwright-core'
import fs from 'node:fs'

const URL = process.env.URL ?? 'http://localhost:4173/'
const outDir = process.argv[2]
const exe = { executablePath: process.env.BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }
let failed = 0
const ok = (name, cond, info = '') => {
  if (!cond) failed++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info !== '' ? '  — ' + info : ''}`)
}
const browser = await chromium.launch(exe)

async function open(size, opts = {}, init) {
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, ...opts })
  const page = await ctx.newPage()
  const errors = [], asked = []
  // (The story's GSAP notes about empty targets are older than the globe.)
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !m.text().startsWith('GSAP target') && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('request', (r) => r.url().includes('/glow/') && asked.push(r.url()))
  page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`))
  if (init) await page.addInitScript(init)
  await page.goto(URL, { waitUntil: 'load' })
  await page.waitForSelector('.glow', { state: 'attached' })
  await page.waitForTimeout(3000)
  return { page, errors, asked }
}
const goTo = (page) => page.evaluate(() => window.scrollTo({ top: scrollY + document.querySelector('.glow').getBoundingClientRect().top, behavior: 'instant' }))
const ready = (page) => page.waitForFunction(() => document.querySelector('.glow .holder canvas')?.glow?.state().exact, null, { timeout: 30000 })
const state = (page) => page.evaluate(() => document.querySelector('.glow .holder canvas').glow.state())
const label = (page) => page.locator('.glow .month').innerText()
const months = JSON.parse(fs.readFileSync(new globalThis.URL('../public/stage/cells.json', import.meta.url), 'utf8')).months
/** Choose a month by clicking on the timeline, then turn the globe to a place. */
async function show(page, month, lon, lat) {
  const b = await page.locator('.glow .track').boundingBox()
  await page.mouse.click(b.x + (months.indexOf(month) / (months.length - 1)) * b.width, b.y + 20)
  if (lon !== undefined) await page.evaluate(([lon, lat]) => document.querySelector('.glow .holder canvas').glow.face(lon, lat), [lon, lat])
  await ready(page)
  await page.waitForTimeout(700)
}

// ---- 1. Desktop: loading, places, dragging, playing, keys
{
  const { page, errors, asked } = await open([1440, 900])
  ok('nothing of the globe is loaded with the page', asked.length === 0, asked.length)
  await page.click('button:has-text("Go straight to the explorer")')
  await page.waitForTimeout(3000)
  await page.focus('.timeline .track')
  await page.keyboard.press('PageDown')
  const before = await page.evaluate(() => [document.querySelector('.bar .label').textContent, location.hash, !!document.querySelector('aside.cards').inert])
  await goTo(page)
  await ready(page)
  await page.waitForTimeout(2500)
  ok('floating cards out of the way', await page.evaluate(() => document.querySelector('aside.cards').inert && getComputedStyle(document.querySelector('aside.cards')).opacity < 0.05))

  // The picture against the 1° data of the big map, read here without any code of the globe.
  const cells = JSON.parse(fs.readFileSync(new globalThis.URL('../public/stage/cells.json', import.meta.url), 'utf8'))
  const harm = fs.readFileSync(new globalThis.URL('../public/stage/harm.bin', import.meta.url))
  const RAD = Math.PI / 180, D = 4.6
  const place = (lon, lat, lon0, lat0, disc) => {
    const a = lat * RAD, b = lat0 * RAD, d = (lon - lon0) * RAD
    const x = Math.cos(a) * Math.sin(d), y = Math.cos(b) * Math.sin(a) - Math.sin(b) * Math.cos(a) * Math.cos(d), z = Math.sin(b) * Math.sin(a) + Math.cos(b) * Math.cos(a) * Math.cos(d)
    const f = (disc.r * Math.sqrt(D * D - 1)) / (D - z)
    return { x: disc.cx + x * f, y: disc.cy - y * f, z }
  }
  const rank = (v) => {
    const o = v.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]), r = []
    for (let i = 0; i < o.length; ) {
      let j = i
      while (j < o.length && o[j][0] === o[i][0]) j++
      for (let k = i; k < j; k++) r[o[k][1]] = (i + j) / 2
      i = j
    }
    return r
  }
  const corr = (a, b) => {
    const p = rank(a), q = rank(b), m = (p.length - 1) / 2
    let s = 0, t = 0, u = 0
    p.forEach((x, i) => ((s += (x - m) * (q[i] - m)), (t += (x - m) ** 2), (u += (q[i] - m) ** 2)))
    return s / Math.sqrt(t * u)
  }
  for (const [name, month, lon0, lat0, spot, dark] of [
    ['southern Africa, August 2019', '2019-08', 20, 0, [24.6, -11.9], [15, 23]],
    ['northern Australia, October 2015', '2015-10', 134, -18, [134, -14.5], [134, -29]],
    ['California, September 2020', '2020-09', -112, 34, [-122.9, 39.8], [-101, 39.8]],
  ]) {
    await show(page, month, lon0, lat0)
    const disc = await page.evaluate(() => document.querySelector('.glow .holder canvas').glow.box.disc)
    const png = (await page.screenshot()).toString('base64')
    if (outDir) (fs.mkdirSync(outDir, { recursive: true }), fs.writeFileSync(`${outDir}/place-${month}.png`, Buffer.from(png, 'base64')))
    const img = await page.evaluate(async (b64) => {
      const im = new Image()
      im.src = 'data:image/png;base64,' + b64
      await im.decode()
      const c = new OffscreenCanvas(im.width, im.height), g = c.getContext('2d')
      g.drawImage(im, 0, 0)
      const d = g.getImageData(0, 0, im.width, im.height).data, out = []
      for (let i = 0; i < d.length; i += 4) out.push(d[i]) // red: fire, not the blue of the air
      return { w: im.width, d: out }
    }, png)
    const light = (x, y, k) => {
      let s = 0, n = 0
      for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) ((s += img.d[(Math.round(y) + j) * img.w + Math.round(x) + i]), n++)
      return s / n
    }
    const p = place(...spot, lon0, lat0, disc), q = place(...dark, lon0, lat0, disc)
    ok(`${name}: bright where it burned`, light(p.x, p.y, 5) > 2 * light(q.x, q.y, 5), `${light(p.x, p.y, 5).toFixed(0)} against ${light(q.x, q.y, 5).toFixed(0)}`)
    const m = months.indexOf(month), v = [], right = [], mirrored = [], flipped = []
    for (let i = 0; i < cells.n; i++) {
      const c = place(cells.lon[i], cells.lat[i], lon0, lat0, disc)
      if (c.z < 0.6) continue
      v.push(harm[i * months.length + m])
      right.push(light(c.x, c.y, 2))
      mirrored.push(light(2 * disc.cx - c.x, c.y, 2))
      flipped.push(light(c.x, 2 * disc.cy - c.y, 2))
    }
    const [a, b, c] = [right, mirrored, flipped].map((r) => corr(v, r))
    ok(`${name}: picture follows the data, and only the right way round`, a > 0.65 && a > b + 0.3 && a > c + 0.3, `rank correlation ${a.toFixed(2)} over ${v.length} cells; mirrored ${b.toFixed(2)}, upside down ${c.toFixed(2)}`)
  }

  // Dragging to the right turns the globe to the west, and the ground stays under the pointer.
  await page.evaluate(() => document.querySelector('.glow .holder canvas').glow.face(0, 0))
  const { cx, cy, r } = await page.evaluate(() => document.querySelector('.glow .holder canvas').glow.box.disc)
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  for (let i = 1; i <= 20; i++) await page.mouse.move(cx + i * 5, cy + i * 2)
  await page.waitForTimeout(200)
  let s = await state(page)
  ok('mouse drag turns the globe', Math.abs(s.lon + (100 / r) * 57.3) < 2 && s.lat > 4, `100 px right, 40 down: now facing ${s.lon.toFixed(1)}, ${s.lat.toFixed(1)}`)
  await page.mouse.up()
  const y0 = await page.evaluate(() => scrollY)
  await page.mouse.wheel(0, 300)
  await page.waitForTimeout(1200)
  ok('the wheel over the globe scrolls the page', (await page.evaluate(() => scrollY)) > y0 + 150)
  await goTo(page)
  await page.waitForTimeout(600)

  await show(page, '2010-06')
  ok('clicking the timeline picks the month', (await label(page)) === 'June 2010', await label(page))
  await page.click('.glow .play')
  await page.waitForTimeout(3000)
  await page.click('.glow .play')
  const played = months.indexOf((await state(page)).month) - months.indexOf('2010-06')
  ok('play runs at about eight months a second', played >= 18 && played <= 27, `${played} months in 3 s`)
  const at = await label(page)
  await page.waitForTimeout(500)
  ok('pause holds the month', at === (await label(page)), at)

  await page.focus('.glow .track')
  const press = async (k) => (await page.keyboard.press(k), await label(page))
  ok('keys on the timeline', (await press('Home')) === 'November 2000' && (await press('ArrowRight')) === 'December 2000' && (await press('PageUp')) === 'December 2001' && (await press('End')) === 'October 2026' && (await press('ArrowLeft')) === 'September 2026')
  ok('screen readers hear the month', (await page.getAttribute('.glow .track', 'aria-valuetext')) === 'September 2026' && (await page.getAttribute('.glow .play', 'aria-label')).startsWith('Play'))
  await page.click('.glow .play')
  await page.waitForTimeout(1200)
  ok('play stops at the last month', (await label(page)) === 'October 2026' && (await page.getAttribute('.glow .play', 'aria-label')).startsWith('Play'))
  await page.focus('.glow .holder')
  const lon = (await state(page)).lon
  await page.keyboard.press('ArrowRight')
  ok('arrow keys turn the globe', (await state(page)).lon > lon + 3)

  // Back up: the explorer is as it was, and the globe's memory is given back.
  await page.evaluate(() => document.querySelector('.step.last').scrollIntoView({ block: 'center', behavior: 'instant' }))
  await page.waitForTimeout(1500)
  const after = await page.evaluate(() => [document.querySelector('.bar .label').textContent, location.hash, !!document.querySelector('aside.cards').inert])
  ok('the explorer keeps its own month', JSON.stringify(after) === JSON.stringify(before), after.join(' | '))
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  await page.waitForTimeout(800)
  ok('the globe is released when far away', await page.evaluate(() => !document.querySelector('.glow .holder canvas')))
  await goTo(page)
  await ready(page)
  ok('and comes back', (await label(page)) === 'October 2026')
  ok('desktop: no errors or warnings', !errors.length, errors.slice(0, 4).join(' | '))
  await page.context().close()
}

// ---- 2. Phone: a finger moving up scrolls, a finger moving sideways turns
{
  const { page, errors } = await open([375, 812], { hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
  await goTo(page)
  await ready(page)
  await page.waitForTimeout(1500)
  const cdp = await page.context().newCDPSession(page)
  const swipe = async (x, y, dx, dy) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let i = 1; i <= 12; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 12, y: y + (dy * i) / 12 }] })
      await page.waitForTimeout(16)
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForTimeout(900)
  }
  const y = () => page.evaluate(() => scrollY)
  const t = await page.locator('.glow .track').boundingBox()
  for (const [name, x0, yy] of [['globe', 187, 440], ['timeline', t.x + t.width / 2, t.y + 15]]) {
    await goTo(page)
    await page.waitForTimeout(400)
    const y0 = await y()
    await swipe(x0, yy, 4, -200)
    ok(`phone: swiping up on the ${name} scrolls the page`, (await y()) > y0 + 100, `${Math.round((await y()) - y0)} px`)
    await goTo(page)
    await page.waitForTimeout(400)
    await swipe(x0, Math.min(yy, 700), 4, 100)
    ok(`phone: swiping down on the ${name} scrolls back`, (await y()) < y0 - 50, `${Math.round((await y()) - y0)} px`)
  }
  await goTo(page)
  await page.waitForTimeout(400)
  await page.evaluate(() => document.querySelector('.glow .holder canvas').glow.face(20, 0))
  const y0 = await y()
  await swipe(250, 440, -120, 6)
  const s = await state(page)
  ok('phone: swiping sideways turns the globe and leaves the page', s.lon > 45 && Math.abs((await y()) - y0) < 3, `facing ${s.lon.toFixed(0)}°, page moved ${(await y()) - y0} px`)
  await swipe(t.x + 40, t.y + 15, 120, 3)
  ok('phone: dragging along the timeline changes the month', !(await label(page)).startsWith('August 2019'), await label(page))
  ok('phone: fewer lights', (await page.evaluate(() => document.querySelector('.glow .holder canvas').glow.cells.count)) < 60000)
  ok('phone: no errors or warnings', !errors.length, errors.slice(0, 4).join(' | '))
  await page.context().close()
}

// ---- 3. Reduced motion: a still globe, the month can be chosen
{
  const { page, errors } = await open([1440, 900], { reducedMotion: 'reduce' })
  await goTo(page)
  await ready(page)
  await page.waitForTimeout(1500)
  const a = await state(page)
  await page.waitForTimeout(700)
  const b = await state(page)
  ok('reduced motion: nothing moves', !b.running && a.lon === b.lon && !(await page.locator('.glow .play').count()))
  await show(page, '2003-07')
  ok('reduced motion: the month can be chosen', (await label(page)) === 'July 2003' && (await state(page)).month === '2003-07')
  if (outDir) await page.screenshot({ path: `${outDir}/reduced-motion.png` })
  ok('reduced motion: no errors or warnings', !errors.length, errors.slice(0, 4).join(' | '))
  await page.context().close()
}

// ---- 3b. A computer that is far too slow (every frame made to take 60 ms): still pictures, month selectable
{
  const { page, errors } = await open([1440, 900])
  await goTo(page)
  await ready(page)
  await page.evaluate(() => {
    const wait = () => {
      const t = performance.now()
      while (performance.now() - t < 60);
      requestAnimationFrame(wait)
    }
    wait()
  })
  await page.waitForFunction(() => document.querySelector('.glow .holder canvas').glow.state().still, null, { timeout: 40000 }).catch(() => {})
  const s = await state(page)
  ok('too slow: fewer pixels first, then it stops moving', s.still && s.scale <= 0.75 && !(await page.locator('.glow .play').count()), `scale ${s.scale}`)
  await page.focus('.glow .track')
  await page.keyboard.press('Home')
  await page.waitForTimeout(1500)
  ok('too slow: the month can be chosen', (await label(page)) === 'November 2000' && (await state(page)).month === '2000-11' && (await state(page)).exact)
  ok('too slow: no errors or warnings', !errors.length, errors.slice(0, 4).join(' | '))
  await page.context().close()
}

// ---- 4. No WebGL: a picture
for (const size of [[1440, 900], [375, 812]]) {
  const { page, errors } = await open(size, {}, () => {
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      return kind === 'webgl2' ? null : get.call(this, kind, ...rest)
    }
  })
  await goTo(page)
  await page.waitForFunction(() => document.querySelector('.glow img')?.naturalWidth > 0, null, { timeout: 15000 }).catch(() => {})
  await page.waitForTimeout(500)
  ok(`no WebGL, ${size[0]}: a picture with its month, no slider`, (await page.locator('.glow img').count()) === 1 && !(await page.locator('.glow .track').count()) && (await label(page)) === 'August 2019')
  if (outDir) await page.screenshot({ path: `${outDir}/no-webgl-${size[0]}.png` })
  ok(`no WebGL, ${size[0]}: no errors`, !errors.length, errors.slice(0, 4).join(' | '))
  await page.context().close()
}

// ---- 5. Pictures: five sizes, three months, and turned by hand
if (outDir)
  for (const [w, h, k] of [[375, 812, 2], [768, 1024, 1], [1024, 768, 1], [1440, 900, 1], [812, 375, 2]]) {
    const { page, errors } = await open([w, h], { deviceScaleFactor: k })
    await goTo(page)
    await ready(page)
    await page.waitForTimeout(2500)
    const disc = await page.evaluate(() => document.querySelector('.glow .holder canvas').glow.box.disc)
    for (const [month, lon, lat] of [['2019-08', 18, 4], ['2012-01', 5, 5], ['2020-09', -105, 22]]) {
      await show(page, month, lon, lat)
      await page.screenshot({ path: `${outDir}/${w}-${month}.png` })
    }
    await show(page, '2019-12')
    for (let n = 0; n < 2; n++) {
      await page.mouse.move(disc.cx + disc.r * 0.5, disc.cy)
      await page.mouse.down()
      for (let i = 1; i <= 15; i++) await page.mouse.move(disc.cx + disc.r * (0.5 - i / 15), disc.cy - i * 1.5)
      await page.waitForTimeout(150)
      await page.mouse.up()
    }
    await page.waitForTimeout(600)
    await page.screenshot({ path: `${outDir}/${w}-2019-12-turned.png` })
    const fit = await page.evaluate(() => {
      const box = (q) => document.querySelector(q).getBoundingClientRect()
      const g = document.querySelector('.glow .holder canvas').glow.box.disc, t = box('.glow .words'), c = box('.glow .controls'), s = box('.glow')
      const gap = (b) => Math.hypot(Math.max(b.left - g.cx, 0, g.cx - b.right), Math.max(b.top - s.top - g.cy, 0, g.cy - (b.bottom - s.top))) - g.r
      return { words: gap(t), controls: gap(c), side: document.documentElement.scrollWidth - innerWidth, inside: g.cx - g.r >= 0 && g.cx + g.r <= innerWidth }
    })
    ok(`${w}: the globe is clear of the text and inside the screen`, fit.words >= 8 && fit.controls >= 3 && fit.inside && fit.side <= 0, `text ${fit.words.toFixed(0)} px, controls ${fit.controls.toFixed(0)} px`)
    ok(`${w}: no errors or warnings`, !errors.length, errors.slice(0, 4).join(' | '))
    await page.context().close()
  }
await browser.close()
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)
