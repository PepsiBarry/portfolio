import GridLayout, { WidthProvider } from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'
import GridCanvasModule from './components/GridCanvasModule'
import { MODULE_REGISTRY } from './moduleRegistry'
import profileSeedJson from '../config/profile.json'
import contentJson from '../config/content.json'
import layoutJson from '../config/layout.json'
import type { ContentItemSeed, ContentKind, ContentSeed, ProfileSeed } from './types'

/**
 * 按 config/layout.json 渲染全部模块实例：1 个人信息 + 4 项目 + 1 教育 +
 * 1 实习，全部是同一种 CanvasModule（自由画布模块），只是 contentKind
 * + seed 不同。moduleId/位置/尺寸都读自 layout.json，不在这里手写第二份。
 *
 * 还没做的事（见 TEMPLATE_SYSTEM_SUMMARY.md）：
 *   - 真正的响应式断点（窄屏下减少列数、模块纵向堆叠），这里只是用
 *     WidthProvider 让网格宽度不再写死、跟着视口收缩（UX_REVIEW.md F11），
 *     列数还是固定 12 列不变——窄屏下每个模块会变窄变挤，但至少不会因为
 *     整个网格比视口还宽而出现横向滚动条/破版
 *   - "编辑 -> 导出 -> 手动提交仓库" 的正式持久化流程
 */
const GRID_COLS = 12
const ROW_HEIGHT = 40
/** 网格的宽度上限：宽屏下不会比这个更宽；窄屏下由 WidthProvider 量出容器
 *  实际宽度（受下面包裹 div 的 maxWidth 内联样式约束）自动收缩，不再是
 *  写死的常量 */
const GRID_MAX_WIDTH = 960

const ResponsiveWidthGridLayout = WidthProvider(GridLayout)

interface LayoutModuleConfig {
  moduleId: string
  contentKind: ContentKind
  refId: string | null
  x: number
  y: number
  w: number
  h: number
}

const profileSeed = profileSeedJson as ProfileSeed
const content = contentJson as {
  projects: ContentItemSeed[]
  education: ContentItemSeed[]
  experience: ContentItemSeed[]
}
const layoutConfig = layoutJson as { modules: LayoutModuleConfig[] }

const canvasConstraints = MODULE_REGISTRY['free-canvas']

/** project/education/experience 三个数组按 refId 查找种子数据；profile 没有 refId，直接用单例 */
function resolveSeed(mod: LayoutModuleConfig): ContentSeed {
  if (mod.contentKind === 'profile') return profileSeed
  const list =
    mod.contentKind === 'project'
      ? content.projects
      : mod.contentKind === 'education'
        ? content.education
        : content.experience
  const found = list.find((item) => item.id === mod.refId)
  if (!found) {
    throw new Error(
      `config/layout.json 中 moduleId="${mod.moduleId}" 的 refId="${mod.refId}" 在 content.json 里找不到对应条目`,
    )
  }
  return found
}

/** 拖拽手柄条上显示的标签：profile 固定文案，其余取种子数据的 title 拼上内容类型前缀 */
function labelFor(mod: LayoutModuleConfig, seed: ContentSeed): string {
  switch (mod.contentKind) {
    case 'profile':
      return '个人信息'
    case 'project':
      return `项目：${(seed as ContentItemSeed).title}`
    case 'education':
      return `教育经历：${(seed as ContentItemSeed).title}`
    case 'experience':
      return `实习经历：${(seed as ContentItemSeed).title}`
  }
}

const rglLayout = layoutConfig.modules.map((mod) => ({
  i: mod.moduleId,
  x: mod.x,
  y: mod.y,
  w: mod.w,
  h: mod.h,
  minW: canvasConstraints.minW,
  maxW: canvasConstraints.maxW,
  minH: canvasConstraints.minH,
  maxH: canvasConstraints.maxH,
}))

function App() {
  return (
    <div className="flex min-h-screen flex-col items-center gap-6 px-4 py-10">
      <h1 className="text-2xl font-bold">{profileSeed.name} 的作品集</h1>
      {/* w-full 让这个容器跟随视口收缩；style max-width 封顶宽屏下的最大宽度。
          ResponsiveWidthGridLayout（WidthProvider 包过的 GridLayout）会量这个
          容器的真实宽度作为网格宽度，不再是写死的像素值——窄屏下网格跟着变窄，
          不会因为比视口还宽而出现横向滚动条（UX_REVIEW.md F11）。 */}
      <div className="w-full" style={{ maxWidth: GRID_MAX_WIDTH }}>
        <ResponsiveWidthGridLayout
          className="border border-dashed border-gray-300"
          layout={rglLayout}
          cols={GRID_COLS}
          rowHeight={ROW_HEIGHT}
          draggableHandle=".grid-drag-handle"
          compactType={null}
          preventCollision
        >
          {layoutConfig.modules.map((mod) => {
            const seed = resolveSeed(mod)
            return (
              <div key={mod.moduleId}>
                <GridCanvasModule
                  moduleId={mod.moduleId}
                  contentKind={mod.contentKind}
                  seed={seed}
                  label={labelFor(mod, seed)}
                />
              </div>
            )
          })}
        </ResponsiveWidthGridLayout>
      </div>
    </div>
  )
}

export default App
