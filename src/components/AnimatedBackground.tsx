import { useEffect, useRef, useState } from 'react'
import { PLANETS, PLANET_OPACITY, getPlanetTexture, planetTextureSize, type PlanetSpec } from '../planetTexture'

/**
 * 预设动画背景：type "animated" 时渲染，value 是某个预设的 id
 * （预设列表见 src/backgroundPresets.ts）。
 * 6 款预设，风格偏简洁（个人作品集，不是游戏网站）：
 *   - gradient-flow / floating-shapes / aurora / waves / starry-space 五款
 *     用纯 CSS animation 实现（性能开销小，具体 keyframes 在 src/index.css），
 *   - particles（粒子飘浮）纯 CSS 很难做出自然的随机漂移感，用 canvas +
 *     requestAnimationFrame 实现，是唯一"CSS 做不到才用 canvas"的例外。
 *
 * 两条硬性规则，两种实现方式分别落实：
 *   1. prefers-reduced-motion: reduce 时降级成静止画面——CSS 预设靠
 *      index.css 里的 @media 查询直接把 animation 关掉；canvas 预设没有
 *      CSS 动画可关，改成不启动 requestAnimationFrame 循环，只画一帧静止
 *      画面。
 *   2. 标签页切到后台（document.hidden）时暂停——CSS 预设靠这里监听
 *      visibilitychange 事件、给外层容器加/去掉 .bg-anim-paused 这个
 *      class（配合 index.css 里 animation-play-state:paused 的规则）；
 *      canvas 预设直接在 requestAnimationFrame 循环里判断 document.hidden，
 *      跳过重绘，做法跟 CanvasModule 里 GIF 动画重绘循环是同一个模式
 *      （见 CanvasModule.tsx EditableImage 的注释）。
 */

function usePageHidden(): boolean {
  const [hidden, setHidden] = useState(() => document.hidden)
  useEffect(() => {
    const handler = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', handler)
    return () => document.removeEventListener('visibilitychange', handler)
  }, [])
  return hidden
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const handler = () => setReduced(mq.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])
  return reduced
}

/**
 * 星空背景的星点：位置/大小/闪烁节奏都需要随机，但**不能**每次渲染都重新
 * 随机——那样组件一重渲染星星就会整体跳一次位置。用一个固定种子的伪随机
 * 数列在模块加载时算一次（LCG，够用于生成视觉噪点，不需要密码学强度），
 * 结果既是随机分布的、又在整个会话里稳定不变，刷新页面也是同一份星图。
 */
const STAR_COUNT = 70
const STARS = (() => {
  let seed = 20240611
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
  return Array.from({ length: STAR_COUNT }, () => ({
    left: `${rand() * 100}%`,
    top: `${rand() * 100}%`,
    size: `${1 + rand() * 2}px`,
    // 错开每颗星的起始时间和周期，避免所有星星同步闪烁（那样会像整屏在呼吸）
    delay: `${rand() * -6}s`,
    duration: `${3 + rand() * 4}s`,
  }))
})()

interface AnimatedBackgroundProps {
  presetId: string
}

export default function AnimatedBackground({ presetId }: AnimatedBackgroundProps) {
  const pageHidden = usePageHidden()
  const reducedMotion = usePrefersReducedMotion()
  const pausedClass = pageHidden ? 'bg-anim-paused' : ''

  if (presetId === 'particles') {
    return <ParticlesBackground reducedMotion={reducedMotion} />
  }

  const base = 'pointer-events-none fixed inset-0 -z-10 overflow-hidden'

  switch (presetId) {
    case 'floating-shapes':
      return (
        <div className={`${base} bg-anim-shapes ${pausedClass}`}>
          <div className="shape shape-1" />
          <div className="shape shape-2" />
          <div className="shape shape-3" />
        </div>
      )
    case 'aurora':
      return (
        <div className={`${base} bg-anim-aurora ${pausedClass}`}>
          <div className="layer" />
        </div>
      )
    case 'waves':
      return (
        <div className={`${base} bg-anim-waves ${pausedClass}`}>
          <div className="wave" />
        </div>
      )
    case 'starry-space':
      return (
        <div className={`${base} bg-anim-starry ${pausedClass}`}>
          {STARS.map((star, i) => (
            <span
              key={i}
              className="star"
              style={{
                left: star.left,
                top: star.top,
                width: star.size,
                height: star.size,
                animationDelay: star.delay,
                animationDuration: star.duration,
              }}
            />
          ))}
          {PLANETS.map((spec) => (
            <PlanetSprite key={spec.id} spec={spec} />
          ))}
        </div>
      )
    case 'gradient-flow':
    default:
      return <div className={`${base} bg-anim-gradient-flow ${pausedClass}`} />
  }
}

/**
 * 星空背景里的一颗星球（第二轮）。
 *
 * 纹理（光照 / 表面 / 行星环 / 噪点）全部由 src/planetTexture.ts 在离屏
 * canvas 上生成，**只在挂载时贴一次图**，之后这个组件不做任何绘制工作：
 * 漂移是 CSS transform 关键帧（.planet-1/2/3 上的 animation），由合成器
 * 执行，每帧的 JS 工作量是 0，没有 requestAnimationFrame 循环。
 *
 * 因此 prefers-reduced-motion 降级和"标签页切后台暂停"这两条也不用单独
 * 处理——它们本来就是靠 index.css 里的 @media 查询和 .bg-anim-paused 关
 * CSS 动画实现的，对 canvas 元素一样生效（选择器认的是 .planet 这个 class）。
 *
 * 用 <canvas> + drawImage 而不是把纹理转成 data URL 塞进 background-image：
 * 少一次 base64 编码 + 一次解码，纹理本来就是现成的位图，直接贴过去最省事。
 */
function PlanetSprite({ spec }: { spec: PlanetSpec }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { width, height } = planetTextureSize(spec)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    // getPlanetTexture 内部按 id 记忆化，重挂载不会重新生成纹理，
    // 这里只是一次位图拷贝
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(getPlanetTexture(spec), 0, 0)
  }, [spec])

  return (
    <canvas
      ref={ref}
      className={`planet ${spec.id}`}
      width={width}
      height={height}
      style={{ width, height, opacity: PLANET_OPACITY }}
    />
  )
}

interface Particle {
  x: number
  y: number
  r: number
  vx: number
  vy: number
  o: number
}

/** 粒子飘浮：一批小圆点缓慢向上漂移，从画布顶部飘出后从底部重新出现，水平方向轻微漂移并循环 */
function ParticlesBackground({ reducedMotion }: { reducedMotion: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    const resize = () => {
      canvas.width = window.innerWidth
      canvas.height = window.innerHeight
    }
    resize()
    window.addEventListener('resize', resize)

    const PARTICLE_COUNT = 46
    const particles: Particle[] = Array.from({ length: PARTICLE_COUNT }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: 1 + Math.random() * 2.5,
      vx: (Math.random() - 0.5) * 0.15,
      vy: -0.08 - Math.random() * 0.18,
      o: 0.25 + Math.random() * 0.45,
    }))

    const paint = () => {
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.fillStyle = '#7dd3fc'
      for (const p of particles) {
        ctx.globalAlpha = p.o
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
    }

    // prefers-reduced-motion：只画一帧静止画面，不启动持续动画循环
    if (reducedMotion) {
      paint()
      return () => window.removeEventListener('resize', resize)
    }

    /**
     * 标签页切到后台时**彻底停掉** rAF 循环，切回来再重新启动（第七轮）。
     *
     * 原来的写法是循环照跑、只是在里面判断 document.hidden 跳过重绘。那样
     * 每一帧仍然要唤醒一次 JS。改成在 visibilitychange 里 cancel/restart，
     * 后台期间连回调都不排队——笔记本上少一个空转的定时唤醒源，对电量是
     * 实打实的差别。
     */
    let rafId: number | null = null
    let running = true

    const tick = () => {
      if (!running) return
      for (const p of particles) {
        p.x += p.vx
        p.y += p.vy
        if (p.y < -10) {
          p.y = canvas.height + 10
          p.x = Math.random() * canvas.width
        }
        if (p.x < -10) p.x = canvas.width + 10
        if (p.x > canvas.width + 10) p.x = -10
      }
      paint()
      rafId = requestAnimationFrame(tick)
    }

    const start = () => {
      if (rafId === null && running) rafId = requestAnimationFrame(tick)
    }
    const stop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId)
        rafId = null
      }
    }
    const onVisibility = () => (document.hidden ? stop() : start())

    document.addEventListener('visibilitychange', onVisibility)
    if (!document.hidden) start()
    else paint() // 后台加载时先画一帧静止画面，切回前台不会是空白

    return () => {
      running = false
      stop()
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('resize', resize)
    }
  }, [reducedMotion])

  return <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 -z-10" />
}
