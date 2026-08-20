/**
 * 主标题艺术字的字体映射表（第二十九轮）。拆成独立模块而不是跟
 * TitleStyleEditor.tsx 放一起，是为了让这个组件文件只导出组件本身——
 * 跟 theme.ts/ThemeToggle.tsx、stylePreset.ts/StylePresetToggle.tsx
 * 是同一个既有拆分惯例（纯数据/常量单独一个文件，React 组件只导出
 * 组件），Fast Refresh 也因此能正常工作（同一个文件混着导出组件和
 * 非组件常量会让它退化成整页刷新，oxlint 的 only-export-components
 * 规则专门检查这个）。
 */
import type { TitleFontFamily } from './types'

export const TITLE_FONT_LABELS: Record<TitleFontFamily, string> = {
  system: '默认无衬线',
  'noto-serif-sc': '思源宋体',
  'ma-shan-zheng': '毛笔行书',
}

/** 语义关键字 -> 实际 CSS font-family，唯一维护入口，改字体只改这里。 */
export const TITLE_FONT_STACKS: Record<TitleFontFamily, string | undefined> = {
  system: undefined,
  'noto-serif-sc': "'Noto Serif SC', serif",
  'ma-shan-zheng': "'Ma Shan Zheng', cursive",
}
