// Frame times of the glowing globe. Usage: URL=... node tools/glowperf.mjs [<w>x<h>[@dpr][/cpuSlowdown][+free] ...]
// "+free" lifts the 60 Hz limit, which shows how much room there is. Prints the GPU that did the work.
import { chromium } from 'playwright-core'

const runs = process.argv.slice(2)
for (const run of runs.length ? runs : ['1440x900', '1440x900+free', '1920x1080@2+free', '1440x900/4', '375x812@3/4']) {
  const [, w, h, dpr = 1, cpu = 1, free] = run.match(/^(\d+)x(\d+)(?:@([\d.]+))?(?:\/(\d+))?(\+free)?$/)
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', ...(free ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : []), ...(process.env.ARGS?.split(' ') ?? [])],
  })
  const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dpr })
  await page.goto(process.env.URL ?? 'http://127.0.0.1:5467/', { waitUntil: 'load' })
  await page.waitForSelector('.glow')
  await page.waitForTimeout(2500)
  if (+cpu > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: +cpu })
  await page.evaluate(() => window.scrollTo({ top: scrollY + document.querySelector('.glow').getBoundingClientRect().top, behavior: 'instant' }))
  await page.waitForFunction(() => document.querySelector('.glow .holder canvas')?.glow.state().exact, null, { timeout: 30000 })
  await page.waitForTimeout(5000)
  const measure = (ms) =>
    page.evaluate((ms) => new Promise((res) => {
      const t = []
      let last = performance.now(), t0 = last
      const f = (now) => (t.push(now - last), (last = now), now - t0 < ms ? requestAnimationFrame(f) : res(t.slice(2).sort((a, b) => a - b)))
      requestAnimationFrame(f)
    }), ms)
  const say = (name, t) => console.log(`${run.padEnd(20)} ${name.padEnd(8)} ${(1000 / (t.reduce((a, b) => a + b, 0) / t.length)).toFixed(0).padStart(4)} fps   p50 ${t[t.length >> 1].toFixed(1)}  p95 ${t[Math.floor(t.length * 0.95)].toFixed(1)}  max ${t.at(-1).toFixed(0)} ms`)
  say('turning', await measure(4000))
  await page.click('.glow .play').catch(() => console.log('no play button'))
  say('playing', await measure(5000))
  const s = await page.evaluate(() => document.querySelector('.glow .holder canvas').glow.state())
  console.log(`${''.padEnd(20)} ${s.px.join('x')} px, scale ${s.scale.toFixed(2)}${s.still ? ', gave up moving' : ''}, ${s.gpu}`)
  await browser.close()
}
