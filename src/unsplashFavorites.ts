import type { UnsplashPhoto } from './unsplash'

/**
 * Unsplash 壁纸收藏。
 *
 * 存储位置是 localStorage（换背景是"这台机器上的浏览偏好"，不需要每次都
 * 走导出配置那条重链路），同时**也会跟着"导出配置"一起写进 profile.json**
 * ——这样换电脑或者重新部署之后收藏不会丢。两个来源在 App 里做并集，见
 * `mergeFavorites`。
 *
 * ⚠️ **合规**：收藏项必须带全署名信息（摄影师姓名 + 主页链接），因为从收藏
 * 里选中应用为背景时，署名要照常显示——收藏只是换了个入口，Unsplash 的
 * 署名要求一点没变。
 *
 * ⚠️ **收藏不触发 download_location 上报**。Unsplash 要求上报的是"实际把
 * 图片用起来"这个动作，收藏只是"记下来待会儿可能用"，不是使用。上报点仍然
 * 只有一个：选中并应用为背景时（见 UnsplashPanel 的 handleSelect）。
 * 收藏时也上报的话会虚增摄影师的下载量，属于错误统计。
 */

/** 收藏一条需要存的字段。刻意只存这几个——够渲染缩略图、够合规署名、
 *  够按新屏幕重新生成背景地址，不多存 */
export interface UnsplashFavorite {
  id: string
  /** urls.raw，应用为背景时按当前屏幕拼尺寸（见 unsplash.ts 的 buildBackgroundUrl） */
  rawUrl: string
  /** 兜底用的 regular 地址 */
  regularUrl: string
  thumbUrl: string
  /** 合规必需 */
  photographerName: string
  /** 合规必需 */
  photographerUrl: string
  alt?: string
}

export const FAVORITES_STORAGE_KEY = 'portfolio-unsplash-favorites'

/** 数量上限。超过之后提示用户先删，不静默丢弃——静默丢弃会让人以为收藏坏了 */
export const MAX_FAVORITES = 50

export function photoToFavorite(photo: UnsplashPhoto): UnsplashFavorite {
  return {
    id: photo.id,
    rawUrl: photo.rawUrl,
    regularUrl: photo.regularUrl,
    thumbUrl: photo.thumbUrl,
    photographerName: photo.photographerName,
    photographerUrl: photo.photographerUrl,
    alt: photo.alt || undefined,
  }
}

/** 逐项校验，跳过结构不对的——跟 configSchema 一个原则：坏一条不影响其余 */
export function normalizeFavorites(raw: unknown): UnsplashFavorite[] {
  if (!Array.isArray(raw)) return []
  const out: UnsplashFavorite[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const f = item as Record<string, unknown>
    if (typeof f.id !== 'string' || !f.id) continue
    if (typeof f.thumbUrl !== 'string' || !f.thumbUrl) continue
    out.push({
      id: f.id,
      rawUrl: typeof f.rawUrl === 'string' ? f.rawUrl : '',
      regularUrl: typeof f.regularUrl === 'string' ? f.regularUrl : '',
      thumbUrl: f.thumbUrl,
      photographerName: typeof f.photographerName === 'string' ? f.photographerName : 'Unsplash contributor',
      photographerUrl: typeof f.photographerUrl === 'string' ? f.photographerUrl : 'https://unsplash.com',
      alt: typeof f.alt === 'string' ? f.alt : undefined,
    })
  }
  return out.slice(0, MAX_FAVORITES)
}

export function loadFavorites(): UnsplashFavorite[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY)
    if (!raw) return []
    return normalizeFavorites(JSON.parse(raw))
  } catch {
    // 隐私模式读不了、或者存了脏数据：当作没有收藏，不崩
    return []
  }
}

/**
 * 写回 localStorage。**失败不抛异常**，返回 false 让调用方决定怎么提示
 * ——跟第八轮 localStorage 的处理方式一致：写不进去只是丢了跨会话保留，
 * 当前这次会话里收藏照常可用。
 */
export function saveFavorites(favorites: UnsplashFavorite[]): boolean {
  try {
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favorites))
    return true
  } catch (err) {
    console.warn('[unsplashFavorites] 写入 localStorage 失败（容量超限或存储被禁用）:', err)
    return false
  }
}

/**
 * 合并两个来源的收藏（localStorage + 配置文件），按 id 去重。
 *
 * localStorage 在前：本机新收藏的排在导入进来的前面，符合"最近收藏的更可能
 * 想用"的直觉。
 */
export function mergeFavorites(a: UnsplashFavorite[], b: UnsplashFavorite[]): UnsplashFavorite[] {
  const seen = new Set<string>()
  const out: UnsplashFavorite[] = []
  for (const f of [...a, ...b]) {
    if (seen.has(f.id)) continue
    seen.add(f.id)
    out.push(f)
    if (out.length >= MAX_FAVORITES) break
  }
  return out
}
