"use client"

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
} from "react"

import { cn } from "@/lib/utils"

const AURORA_FIELD = `
float field(vec2 uv, float t) {
  vec2 p = uv * uSize;
  float sway = fbm(vec2(p.x / 600.0, t * 0.05));
  float d = uv.y - (0.45 + 0.35 * (sway - 0.5));
  float curtain = d > 0.0 ? exp(-d * 4.0) : exp(d * 22.0);
  float rays = fbm(vec2(p.x / 70.0 + sway * 6.0, p.y / 900.0 - t * 0.08));
  float shimmer = fbm(vec2(p.x / 40.0 - t * 0.05, 3.0));
  return curtain * (0.25 + 0.75 * smoothstep(0.3, 0.75, rays)) * (0.6 + 0.5 * shimmer);
}`

const NOISE = "goQ2w/RYi3UkakR4a9LzHhmb912vxHS0W8EmReyg1FPw6dEzPty6eq3tRhhsn5wwJQ/HqYkhpH00Uk9wl74rzSCrAR0NShE5ecAvCJPW+xLMFLxQP0cDgKLq+oZ/ss+ot2XLI7U8hZhk/arnWusiF5UVYQm45tAWkqcGYDoM2Zot2qVmSeHJj6Yn/4H1ux9yoe5uSP6s43v4OPEOQG/vvSlpxQteTQdV5N2DSxqjrsYEnXOH/OhxHAUsX9hBMc62bZHIji5DuT3lyvZXiLOWCjJCjOAbKmgA8mKemQK/wlHX4n4odxNj1ds7VpBcsUxZlHY3NflU342w0958imcQTsii5sFMpFe/YiffsL6PyHKQEI7QtM1/4RzfXxeedG3ZI51qh38ig9wsAxF1+Av9iR9rNbaKSUHdw29nvPgUKVyBEg44Yr2cBwtz3+ld4u1ovl0nkxapzulyHube95esXy9KuFOwgHL3Knwp731VK5dmIAhklYTm6O/MeoZlZgvMPwd3t29dqCoDl4fdasgFB5k6ESFgVpDiXS+TAWJRYw2Nn7/0WqdxN+O+8NHqIQQzaa9wg8ISrQw/uK5nS9NGCD8Fzx/4Nk6VT2EbYwY56EhFreFLYLbKnS4uwbTlx2si47GTrmJYk3u179hjX+xlzBhzhM7gJ52gJ9WN9TCGUqQ="

export type DitherProps = Omit<ComponentProps<"div">, "children" | "color"> &
  {
    /**
     * One CSS colour, or colour stops from the dimmest dots to the brightest.
     * `var(--primary)`, `currentColor` and `transparent` all work. One colour
     * fades from 35% to full opacity.
     * @default "currentColor"
     */
    colors?: string | readonly string[]
    /**
     * The size of the Bayer matrix. Smaller matrices give coarser, more
     * graphic banding.
     * @default 8
     */
    matrix?: 2 | 4 | 8
    /**
     * The size of one dot in CSS pixels. Dots snap to whole device pixels.
     * @default 1
     */
    dotSize?: number
    /**
     * Brightness of the field. 0 shows only the pointer glow, if
     * `interactive` is on. Above 1 fills more.
     * @default 0.75
     */
    intensity?: number
    /**
     * Animation speed multiplier. `0` holds a still frame.
     * @default 1
     */
    speed?: number
    /**
     * Frame rate cap. The dots read as a still texture, so 30 is plenty.
     * @default 30
     */
    fps?: number
    /**
     * Brighten the field around the mouse, the pen or a held finger.
     * @default false
     */
    interactive?: boolean
    /**
     * Maximum device pixel ratio used for the dot grid. Capping this avoids
     * excessive fragment shading on high-DPI displays and low-end GPUs.
     * @default 1.5
     */
    maxDpr?: number
  }

type Rgba = [number, number, number, number]

/** What one frame needs. The renderer reads it fresh on every draw. */
type Frame = {
  /** Premultiplied colours, dim to bright. */
  stops: Rgba[]
  intensity: number
  matrix: 2 | 4 | 8
  time: number
  /** x and y from 0 to 1 from the bottom-left corner, then 0 to 1 glow. */
  pointer: readonly [number, number, number]
}

/** `pending` means a shader is still compiling; draw again next frame. */
type Drawn = "ok" | "pending" | "failed"

type Renderer = {
  /** Sizes the dot grid (canvas pixels) and the field (CSS pixels). */
  resize: (dotsX: number, dotsY: number, cssX: number, cssY: number) => void
  draw: (frame: Frame) => Drawn
  dispose?: () => void
}

/**
 * `dots` is the CSS fallback for no WebGL or a lost context.
 * `blank` is a shader that did not compile.
 */
type Status = "pending" | "ready" | "dots" | "blank"

/**
 * Where a field shows its dots. Alone on the page, a field shows the hub
 * canvas itself and `ctx` is null. Otherwise it owns a 2D canvas and copies
 * its rectangle into it.
 */
type Target = {
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D | null
}

const VERTEX = `#version 300 es
void main() {
  vec2 corner = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(corner, 0.0, 1.0);
}`

// The threshold of a 2x2, 4x4 or 8x8 Bayer matrix, built from the 2x2 matrix
// [0 2; 3 1]. The lowest bit of the cell position carries the largest weight.
const BAYER = `
uniform int uMatrix;

float bayer(vec2 cell) {
  vec2 c = floor(cell);
  float sum = 0.0;
  float cells = float(uMatrix * uMatrix);
  float weight = cells * 0.25;
  int levels = uMatrix == 8 ? 3 : (uMatrix == 4 ? 2 : 1);
  for (int i = 0; i < 3; i++) {
    if (i >= levels) break;
    vec2 b = mod(c, 2.0);
    sum += weight * mod(2.0 * b.x + 3.0 * b.y, 4.0);
    c = floor(c * 0.5);
    weight *= 0.25;
  }
  return (sum + 0.5) / cells;
}
`

// Everything a field can read. `uView` is the render target in pixels.
const FIELD_HEAD = `precision highp float;
precision highp sampler2D;
uniform vec2 uView;
uniform vec2 uSize;
uniform float uAspect;
uniform float uDot;
uniform float uTime;
uniform vec2 uPointer;
uniform float uPointerOn;
uniform sampler2D uNoise;
out vec4 outColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 5; i++) {
    sum += amp * noise(p);
    p = turn * p * 2.0 + 11.7;
    amp *= 0.5;
  }
  return sum;
}

float ss(float a, float b, float x) {
  float t = clamp((x - a) / (b - a), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

// Value noise over a 256 x 256 lattice read from a texture.
float hv(ivec2 p) { return texelFetch(uNoise, ivec2(p.x & 255, p.y & 255), 0).r; }
float v2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 s = f * f * (3.0 - 2.0 * f);
  ivec2 ii = ivec2(i);
  float a = hv(ii);
  float b = hv(ii + ivec2(1, 0));
  float c = hv(ii + ivec2(0, 1));
  float d = hv(ii + ivec2(1, 1));
  return (a + (b - a) * s.x) * (1.0 - s.y) + (c + (d - c) * s.x) * s.y;
}
float fbmN(vec2 p, int octaves, float gain) {
  float total = 0.0;
  float amp = 1.0;
  float norm = 0.0;
  float f = 1.0;
  for (int o = 0; o < 5; o++) {
    if (o >= octaves) break;
    float fo = float(o);
    total += amp * v2(vec2(p.x * f + 17.3 * fo, p.y * f - 9.1 * fo));
    norm += amp;
    amp *= gain;
    f *= 2.03;
  }
  return total / norm;
}
`

const LIGHT_MAIN = `
void main() {
  float v = field(gl_FragCoord.xy / uView, uTime);
  outColor = vec4(clamp(v, 0.0, 1.0), 0.0, 0.0, 1.0);
}`

const DITHER = `#version 300 es
precision highp float;
uniform sampler2D uField;
uniform vec2 uView;
uniform vec2 uSize;
uniform vec4 uStops[8];
uniform int uCount;
uniform float uIntensity;
uniform vec2 uPointer;
uniform float uPointerOn;
out vec4 outColor;
${BAYER}
void main() {
  vec2 uv = gl_FragCoord.xy / uView;
  float base = texture(uField, uv).r;
  float halo = textureLod(uField, uv, 1.0).r * 0.45
    + textureLod(uField, uv, 2.2).r * 0.35
    + textureLod(uField, uv, 3.4).r * 0.2;
  float v = base + 0.55 * halo;
  float over = max(v - 0.85, 0.0);
  v = min(v, 0.85) + over / (1.0 + 4.0 * over);
  v = clamp(v * uIntensity, 0.0, 1.0);
  // The pointer glow comes after intensity, so it shows on quiet fields too.
  vec2 away = (uv - uPointer) * uSize;
  v = min(v + uPointerOn * exp(-dot(away, away) / 28000.0) * (0.35 + 0.5 * v), 1.0);
  // Drop the faintest light, so empty areas stay empty instead of showing
  // a sparse, even grid.
  v = max(v - 0.02, 0.0) / 0.98;
  float on = step(bayer(gl_FragCoord.xy), v);
  float at = v * float(uCount - 1);
  int i = int(min(floor(at), float(uCount - 2)));
  outColor = mix(uStops[i], uStops[i + 1], at - float(i)) * on;
}`

/** The field source, and how many lines come before it in the program. */
type FieldSource = { source: string; offset: number }

type Fragment = { text: string; field?: FieldSource }

function fragment(field: string, main: string, define = ""): Fragment {
  const head = `#version 300 es\n${define}${FIELD_HEAD}`
  return {
    text: `${head}${field}\n${main}`,
    field: { source: field, offset: head.split("\n").length - 1 },
  }
}

/** The light field renders at this fraction of the CSS size, then blooms. */
const FIELD_SCALE = 0.6
const POINTER_EASE = 6
/** `intensity` at which a palette pattern draws exactly as designed. */
/** Where the clock starts, so slow motion is well into the picture. */
const LIGHT_START = 10
const MAX_STOPS = 8
/** A single colour fades from dim to full opacity. */
const FADES = [0.35, 0.75, 1]
const MAX_DOTS = 4096
const HUB_GRACE_MS = 2000
const COMPLETION_STATUS = 0x91_b1
const ERROR_LINE = /^ERROR: \d+:(\d+): (.*)$/

const FIELD_UNIFORMS = [
  "uView",
  "uSize",
  "uAspect",
  "uDot",
  "uTime",
  "uPointer",
  "uPointerOn",
  "uMediaSize",
] as const
const DITHER_UNIFORMS = [
  "uView",
  "uSize",
  "uStops",
  "uCount",
  "uIntensity",
  "uPointer",
  "uPointerOn",
  "uMatrix",
] as const

type Entry = {
  program: WebGLProgram | null
  /** Kept until the link resolves, so a failure can read their logs. */
  shaders: WebGLShader[]
  state: "pending" | "ready" | "failed"
  uniforms: readonly string[]
  /** Sampler uniform name to texture unit. */
  samplers: Record<string, number>
  loc: Record<string, WebGLUniformLocation | null>
  field?: FieldSource
}

/**
 * One WebGL2 context shared by every field on the page. Browsers cap live
 * contexts at about 16, and each new one recompiles every shader. The hub
 * draws into its own canvas. A field that has the hub to itself shows that
 * canvas directly. Once a second field arrives, each field copies its
 * rectangle out into a plain 2D canvas, so any number of fields cost one
 * context and compile each program once.
 */
type Member = {
  /** Moves the field from the hub canvas to its own 2D copy. */
  detach: () => void
  /** Moves the field from its 2D copy back onto the hub canvas. */
  attach: () => void
}

type Hub = {
  canvas: HTMLCanvasElement
  gl: WebGL2RenderingContext
  parallel: boolean
  maxDots: number
  programs: Map<string, Entry>
  noise: Map<number, WebGLTexture | null>
  refs: number
  timer: number
  /** Every field using the hub, whether it shows the hub canvas or a copy. */
  members: Set<Member>
  /** The member that shows the hub canvas itself, if any. */
  owner: Member | null
  listeners: Set<(event: "lost" | "restored") => void>
  destroy: () => void
}

let shared: Hub | null = null

function createHub(): Hub | null {
  const canvas = document.createElement("canvas")
  canvas.width = 1
  canvas.height = 1
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power",
  })
  if (!gl) return null
  const listeners = new Set<(event: "lost" | "restored") => void>()
  const onLost = (event: Event) => {
    event.preventDefault()
    // The next field to mount gets a fresh context.
    if (shared === hub) shared = null
    for (const listener of listeners) listener("lost")
  }
  const onRestored = () => {
    for (const listener of listeners) listener("restored")
  }
  canvas.addEventListener("webglcontextlost", onLost)
  canvas.addEventListener("webglcontextrestored", onRestored)
  const hub: Hub = {
    canvas,
    gl,
    parallel: Boolean(gl.getExtension("KHR_parallel_shader_compile")),
    maxDots: Math.min(MAX_DOTS, gl.getParameter(gl.MAX_TEXTURE_SIZE)),
    programs: new Map(),
    noise: new Map(),
    refs: 0,
    timer: 0,
    members: new Set(),
    owner: null,
    listeners,
    destroy() {
      if (shared === hub) shared = null
      canvas.removeEventListener("webglcontextlost", onLost)
      canvas.removeEventListener("webglcontextrestored", onRestored)
      gl.getExtension("WEBGL_lose_context")?.loseContext()
    },
  }
  return hub
}

function acquireHub() {
  shared ??= createHub()
  if (!shared) return null
  window.clearTimeout(shared.timer)
  shared.refs += 1
  // The hub canvas is about to be shared, so its owner steps back to a copy.
  shared.owner?.detach()
  return shared
}

/**
 * Keeps the context for a moment, so a remount or a fast scroll reuses it.
 * The last field left gets the hub canvas back.
 */
function releaseHub(hub: Hub, member: Member | null) {
  if (member) hub.members.delete(member)
  hub.refs -= 1
  if (hub.refs === 1) {
    for (const last of hub.members) last.attach()
  }
  if (hub.refs > 0) return
  hub.timer = window.setTimeout(() => {
    if (hub.refs <= 0) hub.destroy()
  }, HUB_GRACE_MS)
}

/** Starts a program once per key. It links in the background where it can. */
function program(
  hub: Hub,
  key: string,
  { text, field }: Fragment,
  uniforms: readonly string[],
  samplers: Record<string, number>
) {
  const cached = hub.programs.get(key)
  if (cached) return cached
  const { gl } = hub
  const entry: Entry = {
    program: gl.createProgram(),
    shaders: [],
    state: "pending",
    uniforms,
    samplers,
    loc: {},
    field,
  }
  hub.programs.set(key, entry)
  if (!entry.program) {
    entry.state = "failed"
    return entry
  }
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, text],
  ] as const) {
    const shader = gl.createShader(type)
    if (!shader) {
      entry.state = "failed"
      continue
    }
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(entry.program, shader)
    entry.shaders.push(shader)
  }
  gl.linkProgram(entry.program)
  return entry
}

/** Logs each compile error against the line of the field source it is on. */
function reportError(log: string, field: FieldSource | undefined) {
  const lines = field?.source.split("\n") ?? []
  const messages = log
    .trim()
    .split("\n")
    .map((entry) => {
      const match = ERROR_LINE.exec(entry.trim())
      const line = match && field ? Number(match[1]) - field.offset : 0
      const code = lines[line - 1]
      if (!match || code === undefined) return entry
      return `line ${line}: ${match[2]}\n    ${code.trim()}`
    })
  console.error(`Dither: the shader did not compile.\n${messages.join("\n")}`)
}

/** Finishes the link once the driver is done, then reads the uniforms. */
function poll(hub: Hub, entry: Entry) {
  const { gl, parallel } = hub
  const { program: linked } = entry
  if (entry.state !== "pending" || !linked) return entry.state
  if (parallel && !gl.getProgramParameter(linked, COMPLETION_STATUS)) {
    return "pending"
  }
  const linkedOk = Boolean(gl.getProgramParameter(linked, gl.LINK_STATUS))
  if (!linkedOk) {
    const log = entry.shaders
      .map((shader) => gl.getShaderInfoLog(shader) ?? "")
      .join("\n")
      .trim()
    reportError(log || (gl.getProgramInfoLog(linked) ?? ""), entry.field)
  }
  for (const shader of entry.shaders) gl.deleteShader(shader)
  entry.shaders = []
  if (!linkedOk) {
    entry.state = "failed"
    return "failed"
  }
  for (const name of entry.uniforms) {
    entry.loc[name] = gl.getUniformLocation(linked, name)
  }
  gl.useProgram(linked)
  for (const [name, unit] of Object.entries(entry.samplers)) {
    gl.uniform1i(gl.getUniformLocation(linked, name), unit)
  }
  entry.state = "ready"
  return "ready"
}

function waiting(hub: Hub, entries: Entry[]): Drawn {
  const states = entries.map((entry) => poll(hub, entry))
  if (states.includes("failed")) return "failed"
  return states.includes("pending") ? "pending" : "ok"
}

function createTexture(gl: WebGL2RenderingContext, mipmaps: boolean) {
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  const min = mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  return texture
}

/**
 * Binds the lattice behind `fbmN` to unit 2: texel (ix, iy) holds
 * vals[(perm[ix] + iy) & 255]. Built once per seed and shared by all fields.
 */
function bindNoise(hub: Hub, seed: number) {
  const { gl } = hub
  gl.activeTexture(gl.TEXTURE2)
  const cached = hub.noise.get(seed)
  if (cached) {
    gl.bindTexture(gl.TEXTURE_2D, cached)
    return
  }
  const bytes = Uint8Array.from(atob(NOISE), (char) => char.charCodeAt(0))
  const table = new Uint8Array(256 * 256)
  for (let iy = 0; iy < 256; iy += 1) {
    for (let ix = 0; ix < 256; ix += 1) {
      table[iy * 256 + ix] = bytes[256 + ((bytes[ix] + iy) % 256)]
    }
  }
  const texture = createTexture(gl, false)
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.R8,
    256,
    256,
    0,
    gl.RED,
    gl.UNSIGNED_BYTE,
    table
  )
  hub.noise.set(seed, texture)
}

/** Makes room in the hub canvas. It only grows, so fields never fight over it. */
function fit(hub: Hub, dotsX: number, dotsY: number) {
  const { canvas, maxDots } = hub
  if (canvas.width < dotsX) {
    canvas.width = Math.min(Math.ceil(dotsX / 256) * 256, maxDots)
  }
  if (canvas.height < dotsY) {
    canvas.height = Math.min(Math.ceil(dotsY / 256) * 256, maxDots)
  }
}

/**
 * Copies the finished rectangle, which GL draws from the bottom-left. A field
 * that shows the hub canvas has nothing to copy.
 */
function present(hub: Hub, { ctx }: Target, dotsX: number, dotsY: number) {
  if (!ctx) return
  ctx.globalCompositeOperation = "copy"
  ctx.drawImage(
    hub.canvas,
    0,
    hub.canvas.height - dotsY,
    dotsX,
    dotsY,
    0,
    0,
    dotsX,
    dotsY
  )
}

/** Sets what every field can read. `view` is the render target in pixels. */
function setField(
  gl: WebGL2RenderingContext,
  loc: Entry["loc"],
  view: number[],
  css: number[],
  dot: number,
  { time, pointer }: Frame
) {
  gl.uniform2f(loc.uView, view[0], view[1])
  gl.uniform2f(loc.uSize, css[0], css[1])
  gl.uniform1f(loc.uAspect, css[0] / css[1])
  gl.uniform1f(loc.uDot, dot)
  gl.uniform1f(loc.uTime, time)
  gl.uniform2f(loc.uPointer, pointer[0], pointer[1])
  gl.uniform1f(loc.uPointerOn, pointer[2])
}

/**
 * Light fields take two passes: the field renders small into a mipmapped
 * texture, then the dither pass reads it with a bloom from the blurred mip
 * levels and thresholds it into dots, one canvas pixel per dot.
 */
function createFieldRenderer(hub: Hub, target: Target): Renderer {
  const { gl } = hub
  const field = program(
    hub,
    "field:aurora",
    fragment(AURORA_FIELD, LIGHT_MAIN),
    FIELD_UNIFORMS,
    { uMedia: 1, uNoise: 2 }
  )
  const dither = program(hub, "dither", { text: DITHER }, DITHER_UNIFORMS, {
    uField: 0,
  })
  const fieldTexture = createTexture(gl, true)
  const framebuffer = gl.createFramebuffer()
  const stops = new Float32Array(MAX_STOPS * 4)
  let view = [1, 1]
  let fieldView = [1, 1]
  let css = [1, 1]

  return {
    resize(dotsX, dotsY, cssX, cssY) {
      view = [dotsX, dotsY]
      css = [cssX, cssY]
      fieldView = [
        Math.max(1, Math.round(cssX * FIELD_SCALE)),
        Math.max(1, Math.round(cssY * FIELD_SCALE)),
      ]
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, fieldTexture)
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        fieldView[0],
        fieldView[1],
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null
      )
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        fieldTexture,
        0
      )
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    },
    draw(frame) {
      const ready = waiting(hub, [field, dither])
      if (ready !== "ok") return ready
      fit(hub, view[0], view[1])

      gl.useProgram(field.program)
      bindNoise(hub, 11)
      setField(gl, field.loc, fieldView, css, css[0] / view[0], frame)
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
      gl.viewport(0, 0, fieldView[0], fieldView[1])
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, fieldTexture)
      gl.generateMipmap(gl.TEXTURE_2D)

      for (const [index, colour] of frame.stops.entries()) {
        stops.set(colour, index * 4)
      }
      gl.useProgram(dither.program)
      gl.uniform2f(dither.loc.uView, view[0], view[1])
      gl.uniform2f(dither.loc.uSize, css[0], css[1])
      gl.uniform4fv(dither.loc.uStops, stops)
      gl.uniform1i(dither.loc.uCount, frame.stops.length)
      gl.uniform1f(dither.loc.uIntensity, frame.intensity)
      gl.uniform1i(dither.loc.uMatrix, frame.matrix)
      gl.uniform2f(dither.loc.uPointer, frame.pointer[0], frame.pointer[1])
      gl.uniform1f(dither.loc.uPointerOn, frame.pointer[2])
      gl.viewport(0, 0, view[0], view[1])
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      present(hub, target, view[0], view[1])
      return "ok"
    },
    dispose() {
      gl.deleteTexture(fieldTexture)
      gl.deleteFramebuffer(framebuffer)
    },
  }
}

function colorStops(colors: DitherProps["colors"]): readonly string[] {
  const list = typeof colors === "string" ? [colors] : colors
  return list?.length ? list : ["currentColor"]
}

let probeContext: CanvasRenderingContext2D | null = null

/**
 * Resolves CSS colours (`var(--x)`, `currentColor`, `oklch()`) in the
 * context of `host`, then reads them back as straight RGBA through one
 * shared 1x1 canvas.
 */
function resolveColors(host: HTMLElement, values: readonly string[]): Rgba[] {
  if (values.every((value) => /^#[0-9a-f]{6}$/i.test(value))) {
    return values.map((value): Rgba => [
      parseInt(value.slice(1, 3), 16) / 255,
      parseInt(value.slice(3, 5), 16) / 255,
      parseInt(value.slice(5, 7), 16) / 255,
      1,
    ])
  }
  probeContext ??= document
    .createElement("canvas")
    .getContext("2d", { willReadFrequently: true })
  const context = probeContext
  const probe = document.createElement("span")
  probe.style.display = "none"
  host.appendChild(probe)
  const colors = values.map((value): Rgba => {
    probe.style.color = ""
    probe.style.color = value
    if (!context) return [0.5, 0.5, 0.5, 1]
    context.clearRect(0, 0, 1, 1)
    context.fillStyle = "#808080"
    context.fillStyle = getComputedStyle(probe).color
    context.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data
    return [r / 255, g / 255, b / 255, a / 255]
  })
  probe.remove()
  return colors
}

/** Blends premultiplied stops evenly down or up to `count` colours. */
function resample(stops: Rgba[], count: number): Rgba[] {
  const last = stops.length - 1
  return Array.from({ length: count }, (_, index): Rgba => {
    const at = (index / Math.max(count - 1, 1)) * last
    const from = Math.floor(at)
    const low = stops[from]
    const high = stops[Math.min(from + 1, last)]
    const k = at - from
    const mix = (channel: 0 | 1 | 2 | 3) =>
      low[channel] + (high[channel] - low[channel]) * k
    return [mix(0), mix(1), mix(2), mix(3)]
  })
}

/** Premultiplied colours, one per palette level or up to `MAX_STOPS`. */
function resolveStops(
  host: HTMLElement,
  values: readonly string[]
): Rgba[] {
  let colors = resolveColors(host, values)
  if (colors.length === 1) {
    const [r, g, b, a] = colors[0]
    colors = FADES.map((fade): Rgba => [r, g, b, a * fade])
  }
  const premultiplied = colors.map(([r, g, b, a]): Rgba => [
    r * a,
    g * a,
    b * a,
    a,
  ])
  const count = Math.min(premultiplied.length, MAX_STOPS)
  return resample(premultiplied, count)
}

const CANVAS_CLASS =
  "absolute top-0 left-0 opacity-0 transition-opacity duration-700 [image-rendering:pixelated] data-[ready]:opacity-100 motion-reduce:transition-none"

const hubTarget = (hub: Hub): Target => ({ canvas: hub.canvas, ctx: null })

function copyTarget(): Target | null {
  const canvas = document.createElement("canvas")
  const ctx = canvas.getContext("2d")
  return ctx ? { canvas, ctx } : null
}

const ease = (from: number, to: number, rate: number, dt: number) =>
  from + (to - from) * (1 - Math.exp(-rate * dt))

/** The Hero's aurora shader, with its original noise, halo and Bayer dithering. */
export function Dither({
  colors,
  matrix,
  dotSize = 1,
  intensity = 0.75,
  speed = 1,
  fps = 30,
  interactive = false,
  maxDpr = 1.5,
  className,
  style,
  ref,
  ...props
}: DitherProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  // Lazy-initialize WebGL on first intersection, then keep context alive and
  // pause/resume animation via `nearRef` so scrolling never recompiles shaders.
  const [hasEntered, setHasEntered] = useState(false)
  const nearRef = useRef(false)
  const syncRef = useRef<(() => void) | null>(null)
  const [status, setStatus] = useState<Status>("pending")
  // Bumped when the browser restores a lost WebGL context.
  const [contextKey, setContextKey] = useState(0)
  const stops = colorStops(colors)
  const colorKey = stops.join("|")
  const dither = matrix ?? 8
  // Read every frame, so changing them never rebuilds the GL state.
  const live = useRef({
    stops,
    matrix: dither,
    intensity,
    speed,
    fps,
    interactive,
  })
  useEffect(() => {
    live.current = { stops, matrix: dither, intensity, speed, fps, interactive }
  })
  const repaint = useRef<(() => void) | null>(null)
  // Kept across rebuilds, so a field that scrolls back into view resumes.
  const clock = useRef(0)
  const shown = useRef(false)

  const setRoot = useCallback(
    (node: HTMLDivElement | null) => {
      rootRef.current = node
      if (typeof ref === "function") ref(node)
      else if (ref) ref.current = node
    },
    [ref]
  )

  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        const isNear = entry.isIntersecting
        nearRef.current = isNear
        if (isNear) setHasEntered(true)
        syncRef.current?.()
      },
      { rootMargin: "0px" }
    )
    observer.observe(root)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const root = rootRef.current
    if (!hasEntered || !root) return

    const hub = acquireHub()
    const target = hub && (hub.refs === 1 ? hubTarget(hub) : copyTarget())
    if (!hub || !target) {
      if (hub) releaseHub(hub, null)
      setStatus("dots")
      return
    }
    target.canvas.className = CANVAS_CLASS
    const renderer = createFieldRenderer(hub, target)
    setStatus(shown.current ? "ready" : "pending")
    // A field that comes back into view skips the fade-in.
    if (shown.current) target.canvas.dataset.ready = ""
    else target.canvas.removeAttribute("data-ready")
    root.appendChild(target.canvas)

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
    const pointer = { x: 0, y: 0, clientX: 0, clientY: 0, on: false, hover: 0 }
    const frameData: Frame = {
      stops: [],
      intensity: live.current.intensity,
      matrix: 8,
      time: 0,
      pointer: [0, 0, 0],
    }
    let previous = 0
    let frame = 0
    let retry = 0
    let cssWidth = 0
    let cssHeight = 0
    let pointerBounds: { left: number; top: number; width: number; height: number } | null = null
    const measurePointer = () => {
      const box = root.getBoundingClientRect()
      pointerBounds = { left: box.left + window.scrollX, top: box.top + window.scrollY,
        width: box.width, height: box.height }
    }
    let glowing = false
    let stopped = false
    let presented = false

    const resolve = () => resolveStops(root, live.current.stops)

    const draw = () => {
      if (!cssHeight || stopped) return
      frameData.intensity = live.current.intensity
      frameData.matrix = live.current.matrix
      frameData.time = LIGHT_START + clock.current
      frameData.pointer = [
        pointer.x / cssWidth,
        pointer.y / cssHeight,
        pointer.hover,
      ]
      const result = renderer.draw(frameData)
      if (result === "ok") {
        target.canvas.dataset.ready = ""
        if (!presented) setStatus("ready")
        shown.current = true
        presented = true
      } else if (result === "failed") {
        stopped = true
        sync()
        setStatus("blank")
      } else if (!retry) {
        // Still compiling. Retry until the first
        // frame lands, even when the loop has nothing to redraw.
        retry = requestAnimationFrame(() => {
          retry = 0
          if (!presented) draw()
        })
      }
    }

    const fallBack = () => {
      stopped = true
      target.canvas.removeAttribute("data-ready")
      sync()
      setStatus("dots")
    }

    const paint = () => {
      frameData.stops = resolve()
      draw()
    }
    repaint.current = paint
    // Theme changes can arrive in bursts; resolve the colours once a frame.
    let paintFrame = 0
    const schedulePaint = () => {
      cancelAnimationFrame(paintFrame)
      paintFrame = requestAnimationFrame(paint)
    }

    // One dot is a whole number of device pixels, so dots stay crisp
    // squares on any screen. The canvas may overhang the root by under a
    // dot; the root clips it. Layout size, so transforms on a parent (an
    // entrance animation, say) do not shrink the grid.
    const resize = () => {
      measurePointer()
      const width = root.clientWidth
      const height = root.clientHeight
      if (!width || !height) return
      const hardwareDpr = window.devicePixelRatio || 1
      const isLowEnd =
        (typeof navigator !== "undefined" &&
          navigator.hardwareConcurrency > 0 &&
          navigator.hardwareConcurrency <= 4) ||
        (typeof navigator !== "undefined" &&
          "deviceMemory" in navigator &&
          Number((navigator as { deviceMemory?: number }).deviceMemory) <= 4)
      const dpr = Math.min(hardwareDpr, isLowEnd ? Math.min(maxDpr, 1) : maxDpr)
      let devicePerDot = Math.max(1, Math.round(dotSize * dpr))
      // Stay inside what the GPU can draw in one go.
      while (
        Math.ceil((width * dpr) / devicePerDot) > hub.maxDots ||
        Math.ceil((height * dpr) / devicePerDot) > hub.maxDots
      ) {
        devicePerDot += 1
      }
      const cssPerDot = devicePerDot / dpr
      const dotsX = Math.ceil((width * dpr) / devicePerDot)
      const dotsY = Math.ceil((height * dpr) / devicePerDot)
      cssWidth = dotsX * cssPerDot
      cssHeight = dotsY * cssPerDot
      const { canvas } = target
      canvas.width = dotsX
      canvas.height = dotsY
      canvas.style.width = `${cssWidth}px`
      canvas.style.height = `${cssHeight}px`
      renderer.resize(dotsX, dotsY, cssWidth, cssHeight)
      draw()
    }

    // Animate only while in the viewport, tab is visible, and motion is allowed.
    // Otherwise hold the last frame.
    const sync = () => {
      const running =
        nearRef.current &&
        !stopped &&
        !document.hidden &&
        !reducedMotion.matches
      if (running && !frame) {
        previous = 0
        frame = requestAnimationFrame(tick)
      } else if (!running && frame) {
        cancelAnimationFrame(frame)
        frame = 0
      }
    }
    syncRef.current = sync

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      const { speed, fps, interactive } = live.current
      if (previous && now - previous < 1000 / Math.max(fps, 1) - 2) return
      // Real time since the last drawn frame, so a low fps keeps the same
      // speed. The clock restarts on resume, and a stalled main thread
      // cannot jump the field by more than 2 s.
      const dt = previous ? Math.min((now - previous) / 1000, 2) : 0
      previous = now
      clock.current += dt * speed

      let inside = false
      if (interactive && pointer.on) {
        const box = pointerBounds!
        const boxLeft = box.left - window.scrollX
        const boxTop = box.top - window.scrollY
        const left = boxLeft + root.clientLeft
        const top = boxTop + root.clientTop
        inside =
          pointer.clientX >= boxLeft &&
          pointer.clientX <= boxLeft + box.width &&
          pointer.clientY >= boxTop &&
          pointer.clientY <= boxTop + box.height
        const x = pointer.clientX - left
        const y = top + cssHeight - pointer.clientY
        // Away from the field the glow is off, so the spot can jump to the
        // pointer and meet it when it arrives.
        const track = inside || pointer.hover > 0.002
        pointer.x = track ? ease(pointer.x, x, POINTER_EASE, dt) : x
        pointer.y = track ? ease(pointer.y, y, POINTER_EASE, dt) : y
      }
      const fading = pointer.hover > 0.002
      pointer.hover = ease(pointer.hover, inside ? 1 : 0, 4, dt)
      if (!inside && !fading) pointer.hover = 0
      // A still image or a held frame only redraws while the glow moves.
      const animated = speed !== 0
      const moving = inside || fading || glowing
      glowing = inside || fading
      if (animated || moving) draw()
    }

    const onPointer = (event: PointerEvent) => {
      // A finger only counts while it is down. Hover events from a lifted
      // finger would leave the glow stuck where it last tapped.
      if (event.pointerType === "touch" && event.buttons === 0) return
      if (!pointer.on) {
        measurePointer()
        const box = pointerBounds!
        pointer.x = event.clientX - (box.left - window.scrollX) - root.clientLeft
        pointer.y = box.top - window.scrollY + root.clientTop + cssHeight - event.clientY
      }
      pointer.clientX = event.clientX
      pointer.clientY = event.clientY
      pointer.on = true
    }
    const onLeave = () => {
      pointer.on = false
    }
    // Lifting the finger, or the browser taking over the touch to scroll,
    // fades the glow out. The listeners are passive, so scrolling is never
    // blocked.
    const onTouchEnd = (event: PointerEvent) => {
      if (event.pointerType === "touch") pointer.on = false
    }

    // A move to a screen with another pixel ratio changes the dot size
    // without resizing the element.
    let ratioQuery: MediaQueryList | null = null
    const watchRatio = () => {
      ratioQuery?.removeEventListener("change", onRatio)
      ratioQuery = window.matchMedia(
        `(resolution: ${window.devicePixelRatio}dppx)`
      )
      ratioQuery.addEventListener("change", onRatio)
    }
    const onRatio = () => {
      resize()
      watchRatio()
    }

    // A lost context shows the CSS dots until the browser gives it back.
    const onHub = (event: "lost" | "restored") => {
      if (event === "restored") setContextKey((key) => key + 1)
      else fallBack()
    }
    hub.listeners.add(onHub)

    // The hub canvas changes hands as fields come and go. One field shows it
    // directly. Two or more each copy their rectangle into a canvas of their own.
    const member: Member = {
      detach: () => {
        hub.owner = null
        const own = copyTarget()
        if (!own) {
          fallBack()
          return
        }
        const { canvas } = target
        own.canvas.className = canvas.className
        own.canvas.style.cssText = canvas.style.cssText
        own.canvas.width = canvas.width
        own.canvas.height = canvas.height
        if (canvas.dataset.ready !== undefined) own.canvas.dataset.ready = ""
        canvas.replaceWith(own.canvas)
        target.canvas = own.canvas
        target.ctx = own.ctx
        draw()
      },
      attach: () => {
        if (stopped || !target.ctx) return
        const copy = target.canvas
        const { canvas } = hub
        canvas.className = copy.className
        if (copy.dataset.ready !== undefined) canvas.dataset.ready = ""
        else canvas.removeAttribute("data-ready")
        copy.replaceWith(canvas)
        target.canvas = canvas
        target.ctx = null
        hub.owner = member
        resize()
      },
    }
    hub.members.add(member)
    if (!target.ctx) hub.owner = member

    const resizeObserver = new ResizeObserver(resize)
    // Theme switches usually toggle a class or attribute on <html>.
    const themeObserver = new MutationObserver(schedulePaint)
    const darkQuery = window.matchMedia("(prefers-color-scheme: dark)")

    frameData.stops = resolve()
    resize()
    sync()
    watchRatio()
    resizeObserver.observe(root)
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme"],
    })
    // The root's own class or style can change `currentColor` or a CSS
    // variable in the colours, for example text-red-500 to text-blue-500.
    themeObserver.observe(root, {
      attributes: true,
      attributeFilter: ["class", "style"],
    })
    darkQuery.addEventListener("change", schedulePaint)
    reducedMotion.addEventListener("change", sync)
    document.addEventListener("visibilitychange", sync)
    window.addEventListener("pointerdown", onPointer, { passive: true })
    window.addEventListener("pointermove", onPointer, { passive: true })
    window.addEventListener("pointerup", onTouchEnd, { passive: true })
    window.addEventListener("pointercancel", onTouchEnd, { passive: true })
    document.documentElement.addEventListener("pointerleave", onLeave)

    return () => {
      syncRef.current = null
      cancelAnimationFrame(frame)
      cancelAnimationFrame(retry)
      cancelAnimationFrame(paintFrame)
      repaint.current = null
      resizeObserver.disconnect()
      themeObserver.disconnect()
      ratioQuery?.removeEventListener("change", onRatio)
      darkQuery.removeEventListener("change", schedulePaint)
      reducedMotion.removeEventListener("change", sync)
      document.removeEventListener("visibilitychange", sync)
      window.removeEventListener("pointerdown", onPointer)
      window.removeEventListener("pointermove", onPointer)
      window.removeEventListener("pointerup", onTouchEnd)
      window.removeEventListener("pointercancel", onTouchEnd)
      document.documentElement.removeEventListener("pointerleave", onLeave)
      hub.listeners.delete(onHub)
      renderer.dispose?.()
      if (hub.owner === member) hub.owner = null
      releaseHub(hub, member)
      target.canvas.remove()
    }
  }, [hasEntered, dotSize, maxDpr, contextKey])

  useEffect(() => {
    repaint.current?.()
  }, [colorKey, intensity, dither])

  const fallbackStyle: CSSProperties = {
    backgroundImage: `radial-gradient(${stops.at(-1)} 0.6px, transparent 0.9px)`,
    backgroundSize: `${3 * dotSize}px ${3 * dotSize}px`,
    maskImage:
      "radial-gradient(ellipse at 50% 70%, black, transparent 75%)",
    WebkitMaskImage:
      "radial-gradient(ellipse at 50% 70%, black, transparent 75%)",
    opacity: Math.min(1, intensity),
  }

  return (
    <div
      ref={setRoot}
      data-slot="dither"
      data-state={status === "dots" || status === "blank" ? "fallback" : status}
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]",
        className
      )}
      style={status === "dots" ? { ...style, ...fallbackStyle } : style}
      {...props}
    />
  )
}
