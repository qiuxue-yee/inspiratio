// Capture mode (?capture=1 only): one virtual clock for everything that moves, so a video can be
// shot frame by frame. Imported first in main.ts, before GSAP or Svelte read the time.
// Without the parameter this module does nothing.

export const CAPTURE = new URLSearchParams(location.search).get('capture') === '1'

type Timer = { id: number; due: number; fn: () => void; every: number }

export const clock = {
  /** Virtual milliseconds (what performance.now() returns in capture mode). */
  now: 0,
  /** While true, the clock follows real time (page loading); the capture script switches it off. */
  auto: true,
  advance: async (_ms: number) => {},
  /** Pending network work and image decodes started by the page. */
  busy: () => 0,
  manual: async () => {},
  restartCss: () => {},
  /** Real time and a real-time wait, for waiting on data while the virtual clock stands still. */
  realNow: () => performance.now(),
  realWait: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
}

if (CAPTURE) {
  const real = {
    now: performance.now.bind(performance),
    raf: requestAnimationFrame.bind(window),
    setTimeout: setTimeout.bind(window),
  }
  const epoch = Date.now() - real.now()
  clock.now = real.now()
  clock.realNow = real.now
  clock.realWait = (ms) => new Promise<void>((r) => real.setTimeout(r, ms))

  let seq = 1
  let timers: Timer[] = []
  let frames = new Map<number, FrameRequestCallback>()

  performance.now = () => clock.now
  Date.now = () => Math.round(epoch + clock.now)
  window.requestAnimationFrame = (cb) => (frames.set(++seq, cb), seq)
  window.cancelAnimationFrame = (id) => void frames.delete(id)
  const add = (fn: any, ms: any, every: boolean, args: any[]) => {
    const id = ++seq
    const d = Math.max(0, +ms || 0)
    timers.push({ id, due: clock.now + d, fn: typeof fn === 'function' ? () => fn(...args) : () => {}, every: every ? Math.max(1, d) : 0 })
    return id
  }
  const clear = (id: any) => void (timers = timers.filter((t) => t.id !== id))
  ;(window as any).setTimeout = (fn: any, ms?: any, ...args: any[]) => add(fn, ms, false, args)
  ;(window as any).setInterval = (fn: any, ms?: any, ...args: any[]) => add(fn, ms, true, args)
  window.clearTimeout = clear
  window.clearInterval = clear

  // A real task boundary, so Svelte's microtask flushes and promise chains settle between steps.
  const yieldTask = () => new Promise<void>((r) => real.setTimeout(r, 0))

  // CSS animations and transitions: paused, and their time set from the virtual clock.
  const born = new WeakMap<Animation, number>()
  function syncCss() {
    if (clock.auto) return
    for (const a of document.getAnimations()) {
      if (!born.has(a)) born.set(a, clock.now - ((a.currentTime as number) ?? 0))
      if (a.playState !== 'paused') a.pause()
      a.currentTime = clock.now - born.get(a)!
    }
  }

  async function step(to: number) {
    // Timers due before `to`, in order (including ones scheduled while running).
    for (;;) {
      timers.sort((a, b) => a.due - b.due || a.id - b.id)
      const t = timers[0]
      if (!t || t.due > to) break
      clock.now = Math.max(clock.now, t.due)
      if (t.every) t.due += t.every
      else timers.shift()
      try {
        t.fn()
      } catch (e) {
        console.error(e)
      }
      await yieldTask()
    }
    clock.now = to
    const run = frames
    frames = new Map()
    for (const cb of run.values()) {
      try {
        cb(clock.now)
      } catch (e) {
        console.error(e)
      }
    }
    await yieldTask()
    syncCss()
  }

  /** Move the virtual clock forward by `ms`, in frames of at most 1000/60 ms. */
  clock.advance = async (ms: number) => {
    const end = clock.now + ms
    while (clock.now < end - 1e-6) await step(Math.min(end, clock.now + 1000 / 60))
    if (ms === 0) await step(clock.now)
  }

  // Track the page's own pending work, so the capture waits for data and map tiles before a frame.
  let pending = 0
  const f = window.fetch.bind(window)
  window.fetch = (...a: Parameters<typeof fetch>) => {
    pending++
    return f(...a).finally(() => pending--)
  }
  const decode = HTMLImageElement.prototype.decode
  HTMLImageElement.prototype.decode = function () {
    pending++
    return decode.call(this).finally(() => pending--)
  }
  const post = Worker.prototype.postMessage
  const inflight = new Set<number>()
  Worker.prototype.postMessage = function (this: Worker, msg: any, ...rest: any[]) {
    if (msg && typeof msg.id === 'number') {
      inflight.add(msg.id)
      if (!(this as any).__tracked) {
        ;(this as any).__tracked = true
        this.addEventListener('message', (ev) => inflight.delete(ev.data?.id))
      }
    }
    return (post as any).call(this, msg, ...rest)
  }
  clock.busy = () => pending + inflight.size

  // Until the capture script takes over, follow real time so the page loads normally.
  let last = real.now()
  let running = false
  const pump = () => {
    if (!clock.auto) return
    const t = real.now()
    if (!running) {
      running = true
      // Capped at one 60 Hz frame, so the map's slow-machine check never sees a long frame.
      void step(clock.now + Math.min(1000 / 60, t - last)).finally(() => (running = false))
      last = t
    }
    real.raf(pump)
  }
  real.raf(pump)
  /** Stop following real time; from now on only advance() moves the clock. Waits for a running step. */
  clock.manual = async () => {
    clock.auto = false
    while (running) await yieldTask()
  }
  /** Restart every CSS animation now on the page from its beginning (e.g. the opening title). */
  clock.restartCss = () => {
    for (const a of document.getAnimations()) born.set(a, clock.now)
    syncCss()
  }
  document.documentElement.classList.add('capture')
}
