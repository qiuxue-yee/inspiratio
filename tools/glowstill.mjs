// Makes public/glow/still.webp, the picture shown when a browser cannot run the globe: August 2019, 1600 x 1600.
// Usage: URL=... node tools/glowstill.mjs   (needs a running site and a graphics card)
import { chromium } from 'playwright-core'
import fs from 'node:fs'

const browser = await chromium.launch({
  executablePath: process.env.BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: 'reduce' })
await page.goto(process.env.URL ?? 'http://127.0.0.1:5467/', { waitUntil: 'load' })
await page.waitForSelector('.glow')
await page.waitForTimeout(2000)
await page.evaluate(() => window.scrollTo({ top: scrollY + document.querySelector('.glow').getBoundingClientRect().top, behavior: 'instant' }))
await page.waitForFunction(() => document.querySelector('.glow .holder canvas')?.glow.state().exact, null, { timeout: 20000 })
await page.waitForTimeout(3000)
await page.addStyleTag({ content: 'header.top, .glow .words, .glow .controls { visibility: hidden !important }' })
const clip = await page.evaluate(() => {
  const g = document.querySelector('.glow .holder canvas').glow
  g.face(18, 4)
  // Moved to the middle of the screen, so that the picture has room on every side.
  const R = 350
  g.resize(g.box.w, g.box.h, { cx: g.box.w / 2, cy: g.box.h / 2, r: R })
  return { x: g.box.w / 2 - R * 1.25, y: g.box.h / 2 - R * 1.25, width: R * 2.5, height: R * 2.5 }
})
await page.waitForTimeout(800)
const png = await page.screenshot({ clip })
const webp = await page.evaluate(async (b64) => {
  const img = new Image()
  img.src = 'data:image/png;base64,' + b64
  await img.decode()
  const c = document.createElement('canvas')
  c.width = c.height = 1600
  const g = c.getContext('2d')
  g.imageSmoothingQuality = 'high'
  g.drawImage(img, 0, 0, 1600, 1600)
  return c.toDataURL('image/webp', 0.8).split(',')[1]
}, png.toString('base64'))
fs.writeFileSync(new URL('../public/glow/still.webp', import.meta.url), Buffer.from(webp, 'base64'))
console.log('still.webp', Math.round(Buffer.from(webp, 'base64').length / 1000), 'kB')
await browser.close()
