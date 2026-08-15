import { useEffect, useState } from 'react'
import {
  THEME_LABELS,
  applyTheme,
  nextPreference,
  readThemePreference,
  resolveTheme,
  watchSystemTheme,
  writeThemePreference,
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
export default function ThemeToggle({ className = '' }: { className?: string }) {
  const [preference, setPreference] = useState<ThemePreference>(readThemePreference)

  // 偏好变化时写回 DOM 和 localStorage。首次挂载时 index.html 的内联脚本
  // 已经把正确的 data-theme 写上去了，这里再写一次是幂等的，为的是让
  // "React 状态"和"DOM 属性"始终是同一个真值，不用担心谁先谁后
  useEffect(() => {
    applyTheme(resolveTheme(preference), true)
    writeThemePreference(preference)
  }, [preference])

  // 跟随系统时，用户在系统设置里切深浅色要实时生效，不需要刷新页面。
  // 显式选了 light/dark 的时候不响应——那是用户的明确意愿，不该被系统改掉
  useEffect(() => {
    if (preference !== 'system') return
    return watchSystemTheme((systemIsDark) => applyTheme(systemIsDark ? 'dark' : 'light', true))
  }, [preference])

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
