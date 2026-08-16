import { useCallback, useEffect, useRef, useState } from 'react'
import {
  UNSPLASH_DEVELOPERS_URL,
  UnsplashError,
  hasUnsplashKey,
  searchPhotos,
  trackDownload,
  type UnsplashPhoto,
} from '../unsplash'
import { MAX_FAVORITES, type UnsplashFavorite } from '../unsplashFavorites'

/**
 * "更换背景 -> 在线图库" tab 的界面（第三轮）。API 相关的逻辑全部在
 * src/unsplash.ts，这里只管交互和五种状态的展示。
 *
 * 五种状态（需求 3-4，每种都要有明确的界面反馈，不能默默什么都不显示）：
 *   1. 未配置 key —— 连搜索框都不显示，直接给一段提示 + 申请地址
 *   2. 加载中
 *   3. 有结果
 *   4. 无结果
 *   5. 请求失败 —— 429 限流单独一句明确文案，其它按类型给对应说明
 *
 * 防抖 500ms（需求 3-3）：免费额度只有 50 次/小时，逐字符发请求几秒钟就
 * 能烧完。翻页不走防抖（那是用户的显式动作，不是打字过程中的中间态）。
 */

interface UnsplashPanelProps {
  /** 当前背景如果就是某张 Unsplash 图，用它的 id 高亮选中态 */
  selectedPhotoId?: string
  onSelect: (photo: UnsplashPhoto) => void
  /** 收藏列表（App 持有，localStorage + 配置文件的并集） */
  favorites: UnsplashFavorite[]
  onToggleFavorite: (photo: UnsplashPhoto) => void
  onRemoveFavorite: (id: string) => void
  /** 从收藏里选一张应用为背景 */
  onSelectFavorite: (favorite: UnsplashFavorite) => void
  /** localStorage 写失败 / 超出数量上限时的提示，由 App 传下来 */
  favoriteNotice?: string | null
  onDismissNotice?: () => void
}

/** 收藏按钮：叠在缩略图右上角。已收藏用实心心形 + 强调色描边，一眼能区分 */
function FavoriteToggle({
  active,
  onClick,
  label,
}: {
  active: boolean
  onClick: (e: React.MouseEvent) => void
  label: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      title={label}
      // 固定深色半透明底 + 白/红图标：它压在**用户任选的照片**上，
      // 跟主题无关（同 UnsplashAttribution 的例外理由）
      className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-black/45 text-sm leading-none backdrop-blur-sm transition-transform hover:scale-110"
    >
      <span aria-hidden="true" className={active ? 'text-red-400' : 'text-white/80'}>
        {active ? '♥' : '♡'}
      </span>
    </button>
  )
}

type Status = 'idle' | 'loading' | 'loaded' | 'error'

const DEBOUNCE_MS = 500

export default function UnsplashPanel({
  selectedPhotoId,
  onSelect,
  favorites,
  onToggleFavorite,
  onRemoveFavorite,
  onSelectFavorite,
  favoriteNotice,
  onDismissNotice,
}: UnsplashPanelProps) {
  /** 搜索 / 收藏 两段切换。收藏是本地数据，不需要 key 也能看，所以这个
   *  切换放在"未配置 key"的提示**之前**判断——没 key 的人照样能用收藏 */
  const [section, setSection] = useState<'search' | 'favorites'>('search')
  const favoriteIds = new Set(favorites.map((f) => f.id))
  const [query, setQuery] = useState('')
  const [photos, setPhotos] = useState<UnsplashPhoto[]>([])
  const [status, setStatus] = useState<Status>('idle')
  const [errorText, setErrorText] = useState('')
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(0)
  /** 正在加载"更多"（追加）而不是首屏，两者的加载提示位置不一样 */
  const [loadingMore, setLoadingMore] = useState(false)

  const keyConfigured = hasUnsplashKey()
  // 换关键词时取消上一次还没回来的请求，避免慢的那个后到、把新结果覆盖掉
  const abortRef = useRef<AbortController | null>(null)

  const runSearch = useCallback(async (q: string, nextPage: number, append: boolean) => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    if (append) setLoadingMore(true)
    else setStatus('loading')
    setErrorText('')

    try {
      const result = await searchPhotos(q, nextPage, controller.signal)
      setPhotos((prev) => (append ? [...prev, ...result.photos] : result.photos))
      setTotalPages(result.totalPages)
      setPage(result.page)
      setStatus('loaded')
    } catch (err) {
      // 自己取消的请求不是错误，直接忽略（新的那次请求会接管状态）
      if (err instanceof DOMException && err.name === 'AbortError') return
      setStatus('error')
      setErrorText(err instanceof UnsplashError ? err.message : '搜索失败，请稍后再试。')
    } finally {
      if (append) setLoadingMore(false)
    }
  }, [])

  // 输入防抖：关键词稳定 500ms 之后才真正发请求
  useEffect(() => {
    if (!keyConfigured) return
    const trimmed = query.trim()
    if (!trimmed) {
      setPhotos([])
      setStatus('idle')
      setTotalPages(0)
      return
    }
    const timer = window.setTimeout(() => {
      void runSearch(trimmed, 1, false)
    }, DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [query, keyConfigured, runSearch])

  // 组件卸载时取消在途请求
  useEffect(() => () => abortRef.current?.abort(), [])

  const handleSelect = (photo: UnsplashPhoto) => {
    // 官方要求：把图片用起来时必须 ping 一次 download_location 做下载统计
    trackDownload(photo)
    onSelect(photo)
  }

  /** 搜索/收藏两段切换条 + 收藏相关的提示，两个分支都要显示，所以抽出来 */
  const sectionTabs = (
    <>
      <div className="mb-2 flex gap-1 rounded border border-line p-0.5 text-xs">
        {(
          [
            ['search', '搜索'],
            ['favorites', `收藏${favorites.length ? `（${favorites.length}）` : ''}`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            aria-pressed={section === id}
            className={`min-h-[36px] flex-1 rounded px-2 py-1 ${
              section === id ? 'bg-accent text-accent-ink' : 'text-ink-soft hover:bg-elevated'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {favoriteNotice && (
        <div role="alert" className="mb-2 flex items-start gap-2 rounded bg-danger-soft px-2 py-1.5 text-xs text-danger">
          <span className="flex-1">{favoriteNotice}</span>
          {onDismissNotice && (
            <button type="button" onClick={onDismissNotice} className="flex-none px-1 underline" aria-label="关闭提示">
              知道了
            </button>
          )}
        </div>
      )}
    </>
  )

  /** 收藏列表。空状态引导去搜索；每项可取消收藏（二次确认） */
  const favoritesView = (
    <div className="space-y-2">
      {favorites.length === 0 ? (
        <p className="py-4 text-center text-xs leading-relaxed text-ink-muted">
          还没有收藏任何壁纸。
          <br />
          去"搜索"里找到喜欢的图，点缩略图右上角的 ♡ 就能收藏。
        </p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-1.5">
            {favorites.map((fav) => (
              <div key={fav.id} className="relative">
                <button
                  type="button"
                  onClick={() => onSelectFavorite(fav)}
                  title={`${fav.alt || '收藏的壁纸'} — Photo by ${fav.photographerName}`}
                  className={`relative block aspect-square w-full overflow-hidden rounded border-2 ${
                    selectedPhotoId === fav.id ? 'border-accent' : 'border-transparent hover:border-line-strong'
                  }`}
                >
                  <img
                    src={fav.thumbUrl}
                    alt={fav.alt || `${fav.photographerName} 的作品`}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                </button>
                <FavoriteToggle
                  active
                  label={`取消收藏 ${fav.photographerName} 的这张图`}
                  onClick={(e) => {
                    e.stopPropagation()
                    // 二次确认：收藏是用户攒出来的，误删一张就要重新搜一遍
                    if (window.confirm(`取消收藏这张图？（Photo by ${fav.photographerName}）`)) {
                      onRemoveFavorite(fav.id)
                    }
                  }}
                />
              </div>
            ))}
          </div>
          <p className="text-[11px] leading-relaxed text-ink-muted">
            收藏保存在本机浏览器里，同时会跟着"导出配置"一起带走，换电脑重新部署后不会丢。
            上限 {MAX_FAVORITES} 张。
          </p>
        </>
      )}
    </div>
  )

  // 收藏是纯本地数据，**没有 key 也能看**，所以这个分支要排在
  // "未配置 key"的提示之前
  if (section === 'favorites') {
    return (
      <div>
        {sectionTabs}
        {favoritesView}
      </div>
    )
  }

  /* --- 状态 1：未配置 key。降级路径，必须不崩溃、给出申请地址 --- */
  if (!keyConfigured) {
    return (
      <div>
        {sectionTabs}
      <div className="space-y-2 text-xs text-ink-soft">
        <p className="font-medium text-ink">还没有配置 Unsplash Access Key</p>
        <p className="leading-relaxed">
          在项目根目录新建 <code className="rounded bg-elevated px-1">.env.local</code>，写上
          <code className="mt-1 block rounded bg-elevated px-1 py-0.5">VITE_UNSPLASH_ACCESS_KEY=你的key</code>
          然后重启开发服务器即可启用在线图库搜索。
        </p>
        <p>
          免费申请地址：
          <a
            href={UNSPLASH_DEVELOPERS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent underline hover:text-accent"
          >
            unsplash.com/developers
          </a>
        </p>
        <p className="text-ink-muted">不配置也不影响其它几种背景的使用。</p>
        </div>
      </div>
    )
  }

  const canLoadMore = status === 'loaded' && page < totalPages && photos.length > 0

  return (
    <div className="space-y-2">
      {sectionTabs}
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="搜索关键词，比如 mountain / desk"
        className="min-h-[44px] w-full rounded border border-line px-2 py-1 text-xs placeholder:text-ink-muted focus:border-accent focus:outline-none"
      />

      {/* 加载中 / 无结果 这类"状态变了但视觉变化很小"的信息包在 aria-live
          区域里（第九轮 9-4），读屏软件才会在状态变化时主动播报——否则
          用户敲完关键词只能盲等，不知道到底在搜还是搜完了 */}
      <div aria-live="polite" aria-atomic="true">
        {/* 状态 2：加载中（首屏） */}
        {status === 'loading' && <p className="py-3 text-center text-xs text-ink-soft">搜索中…</p>}

        {/* 状态 4：无结果 */}
        {status === 'loaded' && photos.length === 0 && (
          <p className="py-3 text-center text-xs text-ink-soft">没有找到相关图片，换个关键词试试。</p>
        )}

        {/* 状态 3 的可读播报：网格本身是图片，读屏软件读不出"有多少张" */}
        {status === 'loaded' && photos.length > 0 && (
          <p className="sr-only">找到 {photos.length} 张图片</p>
        )}
      </div>

      {/* 状态 5：请求失败。role="alert" 而不是 polite——出错要立刻打断播报 */}
      {status === 'error' && (
        <div role="alert" className="rounded bg-danger-soft px-2 py-1.5 text-xs leading-relaxed text-danger">
          {errorText}
        </div>
      )}

      {/* 初始态：还没输入关键词 */}
      {status === 'idle' && (
        <p className="py-3 text-center text-xs text-ink-muted">输入关键词搜索 Unsplash 图库</p>
      )}

      {/* 状态 3：有结果 */}
      {photos.length > 0 && (
        <div className="grid grid-cols-3 gap-1.5">
          {photos.map((photo) => (
            // 收藏按钮不能嵌在选图按钮里面（button 套 button 是非法 HTML，
            // 而且点收藏会连带触发换背景），所以外面包一层 div
            <div key={photo.id} className="relative">
              <button
                type="button"
                onClick={() => handleSelect(photo)}
                title={photo.alt || `Photo by ${photo.photographerName}`}
                className={`relative block aspect-square w-full overflow-hidden rounded border-2 ${
                  selectedPhotoId === photo.id ? 'border-accent' : 'border-transparent hover:border-line-strong'
                }`}
                // 缩略图加载前先铺 Unsplash 返回的主色调，避免一格格白块闪一下
                style={{ backgroundColor: photo.color }}
              >
                <img
                  src={photo.thumbUrl}
                  alt={photo.alt || `${photo.photographerName} 的作品`}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              </button>
              <FavoriteToggle
                active={favoriteIds.has(photo.id)}
                label={
                  favoriteIds.has(photo.id)
                    ? `取消收藏 ${photo.photographerName} 的这张图`
                    : `收藏 ${photo.photographerName} 的这张图`
                }
                onClick={(e) => {
                  e.stopPropagation()
                  // 注意：收藏**不**触发 download_location 上报——上报的是
                  // "实际使用"，收藏只是记下来待会儿可能用（见
                  // unsplashFavorites.ts 顶部注释）
                  onToggleFavorite(photo)
                }}
              />
            </div>
          ))}
        </div>
      )}

      {canLoadMore && (
        <button
          type="button"
          onClick={() => void runSearch(query, page + 1, true)}
          disabled={loadingMore}
          className="min-h-[44px] w-full rounded border border-line px-2 py-1 text-xs hover:bg-elevated disabled:opacity-50"
        >
          {loadingMore ? '加载中…' : '加载更多'}
        </button>
      )}

      {photos.length > 0 && (
        <p className="text-[11px] leading-relaxed text-ink-muted">
          图片来自 Unsplash，选用后页面右下角会显示摄影师署名——这是 Unsplash 的使用条款要求，请勿移除。
        </p>
      )}
    </div>
  )
}
