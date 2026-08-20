/**
 * 项目详情页的数据层（第十二轮）。
 *
 * 两份数据合起来描述一个详情页：
 *   config/projects/<slug>.json            人写的内容（标题、段落、图注）
 *   config/projects/manifests/<slug>.json  脚本产出的图片清单（兜底扩展名、原生宽高）
 *
 * 两份都用 import.meta.glob 一次性 eager 引入，所以**新增一个项目只需要
 * 放 JSON + 跑一次图片脚本，不用改任何组件代码**——这是本页最核心的约定，
 * 后面 ROS2、种草机、C# 都按这个来。
 *
 * 为什么内容和图片清单分成两份：清单是 scripts/process-images.mjs 每次跑
 * 都会重写的产物，内容是手写的。混在一个文件里，跑一次脚本就会把人写的
 * 文案冲掉。
 */

/** 图片清单里的一条：兜底格式和原生尺寸，都由图片脚本量出来 */
export interface ImageMeta {
  /** 兜底格式的扩展名。照片是 jpg、界面截图是 png，同一个目录里两种都有 */
  fallback: string
  width: number
  height: number
}

export interface DetailImage {
  key: string
  /** 图注。image-single 允许没有图注 */
  caption?: string
  /** 无障碍替代文本。必填——每张图都要有有意义的 alt */
  alt: string
}

export type DetailSection =
  | { type: 'text'; heading?: string; body: string }
  | { type: 'image-single'; image: DetailImage }
  | { type: 'image-pair'; images: DetailImage[] }
  | { type: 'image-triple'; images: DetailImage[] }
  | { type: 'closing'; heading?: string; body: string }

export interface ProjectDetailData {
  slug: string
  title: string
  subtitle?: string
  intro: string
  heroImage: string
  heroAlt?: string
  metrics: { value: string; label: string }[]
  sections: DetailSection[]
}

/** slug -> 内容 */
const contentModules = import.meta.glob<{ default: ProjectDetailData }>('../config/projects/*.json', {
  eager: true,
})
/** slug -> 图片清单 */
const manifestModules = import.meta.glob<{ default: Record<string, ImageMeta> }>(
  '../config/projects/manifests/*.json',
  { eager: true },
)

/** 从 glob 的路径键里取出文件名（不含扩展名）当 slug */
const slugOf = (path: string) => path.slice(path.lastIndexOf('/') + 1, -'.json'.length)

const DETAILS = new Map<string, ProjectDetailData>()
for (const [path, mod] of Object.entries(contentModules)) {
  // manifests/ 是子目录，上面那条 glob 的 `*` 不会跨目录匹配到它，这里不用额外排除
  DETAILS.set(slugOf(path), mod.default)
}

const MANIFESTS = new Map<string, Record<string, ImageMeta>>()
for (const [path, mod] of Object.entries(manifestModules)) {
  MANIFESTS.set(slugOf(path), mod.default)
}

export function getProjectDetail(slug: string): ProjectDetailData | null {
  return DETAILS.get(slug) ?? null
}

/** 有详情页的 slug 集合，主页据此决定哪些项目卡片显示"查看详情"入口 */
export function hasProjectDetail(slug: string): boolean {
  return DETAILS.has(slug)
}

export function getImageMeta(slug: string, key: string): ImageMeta | null {
  return MANIFESTS.get(slug)?.[key] ?? null
}

/**
 * 一张图的三个 URL。图片放在 public/ 下，构建时原样复制，所以这里要自己
 * 拼上部署基路径（BASE_URL），不能写成裸的 `/project-media/...`——站点部署在
 * GitHub Pages 子路径时那样会 404。
 *
 * 目录名故意不叫 `projects`：它跟前端路由 `/projects/:slug` 撞了名字——
 * 生产环境下 `public/projects/<slug>/` 这个物理目录一旦存在，Nginx 的
 * `try_files $uri $uri/ ...` 命中 `$uri/` 分支后会对 `/projects/<slug>`
 * （不带斜杠，也就是详情页链接真正指向的地址）发 301 到带斜杠的目录路径，
 * 目录下没有 index.html、autoindex 又关着，最终变成 403——详情页整个打不
 * 开。改成 `project-media` 这个不会跟任何路由重名的目录名，从根上避免这
 * 类静态资源目录和 SPA 路由撞名的问题。
 */
export function imageUrls(slug: string, key: string, meta: ImageMeta) {
  const base = `${import.meta.env.BASE_URL}project-media/${slug}/${key}`
  return { webp: `${base}.webp`, fallback: `${base}.${meta.fallback}`, thumb: `${base}-thumb.webp` }
}

/**
 * content.json 里的项目 id 与详情页 slug 的对应关系。
 *
 * 两边的命名习惯不一样（content.json 用 `project-stm32-outdoor-security`
 * 这种带前缀的 id，详情页用短 slug），硬要统一得改动已有配置，不值当。
 * 这张表就是唯一的桥，新增项目时在这里加一行。查不到的项目**不显示**
 * 详情入口——这正是需求要的"没有详情页的模块不显示这个入口"。
 */
const PROJECT_ID_TO_SLUG: Record<string, string> = {
  'project-zhongcaoji': 'zhongcaoji',
  'project-stm32-outdoor-security': 'stm32-outdoor',
  'project-csharp-test-data-analysis': 'csharp-setb',
  'project-ros2-warehouse-robot': 'ros2-warehouse',
}

export function slugForProjectId(projectId: string): string | null {
  const slug = PROJECT_ID_TO_SLUG[projectId]
  return slug && hasProjectDetail(slug) ? slug : null
}
