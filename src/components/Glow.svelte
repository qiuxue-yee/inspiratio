<script lang="ts">
  import { onMount } from 'svelte'
  import { app, MONTHS, LAST, monthName, worldPlace } from '../lib/store.svelte'
  import type { WorldGrid } from '../lib/worlddata'
  import type { Globe } from '../lib/glow/globe'
  import Icon from './Icon.svelte'

  // The record once more, on a night globe. Own month: nothing here touches the explorer above.
  let { world, night = $bindable(false) }: { world: WorldGrid | null; night?: boolean } = $props()
  const START = MONTHS.indexOf('2019-08')
  let month = $state(START)
  let playing = $state(false)
  /** 'live' turns and plays; 'still' draws one picture per month; 'picture' is a saved image without a slider. */
  let mode = $state<'live' | 'still' | 'picture'>('live')
  let w = $state(700)
  let section: HTMLElement, holder: HTMLDivElement, words: HTMLDivElement, controls: HTMLDivElement, track = $state<HTMLDivElement>(), bars = $state<HTMLCanvasElement>()
  let globe: Globe | null = null
  let disc = $state({ cx: 0, cy: 0, r: 0 })
  const H = 30
  const x = (i: number) => (i / LAST) * w
  const ticks = [2001, 2006, 2011, 2016, 2021, 2026].map((y) => MONTHS.indexOf(`${y}-01`))

  function measure() {
    const W = section.clientWidth, h = section.clientHeight, t = words.offsetTop + words.offsetHeight, c = controls.offsetTop
    if (getComputedStyle(words).transform !== 'none') { // text beside the globe, not above it
      const left = words.offsetLeft + words.offsetWidth
      const r = Math.min((c - 60) / 2 - (h < 560 ? 4 : 14), (W - left) / 2 - 24)
      disc = { cx: left + (W - left) / 2, cy: (h < 560 ? 30 : 46) + (c - (h < 560 ? 30 : 46)) / 2, r }
    } else disc = { cx: W / 2, cy: (t + c) / 2, r: Math.min(W * 0.46, (c - t) / 2 - 18) }
    globe?.resize(W, h, disc)
  }

  let opening = false
  async function open() {
    if (globe || opening || mode === 'picture') return
    opening = true
    try {
      const { Globe } = await import('../lib/glow/globe')
      if (!near) return
      const canvas = document.createElement('canvas')
      const g = (globe = new Globe(canvas, {
        month,
        phone: Math.min(innerWidth, innerHeight) < 600,
        still: mode === 'still',
        world: () => world,
        onmonth: (m) => (month = m),
        onend: () => (playing = false),
        onslow: () => ((mode = 'still'), (playing = false)),
        onfail: fail,
      }))
      ;(canvas as any).glow = g
      holder.append(canvas)
      measure()
      await g.open()
      if (globe === g && visible) g.start()
    } catch (e) {
      fail(String(e))
    } finally {
      opening = false
      if (near && !globe) open() // scrolled away and back while it was loading
    }
  }
  function shut() {
    playing = false
    globe?.close()
    globe = null
    holder?.replaceChildren()
  }
  function fail(_why: string) {
    shut()
    mode = 'picture'
    month = START
  }

  let near = false, visible = false
  onMount(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)')
    if (calm.matches) mode = 'still'
    measure()
    const ro = new ResizeObserver(measure)
    for (const el of [section, words, controls]) ro.observe(el)
    // Made shortly before it scrolls in, given back once it is far away, drawn only while any of it shows.
    const far = new IntersectionObserver(([e]) => ((near = e.isIntersecting) ? open() : shut()), { rootMargin: '90% 0px' })
    const on = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      if (visible) globe?.start()
      else (pause(), globe?.stop())
    })
    far.observe(section)
    on.observe(section)
    // The night rises over the map like the edge of the Earth, and is a full straight page once it is in place.
    const rise = () => {
      const top = section.getBoundingClientRect().top, vh = innerHeight, vw = innerWidth
      night = top < 1 && top + section.offsetHeight > (vw < 900 ? 60 : 72) // the height of the header bar
      app.covered = top < 1
      const s = calm.matches ? 0 : Math.min(1, Math.max(0, top / vh)) * Math.min(150, vw * 0.16)
      const r = (vw ** 2 / 4 + s * s) / (2 * s)
      section.style.clipPath = s > 0.5 && top < vh ? `circle(${r.toFixed(0)}px at 50% ${r.toFixed(0)}px)` : ''
    }
    addEventListener('scroll', rise, { passive: true })
    addEventListener('resize', rise)
    rise()
    return () => (removeEventListener('scroll', rise), removeEventListener('resize', rise), ro.disconnect(), far.disconnect(), on.disconnect(), shut())
  })

  // Bars: detections of the whole world, month by month. Lit up to the month on show.
  $effect(() => {
    if (!bars || !w) return
    const dpr = Math.min(2, devicePixelRatio), g = bars.getContext('2d')!
    bars.width = Math.round(w * dpr)
    bars.height = H * dpr
    g.scale(dpr, dpr)
    const top = Math.max(...worldPlace.series.map((s) => s.value ?? 0)), bw = w / MONTHS.length
    worldPlace.series.forEach((s, i) => {
      const h = Math.max(1, ((s.value ?? 0) / top) * H)
      g.fillStyle = i <= month ? '#a75d33' : '#343943'
      g.fillRect(i * bw, H - h, Math.max(0.6, bw - 0.7), h)
    })
  })

  function set(m: number) {
    month = Math.max(0, Math.min(LAST, m))
    globe?.setMonth(month)
  }
  function pause() {
    playing = false
    globe?.play(false)
  }
  function toggle() {
    if (playing) return pause()
    if (!globe) return
    app.playing = false // one player at a time
    if (month === LAST) set(0)
    playing = true
    globe.play(true)
  }
  let dragging = false
  function seek(ev: PointerEvent) {
    const r = track!.getBoundingClientRect()
    set(Math.round(((ev.clientX - r.left) / r.width) * LAST))
  }
  function keys(ev: KeyboardEvent) {
    const to = { ArrowLeft: month - 1, ArrowDown: month - 1, ArrowRight: month + 1, ArrowUp: month + 1, PageDown: month - 12, PageUp: month + 12, Home: 0, End: LAST }[ev.key]
    if (to === undefined) return
    ev.preventDefault()
    pause()
    set(to)
  }

  // Turning. Sideways only claims the finger; a finger moving up or down scrolls the page (touch-action: pan-y).
  let grab: { id: number; x: number; y: number; t: number; vx: number; vy: number } | null = $state(null)
  function down(ev: PointerEvent) {
    if (mode === 'picture' || ev.button) return
    holder.setPointerCapture(ev.pointerId)
    globe?.hold()
    grab = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, t: ev.timeStamp, vx: 0, vy: 0 }
  }
  function move(ev: PointerEvent) {
    if (!grab || ev.pointerId !== grab.id) return
    const dx = ev.clientX - grab.x, dy = ev.clientY - grab.y, dt = Math.max(1, ev.timeStamp - grab.t) / 1000
    globe?.turn(dx, dy)
    grab = { id: grab.id, x: ev.clientX, y: ev.clientY, t: ev.timeStamp, vx: grab.vx * 0.6 + (dx / dt) * 0.4, vy: grab.vy * 0.6 + (dy / dt) * 0.4 }
  }
  function up(ev: PointerEvent) {
    if (grab && ev.type === 'pointerup' && ev.timeStamp - grab.t < 60) globe?.fling(grab.vx, grab.vy)
    grab = null
  }
  function turnKeys(ev: KeyboardEvent) {
    const d = ev.key === 'ArrowLeft' ? 1 : ev.key === 'ArrowRight' ? -1 : 0
    if (!d) return
    ev.preventDefault()
    globe?.hold()
    globe?.turn(d * 40, 0)
  }
</script>

<section class="glow" bind:this={section} aria-labelledby="glow-title">
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    class="holder"
    class:grab
    class:live={mode !== 'picture'}
    bind:this={holder}
    role="img"
    tabindex={mode === 'picture' ? undefined : 0}
    aria-label="Globe at night with the fire detections of {monthName(MONTHS[month], true)}.{mode === 'picture' ? '' : ' Drag it, or use the left and right arrow keys, to turn it.'}"
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    onkeydown={turnKeys}
  ></div>
  {#if mode === 'picture'}
    <img src="{import.meta.env.BASE_URL}glow/still.webp" alt="" style:left="{disc.cx - disc.r * 1.25}px" style:top="{disc.cy - disc.r * 1.25}px" style:width="{disc.r * 2.5}px" />
  {/if}

  <div class="words" bind:this={words}>
    <h2 id="glow-title">The same record, as light</h2>
    <p>Every light is a place where satellites detected fire that month; the brighter the light, the more detections.</p>
  </div>

  <div class="controls" bind:this={controls}>
    <p class="month">{monthName(MONTHS[month], true)}</p>
    {#if mode !== 'picture'}
      <div class="row">
        {#if mode === 'live'}
          <button class="play" onclick={toggle} aria-label={playing ? 'Pause' : 'Play the 26 years on the globe'}><Icon name={playing ? 'pause' : 'play'} size={15} /></button>
        {/if}
        <div
          class="track"
          bind:this={track}
          bind:clientWidth={w}
          role="slider"
          tabindex="0"
          aria-label="Month on the globe"
          aria-valuemin="0"
          aria-valuemax={LAST}
          aria-valuenow={month}
          aria-valuetext={monthName(MONTHS[month], true)}
          onpointerdown={(e) => (track!.setPointerCapture(e.pointerId), (dragging = true), pause(), seek(e))}
          onpointermove={(e) => dragging && seek(e)}
          onpointerup={() => (dragging = false)}
          onpointercancel={() => (dragging = false)}
          onkeydown={keys}
        >
          <canvas bind:this={bars} style:width="{w}px" style:height="{H}px"></canvas>
          <div class="head" style:transform="translateX({x(month)}px)"></div>
          <div class="ticks" aria-hidden="true">
            {#each ticks as t}<span style:transform="translateX({Math.min(x(t), w - 25)}px)">{MONTHS[t].slice(0, 4)}</span>{/each}
          </div>
        </div>
      </div>
    {/if}
  </div>
</section>

<style>
  .glow { position: relative; z-index: 3; height: 100vh; height: 100svh; min-height: 600px; overflow: hidden; background: #04060b; color: #f3f0ea; }
  .holder { position: absolute; inset: 0; touch-action: pan-y; outline: none; }
  .holder.live { cursor: grab; }
  .holder.grab { cursor: grabbing; }
  .holder:focus-visible { outline: 2px solid #8fb0e8; outline-offset: -6px; }
  .holder :global(canvas) { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  img { position: absolute; pointer-events: none; mask-image: radial-gradient(closest-side, #000 84%, transparent); }
  .words { position: absolute; left: 56px; top: 50%; transform: translateY(-62%); width: min(430px, 32vw); pointer-events: none; }
  h2 { text-wrap: balance; font-size: 40px; line-height: 1.04; letter-spacing: -0.03em; font-weight: 500; }
  .words p { margin-top: 16px; font-size: 17px; line-height: 1.5; color: #b4b8c0; max-width: 38ch; text-wrap: pretty; }
  .controls { position: absolute; left: 56px; right: 56px; bottom: 26px; pointer-events: none; }
  .month { font-family: var(--font-cond); font-size: clamp(44px, 4.6vw, 72px); font-weight: 300; line-height: 1; letter-spacing: -0.04em; margin-bottom: 18px; }
  .row { display: flex; align-items: center; gap: 18px; pointer-events: auto; }
  .play { width: 40px; height: 40px; flex: none; display: grid; place-items: center; border: 0; border-radius: 50%; background: #f3f0ea; color: #0b0d12; cursor: pointer; transition: transform 0.18s var(--ease), background 0.2s; }
  .play:hover { background: #fff; }
  .play:active { transform: scale(0.94); }
  .play:focus-visible, .track:focus-visible { outline: 2px solid #8fb0e8; outline-offset: 4px; border-radius: 4px; }
  .play:focus-visible { border-radius: 50%; }
  .track { position: relative; flex: 1; min-width: 0; height: 52px; cursor: ew-resize; touch-action: pan-y; }
  .track canvas { position: absolute; left: 0; top: 4px; display: block; }
  .head { position: absolute; left: 0; top: 0; width: 1.5px; height: 38px; background: #f3f0ea; pointer-events: none; will-change: transform; }
  .ticks { position: absolute; left: 0; top: 39px; width: 100%; height: 12px; font-size: 11px; line-height: 12px; color: #8d929c; pointer-events: none; }
  .ticks span { position: absolute; left: 0; top: 0; }
  @media (max-width: 899px) {
    .words { left: 20px; right: 20px; top: 76px; transform: none; width: auto; }
    h2 { font-size: 28px; }
    .words p { font-size: 15.5px; margin-top: 10px; }
    .controls { left: 20px; right: 20px; bottom: 18px; }
    .month { margin-bottom: 10px; font-size: 40px; }
    .row { gap: 14px; }
  }
  /* A phone held sideways: text beside the globe again. */
  @media (max-width: 899px) and (max-height: 560px) and (orientation: landscape) {
    .glow { min-height: 330px; }
    .words { top: 50%; right: auto; transform: translateY(-62%); width: 36vw; }
    h2 { font-size: 22px; }
    .words p { font-size: 14px; }
    .controls { bottom: 8px; }
    .month { font-size: 28px; margin-bottom: 4px; }
  }
</style>
