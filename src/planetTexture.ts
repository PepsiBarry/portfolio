/**
 * 星空背景里星球的表面纹理生成（第二轮）。
 *
 * 起因：原来的星球就是三个 `radial-gradient` 纯色圆，太抽象、没有质感。
 * 这份文件负责把它们画成看得出是天体的东西：单侧光照 + 分类型表面纹理 +
 * 行星环 + 极淡噪点。
 *
 * ===== 性能（这是本文件最重要的约束）=====
 *
 * **纹理只在第一次用到时渲染一次，之后永远只是贴图。** 具体三条保证：
 *
 * 1. `getPlanetTexture()` 按 spec.id 记忆化到模块级 Map。同一个 id 第二次
 *    调用直接返回上次那张离屏 canvas，不重新绘制——组件重挂载、React
 *    StrictMode 的双调用、切走背景再切回来，都不会触发第二次生成。
 * 2. 噪点是一张 64x64 的 tile，模块级只生成一次，三颗星球共用，用
 *    `createPattern` 平铺。**绝对不是**每颗星球各自逐像素随机一遍，更不是
 *    每帧重新生成。
 * 3. 星球的漂移动画是 CSS `transform` 关键帧（见 index.css 的
 *    `bg-planet-drift-*`），由合成器执行，**每帧的 JS 工作量是 0**——
 *    没有 requestAnimationFrame 循环，没有逐帧重绘。组件那边只在挂载时
 *    调一次 `drawImage` 把这张离屏 canvas 贴到 DOM 里的 canvas 上。
 *
 * 也就是说这一轮给背景增加的运行时开销是"一次性几十毫秒的初始化"，稳态
 * 开销跟改之前的纯 CSS 版本完全一样。
 *
 * ===== 随机性 =====
 *
 * 全部随机数来自固定种子的 LCG（`makeRandom`），跟 AnimatedBackground 里
 * 星点用的是同一套路子。刷新页面星球长得一模一样，不会每次都变——这既是
 * 需求，也是避免"组件一重渲染星球就换张脸"的必要条件。
 *
 * ===== 视觉约束 =====
 *
 * 星球始终是背景，不能喧宾夺主。调色板整体压暗压灰，并且所有星球统一乘
 * 一个偏低的不透明度 `PLANET_OPACITY`——宁可淡一点也不要抢眼。要整体调
 * 亮/调暗只改这一个常量。
 */

/** 星球整体不透明度。偏低是有意的：前景的文字和模块必须始终清晰可读，
 *  星球再好看也只是背景。想让星球更明显就调大这个值，一处生效。 */
export const PLANET_OPACITY = 0.5

/**
 * 光源方向（单位向量，指向"光来的方向"）。左上方来光，所有星球共用同一个
 * 方向——同一片星空里几颗星球各照各的方向会立刻显得假。
 */
const LIGHT = { x: -0.58, y: -0.62 }

export type PlanetKind = 'gas' | 'rocky' | 'icy'

export interface PlanetRing {
  /** 环的内/外半径，单位是星球半径的倍数 */
  innerScale: number
  outerScale: number
  /** 环面倾斜造成的纵向压缩比（1 = 正对着看的正圆，0 = 完全侧视看不见） */
  tilt: number
}

export interface PlanetSpec {
  id: string
  kind: PlanetKind
  /** 星球本体半径（css px） */
  radius: number
  /** 表面配色：deep 背光/暗部，mid 主色，light 受光面 */
  palette: { deep: string; mid: string; light: string }
  ring?: PlanetRing
  seed: number
}

/**
 * 三颗星球的定义。一颗气态巨行星（带环）、一颗岩质行星、一颗冰质行星，
 * 正好覆盖三种表面纹理，互相之间一眼能看出不是同一颗。
 * 位置/漂移动画在 index.css 里（.planet-1 / .planet-2 / .planet-3）。
 */
export const PLANETS: PlanetSpec[] = [
  {
    id: 'planet-1',
    kind: 'gas',
    radius: 74,
    palette: { deep: '#1b1b3f', mid: '#4f4f9e', light: '#9aa3e8' },
    // 带环的那颗（需求 2-3）。倾斜比 0.3 左右最像土星那种"斜着看过去"的角度
    ring: { innerScale: 1.32, outerScale: 1.95, tilt: 0.3 },
    seed: 771102,
  },
  {
    id: 'planet-2',
    kind: 'rocky',
    radius: 45,
    palette: { deep: '#2b1436', mid: '#7a4a86', light: '#d0a6dc' },
    seed: 190853,
  },
  {
    id: 'planet-3',
    kind: 'icy',
    radius: 29,
    palette: { deep: '#0d3a3a', mid: '#2f8b86', light: '#a8ece4' },
    seed: 640217,
  },
]

/* ===================== 通用小工具 ===================== */

/** 固定种子的线性同余伪随机数（0~1）。只用来生成视觉噪点，不需要密码学强度 */
function makeRandom(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function hexToRgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16)
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
}

/** 两个十六进制色按 t 线性混合，alpha 默认不透明 */
function mix(a: string, b: string, t: number, alpha = 1): string {
  const [ar, ag, ab] = hexToRgb(a)
  const [br, bg, bb] = hexToRgb(b)
  const r = Math.round(ar + (br - ar) * t)
  const g = Math.round(ag + (bg - ag) * t)
  const bl = Math.round(ab + (bb - ab) * t)
  return `rgba(${r},${g},${bl},${alpha})`
}

/* ===================== 噪点 tile（三颗星球共用，只生成一次）===================== */

let noiseTile: HTMLCanvasElement | null = null

/**
 * 64x64 的极淡噪点 tile。整份模块只生成一次，三颗星球用 createPattern 平铺
 * 复用——不逐星球逐像素重算，更不逐帧重算（见文件头"性能"一节）。
 * alpha 上限只有 22/255，叠上去几乎看不出颗粒，只是让纯色表面不那么"塑料"。
 */
function getNoiseTile(): HTMLCanvasElement {
  if (noiseTile) return noiseTile
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  const image = ctx.createImageData(size, size)
  const rand = makeRandom(20260816)
  for (let i = 0; i < image.data.length; i += 4) {
    const n = rand()
    const bright = n > 0.5
    image.data[i] = bright ? 255 : 0
    image.data[i + 1] = bright ? 255 : 0
    image.data[i + 2] = bright ? 255 : 0
    // 离 0.5 越远越明显，整体压在很低的 alpha 上
    image.data[i + 3] = Math.round(Math.abs(n - 0.5) * 2 * 22)
  }
  ctx.putImageData(image, 0, 0)
  noiseTile = canvas
  return canvas
}

/* ===================== 纹理生成（记忆化）===================== */

const textureCache = new Map<string, HTMLCanvasElement>()

/**
 * 拿到某颗星球的离屏纹理 canvas。第一次调用真的绘制，之后同一个 id 直接
 * 返回缓存那张，不重绘——调用方每帧/每次渲染调用都是安全的（但实际上
 * 调用方只在挂载时调一次，见 AnimatedBackground.tsx）。
 */
export function getPlanetTexture(spec: PlanetSpec): HTMLCanvasElement {
  const cached = textureCache.get(spec.id)
  if (cached) return cached
  const canvas = renderPlanet(spec)
  textureCache.set(spec.id, canvas)
  return canvas
}

/** 纹理 canvas 的像素尺寸（含行星环占的额外空间），组件用它来定 DOM 尺寸 */
export function planetTextureSize(spec: PlanetSpec): { width: number; height: number } {
  const r = spec.radius
  const ringOuter = spec.ring ? r * spec.ring.outerScale : r
  const halfW = Math.ceil(ringOuter) + 2
  const halfH = Math.ceil(Math.max(r, ringOuter * (spec.ring?.tilt ?? 1))) + 2
  return { width: halfW * 2, height: halfH * 2 }
}

function renderPlanet(spec: PlanetSpec): HTMLCanvasElement {
  const { width, height } = planetTextureSize(spec)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas

  const cx = width / 2
  const cy = height / 2
  const r = spec.radius
  const rand = makeRandom(spec.seed)

  // 环的分带只算一次，前后两半共用同一份——同一圈环在星球前面和后面必须
  // 是同一条带、同一条缝，各自随机会当场露馅（缝对不上）
  const ringBands = spec.ring ? buildRingBands(spec.ring, r, rand) : []

  // 1) 行星环的"后半段"——先画，等会儿星球本体盖上去就自然被遮住了。
  //    环面倾斜之后，远离视点的那半段在画面上位于星球中心线**上方**，
  //    所以按 y < cy 裁剪出来的就是后半段（需求 2-3 的前后遮挡关系）。
  if (spec.ring) drawRingHalf(ctx, cx, cy, spec.ring, ringBands, 'back')

  // 2) 星球本体：底色 -> 表面纹理 -> 噪点 -> 光照，全部裁剪在圆内
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.clip()

  ctx.fillStyle = spec.palette.mid
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2)

  if (spec.kind === 'gas') drawGasBands(ctx, cx, cy, r, spec.palette, rand)
  else if (spec.kind === 'rocky') drawCraters(ctx, cx, cy, r, spec.palette, rand)
  else drawIceSurface(ctx, cx, cy, r, spec.palette, rand)

  drawNoise(ctx, cx, cy, r)
  drawLighting(ctx, cx, cy, r)

  ctx.restore()

  // 3) 行星环的"前半段"：盖在星球上面（y > cy 那一半）
  if (spec.ring) drawRingHalf(ctx, cx, cy, spec.ring, ringBands, 'front')

  return canvas
}

/* ===================== 单侧光照（需求 2-1）===================== */

/**
 * 光照分两层叠加，都是径向渐变，**没有任何硬边**：
 *
 * 1. 主光照：渐变中心放在受光点（圆心朝光源方向偏 0.42r），近处叠一层白光、
 *    远处逐渐叠黑。半径故意给到 1.6r（比星球本身大不少），让"亮 -> 中性 ->
 *    暗"这个过渡拉得足够长，明暗交界处是柔和过渡而不是一条线。
 * 2. 边缘暗化（limb darkening）：以圆心为中心、只在最外圈那一小段加深，
 *    这是真实天体照片里球体感的主要来源，缺了它再好的纹理也像贴纸。
 */
function drawLighting(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  const lx = cx + LIGHT.x * r * 0.42
  const ly = cy + LIGHT.y * r * 0.42

  const main = ctx.createRadialGradient(lx, ly, r * 0.05, lx, ly, r * 1.6)
  main.addColorStop(0, 'rgba(255,255,255,0.30)')
  main.addColorStop(0.28, 'rgba(255,255,255,0.10)')
  main.addColorStop(0.46, 'rgba(255,255,255,0)')
  main.addColorStop(0.68, 'rgba(0,0,0,0.30)')
  main.addColorStop(1, 'rgba(0,0,0,0.80)')
  ctx.fillStyle = main
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2)

  const limb = ctx.createRadialGradient(cx, cy, r * 0.74, cx, cy, r)
  limb.addColorStop(0, 'rgba(0,0,0,0)')
  limb.addColorStop(1, 'rgba(0,0,0,0.38)')
  ctx.fillStyle = limb
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2)
}

/* ===================== 噪点（需求 2-4）===================== */

function drawNoise(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  const pattern = ctx.createPattern(getNoiseTile(), 'repeat')
  if (!pattern) return
  ctx.save()
  ctx.globalAlpha = 0.5
  ctx.fillStyle = pattern
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2)
  ctx.restore()
}

/* ===================== 气态巨行星：水平条带（需求 2-2）===================== */

/**
 * 深浅交替的水平条带。条带的上下边界不是直线：每条边界的 y 由两个不同频率
 * 的正弦叠加而成（相位、振幅都取自种子随机数），沿 x 方向轻微起伏——真实的
 * 气态行星条带是湍流边界，画成笔直的横线会立刻显得是几何图形而不是天体。
 */
function drawGasBands(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  palette: PlanetSpec['palette'],
  rand: () => number,
) {
  const bandCount = 11
  const bandH = (r * 2) / bandCount
  const left = cx - r
  const right = cx + r

  for (let i = 0; i < bandCount; i++) {
    const top = cy - r + i * bandH
    // 深浅交替，同时叠一点随机差异，免得看上去是规整的斑马线
    const t = (i % 2 === 0 ? 0.62 : 0.3) + (rand() - 0.5) * 0.18
    ctx.fillStyle = mix(palette.deep, palette.light, Math.min(Math.max(t, 0), 1))

    const amp1 = bandH * (0.16 + rand() * 0.22)
    const amp2 = bandH * (0.08 + rand() * 0.14)
    const freq1 = (1.2 + rand() * 1.6) / r
    const freq2 = (3.1 + rand() * 2.4) / r
    const phase1 = rand() * Math.PI * 2
    const phase2 = rand() * Math.PI * 2
    const wobble = (x: number) =>
      Math.sin(x * freq1 * Math.PI + phase1) * amp1 + Math.sin(x * freq2 * Math.PI + phase2) * amp2

    ctx.beginPath()
    // 上边界从左到右
    for (let x = left; x <= right; x += 4) {
      const y = top + wobble(x)
      if (x === left) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    // 下边界从右回到左（相位错开一点，上下边界不会平行移动）
    for (let x = right; x >= left; x -= 4) {
      ctx.lineTo(x, top + bandH + wobble(x + r * 0.7))
    }
    ctx.closePath()
    ctx.fill()
  }
}

/* ===================== 岩质行星：环形坑（需求 2-2）===================== */

/**
 * 大小不一的环形坑，靠明暗对比做出立体感。
 *
 * 方向容易搞反，记一下：光从左上来，坑是**凹**的碗状，所以坑内壁靠近光源
 * 那一侧（左上内壁）朝向的是右下方，是背光的、暗；远离光源那一侧（右下
 * 内壁）反而受光、亮。跟星球整体的明暗方向正好相反——这正是"凹"和"凸"在
 * 二维图像里唯一的区别，画反了整颗星球会看起来长满疙瘩而不是坑。
 * 另外在坑的左上外沿加一小段亮弧（隆起的坑缘受光），进一步强化凹陷感。
 */
function drawCraters(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  palette: PlanetSpec['palette'],
  rand: () => number,
) {
  // 先铺一层大尺度的明暗斑块，避免底色过于均匀
  for (let i = 0; i < 7; i++) {
    const a = rand() * Math.PI * 2
    const d = Math.sqrt(rand()) * r
    const patchR = r * (0.22 + rand() * 0.3)
    const g = ctx.createRadialGradient(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 0, cx + Math.cos(a) * d, cy + Math.sin(a) * d, patchR)
    g.addColorStop(0, mix(palette.mid, rand() > 0.5 ? palette.light : palette.deep, 0.32))
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2)
  }

  const craterCount = 16
  for (let i = 0; i < craterCount; i++) {
    // 极坐标 + sqrt 保证在圆面上均匀分布（直接用 rand()*r 会往圆心堆）
    const angle = rand() * Math.PI * 2
    const dist = Math.sqrt(rand()) * r * 0.94
    const x = cx + Math.cos(angle) * dist
    const y = cy + Math.sin(angle) * dist
    const cr = r * (0.05 + rand() * 0.13)

    // 坑内：左上暗、右下亮（凹陷）
    const g = ctx.createLinearGradient(x + LIGHT.x * cr, y + LIGHT.y * cr, x - LIGHT.x * cr, y - LIGHT.y * cr)
    g.addColorStop(0, 'rgba(0,0,0,0.34)')
    g.addColorStop(0.5, 'rgba(0,0,0,0.08)')
    g.addColorStop(1, 'rgba(255,255,255,0.16)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, cr, 0, Math.PI * 2)
    ctx.fill()

    // 坑缘朝光那一侧的亮弧
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'
    ctx.lineWidth = Math.max(0.8, cr * 0.14)
    ctx.beginPath()
    const rimAngle = Math.atan2(LIGHT.y, LIGHT.x)
    ctx.arc(x, y, cr * 1.02, rimAngle - 1.0, rimAngle + 1.0)
    ctx.stroke()
  }
}

/* ===================== 冰质行星：极地冰盖 + 裂纹（需求 2-2）===================== */

function drawIceSurface(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  palette: PlanetSpec['palette'],
  rand: () => number,
) {
  // 极地冰盖：南北各一片，边界同样做正弦扰动，不是一条直线切过去。
  // 北极片大一些、南极片小一些，两极完全对称反而显得假。
  drawPolarCap(ctx, cx, cy, r, rand, 'north', 0.46)
  drawPolarCap(ctx, cx, cy, r, rand, 'south', 0.3)

  // 细裂纹：从随机起点出发的随机游走折线，方向每步只轻微偏转，
  // 看起来像冰面开裂而不是随手涂的线
  const crackCount = 14
  ctx.lineCap = 'round'
  for (let i = 0; i < crackCount; i++) {
    const angle0 = rand() * Math.PI * 2
    const dist = Math.sqrt(rand()) * r * 0.9
    let x = cx + Math.cos(angle0) * dist
    let y = cy + Math.sin(angle0) * dist
    let dir = rand() * Math.PI * 2
    const steps = 4 + Math.floor(rand() * 6)
    const step = r * (0.08 + rand() * 0.1)

    ctx.strokeStyle = rand() > 0.45 ? 'rgba(8,40,52,0.26)' : mix(palette.light, palette.deep, 0.25, 0.3)
    ctx.lineWidth = Math.max(0.6, r * 0.018)
    ctx.beginPath()
    ctx.moveTo(x, y)
    for (let s = 0; s < steps; s++) {
      dir += (rand() - 0.5) * 0.9
      x += Math.cos(dir) * step
      y += Math.sin(dir) * step
      ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
}

function drawPolarCap(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  rand: () => number,
  pole: 'north' | 'south',
  extent: number,
) {
  const sign = pole === 'north' ? -1 : 1
  const edgeY = cy + sign * r * (1 - extent)
  const amp = r * (0.05 + rand() * 0.05)
  const freq = (2.4 + rand() * 2.2) / r
  const phase = rand() * Math.PI * 2

  const g = ctx.createLinearGradient(0, cy + sign * r, 0, edgeY)
  g.addColorStop(0, 'rgba(238,250,255,0.72)')
  g.addColorStop(0.55, 'rgba(226,246,255,0.4)')
  g.addColorStop(1, 'rgba(226,246,255,0)')
  ctx.fillStyle = g

  ctx.beginPath()
  ctx.moveTo(cx - r, cy + sign * r)
  for (let x = cx - r; x <= cx + r; x += 4) {
    ctx.lineTo(x, edgeY + Math.sin(x * freq * Math.PI + phase) * amp)
  }
  ctx.lineTo(cx + r, cy + sign * r)
  ctx.closePath()
  ctx.fill()
}

/* ===================== 行星环（需求 2-3）===================== */

interface RingBand {
  inner: number
  outer: number
  alpha: number
}

/**
 * 环的分带：若干条同心细环，透明度取自种子随机数，其中约三成会落到很低的
 * 值上，自然形成几条接近透明的"缝"（真实土星环也是这样一圈圈带缝的）。
 * 单独算出来是为了让前后两半共用同一份——见 renderPlanet 里的调用注释。
 */
function buildRingBands(ring: PlanetRing, r: number, rand: () => number): RingBand[] {
  const bandCount = 9
  const bands: RingBand[] = []
  for (let i = 0; i < bandCount; i++) {
    const span = ring.outerScale - ring.innerScale
    const n = rand()
    bands.push({
      inner: r * (ring.innerScale + (span * i) / bandCount),
      outer: r * (ring.innerScale + (span * (i + 1)) / bandCount),
      alpha: n < 0.3 ? 0.03 + n * 0.1 : 0.16 + n * 0.26,
    })
  }
  return bands
}

/**
 * 画行星环的一半。`half='back'` 只画中心线以上（远离视点、被星球挡住的
 * 那半段），`half='front'` 只画中心线以下（盖在星球前面的那半段）——调用
 * 顺序是 back -> 星球本体 -> front，遮挡关系就自然正确了，不需要额外的
 * 深度判断。倾斜椭圆正好在最左最右两点穿过中心线，按 y 切一刀是精确的。
 */
function drawRingHalf(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  ring: PlanetRing,
  bands: RingBand[],
  half: 'back' | 'front',
) {
  ctx.save()
  ctx.beginPath()
  if (half === 'back') ctx.rect(0, 0, ctx.canvas.width, cy)
  else ctx.rect(0, cy, ctx.canvas.width, ctx.canvas.height - cy)
  ctx.clip()

  for (const band of bands) {
    // 后半段整体再暗一点：它在星球背后、离光源更远，也帮助前后两段区分开
    const dim = half === 'back' ? 0.55 : 1
    ctx.fillStyle = `rgba(214,206,190,${(band.alpha * dim).toFixed(3)})`
    ctx.beginPath()
    ctx.ellipse(cx, cy, band.outer, band.outer * ring.tilt, 0, 0, Math.PI * 2)
    ctx.ellipse(cx, cy, band.inner, band.inner * ring.tilt, 0, 0, Math.PI * 2)
    ctx.fill('evenodd')
  }
  ctx.restore()
}
