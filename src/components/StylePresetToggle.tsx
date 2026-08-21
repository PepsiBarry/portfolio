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
 * → 简约风，图标+文字+title 的交互模式。这是受控组件——风格偏好存在
 * `profileData.stylePreset` 里，要跟着"导出配置"一起持久化，不能像
 * （已废弃的）深浅色主题那样自己攥着 localStorage 状态。
 *
 * 编辑模式工具栏和访客模式页面头部都渲染它——这是视觉偏好，不是编辑
 * 功能。第三十一轮起旁边不再有 ThemeToggle（站点强制深色，深浅色切换
 * 入口已删除，见 src/theme.ts 顶部注释），这个组件本身不受影响、照常
 * 工作。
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
    // 还原——现在“用户的深浅色偏好”永远是 dark（站点强制深色，没有别的
    // 值可能存在），resolveTheme(readThemePreference()) 直接算出来就是它，
    // 不用再靠一个专门的开关组件在切换回来时补写这一下。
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
