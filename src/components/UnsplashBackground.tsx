import { useEffect, useState } from 'react'
import { DEFAULT_PHOTO_DIM, type UnsplashBackgroundMeta } from '../types'

/**
 * Unsplash 背景的渲染层（第三轮）。
 *
 * 用两层叠起来解决"大图加载期间白屏"的问题（需求 3-5）：
 *   下层：`urls.thumb`（几百字节到几 KB，基本瞬间到位），放大铺满 + 高斯
 *         模糊，看起来就是一张还没加载完的糊图，比白屏体面得多；
 *   上层：`urls.regular`，用一个隐藏的 Image 对象预加载，**加载完成之后**
 *         才把它设成背景并淡入——不这样做的话，浏览器会一边下载一边从上到
 *         下刷出图片，比先糊后清更难看。
 *
 * 故意不用 `urls.full`：那是原图，动辄几 MB，作为背景没有画质收益，只有
 * 加载时间的代价。
 *
 * 图片直接 hotlink 到 Unsplash 的 URL，不下载不转存——这是 Unsplash 使用
 * 条款的硬性要求（见 src/unsplash.ts 顶部注释）。
 */
export default function UnsplashBackground({ url, meta }: { url: string; meta?: UnsplashBackgroundMeta }) {
  const [fullLoaded, setFullLoaded] = useState(false)

  useEffect(() => {
    setFullLoaded(false)
    if (!url) return
    let cancelled = false
    const img = new window.Image()
    img.onload = () => {
      if (!cancelled) setFullLoaded(true)
    }
    // 大图加载失败时就一直停在模糊缩略图上，不显示破图、也不报错弹窗——
    // 背景加载失败不该打断用户看作品集
    img.src = url
    return () => {
      cancelled = true
    }
  }, [url])

  const layer = 'pointer-events-none fixed inset-0 -z-10 bg-cover bg-center bg-no-repeat'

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
          // 纯装饰层，屏幕阅读器不需要知道它的存在
          aria-hidden="true"
        />
      )}
      <div
        className={`${layer} transition-opacity duration-500 motion-reduce:transition-none`}
        style={{ backgroundImage: `url(${url})`, opacity: fullLoaded ? 1 : 0 }}
        role={meta?.alt ? 'img' : undefined}
        aria-label={meta?.alt || undefined}
        aria-hidden={meta?.alt ? undefined : 'true'}
      />
      {/* 可调节遮罩（第五轮）：用户可能选到一张很亮或很暗的照片，这层保证
          前景内容始终清晰可读。light 模式压白纱、dark 模式压黑纱——方向
          必须跟主题一致才有意义（见 index.css 的 .photo-scrim） */}
      <div
        className="photo-scrim pointer-events-none fixed inset-0 -z-10"
        style={{ opacity: meta?.dim ?? DEFAULT_PHOTO_DIM }}
        aria-hidden="true"
      />
    </>
  )
}
