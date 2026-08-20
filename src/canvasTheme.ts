/**
 * 画布（Konva）的主题颜色桥接（第五轮）。
 *
 * 问题：Konva 画在 `<canvas>` 上，`fill="var(--text-primary)"` 这种写法它
 * 完全不认——canvas 2D 的 fillStyle 只接受具体的颜色字符串。所以画布里
 * 每一处颜色都得先把 CSS 变量**解析成具体值**再传进去。
 *
 * 做法：读一次 `getComputedStyle(document.documentElement)` 拿到全部令牌的
 * 当前值，用 `MutationObserver` 盯住 `<html>` 的 `data-theme` 属性，一变就
 * 重新读一遍并触发重渲染。不用 `matchMedia` 监听系统深浅色——主题的真值是
 * `data-theme`（"跟随系统"已经在 theme.ts 里解析过了），盯着结果比盯着其中
 * 一个来源可靠。
 *
 * ===== 内容色 vs 工具色（这是本轮最需要想清楚的地方）=====
 *
 * 画布里的颜色分两类，处理方式**完全不同**：
 *
 * - **工具色**（选中框、缩放控制柄、对齐辅助线、框选矩形、文字元素的淡边界
 *   提示、图片占位色块）：这些是编辑器 UI，不是用户作品的一部分，跟着主题
 *   走没有任何争议，全部走这里的令牌。
 * - **内容色**（文字元素自己的颜色）：属于用户创作，**不能**粗暴跟着主题
 *   反转。规则见 `resolveTextFill()`。
 */

import { useEffect, useState } from 'react'

export interface CanvasColors {
  /** 文字元素的默认颜色（未指定颜色时用它） */
  textDefault: string
  /** 次要文字色（--text-secondary），用于图注/说明这类不需要跟主文字
   *  抢视觉重心的内容——第十五轮学位信息图表新增，跟"内容色 vs 工具色"
   *  的区分是两回事：这不是用户可自定义的创作色，是固定跟随主题的
   *  次要文字色，本质上更接近下面的工具色一类，只是拆出来命名区分用途 */
  textSecondary: string
  /** 未选中文字元素的淡边界提示 */
  textHintStroke: string
  /** 选中态 / 变换控制柄 / 框选矩形的主色 */
  toolAccent: string
  /**
   * 结构化数据可视化内容的强调色（--accent），第十五轮学位信息图表的柱子
   * 用这个，不用 toolAccent——语义上不一样：toolAccent 是"编辑器 UI"，这个
   * 是"画在画布上、访客也会看到的展示内容"，虽然读的是同一个 CSS 令牌、
   * 当前取值也相同，但两者概念上是独立的，拆开命名是为了以后如果两者需要
   * 分道扬镳（比如给图表专门配一个跟 accent 不同的强调色）时改起来不用
   * 牵连"编辑器选中框用什么颜色"这条完全不相关的逻辑。
   */
  chartAccent: string
  /**
   * 小组件"胶囊标签/分格卡片"的两档底色，供 `resolveChipFill()` 按
   * `backgroundColor` 里的语义关键字挑选（第十六轮）。刻意不新增任何色相——
   * `chipSoft` 复用已有的 `--accent-soft-bg`（浅浅一层强调色），`chipNeutral`
   * 复用 `--bg-elevated`（跟卡片底色同一套中性灰阶的"抬升层"）。两个基调
   * 交替排列时天然有节奏感，又不会引入跟"危险/成功/警告"撞车的新色相——
   * 状态色的语义是留给真正表示状态的场合用的，不该被"这是第几个标签"这种
   * 纯装饰性的交替借用。
   */
  chipSoft: string
  chipNeutral: string
  /**
   * 详情入口按钮（"查看项目详情→"这类）的统一强调色（第二十九轮）。
   * 拆成独立令牌而不是复用 chipSoft：chipSoft 是"随便交替用"的装饰色，
   * chipCta 是"全站所有详情入口共用同一个、可被用户单独指定"的强调色——
   * 概念上是两回事，虽然默认取值相同（都读 --accent-soft-bg 家族），
   * 拆开之后用户改按钮色不会连带改到其它用 chipSoft 的装饰性标签。
   */
  chipCta: string
  /** 框选矩形的半透明填充 */
  marqueeFill: string
  /** 变换控制柄的填充色（描边用 toolAccent） */
  handleFill: string
  /** 图片占位色块的填充/描边 */
  placeholderFill: string
  placeholderStroke: string
  /** 间距提示线 + 数字 */
  spacingGuide: string
  /** 对齐吸附参考线 */
  snapGuide: string
  /** 画布底板 */
  canvasSurface: string
}

/** 从 :root 上读一个 CSS 令牌的当前解析值 */
function token(styles: CSSStyleDeclaration, name: string, fallback: string): string {
  const value = styles.getPropertyValue(name).trim()
  return value || fallback
}

function readCanvasColors(): CanvasColors {
  // SSR/测试环境下没有 document，给一套 light 的静态值兜底
  if (typeof document === 'undefined') {
    return {
      textDefault: '#1f2937',
      textSecondary: '#4b5563',
      textHintStroke: '#d5d8dd',
      toolAccent: '#1d4ed8',
      chartAccent: '#1d4ed8',
      chipSoft: '#eff6ff',
      chipNeutral: '#f3f4f6',
      chipCta: '#eff6ff',
      marqueeFill: 'rgba(29,78,216,0.12)',
      handleFill: '#ffffff',
      placeholderFill: '#93c5fd',
      placeholderStroke: '#1d4ed8',
      spacingGuide: '#f97316',
      snapGuide: '#ef4444',
      canvasSurface: '#ffffff',
    }
  }
  const s = getComputedStyle(document.documentElement)
  const accent = token(s, '--accent', '#1d4ed8')
  return {
    textDefault: token(s, '--text-primary', '#1f2937'),
    textSecondary: token(s, '--text-secondary', '#4b5563'),
    textHintStroke: token(s, '--border', '#d5d8dd'),
    toolAccent: accent,
    chartAccent: accent,
    chipSoft: token(s, '--accent-soft-bg', '#eff6ff'),
    chipNeutral: token(s, '--bg-elevated', '#f3f4f6'),
    chipCta: token(s, '--cta-bg', '#eff6ff'),
    // 框选矩形要半透明，令牌里存的是不透明色，这里用 color-mix 在 CSS 侧
    // 算不了（已经出了 CSS 的作用域），所以单独给一个专用令牌
    marqueeFill: token(s, '--canvas-marquee-fill', 'rgba(29,78,216,0.12)'),
    handleFill: token(s, '--bg-surface', '#ffffff'),
    placeholderFill: token(s, '--canvas-placeholder-fill', '#93c5fd'),
    placeholderStroke: accent,
    spacingGuide: token(s, '--canvas-spacing-guide', '#f97316'),
    snapGuide: token(s, '--canvas-snap-guide', '#ef4444'),
    canvasSurface: token(s, '--bg-surface', '#ffffff'),
  }
}

/**
 * 画布颜色的 hook。`data-theme` 变化时自动重新解析并触发重渲染。
 *
 * 每个 CanvasModule 各自订阅一份。7 个模块 = 7 个 MutationObserver，听起来
 * 有点多，但它们只盯 `<html>` 一个节点的一个属性，切换主题时才触发一次，
 * 开销可以忽略；换来的是组件之间不需要共享 context，接线简单。
 */
export function useCanvasColors(): CanvasColors {
  const [colors, setColors] = useState<CanvasColors>(readCanvasColors)

  useEffect(() => {
    const observer = new MutationObserver(() => setColors(readCanvasColors()))
    // data-style 也要盯：外观风格（第二十八轮）覆盖的是跟 data-theme 同一批
    // CSS 令牌（--accent/--bg-elevated/--accent-soft-bg 等），画布颜色必须
    // 在切换风格时同步重新解析，否则切了风格但画布里的"查看详情"胶囊、
    // 学位图表柱子这些内容色会停留在上一个风格的颜色上。style 也要盯：
    // 按钮统一配色（第二十九轮）用 document.documentElement.style.
    // setProperty('--cta-bg', ...) 写内联样式覆盖默认按钮色，那也是对
    // <html> 元素的属性变化（style 本身是一个 attribute），不加进
    // filter 的话切按钮色不会触发画布里"查看详情"胶囊重新解析颜色。
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-style', 'style'] })
    // 挂载时再读一次：内联防闪烁脚本可能在这个组件第一次算初始值之后才跑完
    setColors(readCanvasColors())
    return () => observer.disconnect()
  }, [])

  return colors
}

/**
 * 决定一个文字元素最终用什么颜色画。**这是第五轮的核心规则。**
 *
 * - `element.color` 是 `undefined`（没写过这个字段）→ 视为"未指定"，
 *   跟随主题的 `--text-primary`。所有历史数据都属于这一类：`color` 是本轮
 *   新加的可选字段，以前的 layout.json / content.json 里根本没有它，
 *   读进来就是 undefined，自然走这条分支——**老配置文件不需要迁移，也不会
 *   报错**，这就是向后兼容逻辑本身。
 * - `element.color` 有值 → 用户显式指定过，**原样使用，不做任何主题处理**。
 *   这是创作意图，编辑器没有资格替用户改。
 *
 * 为什么用"字段存不存在"而不是"值等不等于某个默认色"来判断：后者会把
 * "用户特意选了跟默认色一样的颜色"误判成未指定，而且默认色一旦调整，
 * 所有存量数据的判定结果会集体改变。用字段存在与否是无歧义的。
 */
export function resolveTextFill(elementColor: string | undefined, colors: CanvasColors): string {
  return elementColor ?? colors.textDefault
}

/**
 * 解析 `backgroundColor` 字段（第十六轮）：三个语义关键字映射到当前主题的
 * 具体颜色，跟着 `data-theme` 切换；不认识的字符串（未来如果允许用户手选
 * 具体颜色）原样透传，当成字面颜色值使用——不在这里报错或兜底成某个默认
 * 色，保持"没有显式处理的情况就原样使用"这条跟 `resolveTextFill` 一致的
 * 简单规则。
 */
export function resolveChipFill(backgroundColor: string | undefined, colors: CanvasColors): string | undefined {
  if (!backgroundColor) return undefined
  switch (backgroundColor) {
    case 'chip-soft':
      return colors.chipSoft
    case 'chip-neutral':
      return colors.chipNeutral
    case 'chip-strong':
      return colors.chartAccent
    case 'chip-cta':
      return colors.chipCta
    default:
      return backgroundColor
  }
}
