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
      title: `成绩详情 - ${profile.name}的作品集`,
      description: degree.summary || degree.overallLabel,
      url: href('/grades'),
    })
    return () => applyPageMeta(null)
  }, [degree, profile.name])

  if (!degree) return <DetailNotFound message="暂无成绩详情" />

  const metrics = [
    { value: degree.levelLabel, label: '学位等级' },
    { value: degree.overallLabel.replace(/^Overall\s*/i, ''), label: '总评分' },
    { value: `${degree.honoursThreshold}%`, label: degree.thresholdLabel },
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
