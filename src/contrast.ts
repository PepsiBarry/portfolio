/**
 * WCAG 对比度计算（第五轮）。
 *
 * 存在的理由很直接：清单要求"正文文字与背景对比度不低于 4.5:1、大号标题
 * 不低于 3:1"，而**对比度是不能靠肉眼估的**——两个看起来都"挺清楚"的
 * 组合，实际比值可能一个 7:1 一个 3.2:1。这里把公式写成函数，配色改完
 * 直接算，拿到的是数字不是感觉。
 *
 * 公式来自 WCAG 2.1 的相对亮度定义：
 *   1. sRGB 每个通道除以 255 归一化
 *   2. 反 gamma 校正：c <= 0.03928 ? c/12.92 : ((c+0.055)/1.055)^2.4
 *   3. L = 0.2126R + 0.7152G + 0.0722B
 *   4. 对比度 = (L_亮 + 0.05) / (L_暗 + 0.05)
 *
 * 只处理不透明颜色。半透明前景（比如署名那层 white/90）的真实对比度取决于
 * 它压在什么上面，需要先做 alpha 合成——`compositeOver()` 就是干这个的。
 */

export interface Rgb {
  r: number
  g: number
  b: number
  /** 0~1，缺省 1（不透明） */
  a: number
}

/** 解析 `#rgb` / `#rrggbb` / `#rrggbbaa` / `rgb(...)` / `rgba(...)` */
export function parseColor(input: string): Rgb | null {
  const value = input.trim()

  if (value.startsWith('#')) {
    let hex = value.slice(1)
    if (hex.length === 3 || hex.length === 4) {
      hex = hex
        .split('')
        .map((c) => c + c)
        .join('')
    }
    if (hex.length !== 6 && hex.length !== 8) return null
    const num = parseInt(hex, 16)
    if (Number.isNaN(num)) return null
    if (hex.length === 6) {
      return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255, a: 1 }
    }
    return {
      r: (num >>> 24) & 255,
      g: (num >>> 16) & 255,
      b: (num >>> 8) & 255,
      a: (num & 255) / 255,
    }
  }

  const match = value.match(/^rgba?\(([^)]+)\)$/i)
  if (!match) return null
  const parts = match[1].split(/[,\s/]+/).filter(Boolean)
  if (parts.length < 3) return null
  return {
    r: Number(parts[0]),
    g: Number(parts[1]),
    b: Number(parts[2]),
    a: parts.length > 3 ? Number(parts[3]) : 1,
  }
}

/** 半透明前景压在不透明背景上之后的实际颜色（简单的 source-over 合成） */
export function compositeOver(fg: Rgb, bg: Rgb): Rgb {
  return {
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
    a: 1,
  }
}

function channelLuminance(value: number): number {
  const c = value / 255
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

export function relativeLuminance(color: Rgb): number {
  return (
    0.2126 * channelLuminance(color.r) +
    0.7152 * channelLuminance(color.g) +
    0.0722 * channelLuminance(color.b)
  )
}

/**
 * 两个颜色的对比度（1 ~ 21）。前景带 alpha 时会先合成到背景上再算——
 * 直接拿半透明色去套公式得到的数字是没有意义的。
 */
export function contrastRatio(foreground: string, background: string): number | null {
  const fg = parseColor(foreground)
  const bg = parseColor(background)
  if (!fg || !bg) return null
  const solidFg = fg.a < 1 ? compositeOver(fg, bg) : fg
  const l1 = relativeLuminance(solidFg)
  const l2 = relativeLuminance(bg)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

/** WCAG AA 的门槛：正文 4.5:1，大号文字（>=18.66px 粗体 或 >=24px）3:1 */
export const AA_NORMAL = 4.5
export const AA_LARGE = 3

export function passesAA(ratio: number, large = false): boolean {
  return ratio >= (large ? AA_LARGE : AA_NORMAL)
}

/**
 * 从当前页面读一个 CSS 令牌的值。审计脚本用——在浏览器里跑
 * `auditContrast()` 就能拿到当前主题下所有关键组合的实测数字。
 */
function tokenValue(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

interface AuditPair {
  name: string
  fg: string
  bg: string
  /** 大号文字按 3:1 判定 */
  large?: boolean
  /** 非文本内容（边框、图标）按 WCAG 1.4.11 的 3:1 判定 */
  nonText?: boolean
  /** WCAG 明确豁免的组合，写清理由；豁免项只报数字，不参与通过/不通过 */
  exempt?: string
}

/** 需要核对的"前景 / 背景"组合 */
const AUDIT_PAIRS: AuditPair[] = [
  { name: '正文（页面底色上）', fg: '--text-primary', bg: '--bg-page' },
  { name: '正文（面板底色上）', fg: '--text-primary', bg: '--bg-surface' },
  { name: '正文（抬升层上）', fg: '--text-primary', bg: '--bg-elevated' },
  { name: '次要文字（面板上）', fg: '--text-secondary', bg: '--bg-surface' },
  { name: '次要文字（页面上）', fg: '--text-secondary', bg: '--bg-page' },
  // 下面这一组是第五轮那张表**整个漏掉**的：当时把 --bg-elevated 只跟
  // --text-primary 配了一次就过了，而实际用到抬升层的地方（模块标签条、
  // 悬停态按钮、提示条）大量用的是次要/禁用文字色。真机复测反馈"模块标签
  // 文字偏暗"才发现这个缺口——不是某一条算错了，是有一整层没进表。
  { name: '次要文字（抬升层上）', fg: '--text-secondary', bg: '--bg-elevated' },
  { name: '禁用文字（抬升层上）', fg: '--text-disabled', bg: '--bg-elevated', exempt: 'WCAG 1.4.3 明确豁免失效控件的文字' },
  { name: '强调色文字（抬升层上）', fg: '--accent', bg: '--bg-elevated' },
  { name: '控件边框（抬升层上）', fg: '--border-strong', bg: '--bg-elevated', nonText: true },
  {
    name: '禁用文字（面板上）',
    fg: '--text-disabled',
    bg: '--bg-surface',
    // WCAG 2.1 的 1.4.3 原文就把"失效控件的文字"排除在对比度要求之外。
    // 硬把它提到 4.5:1 反而有害——禁用状态就是要看起来不可用，达到正文
    // 对比度之后用户会以为按钮是能点的
    exempt: 'WCAG 1.4.3 明确豁免失效控件的文字；禁用态需要"看起来不可用"',
  },
  { name: '强调色文字（面板上）', fg: '--accent', bg: '--bg-surface' },
  { name: '强调色文字（浅强调底上）', fg: '--accent', bg: '--accent-soft-bg' },
  { name: '主按钮文字（强调底上）', fg: '--accent-text', bg: '--accent' },
  { name: '实心状态按钮文字（成功）', fg: '--on-solid', bg: '--success-solid' },
  { name: '实心状态按钮文字（危险）', fg: '--on-solid', bg: '--danger-solid' },
  { name: '实心状态按钮文字（警告）', fg: '--on-solid', bg: '--warning-solid' },
  { name: '错误文字（错误浅底上）', fg: '--danger', bg: '--danger-bg' },
  { name: '成功文字（成功浅底上）', fg: '--success', bg: '--success-bg' },
  { name: '画布文字默认色（画布底板上）', fg: '--text-primary', bg: '--bg-surface' },
  {
    name: '分隔线（面板底色上）',
    fg: '--border',
    bg: '--bg-surface',
    nonText: true,
    // 1.4.11 要求 3:1 的是"识别控件所必需"的非文本内容。--border 只用在
    // 卡片分隔、装饰性描边上，不承担"这里有个可点的东西"的信息，属于
    // 纯装饰。真正框控件的是 --border-strong，那条按 3:1 严格判定
    exempt: 'WCAG 1.4.11 只要求"识别控件所必需"的非文本内容达标；这条是装饰性分隔线',
  },
  { name: '控件边框（面板底色上）', fg: '--border-strong', bg: '--bg-surface', nonText: true },
]

export interface AuditRow {
  name: string
  fg: string
  bg: string
  ratio: number
  threshold: number
  /** 豁免项恒为 true，另看 exempt 字段 */
  pass: boolean
  exempt?: string
}

/**
 * 在浏览器里跑一遍当前主题下的对比度审计，返回每一项的实测比值。
 *
 * 用法（开发时在控制台）：
 *   const { auditContrast } = await import('/src/contrast.ts')
 *   console.table(auditContrast())
 *
 * 切主题重跑即可拿到另一套数字：
 *   document.documentElement.dataset.theme = 'dark'
 */
export function auditContrast(): AuditRow[] {
  return AUDIT_PAIRS.map((pair) => {
    const fgValue = tokenValue(pair.fg)
    const bgValue = tokenValue(pair.bg)
    const ratio = contrastRatio(fgValue, bgValue) ?? 0
    const threshold = pair.large || pair.nonText ? AA_LARGE : AA_NORMAL
    return {
      name: pair.name,
      fg: fgValue,
      bg: bgValue,
      ratio: Math.round(ratio * 100) / 100,
      threshold,
      pass: pair.exempt ? true : ratio >= threshold,
      exempt: pair.exempt,
    }
  })
}
