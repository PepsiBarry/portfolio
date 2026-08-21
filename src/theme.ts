/**
 * 主题（深/浅色）状态管理。
 *
 * **第三十一轮起站点强制深色，不再提供浅色/跟随系统的选项**——之前这里
 * 是一套 `'system' | 'light' | 'dark'` 三态偏好系统（localStorage 存
 * 偏好、`ThemeToggle` 三态循环切换、`watchSystemTheme` 实时跟随系统），
 * 站主决定不再需要这个选择，直接锁死深色。`ThemeToggle.tsx` 已删除，
 * 页面上不再有深浅色切换入口。
 *
 * 这个文件保留下来（没有跟着 ThemeToggle 一起删）是因为
 * `StylePresetToggle.tsx` 还在用 `applyTheme`/`resolveTheme`/
 * `readThemePreference`：科技风/科技活力风会各自强制一个深浅色
 * （`forcedThemeForStyle`），切回简约风时需要"恢复成用户的深浅色偏好"
 * ——现在这个"偏好"永远是深色，所以 `readThemePreference` 直接返回
 * `'dark'`，不再读 localStorage、不再有"没存过就回退到 dark"这层
 * 兼容逻辑（没有别的值可能存在了）。`resolveTheme`/`applyTheme` 保留
 * 原样不动，`StylePresetToggle` 那边不用改一行。
 *
 * ⚠️ index.html `<head>` 里那段防闪烁内联脚本原来跟这个文件的存储 key/
 * 默认值是重复的两份——现在两边都简化成直接写死 `'dark'`，不再需要
 * "改一处、另一处也要同步改"这条注意事项，但脚本本身还是要留着（防止
 * React 挂载前那一瞬间 `data-theme` 缺失导致颜色令牌全部落空）。
 */

/** 真正写到 <html data-theme> 上的值，永远是这两个之一。类型还留着两个
 *  值（没有直接收窄成字面量 'dark'）是因为 StylePresetToggle 那边
 *  `forcedThemeForStyle()` 仍然可能返回 'light'（科技活力风的固定
 *  浅色，是独立于这次"锁死深色"决定的另一套机制，见该文件顶部注释）。 */
export type ResolvedTheme = 'light' | 'dark'

/** 站点锁死深色，没有别的偏好可读——保留这个函数名只是为了
 *  StylePresetToggle.tsx 不用跟着改一行 import。 */
export function readThemePreference(): ResolvedTheme {
  return 'dark'
}

export function resolveTheme(preference: ResolvedTheme): ResolvedTheme {
  return preference
}

/**
 * 把解析后的主题写到 `<html data-theme>` 上。
 *
 * `withTransition` 为 true 时顺带挂一个 `.theme-transition` class，250ms
 * 后摘掉——过渡只在"切换的那一刻"需要，常驻会让页面上所有 hover 变色都
 * 拖着 200ms 的尾巴，交互明显发黏（见 index.css 里那段注释）。
 * 首次加载时不要过渡（没有"从上一个颜色变过来"这回事）。
 */
let transitionTimer: number | undefined
export function applyTheme(resolved: ResolvedTheme, withTransition = false): void {
  const root = document.documentElement
  if (withTransition) {
    root.classList.add('theme-transition')
    window.clearTimeout(transitionTimer)
    transitionTimer = window.setTimeout(() => root.classList.remove('theme-transition'), 250)
  }
  root.dataset.theme = resolved
}
