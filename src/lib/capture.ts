// window.__capture: the hooks a frame-by-frame video capture drives (only with ?capture=1).
import { gsap } from 'gsap'
import { clock } from './clock'
import { app, MONTHS, frame, selectRegion, selectWorld } from './store.svelte'

type Story = { jump: (i: number) => void }

export function installCapture(story: () => Story | undefined) {
  ;(window as any).__capture = {
    app,
    MONTHS,
    clock,
    /** Data, units and the map canvas are in place. */
    ready: () => app.units.length > 0 && !!document.querySelector('.stage canvas') && clock.busy() === 0,
    /** Stop following real time. Call once the page has loaded. */
    manual: () => clock.manual(),
    restartCss: () => clock.restartCss(),
    /** Virtual time, in ms. */
    now: () => clock.now,
    advance: (ms: number) => clock.advance(ms),
    /** Wait (in real time) until data and tiles the page asked for have arrived, then redraw once. */
    async settle(timeout = 20000) {
      const deadline = clock.realNow() + timeout
      do {
        while (clock.busy() > 0 && clock.realNow() < deadline) await clock.realWait(15)
        await clock.realWait(0)
      } while (clock.busy() > 0 && clock.realNow() < deadline)
      gsap.ticker.tick()
      await clock.realWait(0)
      return clock.busy() === 0
    },
    /** Scroll position (px) that centres story step i. */
    stepY(i: number) {
      const el = document.querySelectorAll<HTMLElement>('.story .step')[i]
      if (!el) return 0
      const r = el.getBoundingClientRect()
      return Math.round(scrollY + r.top + r.height / 2 - innerHeight / 2)
    },
    scroll(y: number) {
      window.scrollTo({ top: y, behavior: 'instant' })
      dispatchEvent(new Event('scroll'))
    },
    /** Start story step i (its camera, mode and main move), without waiting for scrolling. */
    step: (i: number) => story()?.jump(i),
    month: (m: string) => (app.month = MONTHS.indexOf(m)),
    frame,
    selectRegion,
    selectWorld,
    /** Open the place card's download menu. */
    openMenu() {
      const b = document.querySelector<HTMLButtonElement>('button[aria-label="Download or share"]')
      if (b && b.getAttribute('aria-expanded') !== 'true') b.click()
    },
  }
}
