/**
 * Unsplash 图库接入（第三轮）。
 *
 * 这份文件只管"跟 Unsplash 打交道"这件事：读 key、发请求、缓存结果、
 * 拼合规的署名链接。UI 在 src/components/UnsplashPanel.tsx，两边解耦，
 * 跟 imageCrop.ts / imageProcessing.ts 的分工方式一致。
 *
 * ===== 密钥 =====
 *
 * 从环境变量 `VITE_UNSPLASH_ACCESS_KEY` 读（Vite 只会把 `VITE_` 前缀的变量
 * 注入前端产物）。仓库里只有 `.env.example`（值留空），真实 key 放在
 * `.env.local`——那个文件在 .gitignore 里，不会被提交。
 *
 * **没有配置 key 时整个功能必须优雅降级**：能正常编译、面板能正常打开、
 * 不崩溃，只是搜索区展示一段提示告诉用户去哪儿申请。这是硬要求，因为
 * fork 本项目的人绝大多数不会配 key。
 *
 * 另外说明一句风险：`VITE_` 前缀的变量会被打进前端产物，也就是说 key 对
 * 任何打开网站的人都是可见的。Unsplash 的 Access Key 本来就是设计成公开
 * 的客户端标识（它只能读公开图片、按 IP/应用限流），不是秘密凭证，所以
 * 这样用是符合它的设计的；但也因此**不要**把 Secret Key 放进任何 `VITE_`
 * 变量里。
 *
 * ===== 官方硬性规则（不遵守会被封应用）=====
 *
 * 1. 图片必须直接 hotlink 到 Unsplash 返回的 URL，不允许下载到本地或转存
 *    到自己的服务器再引用——所以这条链路**故意不走** imageProcessing.ts
 *    那套"读成 base64 再压缩"的流程，存进配置的是 URL 而不是图片数据。
 *    （附带好处：profile.json 不会因为一张背景图膨胀几百 KB。）
 * 2. 用户选定一张图时，额外向该图的 `links.download_location` 发一次 GET
 *    （同样带 Client-ID 头），这是 Unsplash 统计下载量的要求。
 * 3. 署名必须同时出现摄影师和 Unsplash 两个链接。
 * 4. 两个链接都要带 utm 参数。
 *
 * 后两条由 `photographerLink()` / `UNSPLASH_HOME_LINK` 保证，署名的渲染在
 * src/components/UnsplashAttribution.tsx。
 */

/** utm 参数：Unsplash 要求署名链接带上，用来标识流量来源 */
const UTM_PARAMS = 'utm_source=zhaobaiwen_portfolio&utm_medium=referral'

const API_BASE = 'https://api.unsplash.com'

/** 未配置时 import.meta.env 上取到的是 undefined，统一归一成空字符串 */
export const UNSPLASH_ACCESS_KEY: string = import.meta.env.VITE_UNSPLASH_ACCESS_KEY ?? ''

export function hasUnsplashKey(): boolean {
  return UNSPLASH_ACCESS_KEY.trim().length > 0
}

/** 申请 key 的地址，未配置时提示里要给出来 */
export const UNSPLASH_DEVELOPERS_URL = 'https://unsplash.com/developers'

/**
 * 给一个 URL 追加 utm 参数。
 *
 * 单独写成函数是因为有个边界情况容易踩：摄影师主页链接本身可能已经带了
 * 查询参数（Unsplash 返回的 `user.links.html` 有时是
 * `https://unsplash.com/@someone?foo=bar` 这种形式），这时候要用 `&` 拼接
 * 而不是 `?`，直接无脑拼 `?` 会拼出两个问号的坏链接。
 *
 * 不用 `new URL()` 是因为那会顺手做编码归一化（比如把已有参数重排、转义
 * 中文），对一个只是拿去展示和点击的链接来说是没必要的改动；判断一下
 * 有没有 `?` 更直接也更可预期。
 */
export function withUtm(url: string): string {
  if (!url) return url
  const [withoutHash, hash] = splitHash(url)
  const joiner = withoutHash.includes('?') ? '&' : '?'
  return `${withoutHash}${joiner}${UTM_PARAMS}${hash}`
}

/** 拆出 #hash 部分，查询参数必须拼在 hash 前面，否则会变成 hash 的一部分 */
function splitHash(url: string): [string, string] {
  const i = url.indexOf('#')
  if (i === -1) return [url, '']
  return [url.slice(0, i), url.slice(i)]
}

/** Unsplash 首页链接（带 utm），署名里"Unsplash"三个字指向这里 */
export const UNSPLASH_HOME_LINK = withUtm('https://unsplash.com')

/** 摄影师主页链接（带 utm） */
export function photographerLink(profileUrl: string): string {
  return withUtm(profileUrl)
}

/* ===================== 数据结构 ===================== */

/** 搜索结果里我们真正用到的字段（Unsplash 返回的对象远比这个大，只挑需要的） */
export interface UnsplashPhoto {
  id: string
  /** 铺满页面用这张。**不要**用 urls.full，那是原图，体积大加载慢 */
  regularUrl: string
  /** 缩略图：结果网格展示 + 大图加载期间的模糊占位 */
  thumbUrl: string
  /** 摄影师姓名，署名用 user.name（不是 username） */
  photographerName: string
  /** 摄影师主页，署名链接指向这里（原始 URL，utm 由 photographerLink 加） */
  photographerUrl: string
  /** 触发下载统计的地址，用户选定这张图时要 GET 一次 */
  downloadLocation: string
  /** 图片的无障碍描述，可能为空 */
  alt: string
  /** 主色调，缩略图加载前当占位底色用 */
  color: string
}

export interface UnsplashSearchResult {
  photos: UnsplashPhoto[]
  /** 总页数，用来判断"还有没有下一页" */
  totalPages: number
  page: number
}

/** 请求失败的分类，UI 按类型给不同文案（429 限流要单独说清楚） */
export type UnsplashErrorKind = 'rate-limit' | 'auth' | 'network' | 'unknown'

export class UnsplashError extends Error {
  kind: UnsplashErrorKind
  constructor(kind: UnsplashErrorKind, message: string) {
    super(message)
    this.kind = kind
    this.name = 'UnsplashError'
  }
}

/* ===================== 搜索 ===================== */

const PER_PAGE = 24

/**
 * 结果缓存。免费额度只有 50 次/小时，用户来回切 tab、翻回上一页都重新请求
 * 会很快烧完，所以按 "关键词 + 页码" 做内存缓存（只在当前这次页面加载期间
 * 有效，不写 localStorage——搜索结果是会变的，没必要跨会话保留）。
 */
const searchCache = new Map<string, UnsplashSearchResult>()

function cacheKey(query: string, page: number): string {
  return `${query.trim().toLowerCase()}::${page}`
}

/** 已缓存的结果，UI 用它避免闪一下"加载中" */
export function getCachedSearch(query: string, page: number): UnsplashSearchResult | undefined {
  return searchCache.get(cacheKey(query, page))
}

export async function searchPhotos(query: string, page = 1, signal?: AbortSignal): Promise<UnsplashSearchResult> {
  const trimmed = query.trim()
  if (!trimmed) return { photos: [], totalPages: 0, page }

  const cached = searchCache.get(cacheKey(trimmed, page))
  if (cached) return cached

  if (!hasUnsplashKey()) {
    throw new UnsplashError('auth', '尚未配置 Unsplash Access Key')
  }

  const url = `${API_BASE}/search/photos?query=${encodeURIComponent(trimmed)}&page=${page}&per_page=${PER_PAGE}`

  let response: Response
  try {
    response = await fetch(url, {
      headers: { Authorization: `Client-ID ${UNSPLASH_ACCESS_KEY}` },
      signal,
    })
  } catch (err) {
    // AbortError 是我们自己取消的（换关键词了），交给调用方识别、不当成错误展示
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new UnsplashError('network', '网络请求失败，请检查网络连接后重试。')
  }

  if (response.status === 429) {
    throw new UnsplashError('rate-limit', '已达每小时请求上限，请稍后再试。')
  }
  if (response.status === 401 || response.status === 403) {
    throw new UnsplashError('auth', 'Unsplash 拒绝了这个 Access Key，请检查 .env.local 里的配置是否正确。')
  }
  if (!response.ok) {
    throw new UnsplashError('unknown', `Unsplash 返回了异常状态（${response.status}），请稍后再试。`)
  }

  const json = (await response.json()) as {
    total_pages?: number
    results?: RawPhoto[]
  }

  const result: UnsplashSearchResult = {
    photos: (json.results ?? []).map(toPhoto),
    totalPages: json.total_pages ?? 0,
    page,
  }
  searchCache.set(cacheKey(trimmed, page), result)
  return result
}

interface RawPhoto {
  id: string
  alt_description: string | null
  description: string | null
  color: string | null
  urls: { regular: string; thumb: string }
  links: { download_location: string }
  user: { name: string; links: { html: string } }
}

function toPhoto(raw: RawPhoto): UnsplashPhoto {
  return {
    id: raw.id,
    regularUrl: raw.urls.regular,
    thumbUrl: raw.urls.thumb,
    photographerName: raw.user?.name ?? 'Unknown',
    photographerUrl: raw.user?.links?.html ?? 'https://unsplash.com',
    downloadLocation: raw.links?.download_location ?? '',
    alt: raw.alt_description ?? raw.description ?? '',
    color: raw.color ?? '#cccccc',
  }
}

/* ===================== 下载统计（官方要求）===================== */

/**
 * 用户选定一张图时调用。Unsplash 要求"每次把图片用起来"都要 ping 一下
 * `links.download_location`，它们用这个统计摄影师的作品被用了多少次——
 * 这不是可选的礼节，是 API 使用条款里的硬性要求。
 *
 * 故意不 await、也不把失败往外抛：统计失败不该阻止用户换背景，最多在
 * 控制台留一条警告。
 */
export function trackDownload(photo: UnsplashPhoto): void {
  if (!photo.downloadLocation || !hasUnsplashKey()) return
  fetch(photo.downloadLocation, {
    headers: { Authorization: `Client-ID ${UNSPLASH_ACCESS_KEY}` },
  }).catch((err) => {
    console.warn('[unsplash] 下载统计上报失败（不影响背景设置）:', err)
  })
}
