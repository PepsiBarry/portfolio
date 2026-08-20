import { useEffect } from 'react'
import ProjectImage from './ProjectImage'
import DetailShell, { Body, DetailNotFound, MetricsGrid, PROSE_MAX, SectionHeading } from './DetailShell'
import { getProjectDetail, getImageMeta, imageUrls, type DetailSection } from '../projectDetail'
import { href } from '../router'
import { applyPageMeta } from '../seo'
import type { ProfileSeed } from '../types'

/**
 * 项目详情页模板（第十二轮，第十七轮拆出公共外壳到 DetailShell.tsx）。
 *
 * ── 架构约定，改之前先读 ──────────────────────────────────────────
 *
 * 1. **不走 Konva 画布**。这是一个普通的 DOM 滚动页面：整幅大图、精确的
 *    排版节奏、窄屏回流，这三件事画布都不擅长（画布是固定设计尺寸 + 整体
 *    缩放，图片一缩就糊，也没法让三图并排在窄屏变成纵向堆叠）。
 * 2. **版式写死在这个组件里，内容全部来自 JSON**。新增一个项目 = 加一份
 *    config/projects/<slug>.json + 跑一次图片脚本，不改这里任何一行。
 * 3. **不做动画**。没有滚动渐入、视差、数字滚动。唯一的 transition 是图片
 *    从模糊占位淡入清晰图，那属于加载状态反馈不是装饰动效。
 * 4. **颜色只用现有令牌**（bg-page / text-ink / border-line ...），不另起
 *    一套配色，所以三态主题切换在这页天然生效。
 *
 * 外层的"壳"（顶部返回条/主题切换/编辑齿轮/页脚）跟成绩详情页、实习经历
 * 详情页共用 `DetailShell.tsx`，这个文件只保留项目详情页专属的部分：
 * 首屏大图、图片清单驱动的三种 image-* section、`ProjectDetailData` 这套
 * 数据形状。
 */

/** 并排图片时每张图能占的最大宽度，用来阻止小图被拉伸 */
const PAIR_MAX = 520
const TRIPLE_MAX = 340

function Section({ section, slug }: { section: DetailSection; slug: string }) {
  switch (section.type) {
    case 'text':
      return (
        <section className={`mx-auto w-full ${PROSE_MAX}`}>
          {section.heading && <SectionHeading>{section.heading}</SectionHeading>}
          <Body text={section.body} />
        </section>
      )

    case 'closing':
      // 结尾段落：小一号、灰色，跟正文拉开层次，上面加一条分隔线收住整页
      return (
        <section className={`mx-auto w-full ${PROSE_MAX} border-t border-line pt-8`}>
          {section.heading && (
            <h2 className="mb-3 font-mono text-sm font-medium text-ink-soft">{section.heading}</h2>
          )}
          <div className="text-sm">
            <Body text={section.body} muted />
          </div>
        </section>
      )

    case 'image-single':
      return (
        <section className="w-full">
          <ProjectImage slug={slug} image={section.image} />
        </section>
      )

    case 'image-pair':
      // 窄屏纵向堆叠（grid-cols-1），>=768px 才并排。items-start 让两张
      // 高度不同的图顶部对齐，而不是被拉成一样高
      return (
        <section className="grid w-full grid-cols-1 items-start gap-6 md:grid-cols-2">
          {section.images.map((img) => (
            <ProjectImage key={img.key} slug={slug} image={img} maxWidth={PAIR_MAX} />
          ))}
        </section>
      )

    case 'image-triple':
      return (
        <section className="grid w-full grid-cols-1 items-start gap-6 md:grid-cols-3">
          {section.images.map((img) => (
            <ProjectImage key={img.key} slug={slug} image={img} maxWidth={TRIPLE_MAX} />
          ))}
        </section>
      )
  }
}

interface ProjectDetailPageProps {
  slug: string
  profile: ProfileSeed
}

export default function ProjectDetailPage({ slug, profile }: ProjectDetailPageProps) {
  const data = getProjectDetail(slug)
  const heroMeta = data ? getImageMeta(slug, data.heroImage) : null

  // 路由切换时更新 title 和分享 meta；离开这一页时还原成主页那套。
  // 依赖数组里放 slug 而不是 data：data 是模块级常量，引用永远不变
  useEffect(() => {
    if (!data) return
    applyPageMeta({
      title: `${data.title} - ${profile.siteTitle}`,
      description: data.intro,
      image: heroMeta ? imageUrls(slug, data.heroImage, heroMeta).webp : undefined,
      url: href(`/projects/${slug}`),
    })
    return () => applyPageMeta(null)
  }, [slug, data, heroMeta, profile.siteTitle])

  if (!data) return <DetailNotFound message={`找不到项目：${slug}`} />

  return (
    <DetailShell profile={profile}>
      {/* ── 顶部：标题 / 副标题 / 说明 ── */}
      <header className={`mx-auto w-full ${PROSE_MAX}`}>
        <h1 className="text-2xl font-bold leading-tight text-ink sm:text-3xl">{data.title}</h1>
        {data.subtitle && <p className="mt-2 font-mono text-xs text-ink-soft sm:text-sm">{data.subtitle}</p>}
        <p className="mt-5 text-[15px] leading-[1.85] text-ink">{data.intro}</p>
      </header>

      {/* 首屏配图：唯一一张 priority（不懒加载） */}
      <ProjectImage slug={slug} image={{ key: data.heroImage, alt: data.heroAlt ?? data.title }} priority />

      {/*
        ── 数据条 ──
        等宽字体，呼应后台截图的终端风格。窄屏两列、平板三列、桌面一行五个：
        五个数字在 375px 下挤一行每格只有 70px，数值会折行错位。
      */}
      <MetricsGrid items={data.metrics} />

      {data.sections.map((section, i) => (
        <Section key={i} section={section} slug={slug} />
      ))}
    </DetailShell>
  )
}
