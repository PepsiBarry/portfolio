import { useEffect, useRef, useState } from 'react'
import { getImageMeta, imageUrls, type DetailImage } from '../projectDetail'

/**
 * 详情页里的一张图（第十二轮）。
 *
 * 三件事：
 *
 * 1. **<picture> 双格式**：source 给 webp，img 给 jpg/png 兜底。兜底扩展名
 *    从图片清单读——同一个目录里照片是 .jpg、界面截图是 .png，光看 key 猜不出来。
 *
 * 2. **缩略图占位**：先显示 400px 宽的 -thumb.webp 并打上模糊，大图 onload
 *    之后再换掉。占位图垫在底层用 background-image，大图叠在上面从
 *    opacity:0 淡入——**只有这一处 transition，不算"动画"**：它是加载状态的
 *    过渡，不是滚动渐入/视差那类装饰性动效，需求里明确禁掉的是后者。
 *
 * 3. **绝不放大小图**：max-width 取原生宽度（pcb-layout 只有 284px 宽），
 *    容器再宽也不会把它拉伸，只会两侧留白居中。width/height 写死在 <img>
 *    上让浏览器提前留版位，图片加载完不会把下面的内容顶下去。
 */
interface ProjectImageProps {
  slug: string
  image: DetailImage
  /** 首屏图不懒加载，其余都加 loading="lazy" */
  priority?: boolean
  /** 这张图在当前排版下最多能占多宽（并排时更窄），仍然不会超过原生宽度 */
  maxWidth?: number
}

export default function ProjectImage({ slug, image, priority = false, maxWidth }: ProjectImageProps) {
  const meta = getImageMeta(slug, image.key)
  const imgRef = useRef<HTMLImageElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [loaded, setLoaded] = useState(false)
  // 占位缩略图是否已经该加载了。见下面 IntersectionObserver 的注释
  const [near, setNear] = useState(priority)

  // 图片可能在 React 挂上 onLoad 之前就已经从缓存里读完了（尤其是返回上一页
  // 时），那样 onLoad 永远不会触发，占位模糊图会一直糊在那儿。挂载后同步查一次
  // complete 兜底。
  useEffect(() => {
    if (imgRef.current?.complete) setLoaded(true)
  }, [])

  /**
   * 占位缩略图必须自己做懒加载，**不能靠 loading="lazy"**：占位图是用 CSS
   * background-image 铺的，而 background-image 不受 loading 属性管辖，元素
   * 一进渲染树浏览器就会去取。实测首屏因此一次性拉了全部 10 张缩略图
   * （约 72KB）——正是"首屏只加载必要图片"要避免的事。
   *
   * 用 IntersectionObserver 把它推迟到快滚到时再设。rootMargin 给 400px
   * 提前量，让缩略图比原生懒加载的大图早一步到位，占位才有意义（它比大图
   * 小一个数量级，这点提前量足够先铺上）。
   */
  useEffect(() => {
    if (priority || near) return
    const el = boxRef.current
    if (!el) return
    // 老浏览器没有 IntersectionObserver：直接放弃占位效果，大图照常懒加载
    if (typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true)
          io.disconnect()
        }
      },
      { rootMargin: '400px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [priority, near])

  if (!meta) {
    // 清单里查不到这个 key：图片脚本没跑过，或者 JSON 里的 key 写错了。
    // 静默显示空白会让人以为"图还没做"，直接把 key 标出来更好排查。
    return (
      <figure className="my-2">
        <div className="rounded border border-dashed border-line-strong bg-elevated px-4 py-6 text-center font-mono text-xs text-ink-soft">
          缺少图片清单条目：{slug}/{image.key}
        </div>
      </figure>
    )
  }

  const urls = imageUrls(slug, image.key, meta)
  const cap = Math.min(meta.width, maxWidth ?? meta.width)

  return (
    <figure className="my-0 flex min-w-0 flex-col items-center">
      <div
        ref={boxRef}
        className="w-full overflow-hidden rounded-lg border border-line bg-elevated"
        style={{
          maxWidth: `${cap}px`,
          // 占位：模糊的缩略图，只有滚近了（或首屏图）才真正去取
          backgroundImage: !loaded && near ? `url("${urls.thumb}")` : undefined,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <picture>
          <source srcSet={urls.webp} type="image/webp" />
          <img
            ref={imgRef}
            src={urls.fallback}
            alt={image.alt}
            width={meta.width}
            height={meta.height}
            loading={priority ? 'eager' : 'lazy'}
            decoding={priority ? 'sync' : 'async'}
            onLoad={() => setLoaded(true)}
            className="block h-auto w-full"
            style={{
              opacity: loaded ? 1 : 0,
              transition: 'opacity 180ms linear',
              filter: loaded ? undefined : 'blur(8px)',
            }}
          />
        </picture>
      </div>
      {image.caption && (
        // 图注用等宽字体，跟数据条、技术参数一起呼应后台截图的终端风格
        <figcaption className="mt-2 max-w-[46ch] text-center font-mono text-xs leading-relaxed text-ink-soft">
          {image.caption}
        </figcaption>
      )}
    </figure>
  )
}
