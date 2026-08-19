import { useEffect } from 'react'
import { applyTheme, readThemePreference, resolveTheme } from '../theme'
import {
  STYLE_LABELS,
  applyStylePreset,
  forcedThemeForStyle,
  nextStylePreset,
  type StylePreset,
} from '../stylePreset'

/**
 * 外观风格切换按钮（第二十八轮）。三态循环：简约风 → 科技风 → 科技活力风
 * → 简约风，跟 ThemeToggle 是同一个交互模式（图标+文字+title），但这个
 * 是受控组件——风格偏好存在 `profileData.stylePreset` 里，要跟着"导出
 * 配置"一起持久化，不能像深浅色主题那样自己攥着 localStorage 状态。
 *
 * 编辑模式工具栏和访客模式页面头部都渲染它，紧挨着 ThemeToggle——这是
 * 视觉偏好，不是编辑功能，跟深浅色主题同一条原则。
 */
export default function StylePresetToggle({
  value,
  onChange,
  className = '',
}: {
  value: StylePreset
  onChange: (style: StylePreset) => void
  className?: string
}) {
  useEffect(() => {
    applyStylePreset(value)
    const forced = forcedThemeForStyle(value)
    // 风格固定深浅色时直接应用；回到简约风（forced 为 null）时要把 data-theme
    // 还原成用户自己存的深浅色偏好，而不是停留在上一个风格临时锁定的那个值——
    // ThemeToggle 在 lockedTheme 解除后不会自己补这一下（它的 effect 只在
    // preference 变化时触发，切风格不会动 preference）。
    applyTheme(forced ?? resolveTheme(readThemePreference()), true)
  }, [value])

  const meta = STYLE_LABELS[value]

  return (
    <button
      type="button"
      onClick={() => onChange(nextStylePreset(value))}
      title={meta.title}
      aria-label={meta.title}
      className={`min-h-[44px] rounded border border-line bg-surface px-3 py-2 text-sm text-ink hover:bg-elevated ${className}`}
    >
      <span aria-hidden="true">{meta.icon}</span> {meta.label}
    </button>
  )
}
