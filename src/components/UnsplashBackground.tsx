import { useEffect, useState } from 'react'
import { buildBackgroundUrl, pickBackgroundWidth } from '../unsplash'
import { DEFAULT_PHOTO_DIM, type UnsplashBackgroundMeta } from '../types'

/**
 * Unsplash 背景的渲染层。
 *
 * ===== 分辨率自适应 =====
 *
 * 原来直接用 `urls.regular`，那个尺寸**固定是宽 1080px**——在 2560px 宽的
 * 显示器上被拉伸到 2.4 倍，肉眼看就是一张糊图。这不是压缩质量的问题，是
 * 分辨率根本不够。
 *
 * 现在改成从 `urls.raw` 按屏幕实际需要拼尺寸（见 unsplash.ts 的
 * `pickBackgroundWidth` / `buildBackgroundUrl`）：宽度取
 * `innerWidth × devicePixelRatio` 向上取整到 1280/1920/2560/3840 四档之一。
 * 取档位而不是精确值是为了 CDN 缓存命中率，理由写在 unsplash.ts 里。
 *
 * ===== 渐进加载 =====
 *
 * 两层叠加，避免大图加载期间白屏：
 *   下层 `urls.thumb` 放大 + 高斯模糊，几 KB，基本瞬间到位；
 *   上层大图用一个隐藏的 Image 预加载，**加载完成之后**才淡入。
 * 不预加载的话浏览器会一边下载一边从上到下刷出图片，比"先糊后清"更难看。
 *
 * ===== 窗口尺寸变化 =====
 *
 * 从笔记本屏拖到 4K 外接显示器时档位会变，需要换一张更大的图。但 resize
 * 事件在拖动窗口时每秒能触发几十次，所以做了两层节流：
 *   1. 300ms 防抖；
 *   2. **只有档位真的变了才重新加载**——从 1900px 拖到 1901px 还是 1920 档，
 *      URL 没变，什么都不做。
 * 这两条缺一不可：只有防抖的话，在 1920 档内部拖动窗口仍然会反复重设
 * 同一个 URL，白白触发重渲染。
 */
export default function UnsplashBackground({ url, meta }: { url: string; meta?: UnsplashBackgroundMeta }) {
  // 当前该用哪个宽度档位。初始值同步算一次，不等 effect——晚一帧会先按错误
  // 尺寸请求一张图，等于白下载
  const [width, setWidth] = useState(() => pickBackgroundWidth())
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null)

  // 档位跟随窗口变化（防抖 + 只在档位真的变化时才更新）
  useEffect(() => {
    let timer: number | undefined
    const onResize = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        const next = pickBackgroundWidth()
        // 函数式更新 + 相等时返回原值：React 对相同值不会触发重渲染
        setWidth((prev) => (prev === next ? prev : next))
      }, 300)
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  // `url` 是兜底地址（老配置里的 regular）；有 rawUrl 就按当前档位现拼一个
  const targetSrc = buildBackgroundUrl(meta?.rawUrl ?? '', url, width)

  useEffect(() => {
    if (!targetSrc) return
    let cancelled = false
    const img = new window.Image()
    img.decoding = 'async'
    img.onload = () => {
      if (!cancelled) setLoadedSrc(targetSrc)
    }
    // 大图加载失败就一直停在模糊缩略图上，不显示破图、也不弹错误——
    // 背景加载失败不该打断用户看作品集
    img.src = targetSrc
    return () => {
      cancelled = true
    }
  }, [targetSrc])

  const layer = 'pointer-events-none fixed inset-0 -z-10 bg-cover bg-center bg-no-repeat'
  // 换档位期间继续显示上一张已加载好的图，不要退回模糊占位——那样每次
  // 拖动窗口都会闪一下糊图，比晚几百毫秒换成高清图难看得多
  const showing = loadedSrc

  return (
    <>
      {meta?.thumbUrl && (
        <div
          className={layer}
          style={{
            backgroundImage: `url(${meta.thumbUrl})`,
            // 放大一点点，避免模糊之后边缘露出没有像素的透明边
            transform: 'scale(1.06)',
            filter: 'blur(24px)',
          }}
          aria-hidden="true"
        />
      )}
      <div
        className={`${layer} transition-opacity duration-500 motion-reduce:transition-none`}
        style={{ backgroundImage: showing ? `url(${showing})` : undefined, opacity: showing ? 1 : 0 }}
        role={meta?.alt ? 'img' : undefined}
        aria-label={meta?.alt || undefined}
        aria-hidden={meta?.alt ? undefined : 'true'}
      />
      {/* 可调节遮罩：用户可能选到一张很亮或很暗的照片，这层保证前景内容
          始终清晰可读。light 模式压白纱、dark 模式压黑纱——方向必须跟主题
          一致才有意义（见 index.css 的 .photo-scrim） */}
      <div
        className="photo-scrim pointer-events-none fixed inset-0 -z-10"
        style={{ opacity: meta?.dim ?? DEFAULT_PHOTO_DIM }}
        aria-hidden="true"
      />
    </>
  )
}
