// The glowing globe, in plain WebGL2: fire as points of light (HDR), a soft bloom, then one pass that draws the
// night side of the Earth, its thin air and the light the fires throw on the ground. Look and formulas come from the film.
import { DIST, viewMatrix, geoVec, project } from './view.js'
import { LEVELS } from './data.js'

const QUAD = `#version 300 es
out vec2 uv; void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); uv = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`

const FIRE_V = `#version 300 es
layout(location=0) in vec3 pos; layout(location=1) in vec2 seed; layout(location=2) in float a; layout(location=3) in float b;
uniform mat3 uM; uniform vec2 uC, uRes; uniform float uFocal, uMix, uVmax, uFull, uT, uGain, uSize, uTwinkle; out vec3 col;
// seed.y: this light's share of the detections in its cell
float lightOf(float q){ return sqrt(min(1.96, (exp(q * uVmax) - 1.) * seed.y / uFull)); }
vec3 ramp(float k){ vec3 a = vec3(.17, .018, .006), b = vec3(.62, .085, .014), c = vec3(.95, .27, .035), d = vec3(1., .46, .11), e = vec3(1., .66, .30);
  return k < .25 ? mix(a, b, k * 4.) : k < .5 ? mix(b, c, k * 4. - 1.) : k < .75 ? mix(c, d, k * 4. - 2.) : mix(d, e, k * 4. - 3.); }
void main(){
  float k = mix(lightOf(a), lightOf(b), uMix);
  vec3 n = uM * pos; float dz = ${DIST.toFixed(2)} - n.z;
  float mu = dot(n, normalize(vec3(0., 0., ${DIST.toFixed(2)}) - n));
  gl_Position = vec4(uC + n.xy * uFocal / dz * 2. / uRes, 0., 1.);
  // A point under 1.6 px keeps that size and loses light instead, so nothing flickers while the globe turns.
  float s = uSize * (.55 + .65 * k) * uFocal / dz, m = max(s, 1.6);
  float on = smoothstep(0., .02, k);
  float light = uGain * on * (.06 + 1.3 * k) * (1. + uTwinkle * sin(uT * (4. + 4. * seed.x) + seed.x * 40.)) * smoothstep(-.02, .22, mu) * (s / m) * (s / m);
  col = ramp(clamp(.14 + .82 * k, 0., 1.)) * light;
  gl_PointSize = min(m, 160.);
  if (k <= 0. || mu < -.02 || light < .001) { gl_PointSize = 0.; gl_Position = vec4(9., 9., 9., 1.); } }`
const FIRE_F = `#version 300 es
precision highp float; in vec3 col; out vec4 o;
void main(){ vec2 p = gl_PointCoord * 2. - 1.; float d = dot(p, p); if (d > 1.) discard; o = vec4(col * exp(-d * 3.5) * (1. - d), 1.); }`

const DOWN_F = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D t; uniform vec2 px; out vec4 o;
vec3 s(float x, float y){ return texture(t, uv + vec2(x, y) * px).rgb; }
void main(){ vec3 c = s(0., 0.) * .125 + (s(-2., 2.) + s(2., 2.) + s(-2., -2.) + s(2., -2.)) * .03125
  + (s(0., 2.) + s(-2., 0.) + s(2., 0.) + s(0., -2.)) * .0625 + (s(-1., 1.) + s(1., 1.) + s(-1., -1.) + s(1., -1.)) * .125; o = vec4(c, 1.); }`
const UP_F = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D t, t2; uniform vec2 px; uniform float k; out vec4 o;
vec3 s(float x, float y){ return texture(t, uv + vec2(x, y) * px).rgb; }
void main(){ vec3 c = (s(-1., 1.) + s(1., 1.) + s(-1., -1.) + s(1., -1.) + 2. * (s(0., 1.) + s(-1., 0.) + s(1., 0.) + s(0., -1.)) + 4. * s(0., 0.)) / 16.;
  o = vec4(texture(t2, uv).rgb + c * k, 1.); }`

const FINAL_F = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D uFire, uBloom, uWide, uLand; uniform mat3 uM; uniform vec2 uC, uRes; uniform float uFocal, uRise, uSeed, uLandOn;
const float D = ${DIST.toFixed(2)};
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031 + uSeed * .137); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main(){
  vec2 p = (uv * 2. - 1. - uC) * uRes * .5;            // px from the centre of the globe
  vec3 d = normalize(vec3(p, -uFocal)), cam = vec3(0., 0., D);
  float along = D * -d.z; vec3 near = cam + d * along; float h = length(near);
  float pxl = D / uFocal;                               // one px at the globe, in radii
  float disc = clamp((1. - h) / pxl + .5, 0., 1.);
  vec3 sun = normalize(vec3(-.62, .70, -.30));          // the day is behind the upper left edge
  vec3 c = mix(vec3(.0030, .0046, .0098), vec3(.0007, .0010, .0022), smoothstep(0., 1.1, length(p) / uRes.y));
  vec3 glow = texture(uWide, uv).rgb;
  // thin air around the edge
  float up = max(h - 1., 0.); float lit = smoothstep(-.70, .95, dot(normalize(near), sun));
  vec3 air = mix(vec3(.010, .020, .050), vec3(.19, .38, .80), lit) * (exp(-up * 150.) * .60 + exp(-up * 34.) * .10);
  c += air * (1. - disc);
  if (disc > 0.) {
    float q = sqrt(max(0., 1. - min(h, 1.) * min(h, 1.)));
    vec3 n = normalize(cam + d * (along - q)); vec3 g = transpose(uM) * n;
    vec2 w = vec2(atan(g.y, g.x) / 6.2831853 + .5, .5 - asin(clamp(g.z, -1., 1.)) / 3.14159265);
    vec2 gx = dFdx(w), gy = dFdy(w); gx.x -= floor(gx.x + .5); gy.x -= floor(gy.x + .5);
    float land = pow(textureGrad(uLand, w, gx, gy).r, 2.2) * uLandOn; float mu = clamp(dot(n, -d), 0., 1.);
    vec3 ground = vec3(.0016, .0026, .0060) + land * vec3(.030, .040, .066) * 1.5;
    ground *= mix(.25, 1., smoothstep(0., .6, mu));
    // the fires light the land around them
    ground += glow * (.05 + 1.5 * land) * vec3(1., .82, .66) * .55;
    ground += mix(vec3(.007, .015, .038), vec3(.12, .26, .58), lit) * pow(1. - mu, 4.5) * .60;
    c = mix(c, ground, disc);
  }
  c += texture(uFire, uv).rgb + texture(uBloom, uv).rgb * .20;
  c *= uRise;
  // Tone curve on the brightest channel, so orange stays orange and only the hottest cores turn pale.
  float m = max(max(c.r, c.g), c.b) + 1e-6, t = 1. - exp(-1.15 * m);
  vec3 r = c / m * t; r = mix(r, vec3(t), .62 * smoothstep(1.4, 9., m));
  r = mix(12.92 * r, 1.055 * pow(max(r, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, r));
  r += (h2(gl_FragCoord.xy) - .5) * .012;
  o = vec4(r, 1.); }`

type Target = { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number }
export type Disc = { cx: number; cy: number; r: number }
/** What decodeCells() returns: `count` lights that show `n` cells. */
export type Lights = { n: number; count: number; lon: Float32Array; lat: Float32Array; cell: Int32Array; share: Float32Array }

/** Throws when the browser has no fast WebGL2 with HDR targets; the page then shows a picture instead. */
export class GlowRenderer {
  lon = 18
  lat = 4
  /** Overall light: 0 is a dark globe, 1 the finished picture. */
  rise = 1
  gain = 0.85
  twinkle = 0.08
  mix = 1
  /** The brightness bytes on screen, one per light: from one month (a) to the next (b). */
  from: Uint8Array
  to: Uint8Array
  readonly gpu: string
  private gl: WebGL2RenderingContext
  private prog: Record<'fire' | 'down' | 'up' | 'final', { p: WebGLProgram; u: (n: string) => WebGLUniformLocation | null }>
  private vao: WebGLVertexArrayObject
  private empty: WebGLVertexArrayObject
  private bufA: WebGLBuffer
  private bufB: WebGLBuffer
  private land: WebGLTexture
  private landOn = 0
  private fire!: Target
  private chain: Target[] = []
  private ups: Target[] = []
  private disc: Disc = { cx: 0, cy: 0, r: 1 }
  private w = 0
  private h = 0
  private k = 1

  constructor(readonly canvas: HTMLCanvasElement, private lights: Lights, private vmax: number, private full: number, private size: number) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: true })
    if (!gl) throw Error('no WebGL2')
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw Error('no HDR targets')
    this.gl = gl
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    this.gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
    this.prog = { fire: this.program(FIRE_V, FIRE_F), down: this.program(QUAD, DOWN_F), up: this.program(QUAD, UP_F), final: this.program(QUAD, FINAL_F) }
    const n = lights.count, pos = new Float32Array(n * 3), seed = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) {
      pos.set(geoVec(lights.lon[i], lights.lat[i]), i * 3)
      seed[i * 2] = Math.abs((Math.sin(i * 127.1 + 311.7) * 43758.5453) % 1)
      seed[i * 2 + 1] = lights.share[i]
    }
    this.from = new Uint8Array(n)
    this.to = new Uint8Array(n)
    this.empty = gl.createVertexArray()!
    this.vao = gl.createVertexArray()!
    gl.bindVertexArray(this.vao)
    const buffer = (data: ArrayBufferView, slot: number, parts: number, type: number, usage: number) => {
      const b = gl.createBuffer()!
      gl.bindBuffer(gl.ARRAY_BUFFER, b)
      gl.bufferData(gl.ARRAY_BUFFER, data, usage)
      gl.enableVertexAttribArray(slot)
      gl.vertexAttribPointer(slot, parts, type, false, 0, 0)
      return b
    }
    buffer(pos, 0, 3, gl.FLOAT, gl.STATIC_DRAW)
    buffer(seed, 1, 2, gl.FLOAT, gl.STATIC_DRAW)
    this.bufA = buffer(this.from, 2, 1, gl.UNSIGNED_BYTE, gl.DYNAMIC_DRAW)
    this.bufB = buffer(this.to, 3, 1, gl.UNSIGNED_BYTE, gl.DYNAMIC_DRAW)
    gl.bindVertexArray(null)
    // One dark texel until the land has loaded.
    this.land = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, this.land)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]))
  }

  private program(vs: string, fs: string) {
    const gl = this.gl, p = gl.createProgram()!
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      gl.attachShader(p, s)
      gl.deleteShader(s)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error('shader: ' + (gl.getProgramInfoLog(p) || gl.getAttachedShaders(p)?.map((s) => gl.getShaderInfoLog(s)).join(' ')))
    const at = new Map<string, WebGLUniformLocation | null>()
    return { p, u: (n: string) => (at.has(n) || at.set(n, gl.getUniformLocation(p, n)), at.get(n)!) }
  }

  /** The map of the land: brightness of NASA's Blue Marble, black where there is water. */
  setLand(img: ImageBitmap) {
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, this.land)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, img)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    const ext = gl.getExtension('EXT_texture_filter_anisotropic')
    if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)))
    this.landOn = 1
  }

  /** Start moving to another month (one byte per cell) from whatever is on screen now. */
  setMonth(levels: Uint8Array) {
    const gl = this.gl, a = this.from, b = this.to, k = this.mix, cell = this.lights.cell
    for (let i = 0; i < a.length; i++) {
      a[i] = k >= 1 ? b[i] : a[i] + (b[i] - a[i]) * k
      b[i] = levels[cell[i]]
    }
    this.mix = 0
    for (const [buf, data] of [[this.bufA, a], [this.bufB, b]] as const) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf)
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW)
    }
  }

  /** Canvas size in CSS px, drawing pixels per CSS px, and where the globe stands. */
  resize(w: number, h: number, k: number, disc: Disc) {
    this.disc = disc
    this.k = k
    const W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k))
    if (W === this.w && H === this.h) return
    this.w = this.canvas.width = W
    this.h = this.canvas.height = H
    for (const t of [this.fire, ...this.chain, ...this.ups]) t && this.drop(t)
    this.fire = this.target(W, H)
    this.chain = []
    this.ups = []
    // Always down to about 12 px, so the glow is as wide on every screen.
    for (let x = W >> 1, y = H >> 1; Math.min(x, y) >= 10 && this.chain.length < 7; x >>= 1, y >>= 1) this.chain.push(this.target(x, y))
    for (const t of this.chain.slice(0, -1)) this.ups.push(this.target(t.w, t.h))
  }
  private target(w: number, h: number): Target {
    const gl = this.gl, tex = gl.createTexture()!, fb = gl.createFramebuffer()!
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error('no HDR targets')
    return { tex, fb, w, h }
  }
  private drop(t: Target) {
    this.gl.deleteTexture(t.tex)
    this.gl.deleteFramebuffer(t.fb)
  }
  private bind(unit: number, tex: WebGLTexture, loc: WebGLUniformLocation | null) {
    const gl = this.gl
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.uniform1i(loc, unit)
  }
  private to_(t: Target | null) {
    const gl = this.gl
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null)
    gl.viewport(0, 0, t ? t.w : this.w, t ? t.h : this.h)
  }

  draw(seconds: number) {
    const gl = this.gl, { fire, down, up, final } = this.prog, { w, h, k, disc } = this
    if (!w || gl.isContextLost()) return
    const m = viewMatrix(this.lon, this.lat)
    const cx = ((disc.cx * k) / w) * 2 - 1, cy = 1 - ((disc.cy * k) / h) * 2
    const focal = disc.r * k * Math.sqrt(DIST * DIST - 1)

    this.to_(this.fire)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.useProgram(fire.p)
    gl.uniformMatrix3fv(fire.u('uM'), false, m)
    gl.uniform2f(fire.u('uC'), cx, cy)
    gl.uniform2f(fire.u('uRes'), w, h)
    gl.uniform1f(fire.u('uFocal'), focal)
    gl.uniform1f(fire.u('uMix'), Math.min(1, this.mix))
    gl.uniform1f(fire.u('uVmax'), Math.log1p(this.vmax) / LEVELS)
    gl.uniform1f(fire.u('uFull'), this.full)
    gl.uniform1f(fire.u('uT'), seconds % 3600)
    gl.uniform1f(fire.u('uGain'), this.gain)
    gl.uniform1f(fire.u('uSize'), this.size)
    gl.uniform1f(fire.u('uTwinkle'), this.twinkle)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    gl.bindVertexArray(this.vao)
    gl.drawArrays(gl.POINTS, 0, this.lights.count)
    gl.disable(gl.BLEND)
    gl.bindVertexArray(this.empty)

    let src = this.fire
    gl.useProgram(down.p)
    for (const t of this.chain) {
      this.to_(t)
      this.bind(0, src.tex, down.u('t'))
      gl.uniform2f(down.u('px'), 1 / src.w, 1 / src.h)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      src = t
    }
    gl.useProgram(up.p)
    let wide = src
    for (let i = this.ups.length - 1; i >= 0; i--) {
      this.to_(this.ups[i])
      this.bind(0, src.tex, up.u('t'))
      this.bind(1, this.chain[i].tex, up.u('t2'))
      gl.uniform2f(up.u('px'), 1 / src.w, 1 / src.h)
      gl.uniform1f(up.u('k'), 0.92)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      src = this.ups[i]
      if (i === Math.max(0, this.chain.length - 5)) wide = src
    }

    this.to_(null)
    gl.useProgram(final.p)
    this.bind(0, this.fire.tex, final.u('uFire'))
    this.bind(1, src.tex, final.u('uBloom'))
    this.bind(2, wide.tex, final.u('uWide'))
    this.bind(3, this.land, final.u('uLand'))
    gl.uniform1f(final.u('uLandOn'), this.landOn)
    gl.uniformMatrix3fv(final.u('uM'), false, m)
    gl.uniform2f(final.u('uC'), cx, cy)
    gl.uniform2f(final.u('uRes'), w, h)
    gl.uniform1f(final.u('uFocal'), focal)
    gl.uniform1f(final.u('uRise'), this.rise)
    gl.uniform1f(final.u('uSeed'), Math.floor(seconds * 24) % 997)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  /** Where a place is on the canvas, in CSS px; null when it is on the far side. */
  at(lon: number, lat: number) {
    return project(viewMatrix(this.lon, this.lat), lon, lat, this.disc)
  }

  /** Give the memory back to the GPU at once. */
  dispose() {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
    this.canvas.width = this.canvas.height = 1
  }
}
