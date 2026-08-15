/**
 * 预设动画背景的元数据（id/展示名/面板里用的小色块预览）。单独放一个文件
 * 而不是跟 AnimatedBackground 组件写在一起——纯数据没有 JSX，符合项目里
 * "组件文件只导出组件"的惯例，也让 Vite 的 Fast Refresh 对组件文件生效
 * （同一个文件既导出组件又导出普通常量会让 Fast Refresh 退化成整页刷新）。
 */

export interface AnimatedBackgroundPreset {
  id: string
  label: string
  /** 面板里预设按钮用的小色块预览，不追求跟实际动画完全一致，只是给用户一个大致印象 */
  swatch: string
}

export const ANIMATED_BACKGROUND_PRESETS: AnimatedBackgroundPreset[] = [
  { id: 'gradient-flow', label: '渐变流动', swatch: 'linear-gradient(120deg,#a8edea,#c7d2fe,#fbcfe8)' },
  { id: 'floating-shapes', label: '几何漂浮', swatch: 'linear-gradient(120deg,#eef2ff,#c7d2fe)' },
  { id: 'aurora', label: '极光', swatch: 'linear-gradient(120deg,#0f172a,#5eead4,#818cf8)' },
  { id: 'waves', label: '波浪', swatch: 'linear-gradient(180deg,#e0f2fe,#38bdf8)' },
  { id: 'particles', label: '粒子飘浮', swatch: 'radial-gradient(circle,#0ea5e9 15%,#0f172a 16%)' },
  { id: 'starry-space', label: '星空宇宙', swatch: 'radial-gradient(circle at 70% 35%,#a78bfa 8%,transparent 9%),linear-gradient(160deg,#0b1026,#1e1b4b 55%,#312e81)' },
]
