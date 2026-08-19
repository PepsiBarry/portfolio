import { useEffect, useState } from 'react'
import {
  THEME_LABELS,
  applyTheme,
  nextPreference,
  readThemePreference,
  resolveTheme,
  watchSystemTheme,
  writeThemePreference,
  type ResolvedTheme,
  type ThemePreference,
} from '../theme'

/**
 * 主题切换按钮（第四轮）。三态循环：跟随系统 → 浅色 → 深色 → 跟随系统。
 *
 * 编辑模式的工具栏和访客模式的页面头部都会渲染它——访客也应该能按自己的
 * 习惯看这个站，这不是编辑功能。
 *
 * 图标 + 文字同时给（不是只给图标），再配一条 `title` 说明"当前是哪种模式、
 * 点一下会变成什么"：三态切换如果只有一个图标，用户很难分清"现在是浅色"
 * 和"现在跟随系统而系统恰好是浅色"这两种状态。
 */
export default function ThemeToggle({
  className = '',
  /** 外观风格锁定的深浅色（第二十八轮，见 src/stylePreset.ts）。传入时这个
   *  按钮变成只读指示器，不再响应点击——科技风/科技活力风的视觉识别度绑定
   *  在一个具体明暗基调上，允许用户在这两种风格下反向切换深浅色，会做出
   *  风格设计者没有覆盖过的颜色组合（比如科技风配浅色令牌），所以点选被
   *  上一级的 StylePresetToggle 关掉，这里只负责"不误导用户以为还能点"。 */
  lockedTheme = null,
}: { className?: string; lockedTheme?: ResolvedTheme | null }) {
  const [preference, setPreference] = useState<ThemePreference>(readThemePreference)

  // 偏好变化时写回 DOM 和 localStorage。首次挂载时 index.html 的内联脚本
  // 已经把正确的 data-theme 写上去了，这里再写一次是幂等的，为的是让
  // "React 状态"和"DOM 属性"始终是同一个真值，不用担心谁先谁后
  //
  // 风格锁定深浅色时完全跳过这两个 effect：不写 data-theme（留给
  // StylePresetToggle 那边的 effect 决定），也不订阅系统深浅色变化——
  // 否则用户系统一变，这里会把风格锁定的主题悄悄改掉。
  useEffect(() => {
    if (lockedTheme) return
    applyTheme(resolveTheme(preference), true)
    writeThemePreference(preference)
  }, [preference, lockedTheme])

  // 跟随系统时，用户在系统设置里切深浅色要实时生效，不需要刷新页面。
  // 显式选了 light/dark 的时候不响应——那是用户的明确意愿，不该被系统改掉
  useEffect(() => {
    if (lockedTheme || preference !== 'system') return
    return watchSystemTheme((systemIsDark) => applyTheme(systemIsDark ? 'dark' : 'light', true))
  }, [preference, lockedTheme])

  if (lockedTheme) {
    const label = lockedTheme === 'dark' ? '深色' : '浅色'
    return (
      <span
        title={`当前外观风格固定为${label}，深浅色切换不可用；切回"简约风"即可恢复`}
        aria-label={`当前外观风格固定为${label}`}
        className={`inline-flex min-h-[44px] cursor-not-allowed items-center rounded border border-line bg-surface px-3 py-2 text-sm text-ink-muted ${className}`}
      >
        <span aria-hidden="true">{lockedTheme === 'dark' ? '🌙' : '☀️'}</span>&nbsp;{label}（风格锁定）
      </span>
    )
  }

  const meta = THEME_LABELS[preference]

  return (
    <button
      type="button"
      onClick={() => setPreference((prev) => nextPreference(prev))}
      title={meta.title}
      aria-label={meta.title}
      className={`min-h-[44px] rounded border border-line bg-surface px-3 py-2 text-sm text-ink hover:bg-elevated ${className}`}
    >
      <span aria-hidden="true">{meta.icon}</span> {meta.label}
    </button>
  )
}
