import { UNSPLASH_HOME_LINK, photographerLink } from '../unsplash'
import type { UnsplashBackgroundMeta } from '../types'

/**
 * Unsplash 背景的署名（第三轮）。
 *
 * **这不是可以省略的装饰**：Unsplash 的 API 使用条款要求署名必须同时出现
 * 摄影师和 Unsplash 两个链接，且两个链接都带 utm 参数，不遵守会被封应用。
 * 标准格式就是下面这句 "Photo by <摄影师> on Unsplash"，摄影师名用
 * `user.name`（不是 username）。
 *
 * 编辑模式和访客模式都渲染——合规要求跟"谁在看"无关。样式做小做淡钉在
 * 页面右下角，尽量不影响作品集本身的观感，但必须可读、链接必须可点：
 * 所以底下垫了一层半透明深色底 + 模糊，免得背景图正好是浅色时白字看不见。
 *
 * ⚠️ **这个组件是"全站颜色走令牌"这条规则的有意例外**（第四轮）：它不用
 * `--text-primary` / `--bg-surface` 那套，而是写死了半透明黑底 + 白字。
 * 理由是它压在一张**用户任选的照片**上，不是压在主题化的界面底板上——
 * 那张照片可能亮可能暗，跟当前是 light 还是 dark 模式毫无关系。跟着主题
 * 走反而会坏事：dark 模式配一张雪景照片，深色文字直接消失。固定的
 * "深色底 + 白字"在任何照片上都能读，这是这里唯一可靠的选择。
 */
export default function UnsplashAttribution({ meta }: { meta: UnsplashBackgroundMeta }) {
  return (
    <div className="pointer-events-none fixed bottom-2 right-2 z-40 max-w-[min(90vw,22rem)]">
      <p className="pointer-events-auto rounded bg-black/45 px-2 py-1 text-[11px] leading-tight text-white/90 backdrop-blur-sm">
        Photo by{' '}
        <a
          href={photographerLink(meta.photographerUrl)}
          target="_blank"
          rel="noopener noreferrer"
          className="underline decoration-white/40 underline-offset-2 hover:text-white hover:decoration-white"
        >
          {meta.photographerName}
        </a>{' '}
        on{' '}
        <a
          href={UNSPLASH_HOME_LINK}
          target="_blank"
          rel="noopener noreferrer"
          className="underline decoration-white/40 underline-offset-2 hover:text-white hover:decoration-white"
        >
          Unsplash
        </a>
      </p>
    </div>
  )
}
