import { useEffect } from 'react'
import DetailShell, { Body, DetailNotFound, PROSE_MAX } from './DetailShell'
import { href } from '../router'
import { applyPageMeta } from '../seo'
import type { ContentItemSeed, ProfileSeed } from '../types'

/**
 * 实习/工作经历详情页（第十七轮），路由 `/experience/:slug`。
 *
 * 这一轮只搭架子和路由接口——标题、职位、时间段这些已经在 content.json
 * 里的真实字段照常显示，正文详情**没有素材**，用户会在后续会话里单独
 * 提供，这里只放一句"正在整理中"的占位说明，不编造实习经历的具体内容
 * （任务约束明确要求）。以后往这里填内容时：`experience` prop 就是
 * content.json 里对应的那条记录，可以直接读它的 `description` 字段替换
 * 掉下面这段占位 Body；如果需要图片/更丰富的排版，参考
 * ProjectDetailPage.tsx 的 `Section`/`DetailSection` 那一套，这个文件目前
 * 故意没有引入图片清单机制（还没有图可以放）。
 */

interface ExperienceDetailPageProps {
  slug: string
  profile: ProfileSeed
  /** content.json 里对应的记录；找不到（refId 对不上/已被删除）时为 null，
   *  页面显示"找不到"而不是拿假数据顶上 */
  experience: ContentItemSeed | null
}

export default function ExperienceDetailPage({ slug, profile, experience }: ExperienceDetailPageProps) {
  useEffect(() => {
    if (!experience) return
    applyPageMeta({
      title: `${experience.title} - ${profile.siteTitle}`,
      description: experience.role || experience.title,
      url: href(`/experience/${slug}`),
    })
    return () => applyPageMeta(null)
  }, [experience, profile.siteTitle, slug])

  if (!experience) return <DetailNotFound message={`找不到这段经历：${slug}`} />

  return (
    <DetailShell profile={profile}>
      <header className={`mx-auto w-full ${PROSE_MAX}`}>
        <h1 className="text-2xl font-bold leading-tight text-ink sm:text-3xl">{experience.title}</h1>
        {(experience.role || experience.period) && (
          <p className="mt-2 font-mono text-xs text-ink-soft sm:text-sm">
            {[experience.role, experience.period].filter(Boolean).join(' · ')}
          </p>
        )}
      </header>

      {/* 详情正文占位——真实内容由用户后续提供，见文件顶部注释 */}
      <section className={`mx-auto w-full ${PROSE_MAX}`}>
        <div className="rounded-lg border border-dashed border-line-strong bg-elevated px-5 py-8 text-center">
          <Body text="详情内容正在整理中。" muted />
        </div>
      </section>
    </DetailShell>
  )
}
