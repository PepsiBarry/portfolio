/**
 * 实习/工作经历详情页的 id -> slug 映射（第十七轮）。
 *
 * 跟 `src/projectDetail.ts` 里 `PROJECT_ID_TO_SLUG` 是同一个模式：两边命名
 * 习惯不一样（content.json 用带前缀的 id，详情页用短 slug），这张表是唯一
 * 的桥，新增一段经历时在这里加一行。查不到的经历**不显示**"查看详情"
 * 入口——跟项目那边一致的降级方式。
 *
 * 这份详情页本身目前只是占位架子（ExperienceDetailPage.tsx），没有
 * project 详情页那套图片清单机制——工作经历详情还没有素材，等用户后续
 * 提供，不在这里预先编造内容。
 */
const EXPERIENCE_ID_TO_SLUG: Record<string, string> = {
  'experience-jingjiawei': 'jingjia-micro',
}

export function slugForExperienceId(experienceId: string): string | null {
  return EXPERIENCE_ID_TO_SLUG[experienceId] ?? null
}

/** 反过来按 slug 找 content.json 里对应的 experience id，详情页路由用 */
export function experienceIdForSlug(slug: string): string | null {
  const entry = Object.entries(EXPERIENCE_ID_TO_SLUG).find(([, s]) => s === slug)
  return entry ? entry[0] : null
}
