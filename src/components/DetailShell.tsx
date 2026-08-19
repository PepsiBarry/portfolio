import ThemeToggle from './ThemeToggle'
import BeianFooter from './BeianFooter'
import { href, linkHandler } from '../router'
import type { ProfileSeed } from '../types'

/**
 * 详情页共享外壳（第十七轮，从 ProjectDetailPage.tsx 拆出来）。
 *
 * 项目详情页、成绩详情页（/grades）、实习经历详情页（/experience/:slug）
 * 三类页面外层的"壳"完全一样：顶部常驻返回入口 + 主题切换 + 编辑齿轮、
 * 正文排版宽度、页脚备案号。区别只在 `<main>` 里放什么——那部分继续由
 * 各自的页面组件自己拼，这个文件只负责"壳"和几个跨页面复用的排版基本件
 * （`SectionHeading`/`Body`/`MetricsGrid`），不强迫非项目页面套用
 * `ProjectDetailData`（heroImage/图片清单）那套图片密集型的数据结构——
 * 成绩详情页没有首屏大图，实习详情页目前还没有任何素材，都不需要它。
 *
 * 四条架构约定跟 ProjectDetailPage.tsx 保持一致，这里不重复一遍：
 * 不套画布系统、不做动画、颜色只用现有令牌、真实路由不是弹层。
 */

/** 正文最大宽度。中文正文一行 40 字左右最舒服，再宽眼睛要横扫 */
export const PROSE_MAX = 'max-w-[68ch]'
/** 页面内容整体宽度上限，跟主页的网格宽度拉开一点，图才放得开 */
export const PAGE_MAX = 1120

export function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-3 text-lg font-semibold text-ink sm:text-xl">{children}</h2>
}

/** 段落正文。JSON/数据里用 \n 分段，这里拆成多个 <p>，不用 white-space:pre-line
 *  ——真正的段落间距要靠 <p> 的 margin，pre-line 只会挤出一个换行 */
export function Body({ text, muted = false }: { text: string; muted?: boolean }) {
  return (
    <>
      {text.split('\n').map((para, i) => (
        <p
          key={i}
          className={`${i > 0 ? 'mt-3' : ''} text-[15px] leading-[1.85] ${muted ? 'text-ink-soft' : 'text-ink'}`}
        >
          {para}
        </p>
      ))}
    </>
  )
}

/** 等宽字体数据条，呼应终端风格——项目详情页的 metrics、成绩详情页的
 *  总评分/一等学位线都用它，不用各画一遍。窄屏两列、平板三列、桌面按
 *  实际条数排（超过 5 条时仍然封顶 5 列，避免单格被挤成竖排数字）。 */
export function MetricsGrid({ items }: { items: { value: string; label: string }[] }) {
  if (items.length === 0) return null
  return (
    <section className="grid w-full grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3 lg:grid-cols-5">
      {items.map((m) => (
        <div key={m.label} className="flex flex-col items-center gap-1 bg-surface px-3 py-4">
          <span className="font-mono text-xl font-semibold leading-none text-ink sm:text-2xl">{m.value}</span>
          <span className="font-mono text-[11px] leading-none text-ink-soft">{m.label}</span>
        </div>
      ))}
    </section>
  )
}

interface DetailShellProps {
  profile: ProfileSeed
  children: React.ReactNode
}

/**
 * 详情页外壳：顶部常驻返回条 + 主体容器 + 页脚。`children` 是各页面自己的
 * 正文（标题/数据条/正文段落/专属内容），这里只管外面一层。
 */
export default function DetailShell({ profile, children }: DetailShellProps) {
  return (
    <div className="min-h-screen bg-page">
      {/*
        返回入口常驻可见（sticky 而不是 fixed）：详情页链接可能被单独分享，
        访客落地时需要一个明确的回主页入口。用 sticky 是因为 fixed 会脱离
        文档流盖住内容，而这一条本来就该占据顶部那一行的位置。
        主题切换和编辑入口也放这里——深浅色不是编辑功能；齿轮是一次完整
        的 /edit 跳转，确保生产环境会经过 Nginx 的 Basic Auth 校验。
      */}
      <div className="sticky top-0 z-20 border-b border-line bg-page/90 backdrop-blur">
        <div
          className="mx-auto flex w-full items-center justify-between gap-3 px-4 py-2.5 sm:px-6"
          style={{ maxWidth: PAGE_MAX }}
        >
          <a
            href={href('/')}
            onClick={linkHandler('/')}
            className="-ml-1 rounded px-2 py-1.5 font-mono text-xs text-ink-soft hover:bg-elevated hover:text-ink sm:text-sm"
          >
            ← 返回作品集
          </a>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <a
              href={href('/edit')}
              aria-label="进入编辑模式"
              title="进入编辑模式"
              className="rounded p-2 text-ink-soft transition-colors hover:bg-elevated hover:text-ink focus:outline-none focus:ring-2 focus:ring-accent"
            >
              ⚙
            </a>
          </div>
        </div>
      </div>

      <main
        className="mx-auto flex w-full flex-col gap-10 px-4 pb-4 pt-8 sm:gap-12 sm:px-6 sm:pt-12"
        style={{ maxWidth: PAGE_MAX }}
      >
        {children}
      </main>

      {/* 页脚备案号沿用主页那一套组件。详情页背景恒为 --bg-page（跟随主题），
          所以 onCustomBackground 传 false——这几页都没有用户自定义背景 */}
      <div className="mx-auto w-full px-4 pb-6 sm:px-6" style={{ maxWidth: PAGE_MAX }}>
        <BeianFooter
          icpLicense={profile.icpLicense}
          policeLicense={profile.policeLicense}
          onCustomBackground={false}
        />
      </div>
    </div>
  )
}

/** 找不到内容时的统一提示（项目详情页原来的写法，成绩/实习详情页也复用）。
 *  不套 DetailShell——这个状态下没有正文需要那套 sticky 头/页脚排版，一个
 *  居中的简短提示 + 返回链接就够了。 */
export function DetailNotFound({ message }: { message: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-page px-6 text-center">
      <p className="font-mono text-sm text-ink-soft">{message}</p>
      <a
        href={href('/')}
        onClick={linkHandler('/')}
        className="rounded border border-line-strong px-3 py-2 text-sm text-ink hover:bg-elevated"
      >
        ← 返回作品集
      </a>
    </div>
  )
}
