import GridLayout from 'react-grid-layout'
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
 *   - ResponsiveGridLayout / 响应式断点，这里仍是固定宽度的最小验证
 *   - "编辑 -> 导出 -> 手动提交仓库" 的正式持久化流程
 */
const GRID_COLS = 12
const ROW_HEIGHT = 40
const GRID_WIDTH = 960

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
    <div className="flex min-h-screen flex-col items-center gap-6 py-10">
      <h1 className="text-2xl font-bold">{profileSeed.name} 的作品集</h1>
      <GridLayout
        className="border border-dashed border-gray-300"
        layout={rglLayout}
        cols={GRID_COLS}
        rowHeight={ROW_HEIGHT}
        width={GRID_WIDTH}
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
      </GridLayout>
    </div>
  )
}

export default App
