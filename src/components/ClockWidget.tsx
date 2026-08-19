import { useEffect, useState } from 'react'

/**
 * "时钟"小组件（第十七轮新增）。指针式模拟时钟，实时走动——成本很低
 * （一个 1 秒的 `setInterval` 只驱动这一个小组件自己的 SVG 重绘，不涉及
 * Konva/画布重排），比静态展示更有"活的小组件"的观感，所以选了实时版。
 *
 * 技术选型、`accentColor` 的"跟随主题 vs 用户指定"规则跟 `CalendarWidget.tsx`
 * 完全一致，注释不重复——两个组件是同一批加的，说明写在那边。
 */

interface ClockWidgetProps {
  accentColor?: string
  width?: number
  height?: number
}

const TICK_MS = 1000

export default function ClockWidget({ accentColor, width = 200, height = 170 }: ClockWidgetProps) {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), TICK_MS)
    return () => window.clearInterval(timer)
  }, [])

  const cx = width / 2
  const cy = height / 2
  const radius = Math.min(width, height) / 2 - 10

  const seconds = now.getSeconds()
  const minutes = now.getMinutes()
  const hours = now.getHours() % 12

  const secondAngle = (seconds / 60) * 360
  const minuteAngle = ((minutes + seconds / 60) / 60) * 360
  const hourAngle = ((hours + minutes / 60) / 12) * 360

  const handEnd = (angleDeg: number, length: number) => {
    const rad = (angleDeg - 90) * (Math.PI / 180)
    return { x: cx + Math.cos(rad) * length, y: cy + Math.sin(rad) * length }
  }

  const hourEnd = handEnd(hourAngle, radius * 0.5)
  const minuteEnd = handEnd(minuteAngle, radius * 0.72)
  const secondEnd = handEnd(secondAngle, radius * 0.82)

  const accent = accentColor || 'var(--accent)'

  const timeLabel = now.toLocaleTimeString('zh-CN', { hour12: false })

  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`当前时间：${timeLabel}`} style={{ width, height }}>
      <circle cx={cx} cy={cy} r={radius} fill="var(--bg-elevated)" stroke="var(--border-strong)" strokeWidth="2" />
      {Array.from({ length: 12 }, (_, i) => {
        const angle = (i / 12) * 360
        const outer = handEnd(angle, radius - 4)
        const inner = handEnd(angle, radius - (i % 3 === 0 ? 12 : 8))
        return (
          <line
            key={i}
            x1={inner.x}
            y1={inner.y}
            x2={outer.x}
            y2={outer.y}
            stroke="var(--text-secondary)"
            strokeWidth={i % 3 === 0 ? 2 : 1}
            strokeLinecap="round"
          />
        )
      })}
      <line x1={cx} y1={cy} x2={hourEnd.x} y2={hourEnd.y} stroke="var(--text-primary)" strokeWidth="3" strokeLinecap="round" />
      <line x1={cx} y1={cy} x2={minuteEnd.x} y2={minuteEnd.y} stroke="var(--text-primary)" strokeWidth="2" strokeLinecap="round" />
      <line x1={cx} y1={cy} x2={secondEnd.x} y2={secondEnd.y} stroke={accent} strokeWidth="1.4" strokeLinecap="round" />
      <circle cx={cx} cy={cy} r="3.5" fill={accent} />
    </svg>
  )
}
