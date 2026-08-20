/**
 * 主题（深/浅色）状态管理（第四轮）。
 *
 * 三态而不是两态：`'system'` / `'light'` / `'dark'`。
 * 两态做不到"跟随系统"——用户在系统里切深浅色时网页应该实时跟着变，而
 * 一个只存 light/dark 的开关一旦被点过一次就永远锁死了。
 *
 * 存的是**偏好**（可能是 'system'），写到 DOM 上的是**解析后的结果**
 * （永远是 'light' 或 'dark'）。这样 CSS 那边只需要处理两种情况，不用
 * 再写一遍 prefers-color-scheme 媒体查询——少一处会写歪的地方。
 *
 * **新访客默认深色（第三十一轮）**：`readThemePreference()` 在
 * localStorage 完全没存过值时，回退到的默认偏好是 `'dark'`，不是
 * `'system'`——这是站主的显式产品选择（新访客首屏就应该是深色），
 * 跟"根据操作系统当前是深色就顺带显示深色"是两回事：即使访客的系统是
 * 浅色模式，第一次打开也应该是深色；因为默认偏好本身就是 `'dark'`
 * （不是 `'system'`），`watchSystemTheme()` 不会对这类访客生效，系统
 * 切深浅色也不会带着页面变化，这正是"显式默认"而不是"系统跟随"的体现。
 * 只要 localStorage 里出现过任何一次显式写入（哪怕是用户手动点成了
 * "跟随系统"），`readThemePreference()` 就会读到那个真实存过的值，不再
 * 触发这条默认分支——老访客保存过的偏好完全不受这次改动影响。
 *
 * ⚠️ 这个文件里的存储 key、属性名、默认值跟 index.html `<head>` 里那段
 * 防闪烁内联脚本是**重复的**。那段脚本必须在 React 挂载之前同步执行完，
 * 没法 import 这个模块（会引入一次网络往返，闪烁就白防了），所以只能各写
 * 一份。改这里的任何一个常量，index.html 里那段也要同步改。
 */

export type ThemePreference = 'system' | 'light' | 'dark'
/** 真正写到 <html data-theme> 上的值，永远是这两个之一 */
export type ResolvedTheme = 'light' | 'dark'

/** localStorage 的 key。改这里也要改 index.html 里的内联脚本 */
export const THEME_STORAGE_KEY = 'portfolio-theme'

const DARK_QUERY = '(prefers-color-scheme: dark)'

function isPreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark'
}

/** 读用户存下来的偏好；没存过、存了脏数据、或者 localStorage 根本不可用
 *  （隐私模式）都回退到 'dark'——新访客的显式默认深色，见文件头注释 */
export function readThemePreference(): ThemePreference {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY)
    return isPreference(raw) ? raw : 'dark'
  } catch {
    return 'dark'
  }
}

export function writeThemePreference(preference: ThemePreference): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference)
  } catch {
    // 隐私模式/存储已满：只是这次选择不能跨会话保留，不影响当前页面，
    // 静默降级（localStorage 的整体容错策略见第八轮）
  }
}

export function systemPrefersDark(): boolean {
  return typeof window !== 'undefined' && window.matchMedia(DARK_QUERY).matches
}

export function resolveTheme(preference: ThemePreference): ResolvedTheme {
  if (preference === 'system') return systemPrefersDark() ? 'dark' : 'light'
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

/** 三态循环的顺序：跟随系统 -> 浅色 -> 深色 -> 回到跟随系统 */
export function nextPreference(current: ThemePreference): ThemePreference {
  if (current === 'system') return 'light'
  if (current === 'light') return 'dark'
  return 'system'
}

export const THEME_LABELS: Record<ThemePreference, { icon: string; label: string; title: string }> = {
  system: { icon: '🖥️', label: '跟随系统', title: '当前：跟随系统深浅色设置。点击切换到浅色' },
  light: { icon: '☀️', label: '浅色', title: '当前：浅色模式。点击切换到深色' },
  dark: { icon: '🌙', label: '深色', title: '当前：深色模式。点击切换到跟随系统' },
}

/**
 * 订阅系统深浅色变化。**只有偏好是 'system' 时才需要响应**——用户显式
 * 选了 light 或 dark，就不该被系统设置改掉。
 *
 * 返回取消订阅的函数。
 */
export function watchSystemTheme(onChange: (systemIsDark: boolean) => void): () => void {
  const mq = window.matchMedia(DARK_QUERY)
  const handler = (e: MediaQueryListEvent) => onChange(e.matches)
  mq.addEventListener('change', handler)
  return () => mq.removeEventListener('change', handler)
}
