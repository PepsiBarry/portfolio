/**
 * 外观风格预设（第二十八轮），跟深浅色主题是两个独立的维度。
 *
 * 三选一：`'minimal'`（简约风，默认，即改造前的既有视觉）、`'tech'`
 * （科技风，固定深色调）、`'vibrant'`（科技活力风，固定浅色调）。第
 * 三十一轮起站点整体强制深色（见 src/theme.ts 顶部注释，深浅色切换入口
 * 已删除），minimal 风格的深浅色双模式令牌定义还留在 index.css 里（没有
 * 删除浅色那一半 CSS，只是不再有入口让访客切过去），tech/vibrant 这两个
 * 固定基调完全不受影响，继续各自锁死深色/浅色。tech/vibrant 为什么固定
 * 单一模式而不是各自也配一套深浅双版本，
 * 见 `FORCED_THEME` 下面的注释——简单说：两者的视觉识别度都系在一个具体的
 * 明暗基调上，做出"反过来的那一版"意义不大，还会把风格数量实质上翻倍成
 * 六套，成本收益不成比例。
 *
 * 存储位置：不像 theme.ts 那样进 localStorage 单独维护——风格偏好跟
 * "模块透明度""背景"是同一类"访客可见的站点视觉设置"，存进
 * `profileData.stylePreset`，跟着"导出配置"一起持久化、可以被 fork 者
 * 复用。缺点是没有 index.html 里那段同步防闪烁脚本（那段脚本在 React
 * 挂载前跑，读不到只有 JS bundle 加载后才能拿到的 profileData），首次
 * 加载如果用户选过非默认风格，会有一次从"简约风默认外观"到"实际风格"
 * 的切换，一次性、毫秒级——跟背景图片/视频加载的既有体验一致，不是这次
 * 新引入的问题。
 */

export type StylePreset = 'minimal' | 'tech' | 'vibrant'

export const STYLE_LABELS: Record<StylePreset, { icon: string; label: string; title: string }> = {
  minimal: { icon: '◻', label: '简约风', title: '当前：简约风（默认）。点击切换到科技风' },
  tech: { icon: '◈', label: '科技风', title: '当前：科技风（固定深色）。点击切换到科技活力风' },
  vibrant: { icon: '◆', label: '科技活力风', title: '当前：科技活力风（固定浅色）。点击切换到简约风' },
}

const PRESETS: StylePreset[] = ['minimal', 'tech', 'vibrant']

export function isStylePreset(value: unknown): value is StylePreset {
  return value === 'minimal' || value === 'tech' || value === 'vibrant'
}

export function nextStylePreset(current: StylePreset): StylePreset {
  const index = PRESETS.indexOf(current)
  return PRESETS[(index + 1) % PRESETS.length]
}

/**
 * 风格固定的深浅色基调；`null` 表示"不干涉，跟随用户自己的深浅色偏好"
 * （只有 minimal 是这样）。tech 的视觉识别度是"近黑背景 + 荧光薄荷绿"，
 * vibrant 是"浅蓝渐变 + 白色毛玻璃"——两者都不是"某个颜色令牌集合刚好
 * 支持深浅两态"，而是整套调性绑定在一个具体明暗基调上，跟 minimal 风格
 * 的深浅色是完全不同的产品决策，不适合复用同一套三态切换 UI。
 */
export function forcedThemeForStyle(style: StylePreset): 'light' | 'dark' | null {
  if (style === 'tech') return 'dark'
  if (style === 'vibrant') return 'light'
  return null
}

/** 写到 `<html data-style>` 上；minimal 时移除属性，让 CSS 自然回退到
 *  没有 `[data-style]` 覆盖时的默认令牌（也就是原有的简约风）。 */
export function applyStylePreset(style: StylePreset): void {
  const root = document.documentElement
  if (style === 'minimal') delete root.dataset.style
  else root.dataset.style = style
}
