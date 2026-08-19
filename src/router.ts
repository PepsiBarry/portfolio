/**
 * 极简路由（第十二轮）。
 *
 * 只有三类路由：主页 `/`、受 Nginx 保护的编辑入口 `/edit`，以及项目详情页
 * `/projects/:slug`。没有嵌套路由、
 * 没有 loader/action、没有数据预取，所以**没有引入 react-router-dom**——
 * 它压缩后约 18KB，为两条静态路由付这个体积不划算，尤其这台服务器只有
 * 3 Mbps（上一轮为此把 33 张图压进了 900KB 预算）。下面这几十行用 History
 * API 就够，取舍和体积代价记在 SESSION_SUMMARY 里。
 *
 * 依赖服务器把未知路径回退到 index.html（Nginx 的 try_files），否则直接
 * 访问 /projects/xxx 会 404。这一条已经配好了。
 *
 * `useSyncExternalStore` 而不是 useState+useEffect：路由是**外部可变状态**
 * （history 对象），useSyncExternalStore 正是为这种情况设计的，能保证
 * StrictMode 双渲染和并发渲染下读到的都是同一个值，不会出现"URL 变了但
 * 组件还停在旧路径"的撕裂。
 */

import { useSyncExternalStore } from 'react'

/** Vite 的部署基路径（vite.config.ts 的 base，默认 '/'）。结尾一定带斜杠 */
const BASE = import.meta.env.BASE_URL

/** 路由变化的订阅者。pushState 不会自己触发任何事件，只能我们手动广播 */
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  // 浏览器前进/后退按钮
  window.addEventListener('popstate', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('popstate', listener)
  }
}

/**
 * 当前路径，**已经剥掉 base**，恒以 `/` 开头、不含结尾斜杠（根路径除外）。
 * 剥 base 是为了让路由表可以写成 `/projects/xxx` 这种绝对形式，
 * 而不用关心站点最终部署在域名根目录还是某个子路径下。
 */
function getPath(): string {
  let path = window.location.pathname
  if (BASE !== '/' && path.startsWith(BASE)) path = '/' + path.slice(BASE.length)
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1)
  return path || '/'
}

/** 服务端快照：本项目是纯前端 SPA，不会真的服务端渲染，给个根路径兜底即可 */
const getServerPath = () => '/'

export function useRoutePath(): string {
  return useSyncExternalStore(subscribe, getPath, getServerPath)
}

/** 把应用内路径（`/projects/xxx`）拼上 base，得到真正能放进 href 的地址 */
export function href(path: string): string {
  return BASE === '/' ? path : BASE.replace(/\/$/, '') + path
}

/**
 * 应用内跳转。会滚回页面顶部——详情页和主页是两个独立文档，
 * 带着上一页的滚动位置进入新页面没有任何意义。
 */
export function navigate(path: string, opts: { replace?: boolean } = {}) {
  const url = href(path)
  if (opts.replace) window.history.replaceState(null, '', url)
  else window.history.pushState(null, '', url)
  window.scrollTo(0, 0)
  emit()
}

/**
 * 给 <a> 用的点击处理：正常左键点击走前端路由，其余情况（中键/新标签页/
 * 下载/带修饰键）一律放行给浏览器原生行为——否则用户"在新标签页打开"这个
 * 完全合理的操作会被劫持掉。链接本身仍然是真实 href，可以复制、可以被
 * 搜索引擎抓到，这也是用真路由而不是弹层的意义。
 */
export function linkHandler(path: string) {
  return (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    navigate(path)
  }
}

/** 从路径里解析出项目 slug；不是详情页就返回 null */
export function matchProjectSlug(path: string): string | null {
  const m = /^\/projects\/([A-Za-z0-9_-]+)$/.exec(path)
  return m ? m[1] : null
}

/**
 * 成绩详情页（第十七轮）：固定单页，不是集合里挑一个，所以不用 slug 匹配，
 * 直接判定路径是不是等于这一个字符串。
 */
export function isGradesRoute(path: string): boolean {
  return path === '/grades'
}

/** 从路径里解析出实习经历详情页 slug；结构上跟 matchProjectSlug 一致
 *  （给以后可能不止一段实习经历留出扩展空间），目前只有一个有效值。 */
export function matchExperienceSlug(path: string): string | null {
  const m = /^\/experience\/([A-Za-z0-9_-]+)$/.exec(path)
  return m ? m[1] : null
}

/**
 * 编辑模式只由 `/edit` 路径开启。生产环境必须由 Nginx 为这个路径加 Basic
 * Auth；不能改回 `?edit=1` 这种纯前端开关，否则任何人手改 URL 都能看到
 * 编辑工具。具体部署配置见 docs/DEPLOY.md。
 */
export function isEditRoute(path: string): boolean {
  return path === '/edit'
}
