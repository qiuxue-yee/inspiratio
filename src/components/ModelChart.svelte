<script lang="ts">
  import { app, MONTHS, monthName, fmt, touch } from '../lib/store.svelte'

  // What the model does, for the place in view: MODIS as observed, the model's VIIRS-scale estimate
  // (with its rough range), and VIIRS as observed. Monthly, log scale, over the selected date range.
  let w = $state(316)
  const H = 170, L = 38, R = 6, T = 8, B = 18
  const s = $derived(app.place.series)
  const a = $derived(app.range[0])
  const b = $derived(app.range[1])
  const isModel = (src: string) => src.startsWith('model')

  const domain = $derived.by(() => {
    const v: number[] = []
    for (let i = a; i <= b; i++) {
      const p = s[i]
      for (const x of [p.value, p.modis, p.viirs, p.hi]) if (x != null && x > 0) v.push(x)
    }
    v.sort((p, q) => p - q)
    if (!v.length) return [1, 10]
    return [Math.max(0.5, v[Math.floor(v.length * 0.01)] * 0.7), v[v.length - 1] * 1.3]
  })
  const x = (i: number) => L + ((i - a) / Math.max(1, b - a)) * (w - L - R)
  const y = (v: number) => {
    const [lo, hi] = domain
    const t = (Math.log(Math.max(v, lo)) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))
    return T + (1 - t) * (H - T - B)
  }
  function line(get: (i: number) => number | null | undefined) {
    let d = '', pen = false
    for (let i = a; i <= b; i++) {
      const v = get(i)
      if (v == null || v <= 0) {
        pen = false
        continue
      }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`
      pen = true
    }
    return d
  }
  const modisPath = $derived(line((i) => s[i].modis))
  const modelPath = $derived(line((i) => (isModel(s[i].source) ? s[i].value : null)))
  const obsPath = $derived(line((i) => (!isModel(s[i].source) ? s[i].value : null)))
  const band = $derived.by(() => {
    let top = '', bot = ''
    const segs: string[] = []
    const flush = () => {
      if (top) segs.push(top + bot + 'Z')
      top = ''
      bot = ''
    }
    for (let i = a; i <= b; i++) {
      const p = s[i]
      if (!isModel(p.source) || p.lo == null || p.hi == null || p.hi <= 0) {
        flush()
        continue
      }
      top += `${top ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.hi).toFixed(1)}`
      bot = `L${x(i).toFixed(1)},${y(Math.max(p.lo, domain[0])).toFixed(1)}` + bot
    }
    flush()
    return segs.join('')
  })
  const ticks = $derived.by(() => {
    const out: number[] = []
    for (let e = Math.floor(Math.log10(domain[0])); e <= Math.ceil(Math.log10(domain[1])); e++) {
      const v = 10 ** e
      if (v >= domain[0] && v <= domain[1]) out.push(v)
    }
    return out
  })
  const years = $derived.by(() => {
    const out: number[] = []
    const y0 = +MONTHS[a].slice(0, 4), y1 = +MONTHS[b].slice(0, 4)
    const step = y1 - y0 > 12 ? 5 : y1 - y0 > 5 ? 2 : 1
    for (let yr = Math.ceil(y0 / step) * step; yr <= y1; yr += step) {
      const i = MONTHS.indexOf(`${yr}-01`)
      if (i >= a && i <= b) out.push(i)
    }
    return out
  })
  const s0 = MONTHS.indexOf('2012-01'), s1 = MONTHS.indexOf('2013-12')

  // The model's conversion, and the one VIIRS shows where both satellites observed the same months.
  const med = (v: number[]) => {
    v.sort((p, q) => p - q)
    return v.length ? v[Math.floor(v.length / 2)] : null
  }
  const modelRatio = $derived(med(s.slice(a, b + 1).filter((p) => isModel(p.source) && p.modis && p.value).map((p) => p.value! / p.modis!)))
  const obsRatio = $derived(med(s.slice(a, b + 1).filter((p) => p.source === 'snpp' && p.modis && p.viirs).map((p) => p.viirs! / p.modis!)))

  let hover = $state<number | null>(null)
  function move(e: PointerEvent) {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect()
    const i = Math.round(a + ((e.clientX - r.left - L) / (w - L - R)) * (b - a))
    hover = i >= a && i <= b ? i : null
  }
  const hp = $derived(hover == null ? null : s[hover])
</script>

<div class="model" bind:clientWidth={w}>
  <svg width={w} height={H} role="img" aria-label="MODIS as observed, model estimate on the VIIRS scale, and VIIRS as observed, by month" onpointermove={move} onpointerleave={() => (hover = null)} onclick={() => hover != null && (touch(), (app.playing = false), (app.month = hover))} style:cursor="pointer">
    <defs>
      <pattern id="mc-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="5" stroke="#d6d1c7" stroke-width="1.2" />
      </pattern>
    </defs>
    {#if s1 >= a && s0 <= b}
      <rect x={x(Math.max(a, s0))} y={T} width={Math.max(0, x(Math.min(b, s1)) - x(Math.max(a, s0)))} height={H - T - B} fill="url(#mc-hatch)" />
    {/if}
    {#each ticks as t}
      <line class="grid" x1={L} x2={w - R} y1={y(t)} y2={y(t)} />
      <text class="tick" x={L - 5} y={y(t) + 3.5} text-anchor="end">{t >= 1e6 ? t / 1e6 + 'M' : t >= 1e3 ? t / 1e3 + 'k' : t}</text>
    {/each}
    {#each years as i}
      <text class="tick" x={x(i)} y={H - 4} text-anchor="middle">{MONTHS[i].slice(0, 4)}</text>
    {/each}
    <path class="band" d={band} />
    <path class="l modis" d={modisPath} />
    <path class="l est" d={modelPath} />
    <path class="l obs" d={obsPath} />
    {#if app.month >= a && app.month <= b}<line class="cur" x1={x(app.month)} x2={x(app.month)} y1={T} y2={H - B} />{/if}
    {#if hover != null}<line class="hov" x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} />{/if}
  </svg>
  <p class="read">
    {#if hp}
      <b>{monthName(hp.month)}</b>
      <span><i class="k modis"></i>MODIS {fmt(hp.modis)}</span>
      <span><i class="k {isModel(hp.source) ? 'est' : 'obs'}"></i>{isModel(hp.source) ? 'model' : 'VIIRS'} {fmt(hp.value)}</span>
    {:else}
      <span><i class="k modis"></i>MODIS saw</span>
      <span><i class="k est"></i>model estimate, VIIRS scale</span>
      <span><i class="k obs"></i>VIIRS saw</span>
    {/if}
  </p>
  <div class="facts">
    <div>
      <b>{modelRatio == null ? '—' : '×' + modelRatio.toFixed(1)}</b>
      <span>the model's typical conversion of MODIS counts, months it estimated</span>
    </div>
    <div>
      <b>{obsRatio == null ? '—' : '×' + obsRatio.toFixed(1)}</b>
      <span>what VIIRS actually saw relative to MODIS, months both observed</span>
    </div>
  </div>
</div>

<style>
  svg { display: block; overflow: visible; }
  .grid { stroke: var(--rule-2); }
  .tick { fill: var(--ink-3); font-size: 10px; }
  .band { fill: rgb(42 111 219 / 0.14); }
  .l { fill: none; stroke-linejoin: round; }
  .l.modis { stroke: #8f949c; stroke-width: 1; stroke-dasharray: 2 2; }
  .l.est { stroke: #2a6fdb; stroke-width: 1.4; }
  .l.obs { stroke: var(--ink); stroke-width: 1.4; }
  .cur { stroke: var(--ink); stroke-width: 1; opacity: 0.5; }
  .hov { stroke: var(--blue); stroke-width: 1; }
  .read { display: flex; flex-wrap: wrap; gap: 3px 10px; min-height: 18px; margin-top: 6px; font-size: 11.5px; color: var(--ink-3); }
  .read b { color: var(--ink); font-weight: 600; }
  .read span { display: inline-flex; align-items: center; gap: 5px; }
  .k { width: 12px; height: 0; border-top: 2px solid; display: inline-block; }
  .k.modis { border-top: 1.5px dashed #8f949c; }
  .k.est { border-color: #2a6fdb; }
  .k.obs { border-color: var(--ink); }
  .facts { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 10px; }
  .facts div { display: grid; gap: 2px; padding: 8px 10px; border-radius: 10px; background: var(--paper); }
  .facts b { font-family: var(--font-cond); font-size: 22px; font-weight: 500; letter-spacing: -0.02em; }
  .facts span { font-size: 11px; line-height: 1.35; color: var(--ink-3); }
</style>
