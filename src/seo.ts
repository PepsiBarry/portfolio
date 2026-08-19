/**
 * 路由切换时更新 document.title 和分享用的 meta 标签（第十二轮）。
 *
 * 纯前端 SPA，没有 SSR：首屏 HTML 里的那套 meta 是 index.html 写死的主页
 * 版本，进到详情页之后要用 JS 改掉，否则把详情页链接发到微信，预览出来的
 * 标题和描述还是主页的。
 *
 * ⚠️ **已知局限，不要误以为这样就等于服务端渲染**：微信/Twitter/Facebook
 * 这些平台的抓取器只读服务器返回的原始 HTML，**不执行 JavaScript**，所以
 * 它们看到的永远是 index.html 里的主页 meta。这里改的 meta 只对"执行 JS 的
 * 消费者"有效（浏览器标签页标题、部分浏览器扩展、开了 JS 渲染的爬虫）。
 * 真要让每个详情页有独立的分享预览，只能预渲染或上 SSR——不在当前"纯静态
 * 站点、无后端"的架构范围内。这一点在 SESSION_SUMMARY 里也如实写了。
 */

/** index.html 里那套主页 meta 的原始值，首次调用时记下来，回主页时还原 */
let defaults: { title: string; tags: Record<string, string> } | null = null

/** og:xxx 用 property 属性，twitter:xxx 和 description 用 name 属性 */
const SELECTORS: Record<string, string> = {
  description: 'meta[name="description"]',
  'og:title': 'meta[property="og:title"]',
  'og:description': 'meta[property="og:description"]',
  'og:image': 'meta[property="og:image"]',
  'og:url': 'meta[property="og:url"]',
  'twitter:title': 'meta[name="twitter:title"]',
  'twitter:description': 'meta[name="twitter:description"]',
  'twitter:image': 'meta[name="twitter:image"]',
}

function readDefaults() {
  if (defaults) return defaults
  const tags: Record<string, string> = {}
  for (const [key, sel] of Object.entries(SELECTORS)) {
    tags[key] = document.querySelector(sel)?.getAttribute('content') ?? ''
  }
  defaults = { title: document.title, tags }
  return defaults
}

function setTag(key: string, value: string) {
  const el = document.querySelector(SELECTORS[key])
  if (el) el.setAttribute('content', value)
}

/** 把当前站点的绝对 URL 拼出来。og:image / og:url 都要求绝对地址 */
export function absoluteUrl(pathOrUrl: string): string {
  return new URL(pathOrUrl, window.location.origin).href
}

export interface PageMeta {
  title: string
  description: string
  /** 站内绝对路径或完整 URL，函数内部会补成绝对地址 */
  image?: string
  url?: string
}

/** 应用一套页面 meta；传 null 表示"回到 index.html 里的主页默认值" */
export function applyPageMeta(meta: PageMeta | null) {
  const base = readDefaults()
  if (!meta) {
    document.title = base.title
    for (const [key, value] of Object.entries(base.tags)) setTag(key, value)
    return
  }
  document.title = meta.title
  setTag('description', meta.description)
  setTag('og:title', meta.title)
  setTag('og:description', meta.description)
  setTag('twitter:title', meta.title)
  setTag('twitter:description', meta.description)
  if (meta.image) {
    setTag('og:image', absoluteUrl(meta.image))
    setTag('twitter:image', absoluteUrl(meta.image))
  }
  if (meta.url) setTag('og:url', absoluteUrl(meta.url))
}
