import { useEffect, useRef, useState } from 'react'

/**
 * 预设动画背景：type "animated" 时渲染，value 是某个预设的 id
 * （预设列表见 src/backgroundPresets.ts）。
 * 5 款预设，风格偏简洁（个人作品集，不是游戏网站）：
 *   - gradient-flow / floating-shapes / aurora / waves 四款用纯 CSS
 *     animation 实现（性能开销小，具体 keyframes 在 src/index.css），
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
    case 'gradient-flow':
    default:
      return <div className={`${base} bg-anim-gradient-flow ${pausedClass}`} />
  }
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

    let rafId: number
    let running = true
    const tick = () => {
      if (!running) return
      if (!document.hidden) {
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
      }
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)

    return () => {
      running = false
      cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
    }
  }, [reducedMotion])

  return <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 -z-10" />
}
