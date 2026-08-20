import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import DetailShell, { Body, DetailNotFound, MetricsGrid, PROSE_MAX, SectionHeading } from './DetailShell'
import DegreeSection, { DEGREE_SECTION_WIDTH } from './DegreeSection'
import { href } from '../router'
import { applyPageMeta } from '../seo'
import type { ProfileSeed } from '../types'

/**
 * 成绩详情页（第十七轮），路由 `/grades`。
 *
 * 三年加权平均分图表原来画在"个人信息"模块里（第十五轮），这一轮把
 * "个人信息"改成紧凑纵向卡片后腾不出图表需要的横向空间，所以搬到这个
 * 独立页面——教育经历卡片新增一个"查看成绩详情 →"入口链过来。图表本身
 * （`DegreeSection.tsx`）完全没改，一个字段都没动，只是换了个使用位置：
 * 它是自包含组件（吃 `degree` + `scale` 两个 prop，自己是一个独立
 * Konva Stage，不依赖 CanvasModule 那套自由画布 elements[] 系统），
 * 原地搬过来用即可。
 *
 * 页面外壳复用 `DetailShell.tsx`（跟项目详情页、实习经历详情页共用），
 * 数据条复用 `MetricsGrid`——总评分和一等学位线本来就是"一组关键数字"，
 * 跟项目详情页的 metrics 是同一种视觉语言。
 */

/** 图表在这个独立页面里可以比在小小的模块卡片里画得更大——响应式地按容器
 *  宽度换算 scale，允许放大到 1.5 倍（DegreeSection 本身的 scale 没有
 *  "只缩小不放大"的限制，那条限制只存在于 canvasModuleUtils.ts 的
 *  computeScale，是给自由画布模块用的，这里不适用）。 */
const MAX_SCALE = 1.5

/**
 * "三年完整成绩"模块的分数配色（第三十轮）。五档区间是**固定的**
 * （40-49/50-59/60-69/70-79/80-100），不是按这批课程成绩内部的相对最高
 * 最低值动态归一化——70 分在任何一批数据里都应该显得比 50 分深，不能因为
 * 这学期恰好考得普遍高/低就改变视觉上的深浅含义。
 *
 * 颜色用 `--accent` 令牌的不同不透明度叠出五级深浅，不另起一套色值：
 * 三态主题、五种配色预设切换时这块自动跟着变，不需要在这里维护第二份
 * 调色板。不透明度越高越接近 100% 纯色的 `bg-accent`（跟"实心按钮用
 * text-accent-ink 保证对比度"是同一个搭配关系），所以后两档（70 分以上）
 * 背景已经比较饱和，改用 text-accent-ink 保证文字可读；前三档背景仍然
 * 是浅色调，用 text-ink 即可。
 */
const SCORE_TIERS: { max: number; bg: string; text: string }[] = [
  { max: 49, bg: 'bg-accent/12', text: 'text-ink' },
  { max: 59, bg: 'bg-accent/28', text: 'text-ink' },
  { max: 69, bg: 'bg-accent/46', text: 'text-ink' },
  { max: 79, bg: 'bg-accent/70', text: 'text-accent-ink' },
  { max: 100, bg: 'bg-accent', text: 'text-accent-ink' },
]
function scoreTier(score: number) {
  return SCORE_TIERS.find((tier) => score <= tier.max) ?? SCORE_TIERS[SCORE_TIERS.length - 1]
}

function useChartScale() {
  const ref = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const apply = (width: number) => setScale(Math.min(MAX_SCALE, width / DEGREE_SECTION_WIDTH))
    apply(el.clientWidth)
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry) apply(entry.contentRect.width)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, scale] as const
}

interface GradesPageProps {
  profile: ProfileSeed
}

export default function GradesPage({ profile }: GradesPageProps) {
  const degree = profile.degree
  const [chartRef, scale] = useChartScale()

  useEffect(() => {
    if (!degree) return
    applyPageMeta({
      title: `成绩详情 - ${profile.siteTitle}`,
      description: degree.summary || degree.overallLabel,
      url: href('/grades'),
    })
    return () => applyPageMeta(null)
  }, [degree, profile.siteTitle])

  if (!degree) return <DetailNotFound message="暂无成绩详情" />

  const metrics = [
    { value: degree.levelLabel, label: '学位等级' },
    { value: degree.overallLabel.replace(/^Overall\s*/i, ''), label: '总评分' },
    { value: `${degree.honoursThreshold}%`, label: degree.thresholdLabel },
    { value: degree.scholarshipAmount, label: '奖学金' },
  ]

  return (
    <DetailShell profile={profile}>
      <header className={`mx-auto w-full ${PROSE_MAX}`}>
        <h1 className="text-2xl font-bold leading-tight text-ink sm:text-3xl">成绩详情</h1>
        <p className="mt-5 text-[15px] leading-[1.85] text-ink">{degree.summary}</p>
      </header>

      <MetricsGrid items={metrics} />

      <section className={`mx-auto w-full ${PROSE_MAX}`}>
        <SectionHeading>三年加权平均分</SectionHeading>
        <div ref={chartRef} className="w-full" style={{ height: 190 * scale }}>
          <DegreeSection degree={degree} scale={scale} />
        </div>
      </section>

      {degree.courseResults.length > 0 && (
        <section className={`mx-auto w-full ${PROSE_MAX}`}>
          <SectionHeading>三年完整成绩</SectionHeading>
          <div className="flex flex-col gap-6">
            {degree.courseResults.map((yearResult) => (
              <div key={yearResult.year}>
                <h3 className="mb-2 font-mono text-xs font-medium text-ink-soft">{yearResult.year}</h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {yearResult.courses.map((course) => {
                    const tier = scoreTier(course.score)
                    return (
                      <div
                        key={course.nameEn}
                        className={`flex flex-col gap-1 rounded-lg border border-line px-3 py-2.5 ${tier.bg}`}
                      >
                        <span className={`text-[13px] leading-snug ${tier.text}`}>{course.nameZh}</span>
                        <span className={`text-[10.5px] leading-snug opacity-70 ${tier.text}`}>{course.nameEn}</span>
                        <span className={`mt-0.5 font-mono text-lg font-semibold leading-none ${tier.text}`}>
                          {course.score}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {degree.tooltip && (
        <section className={`mx-auto w-full ${PROSE_MAX} border-t border-line pt-8`}>
          <h2 className="mb-3 font-mono text-sm font-medium text-ink-soft">关于「{degree.levelLabel}」</h2>
          <div className="text-sm">
            <Body text={degree.tooltip} muted />
          </div>
        </section>
      )}
    </DetailShell>
  )
}
