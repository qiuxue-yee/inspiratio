// Runs the glowing globe: loads the months, turns it, plays it, and draws only while it is on screen.
// Loaded on demand by components/Glow.svelte.
import { GlowRenderer, type Disc } from './renderer'
import { FULL, FULL_FEW, chunkOf, coarseLevels, decodeCells, monthLevels } from './data.js'
import type { WorldGrid } from '../worlddata'

const BASE = import.meta.env.BASE_URL + 'glow/'
/** Months per second while playing: a year passes in a second and a half. */
const SPEED = 8
/** Years kept in memory (about 0.66 MB each). */
const KEEP = 10

type Meta = { n: number; vmax: number; months: string[] }
export type Options = {
  month: number
  /** Fewer lights and pixels, and a smaller map of the land. */
  phone: boolean
  /** No motion of its own: one picture per change. */
  still: boolean
  world: () => WorldGrid | null
  onmonth: (m: number) => void
  onend: () => void
  /** Too slow to move smoothly: it now draws one picture per change. */
  onslow: () => void
  onfail: (why: string) => void
}

async function bytes(name: string) {
  const r = await fetch(BASE + name)
  if (!r.ok) throw Error(`${name}: ${r.status}`)
  const b = new Uint8Array(await r.arrayBuffer())
  // Some hosts decompress .gz on the way: look at the bytes, not the name.
  if (b[0] !== 31 || b[1] !== 139) return b
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}

export class Globe {
  view!: GlowRenderer
  month: number
  playing = false
  still: boolean
  /** Whether the light on screen is the full 0.5° month (not the 1° stand-in while a year loads). */
  exact = false
  private meta!: Meta
  private cells!: ReturnType<typeof decodeCells>
  private years = new Map<string, Uint8Array>()
  private loading = new Map<string, Promise<void>>()
  private running = false
  private raf = 0
  private last = 0
  private born = 0
  private waited = 0
  private touched = false
  private spin = { x: 0, y: 0 }
  private box = { w: 0, h: 0, disc: { cx: 0, cy: 0, r: 1 } as Disc }
  private scale: number
  private frames: number[] = []
  private dead = false

  constructor(private canvas: HTMLCanvasElement, private o: Options) {
    this.month = o.month
    this.still = o.still
    this.scale = Math.min(devicePixelRatio || 1, 2)
  }

  async open() {
    const [meta, cells] = await Promise.all([fetch(BASE + 'index.json').then((r) => r.json()) as Promise<Meta>, bytes('cells.bin.gz')])
    if (this.dead) return
    this.meta = meta
    this.cells = decodeCells(cells, meta.n, this.o.phone)
    this.view = new GlowRenderer(this.canvas, this.cells, meta.vmax, this.o.phone ? FULL_FEW : FULL, this.o.phone ? 0.0135 : 0.0088)
    this.canvas.addEventListener('webglcontextlost', () => !this.dead && this.o.onfail('context lost'))
    if (this.still) this.view.twinkle = 0
    else this.view.rise = 0
    this.resize(this.box.w, this.box.h, this.box.disc)
    await this.load(this.month).catch(() => {})
    if (this.dead) return
    this.show(this.month)
    this.view.mix = 1
    const land = await fetch(BASE + (this.o.phone ? 'land-2k.webp' : 'land-4k.webp')).then((r) => r.blob()).then((b) => createImageBitmap(b, { colorSpaceConversion: 'none' }))
    if (this.dead) return
    this.view.setLand(land)
    land.close()
    this.kick()
  }

  // ---- months
  private ready = (m: number) => this.years.has(this.meta.months[m].slice(0, 4))
  private load(m: number): Promise<void> {
    const { year } = chunkOf(this.meta.months, m)
    const have = this.years.get(year)
    if (have) {
      this.years.delete(year)
      this.years.set(year, have)
      return Promise.resolve()
    }
    let p = this.loading.get(year)
    if (!p) {
      p = bytes(`${year}.bin.gz`).then((b) => {
        this.years.set(year, b)
        while (this.years.size > KEEP) this.years.delete(this.years.keys().next().value!)
      }).finally(() => this.loading.delete(year))
      this.loading.set(year, p)
    }
    return p
  }
  /** The bytes for a month: the real ones, or the 1° stand-in, or null when neither is here yet. */
  levels(m: number): Uint8Array | null {
    const { year, at } = chunkOf(this.meta.months, m), chunk = this.years.get(year)
    if (chunk) return monthLevels(chunk, at, this.meta.n)
    const w = this.o.world()
    return w && coarseLevels(this.cells, w, m, this.meta.vmax)
  }
  private show(m: number) {
    const q = this.levels(m)
    if (!q) return
    this.exact = this.ready(m)
    this.view.setMonth(q)
    if (this.still) this.view.mix = 1
  }
  setMonth(m: number) {
    if (m === this.month && this.exact) return
    this.month = m
    if (!this.view) return
    this.show(m)
    this.kick()
    if (!this.ready(m))
      this.load(m)
        .then(() => {
          if (this.dead || this.month !== m || this.exact) return
          this.show(m)
          this.kick()
        })
        .catch(() => {})
  }
  play(on: boolean) {
    this.playing = on
    this.waited = 0
    this.kick()
  }

  // ---- turning
  turn(dx: number, dy: number) {
    if (!this.view) return
    this.touched = true
    const k = 57.3 / this.box.disc.r
    this.view.lon = ((this.view.lon - dx * k + 540) % 360) - 180
    this.view.lat = Math.max(-70, Math.min(70, this.view.lat + dy * k))
    this.kick()
  }
  /** Let go: it keeps turning for a moment. px per second. */
  fling(vx: number, vy: number) {
    if (!this.still) this.spin = { x: vx, y: vy }
  }
  hold() {
    this.touched = true
    this.spin = { x: 0, y: 0 }
  }

  // ---- frames
  resize(w: number, h: number, disc: Disc) {
    this.box = { w, h, disc }
    if (!this.view || !w) return
    // At most 3.2 million pixels (1.6 on phones), however sharp the screen is.
    const most = Math.sqrt((this.o.phone ? 1.6e6 : 3.2e6) / (w * h))
    this.view.resize(w, h, Math.min(this.scale, most), disc)
    this.kick()
  }
  start() {
    this.running = true
    this.last = 0
    this.kick()
  }
  stop() {
    this.running = false
    cancelAnimationFrame(this.raf)
    this.raf = 0
    this.frames = []
  }
  private kick() {
    if (this.running && !this.raf && this.view) this.raf = requestAnimationFrame(this.frame)
  }
  private frame = (now: number) => {
    this.raf = 0
    if (!this.running || this.dead) return
    const v = this.view, gap = this.last ? now - this.last : 16.7, dt = Math.min(0.05, gap / 1000)
    this.last = now
    this.born += dt
    v.rise = this.still ? 1 : 1 - Math.pow(1 - Math.min(1, this.born / 1.8), 3)
    v.mix = Math.min(1, v.mix + dt * (this.playing ? SPEED : 5))
    if (this.playing && v.mix >= 1) this.next(dt)
    if (!this.still) {
      if (!this.touched) v.lon = ((v.lon - 2.2 * dt + 540) % 360) - 180
      const s = this.spin
      if (Math.abs(s.x) + Math.abs(s.y) > 4) {
        this.turn(s.x * dt, s.y * dt)
        s.x *= Math.exp(-dt * 3.2)
        s.y *= Math.exp(-dt * 3.2)
      }
      this.pace(gap)
    }
    v.draw(now / 1000)
    if (!this.still || this.playing || v.mix < 1) this.raf ||= requestAnimationFrame(this.frame)
  }
  private next(dt: number) {
    const m = this.month + 1
    if (m >= this.meta.months.length) {
      this.playing = false
      return this.o.onend()
    }
    // Two years ahead, so playing does not outrun the download; a slow network gets the 1° months after a second.
    this.load(Math.min(this.meta.months.length - 1, m + 12)).catch(() => {})
    if (!this.ready(m)) {
      this.load(m).catch(() => {})
      this.waited += dt
      if (this.waited < 1) return
    } else this.waited = 0
    this.month = m
    this.show(m)
    this.o.onmonth(m)
  }
  /** Slow frames: draw fewer pixels; if that is not enough, stop moving. */
  private pace(gap: number) {
    if (this.born < 2.5 || gap > 250) return
    this.frames.push(gap)
    if (this.frames.length < 50) return
    const mid = this.frames.sort((a, b) => a - b)[30]
    this.frames = []
    if (mid < 21) return
    if (this.scale > 0.75) {
      this.scale = Math.max(0.75, this.scale * 0.75)
      this.resize(this.box.w, this.box.h, this.box.disc)
    } else if (mid > 45) {
      this.still = true
      this.playing = false
      this.view.twinkle = 0
      this.view.mix = 1
      this.o.onslow()
    }
  }
  /** For the checks in tools/: what is drawn and how fast. */
  state() {
    return { month: this.meta?.months[this.month], exact: this.exact, still: this.still, scale: this.scale, gpu: this.view?.gpu, lon: this.view?.lon, lat: this.view?.lat, px: [this.canvas.width, this.canvas.height], running: !!this.raf }
  }
  /** Put a place in the middle (checks and the baked picture). */
  face(lon: number, lat: number) {
    this.hold()
    this.view.lon = lon
    this.view.lat = lat
    this.kick()
  }
  close() {
    this.dead = true
    this.stop()
    this.view?.dispose()
    this.years.clear()
  }
}
