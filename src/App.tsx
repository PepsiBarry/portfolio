import { useState } from 'react'
import GridLayout, { WidthProvider } from 'react-grid-layout'
import type { Layout } from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'
import GridCanvasModule from './components/GridCanvasModule'
import BackgroundPicker from './components/BackgroundPicker'
import AnimatedBackground from './components/AnimatedBackground'
import VideoBackground from './components/VideoBackground'
import { MODULE_REGISTRY } from './moduleRegistry'
import profileSeedJson from '../config/profile.json'
import contentJson from '../config/content.json'
import layoutJson from '../config/layout.json'
import type {
  CanvasElement,
  ContentItemSeed,
  ContentKind,
  ContentSeed,
  ProfileBackground,
  ProfileSeed,
} from './types'

/**
 * 按 config/layout.json 渲染全部模块实例：1 个人信息 + 4 项目 + 1 教育 +
 * 1 实习，全部是同一种 CanvasModule（自由画布模块），只是 contentKind
 * + seed 不同。moduleId/位置/尺寸都读自 layout.json，不在这里手写第二份。
 *
 * "编辑 -> 导出" 链路（CLAUDE.md 里描述的正式持久化流程）：
 *   1. profileData/contentData 是 App 级别的 React state，初始值来自
 *      config/profile.json、config/content.json（不是模块级常量了）。
 *   2. 每个 CanvasModule 内部点击"保存"时，除了原有的 console.log/
 *      localStorage 那份视觉反馈缓存之外，会通过 onSave 回调把当前的
 *      canvasElements 上报给 App，App 用 handleModuleSave 写进
 *      profileData（moduleId 是 profile 的那个）或者 contentData 对应
 *      条目（按 refId 匹配 projects/education/experience 数组里的一项）。
 *   3. 页面顶部的"导出配置"按钮把此刻内存里最新的 profileData/contentData/
 *      layoutModules 三份数据分别序列化成 JSON，触发浏览器下载三个文件
 *      （profile.json / content.json / layout.json）。
 *   4. 下载下来的三个文件需要手动替换 /config 目录下的同名文件、
 *      git commit 提交——这一步是有意留给人工操作的，不在程序里自动化。
 *
 * layout.json 参与编辑：layoutModules 是 App 级别的 React state，初始值
 * 来自 config/layout.json；<ResponsiveWidthGridLayout> 的 onLayoutChange
 * 在每次挂载/拖拽/缩放网格模块之后把最新的 x/y/w/h 合并回 layoutModules
 * （按 moduleId 匹配，见 handleLayoutChange），"导出配置"导出的
 * layout.json 用的是这份最新 state，不是原始导入的静态 JSON。
 *
 * "站主编辑模式 / 访客浏览模式"分离：访问 `?edit=1` 时是编辑模式（完整
 * 工具栏：拖拽网格模块、拖拽/添加/编辑画布元素、每个模块的"保存"、顶部
 * "导出配置"）；不带这个参数时是访客浏览模式，网格本身（isDraggable/
 * isResizable）和每个模块内部（CanvasModule 的 isEditMode prop）都会
 * 锁定成只读展示，具体每一处怎么锁的见 CanvasModule.tsx 和
 * GridCanvasModule.tsx 里的注释。
 *
 * 还没做的事（见 TEMPLATE_SYSTEM_SUMMARY.md / SESSION_SUMMARY.md）：
 *   - 真正的响应式断点（窄屏下减少列数、模块纵向堆叠），这里只是用
 *     WidthProvider 让网格宽度不再写死、跟着视口收缩（UX_REVIEW.md F11），
 *     列数还是固定 12 列不变
 */

/** 站主编辑模式的判定：URL 带 ?edit=1。纯前端静态站点，没有登录态/权限
 *  校验——这只是"把编辑工具栏从访客视图里藏起来"的展示层开关，不是真正
 *  的访问控制（谁都可以自己在地址栏加上 ?edit=1），这点在 CLAUDE.md 里
 *  也如实写了。 */
function getIsEditMode(): boolean {
  return new URLSearchParams(window.location.search).get('edit') === '1'
}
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

interface ContentData {
  projects: ContentItemSeed[]
  education: ContentItemSeed[]
  experience: ContentItemSeed[]
}

/** content.json 里三个数组按 contentKind 找对应的 key；profile 没有对应数组，调用方不应该传 profile 进来 */
function contentListKey(kind: 'project' | 'education' | 'experience'): keyof ContentData {
  return kind === 'project' ? 'projects' : kind
}

/** config/layout.json 的初始内容，只在 App 的 layoutModules state 惰性初始化时读一次 */
const initialLayoutModules = (layoutJson as { modules: LayoutModuleConfig[] }).modules

const canvasConstraints = MODULE_REGISTRY['free-canvas']

/** project/education/experience 三个数组按 refId 查找种子数据；profile 没有 refId，直接用单例 */
function resolveSeed(mod: LayoutModuleConfig, profileData: ProfileSeed, contentData: ContentData): ContentSeed {
  if (mod.contentKind === 'profile') return profileData
  const list = contentData[contentListKey(mod.contentKind)]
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

/** layoutModules（App state）转成 react-grid-layout 要的 layout 数组格式，尺寸约束读注册表 */
function toRglLayout(modules: LayoutModuleConfig[]) {
  return modules.map((mod) => ({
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
}

/**
 * profileData.background 转成页面最外层容器要用的内联样式。只处理
 * "纯色"和"静态图片"这两种能直接用 CSS 属性表达的情况；"预设动画"和
 * "上传视频"这两种需要渲染真实 DOM 节点（canvas/video/多层 div），
 * 不是几个内联样式属性能表达的，交给 renderBackgroundLayer 处理，
 * 这里对它们统一返回空对象（透明，让下面渲染的背景层透出来）。
 * value 为空字符串（比如还没选过背景图就切到 image 类型，理论上不会
 * 发生，但防御一下）时回退成白色，不留下一片没有背景色/背景图的区域。
 */
function backgroundStyle(background: ProfileBackground): React.CSSProperties {
  if (background.type === 'image' && background.value) {
    return {
      backgroundImage: `url(${background.value})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      backgroundRepeat: 'no-repeat',
    }
  }
  if (background.type === 'animated' || background.type === 'video') {
    return {}
  }
  return { backgroundColor: background.value || '#ffffff' }
}

/** "预设动画"/"上传视频" 这两种背景需要渲染真实 DOM 节点（fixed 铺满整个视口，
 *  层级在所有内容之下），跟 backgroundStyle 的内联样式是互补关系，不是替代——
 *  纯色/图片这两种此处返回 null，什么都不额外渲染，靠 backgroundStyle 就够了 */
function renderBackgroundLayer(background: ProfileBackground): React.ReactNode {
  if (background.type === 'animated' && background.value) {
    return <AnimatedBackground presetId={background.value} />
  }
  if (background.type === 'video' && background.value) {
    return <VideoBackground src={background.value} />
  }
  return null
}

/** 触发浏览器下载一个 JSON 文件；用 Blob + 临时 <a download> 实现，不依赖任何第三方库 */
function downloadJsonFile(filename: string, data: unknown) {
  const json = JSON.stringify(data, null, 2)
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

function App() {
  // URL 的 search 部分在这个页面的生命周期里不会变（没有客户端路由），
  // 用 useState 的惰性初始化算一次就够，不需要监听 popstate
  const [isEditMode] = useState(getIsEditMode)
  const [profileData, setProfileData] = useState<ProfileSeed>(() => {
    const seed = profileSeedJson as ProfileSeed
    // background 字段是这轮新加的；旧的 profile.json（比如别人早先 fork 时还没有
    // 这个字段）加载进来会是 undefined，这里兜底成默认白色，避免直接崩掉
    return { ...seed, background: seed.background ?? { type: 'color', value: '#ffffff' } }
  })
  const [contentData, setContentData] = useState<ContentData>(() => contentJson as ContentData)
  const [layoutModules, setLayoutModules] = useState<LayoutModuleConfig[]>(() => initialLayoutModules)
  const [showBackgroundPicker, setShowBackgroundPicker] = useState(false)

  /** 某个模块点击"保存"时调用：把它最新的 canvasElements 写回 profileData 或 contentData 对应条目 */
  const handleModuleSave = (mod: LayoutModuleConfig, elements: CanvasElement[]) => {
    if (mod.contentKind === 'profile') {
      setProfileData((prev) => ({ ...prev, canvasElements: elements }))
      return
    }
    const key = contentListKey(mod.contentKind)
    setContentData((prev) => ({
      ...prev,
      [key]: prev[key].map((item) => (item.id === mod.refId ? { ...item, canvasElements: elements } : item)),
    }))
  }

  /**
   * react-grid-layout 拖拽/缩放某个模块（或者挂载时）触发：newLayout 是全部
   * 模块的 {i, x, y, w, h}，按 i（就是 moduleId）匹配合并回 layoutModules，
   * 只更新位置/尺寸这四个字段，contentKind/refId 不变。
   */
  const handleLayoutChange = (newLayout: Layout[]) => {
    setLayoutModules((prev) =>
      prev.map((mod) => {
        const updated = newLayout.find((item) => item.i === mod.moduleId)
        if (!updated) return mod
        if (updated.x === mod.x && updated.y === mod.y && updated.w === mod.w && updated.h === mod.h) return mod
        return { ...mod, x: updated.x, y: updated.y, w: updated.w, h: updated.h }
      }),
    )
  }

  const handleExportConfig = () => {
    downloadJsonFile('profile.json', profileData)
    downloadJsonFile('content.json', contentData)
    downloadJsonFile('layout.json', { modules: layoutModules })
  }

  /** "更换背景"面板选好颜色/图片时调用：直接写进 profileData，页面背景立即生效，
   *  之后点"导出配置"会带上这次的选择，不需要单独一个"保存"步骤 */
  const handleBackgroundChange = (background: ProfileBackground) => {
    setProfileData((prev) => ({ ...prev, background }))
  }

  return (
    // 页面最外层容器——包裹所有网格模块的那一层，读 profileData.background 设置背景样式
    <div className="flex min-h-screen flex-col items-center gap-6 px-4 py-10" style={backgroundStyle(profileData.background)}>
      {renderBackgroundLayer(profileData.background)}
      <div className="flex w-full max-w-[960px] items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">{profileData.name} 的作品集</h1>
        {isEditMode && (
          <div className="flex flex-none items-center gap-2">
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowBackgroundPicker((prev) => !prev)}
                className="rounded border border-gray-400 bg-white px-3 py-2 text-sm hover:bg-gray-100"
              >
                🎨 更换背景
              </button>
              {showBackgroundPicker && (
                <BackgroundPicker
                  background={profileData.background}
                  onChange={handleBackgroundChange}
                  onClose={() => setShowBackgroundPicker(false)}
                />
              )}
            </div>
            <button
              type="button"
              onClick={handleExportConfig}
              className="rounded bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
              title="把当前编辑内容导出成 profile.json / content.json / layout.json，下载后手动替换 /config 目录下的同名文件并提交仓库"
            >
              ⬇ 导出配置
            </button>
          </div>
        )}
      </div>
      {/* w-full 让这个容器跟随视口收缩；style max-width 封顶宽屏下的最大宽度。
          ResponsiveWidthGridLayout（WidthProvider 包过的 GridLayout）会量这个
          容器的真实宽度作为网格宽度，不再是写死的像素值——窄屏下网格跟着变窄，
          不会因为比视口还宽而出现横向滚动条（UX_REVIEW.md F11）。 */}
      <div className="w-full" style={{ maxWidth: GRID_MAX_WIDTH }}>
        <ResponsiveWidthGridLayout
          className="border border-dashed border-gray-300"
          layout={toRglLayout(layoutModules)}
          onLayoutChange={handleLayoutChange}
          cols={GRID_COLS}
          rowHeight={ROW_HEIGHT}
          draggableHandle=".grid-drag-handle"
          compactType={null}
          preventCollision
          // 访客浏览模式下网格本身也锁定——不能拖动/缩放任何模块，只能看
          isDraggable={isEditMode}
          isResizable={isEditMode}
        >
          {layoutModules.map((mod) => {
            const seed = resolveSeed(mod, profileData, contentData)
            return (
              <div key={mod.moduleId}>
                <GridCanvasModule
                  moduleId={mod.moduleId}
                  contentKind={mod.contentKind}
                  seed={seed}
                  label={labelFor(mod, seed)}
                  onSave={(elements) => handleModuleSave(mod, elements)}
                  isEditMode={isEditMode}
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
