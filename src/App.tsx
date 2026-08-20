import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Responsive, WidthProvider } from 'react-grid-layout'
import type { Layout } from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'
import GridCanvasModule, { type ModuleEditorAnchor } from './components/GridCanvasModule'
import BackgroundPicker from './components/BackgroundPicker'
import AnimatedBackground from './components/AnimatedBackground'
import VideoBackground from './components/VideoBackground'
import UnsplashBackground from './components/UnsplashBackground'
import UnsplashAttribution from './components/UnsplashAttribution'
import ThemeToggle from './components/ThemeToggle'
import StylePresetToggle from './components/StylePresetToggle'
import TitleStyleEditor from './components/TitleStyleEditor'
import { TITLE_FONT_STACKS } from './titleStyle'
import { forcedThemeForStyle } from './stylePreset'
import ShortcutHelp from './components/ShortcutHelp'
import BeianFooter from './components/BeianFooter'
import ModalShell from './components/ModalShell'
import ModuleEditorPanel from './components/ModuleEditorPanel'
import ProjectDetailPage from './components/ProjectDetailPage'
import GradesPage from './components/GradesPage'
import ExperienceDetailPage from './components/ExperienceDetailPage'
import SectionHeader from './components/SectionHeader'
import { href, isEditRoute, isGradesRoute, matchExperienceSlug, matchProjectSlug, useRoutePath } from './router'
import { slugForProjectId } from './projectDetail'
import { experienceIdForSlug } from './experienceDetail'
import { createElementId } from './utils/uuid'
import { createWidgetSeed } from './widgetTemplates'
import {
  CONFIG_VERSION,
  normalizeContent,
  normalizeLayout,
  normalizeProfile,
  type ContentData,
  type LayoutModuleConfig,
  type ModuleSurfaceMode,
  type SectionHeaderLayout,
} from './configSchema'
import { MODULE_REGISTRY } from './moduleRegistry'
import { getDesignSize } from './templates'
import profileSeedJson from '../config/profile.json'
import contentJson from '../config/content.json'
import layoutJson from '../config/layout.json'
import type {
  CanvasElement,
  ContentKind,
  ContentItemSeed,
  ContentSeed,
  ProfileBackground,
  ProfileSeed,
} from './types'
import { DEFAULT_MODULE_APPEARANCE, LOW_OPACITY_THRESHOLD, MIN_MODULE_OPACITY } from './types'
import type { UnsplashPhoto } from './unsplash'
import {
  MAX_FAVORITES,
  loadFavorites,
  mergeFavorites,
  normalizeFavorites,
  photoToFavorite,
  saveFavorites,
  type UnsplashFavorite,
} from './unsplashFavorites'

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
 * "站主编辑模式 / 访客浏览模式"分离：访问受 Nginx Basic Auth 保护的 `/edit`
 * 时是编辑模式（完整
 * 工具栏：拖拽网格模块、拖拽/添加/编辑画布元素、每个模块的"保存"、顶部
 * "导出" / "保存并退出"）；其余路径是访客浏览模式，网格本身（isDraggable/
 * isResizable）和每个模块内部（CanvasModule 的 isEditMode prop）都会
 * 锁定成只读展示，具体每一处怎么锁的见 CanvasModule.tsx 和
 * GridCanvasModule.tsx 里的注释。
 *
 * 响应式断点（第四轮起，见 CLAUDE.md）：手机（<768px）/ 平板（768-1024px）/
 * 桌面（>1024px）三档，用 react-grid-layout 的 <Responsive> + WidthProvider
 * 实现，列数按断点从 12 降到 6 再降到 2，窄屏下模块纵向堆叠。只有桌面断点
 * （lg）的位置/尺寸是 layout.json 里存的、可拖拽调整的"真值"；平板/手机
 * 断点的布局是从桌面布局按顺序算法派生出来的（buildStackedLayout），不
 * 单独存一份，也不允许在这两个断点上拖拽调整——原因见 buildStackedLayout
 * 上面的注释。
 */

const ROW_HEIGHT = 40
/** react-grid-layout 的默认间距；尺寸约束必须和它的像素换算使用同一套数值。 */
const GRID_MARGIN = 10
/** 网格的宽度上限：宽屏下不会比这个更宽；窄屏下由 WidthProvider 量出容器
 *  实际宽度（受下面包裹 div 的 maxWidth 内联样式约束）自动收缩，不再是
 *  写死的常量 */
const GRID_MAX_WIDTH = 1840
/** 24 列编辑画板在一行容纳两个 440px 标准模块所需的最小工作宽度。
 * 窄窗口改为横向查看完整画板，而不是把画布内容缩小到模糊难编辑。 */
const EDIT_MIN_BOARD_WIDTH = 1810
/**
 * 浏览器本机的编辑草稿。静态站点不能直接写回仓库，但“保存并退出”后至少应让
 * 当前这台设备上的访客页继续显示刚刚编辑的结果；真正发布仍以下载 JSON →
 * 替换 config → 构建部署为准。版本单独列出来，未来数据结构调整时可安全废弃。
 */
const LOCAL_DRAFT_KEY = 'portfolio-config-draft-v1'

interface LocalDraft {
  profile: unknown
  content: unknown
  layout: unknown
}

function loadLocalDraft(): LocalDraft | null {
  try {
    const raw = localStorage.getItem(LOCAL_DRAFT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const draft = parsed as Partial<LocalDraft>
    if (!draft.profile || !draft.content || !draft.layout) return null
    return { profile: draft.profile, content: draft.content, layout: draft.layout }
  } catch {
    return null
  }
}

function saveLocalDraft(draft: LocalDraft): boolean {
  try {
    localStorage.setItem(LOCAL_DRAFT_KEY, JSON.stringify(draft))
    return true
  } catch (error) {
    console.warn('[App] 无法保存本机编辑草稿:', error)
    return false
  }
}

/**
 * 三档断点的下边界（px）和对应列数——手机 <768、平板 768~1024、桌面 >1024，
 * 跟 CLAUDE.md 描述的三档对应。react-grid-layout 的 <Responsive> 判定断点用的
 * 是"网格容器实际测量宽度"（WidthProvider 量出来的），不是 window.innerWidth——
 * 网格容器外面还包了一层左右 padding（页面最外层容器的 sm:px-4，视口 ≥640px
 * 时左右各 16px），容器宽度天然比视口窄 32px。这里直接把两个分界线各减 32，
 * 让"容器宽度落在哪个断点"和"视口宽度落在哪个断点"基本对得上，不然纯按
 * 768/1024 配置，实际断点切换的视口宽度会比文档写的数字提前 32px，跟
 * CLAUDE.md 描述的分界产生偏差。 */
// 宽屏（>= 1760px）使用 24 列：标准模块固定 6 列，正好四列并排；普通
// 桌面维持 12 列双栏，不让 440px 设计画布被缩到难读。平板、手机顺次单列。
const GRID_BREAKPOINTS = { xl: 1760 - 32, lg: 1024 - 32, md: 768 - 32, sm: 0 }
const GRID_COLS = { xl: 24, lg: 12, md: 6, sm: 2 }

/** 按 GRID_BREAKPOINTS 同一套阈值，从视口宽度猜一次"现在应该是哪个断点"
 *  ——只用来给 activeBreakpoint 的 React state 提供一个首帧就准确的初始值
 *  （见下面状态声明处的注释），react-grid-layout 自己内部按测量到的容器
 *  真实宽度决定实际断点，这里不是替代它，只是不想让首帧空等一次异步回调。 */
function resolveBreakpointFromWidth(width: number): 'xl' | 'lg' | 'md' | 'sm' {
  if (width >= GRID_BREAKPOINTS.xl) return 'xl'
  if (width >= GRID_BREAKPOINTS.lg) return 'lg'
  if (width >= GRID_BREAKPOINTS.md) return 'md'
  return 'sm'
}

/**
 * 手机断点（<768px）不再走 react-grid-layout（第六轮）。
 *
 * 起因是在 375px 实测到的两个真问题：
 *   1. **7 个模块全部重叠在同一个位置**（每个的包围盒都是 13,85 170x440）。
 *      派生出来的堆叠布局没有被正确应用，而 `compactType={null}` +
 *      `preventCollision` 意味着 RGL 不会自己把它们排开，于是叠成一摞。
 *   2. **模块只有 170px 宽（两个一排），而画布仍然按 scale(1) 渲染 440px
 *      的内容**，也就是说访客在手机上只能看到每个模块左边约三分之一，
 *      右边直接被裁掉了。
 *
 * 与其继续在 RGL 的响应式机制里找为什么，不如把手机断点整个从它手里拿走：
 * 窄屏本来就只需要"一列、按顺序、纵向排开"，这是一个 flex 列就能做到的事，
 * 不需要一套二维网格算法。少一层抽象，也就少一整类"布局莫名其妙"的 bug。
 *
 * 桌面/平板仍然用 RGL（那里确实需要二维布局），所以下面 GRID_BREAKPOINTS
 * 里的 sm 一档实际上不会再被用到，保留是为了 RGL 的类型要求。
 */
const NARROW_QUERY = '(max-width: 767px)'

function useIsNarrow(): boolean {
  const [narrow, setNarrow] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(NARROW_QUERY).matches,
  )
  useEffect(() => {
    const mq = window.matchMedia(NARROW_QUERY)
    // 同时听 MediaQueryList 的 change 和 window 的 resize：两者本来是等价的，
    // 但只订阅其中一个的话，一旦那条通道因为任何原因没有投递事件，React 里
    // 的 narrow 状态就会跟真实视口长期不一致（页面明明很宽却还在用窄屏
    // 布局）。多订一个来源的成本是一个空转的回调，比状态卡死便宜得多。
    const sync = () => setNarrow(mq.matches)
    mq.addEventListener('change', sync)
    window.addEventListener('resize', sync)
    sync()
    return () => {
      mq.removeEventListener('change', sync)
      window.removeEventListener('resize', sync)
    }
  }, [])
  return narrow
}

const ResponsiveGridLayout = WidthProvider(Responsive)

// LayoutModuleConfig / ContentData 的定义搬去了 src/configSchema.ts，跟校验
// 逻辑放在一起——类型和"什么样的数据算合法"本来就该是同一份说明。

/** content.json 里三个数组按 contentKind 找对应的 key；profile 没有对应数组，调用方不应该传 profile 进来 */
function contentListKey(kind: Exclude<ContentKind, 'profile'>): keyof ContentData {
  if (kind === 'project') return 'projects'
  if (kind === 'widget') return 'widgets'
  return kind
}

/** config/layout.json 的初始内容，只在 App 的 layoutModules state 惰性初始化时读一次 */
const initialLayoutConfig = normalizeLayout(layoutJson)
const initialLayoutModules = initialLayoutConfig.modules
const initialRecycledModules = initialLayoutConfig.trash

const canvasConstraints = MODULE_REGISTRY['free-canvas']

/**
 * 将 RGL 的列/行转换回实际 CSS 像素。以前 minW/minH 是固定的 3/5/6、3/4 行，
 * 窗口收窄后同样的列数会变成更少像素，CanvasModule 只能被迫 scale<1。现在
 * 每次按实际画板宽度反推“至少多少列/行才装得下设计画布”，约束和画布尺寸
 * 由同一个 getDesignSize() 真值源得出，不再靠手工猜数字保持同步。
 */
function gridColumnWidth(boardWidth: number, cols: number): number {
  return Math.max(1, (boardWidth - GRID_MARGIN * (cols + 1)) / cols)
}

function gridSpanForPixels(pixels: number, unit: number): number {
  return Math.max(1, Math.ceil((pixels + GRID_MARGIN) / (unit + GRID_MARGIN)))
}

function getPixelMinimum(mod: Pick<LayoutModuleConfig, 'contentKind' | 'templateId'>, boardWidth: number, cols: number) {
  const design = getDesignSize(mod.contentKind, mod.templateId)
  const minW = Math.min(cols, gridSpanForPixels(design.width, gridColumnWidth(boardWidth, cols)))
  const minH = gridSpanForPixels(design.height, ROW_HEIGHT)
  return { minW, minH }
}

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
    case 'widget':
      return `小组件：${(seed as ContentItemSeed).title}`
  }
}

/**
 * 卡片底部"查看详情 →"入口的目标地址 + 按钮文案（第十七轮，从原来只服务
 * 项目的 `detailSlug` 泛化）。三种情况：
 *   - 项目：跟原来一样查 `PROJECT_ID_TO_SLUG`，没有对应详情页就不显示。
 *   - 教育经历：只有配了 `profile.degree` 数据时才显示"查看成绩详情"——
 *     链到的 /grades 页面本来就是靠这份数据画图表，没有数据链过去也是
 *     空的，不如干脆不显示入口（图片/项目那边也是同一个"没有内容就不显示
 *     入口"的原则）。
 *   - 工作经历：**第三十一轮移除**。原来的想法是"入口本身不因为内容还没
 *     填而隐藏，用户点进去能看到'正在整理中'，比看不到入口更诚实"，但
 *     `ExperienceDetailPage.tsx` 目前只是一个占位架子、完全没有正文，
 *     点进去等于一个死链接，对访客没有任何信息量，比不显示入口更糟。
 *     `EXPERIENCE_ID_TO_SLUG`（src/experienceDetail.ts）和 `/experience/:slug`
 *     路由本身没有删——等这个详情页真正填了内容（跟 project 详情页一样
 *     走 `config/projects/<slug>.json` 那套模式，或者哪怕只是先写一段
 *     文字），把下面这条 `experience` 分支换回项目/教育那种"查表返回
 *     href"的写法（重新从 `./experienceDetail` import `slugForExperienceId`，
 *     照抄 project 分支：`slugForExperienceId(mod.refId)` 查到 slug 就
 *     返回 `{ href: '/experience/' + slug, label: '查看详情 →' }`），detail
 *     入口会自动重新出现在卡片上，不需要动 CanvasModule.tsx 或任何调用方。
 */
function detailFor(mod: LayoutModuleConfig, profileData: ProfileSeed): { href: string; label: string } | null {
  if (mod.contentKind === 'project' && mod.refId) {
    const slug = slugForProjectId(mod.refId)
    return slug ? { href: `/projects/${slug}`, label: '查看项目详情 →' } : null
  }
  if (mod.contentKind === 'education' && profileData.degree) {
    return { href: '/grades', label: '查看成绩详情 →' }
  }
  // experience：详情页还没有实质内容，不生成入口，见上面的函数注释
  return null
}

/** layoutModules（App state）转成宽屏洞洞板（xl）要的 layout 数组格式，尺寸约束读注册表 */
function toBoardLayout(modules: LayoutModuleConfig[], boardWidth: number): Layout[] {
  return modules.map((mod) => {
    // 紧凑纵向的"个人信息"卡片（第十七轮默认布局）比标准模块窄得多——
    // 它自己的设计画布只有 300 宽（见 templates.ts 的
    // PROFILE_COMPACT_DESIGN_WIDTH），沿用标准模块 6 列下限会强迫它比
    // 设计宽度还宽，画布内容被迫居左、右边一大块空白。5 列（~370px）是
    // 24 列网格粒度下离 300 最近又不至于太窄的下限；上限收到 8 列，
    // 避免被随手拖成一张显著宽于设计尺寸、内容偏左的怪异卡片。
    const isCompactProfile = mod.contentKind === 'profile' && mod.templateId === 'compact'
    const minimum = getPixelMinimum(mod, boardWidth, GRID_COLS.xl)
    return {
      i: mod.moduleId,
      x: mod.x,
      y: mod.y,
      w: Math.max(mod.w, minimum.minW),
      h: Math.max(mod.h, minimum.minH),
      // 小组件允许占半张标准卡（3 列）；项目/教育/经历仍保持 6 列下限，
      // 防止其正文被缩成难读的小字。
      minW: Math.max(mod.contentKind === 'widget' ? 3 : isCompactProfile ? 5 : canvasConstraints.minW, minimum.minW),
      maxW: mod.contentKind === 'widget' ? 12 : isCompactProfile ? 8 : canvasConstraints.maxW,
      minH: minimum.minH,
      maxH: canvasConstraints.maxH,
    }
  })
}

/**
 * 右列三条区块标题（"教育经历"/project/"工作经历"）的固定网格坐标——第
 * 十七轮默认布局把首页分成左窄（个人信息紧凑卡）右宽（教育经历 -> 项目
 * 网格 -> 工作经历，纵向排列）两栏，这三条标题分别贴在各自那组卡片的
 * 顶部。
 *
 * 这几组坐标是默认布局的起点；标题自身的 y 会从同类模块的最上沿推导，
 * 因此从标题的“+”追加卡片并把后续分区下移后，标题仍会跟着分区走。
 */
interface SectionHeaderDef {
  id: string
  label: string
  x: number
  y: number
  w: number
  h: number
  kind: Exclude<ContentKind, 'profile' | 'widget'>
  templateId: string
}

const SECTION_HEADERS: SectionHeaderDef[] = [
  { id: 'section-education', label: '教育经历', x: 6, y: 0, w: 12, h: 1, kind: 'education', templateId: 'standard' },
  { id: 'section-project', label: 'project', x: 6, y: 10, w: 12, h: 1, kind: 'project', templateId: 'standard' },
  // 4 张项目卡按 2 列排布占两行（y 11~29），工作经历标题紧接在后面
  { id: 'section-experience', label: '工作经历', x: 6, y: 29, w: 12, h: 1, kind: 'experience', templateId: 'standard' },
]

const DEFAULT_SECTION_HEADERS: SectionHeaderLayout[] = SECTION_HEADERS.map(({ id, label, x, y, w, h }) => ({ id, label, x, y, w, h }))
const initialSectionHeaders = initialLayoutConfig.sectionHeaders.length > 0 ? initialLayoutConfig.sectionHeaders : DEFAULT_SECTION_HEADERS

/** 往 toBoardLayout() 算出来的坐标数组末尾追加三条区块标题——每条都是
 *  `static: true` 的网格项：占着 24 列坐标系里的一格位置，好让它在视觉上
 *  贴着自己那组卡片的顶部，但不能被拖拽/缩放（它不是"内容"，挪动它没有
 *  意义）。只用于 xl（宽屏 24 列）这一档，见渲染处 activeBreakpoint 的
 *  注释。 */
function withSectionHeaders(base: Layout[], headers: SectionHeaderLayout[]): Layout[] {
  return [
    ...base,
    ...headers.map((section) => ({
      i: section.id,
      x: section.x,
      y: section.y,
      w: section.w,
      h: section.h,
      minH: 1,
      maxH: 2,
      minW: 2,
      maxW: 24,
    })),
  ]
}

/**
 * 从某个区块标题新增标准模块时，按该区块自己的阅读顺序找“下一格”。
 * 项目区固定两列、教育/经历固定一列；若新增行会撞到后面的区块，就把后续
 * 区块整体向下推一个模块高度，避免新卡片落到左下角或覆盖工作经历。
 */
function appendToSectionGrid(
  modules: LayoutModuleConfig[],
  kind: Exclude<ContentKind, 'profile' | 'widget'>,
  width: number,
  height: number,
): { x: number; y: number; shift: number; modules: LayoutModuleConfig[] } {
  const sectionIndex = SECTION_HEADERS.findIndex((section) => section.kind === kind)
  const section = SECTION_HEADERS[sectionIndex]
  if (!section) return { x: 0, y: 0, shift: 0, modules }
  const columns = kind === 'project' ? 2 : 1
  const existing = modules
    .filter((module) => module.contentKind === kind)
    .sort((a, b) => a.y - b.y || a.x - b.x)
  const row = Math.floor(existing.length / columns)
  const firstRowY = existing.length > 0 ? Math.min(...existing.map((module) => module.y)) : section.y + 1
  const x = section.x + (existing.length % columns) * width
  const y = firstRowY + row * height
  const newBottom = y + height
  const laterKinds = new Set(SECTION_HEADERS.slice(sectionIndex + 1).map((item) => item.kind))
  const laterModules = modules.filter((module) => laterKinds.has(module.contentKind as Exclude<ContentKind, 'profile' | 'widget'>))
  const firstLaterY = laterModules.length > 0 ? Math.min(...laterModules.map((module) => module.y)) : Number.POSITIVE_INFINITY
  const shift = newBottom > firstLaterY ? Math.ceil((newBottom - firstLaterY) / height) * height : 0
  return {
    x,
    y,
    shift,
    modules: shift === 0
      ? modules
      : modules.map((module) => laterKinds.has(module.contentKind as Exclude<ContentKind, 'profile' | 'widget'>)
        ? { ...module, y: module.y + shift }
        : module),
  }
}

/**
 * 平板/手机断点的布局不是存量数据，而是从桌面布局（按 y 再按 x 排序，
 * 大致还原视觉阅读顺序）按 perRow 个一组纵向堆叠算出来的：每组内的模块
 * 平分这一档的列数，组与组之间垂直排开，不会有任何重叠——这是"整体等比
 * 缩放"方案里"网格怎么摆"这一半（另一半是 CanvasModule 内部的 CSS
 * transform: scale()，见 templates.ts/CanvasModule.tsx 顶部注释）。
 *
 * 之所以不允许在这两个断点上拖拽调整、也不单独存一份 md/sm 的 x/y/w/h——
 * 一是 config/layout.json 的 schema 目前只有一组坐标，为响应式加三套坐标
 * 是一次不小的 breaking change，跟"内容/代码分离、其他人 fork 后不需要
 * 改代码"的项目定位不太搭；二是站主编辑这个场景本来就是桌面优先（真要
 * 在手机上精细调整网格位置的需求非常低），所以这里选最简单可靠的方案：
 * 平板/手机断点只负责"看着不破版"，位置由桌面断点的顺序自动推导，编辑
 * 网格位置统一回桌面断点做。
 */
function buildStackedLayout(modules: LayoutModuleConfig[], cols: number, perRow: number, boardWidth: number): Layout[] {
  const sorted = [...modules].sort((a, b) => a.y - b.y || a.x - b.x)
  const result: Layout[] = []
  let y = 0
  for (let i = 0; i < sorted.length; i += perRow) {
    const row = sorted.slice(i, i + perRow)
    const itemW = Math.floor(cols / row.length)
    const rowH = Math.max(...row.map((mod) => Math.max(mod.h, getPixelMinimum(mod, boardWidth, cols).minH)))
    row.forEach((mod, idx) => {
      result.push({
        i: mod.moduleId,
        x: idx * itemW,
        y,
        w: itemW,
        h: rowH,
        // minW/maxW 按这一档实际分到的宽度重新给，不能沿用桌面断点的
        // minW=3——手机每档只有 2 列，minW=3 会比总列数还宽，react-grid-layout
        // 会报警告/表现异常
        minW: Math.min(getPixelMinimum(mod, boardWidth, cols).minW, itemW),
        maxW: cols,
        minH: getPixelMinimum(mod, boardWidth, cols).minH,
        maxH: canvasConstraints.maxH,
      })
    })
    y += rowH
  }
  return result
}

/**
 * profileData.background 转成页面最外层容器要用的内联样式。只处理
 * "纯色"和"静态图片"这两种能直接用 CSS 属性表达的情况；"预设动画"和
 * "上传视频"这两种需要渲染真实 DOM 节点（canvas/video/多层 div），
 * 不是几个内联样式属性能表达的，交给 renderBackgroundLayer 处理，
 * 这里对它们统一返回空对象（透明，让下面渲染的背景层透出来）。
 *
 * "跟随主题"（第四轮新增，也是默认值）同样返回空对象：页面底色由
 * index.css 里 `body { background-color: var(--bg-page) }` 提供，切换深浅
 * 主题时自动跟着变。value 为空字符串（比如还没选过背景图就切到 image
 * 类型，理论上不会发生，但防御一下）时也走这条路，不留下一片没有背景的
 * 区域，而且比原来无条件回退成白色更合适——dark 模式下突然刷一块纯白
 * 是最刺眼的一种坏情况。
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
  if (background.type === 'color' && background.value) {
    return { backgroundColor: background.value }
  }
  return {}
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
  if (background.type === 'unsplash' && background.value) {
    return <UnsplashBackground url={background.value} meta={background.unsplash} />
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
  // 三份配置全部先过一遍 src/configSchema.ts 的校验/补全（第八轮）：字段
  // 缺失补默认值、单条数据结构不对就跳过那一条、整份无法解析才回退到内置
  // 默认值，并在控制台 warn 说清楚哪里出了问题——**任何情况下都不抛异常**。
  // background 缺失会被 normalizeProfile 兜底成"跟随主题"，不再是写死的白色
  const [initialConfig] = useState(() => {
    const draft = loadLocalDraft()
    return draft
      ? {
          profile: normalizeProfile(draft.profile),
          content: normalizeContent(draft.content),
          layoutModules: normalizeLayout(draft.layout).modules,
          recycledModules: normalizeLayout(draft.layout).trash,
          sectionHeaders: normalizeLayout(draft.layout).sectionHeaders.length > 0
            ? normalizeLayout(draft.layout).sectionHeaders
            : DEFAULT_SECTION_HEADERS,
        }
      : {
          profile: normalizeProfile(profileSeedJson),
          content: normalizeContent(contentJson),
          layoutModules: initialLayoutModules,
          recycledModules: initialRecycledModules,
          sectionHeaders: initialSectionHeaders,
        }
  })
  const [profileData, setProfileData] = useState<ProfileSeed>(initialConfig.profile)
  const [contentData, setContentData] = useState<ContentData>(initialConfig.content)
  const [layoutModules, setLayoutModules] = useState<LayoutModuleConfig[]>(initialConfig.layoutModules)
  const [recycledModules, setRecycledModules] = useState<LayoutModuleConfig[]>(initialConfig.recycledModules)
  const [sectionHeaders, setSectionHeaders] = useState<SectionHeaderLayout[]>(initialConfig.sectionHeaders)
  const [activeModuleId, setActiveModuleId] = useState<string | null>(null)
  const [activeModuleAnchor, setActiveModuleAnchor] = useState<ModuleEditorAnchor | null>(null)
  const boardRef = useRef<HTMLDivElement>(null)
  const [boardWidth, setBoardWidth] = useState(GRID_MAX_WIDTH)
  // 约束需要当前画板的真实 CSS 宽度，不能只在窗口 resize 时猜。首帧同步测量
  // 避免等 ResizeObserver 的异步首个回调才把可缩放下限纠正过来。
  useLayoutEffect(() => {
    const board = boardRef.current
    if (!board) return
    const sync = () => setBoardWidth(board.clientWidth || GRID_MAX_WIDTH)
    sync()
    const observer = new ResizeObserver(sync)
    observer.observe(board)
    return () => observer.disconnect()
  }, [])
  /**
   * 网格模块的框选多选（第十八轮新增）。跟单模块的"双击打开外置编辑器"
   * 是两种互斥的选中状态——框选是"这些模块要一起复制/删除"，不会打开
   * 任何一个的元素编辑器；双击进入编辑器时会清空这里的多选，反过来开始
   * 框选也会关掉当前打开的编辑器（见 handleBoardMouseDown/
   * handleActivateModule）。
   */
  const [selectedModuleIds, setSelectedModuleIds] = useState<Set<string>>(new Set())
  const [marqueeRect, setMarqueeRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null)
  const marqueeStartRef = useRef<{ x: number; y: number } | null>(null)
  const marqueeMovedRef = useRef(false)
  const marqueeRectRef = useRef<{ left: number; top: number; width: number; height: number } | null>(null)
  /** 整模块复制粘贴的剪贴板（第十八轮）。跟 CanvasModule.tsx 里画布元素级
   *  的 sharedClipboard 是同一个思路，但这里存的是"模块坐标/尺寸 + 完整
   *  内容种子"的快照，粘贴时各生成一套新 id，不是共享引用。 */
  const moduleClipboardRef = useRef<{ mod: LayoutModuleConfig; seed: ContentItemSeed }[]>([])
  const [showBackgroundPicker, setShowBackgroundPicker] = useState(false)
  const [showTitleStyleEditor, setShowTitleStyleEditor] = useState(false)
  /**
   * 标题字号滑杆拖动时画面抖动的根因和修复（第三十三轮）。
   *
   * 根因：`TitleStyleEditor` 的弹层（PopoverShell）靠 `absolute right-0
   * top-full` 锚定在包裹 `<h1>` 的 `.relative` 容器上——那个容器没有自己
   * 的高度，高度就是它唯一的流内子元素 `<h1>` 的高度。而字号滑杆改的
   * 正是这个 `<h1>` 的 `fontSize`，`<h1>` 长高，包裹容器跟着长高，弹层
   * 的锚点（容器底边）跟着往下移——也就是说滑杆正在编辑的属性，直接
   * 决定了滑杆自己所在的面板要往哪挪。拖的时候 `onChange` 每触发一次
   * `setProfileData`，弹层就跟着挪一次，鼠标底下的滑杆轨道本身在移动，
   * 这才是"抖"的来源，不是 CSS 过渡、也不是 ResizeObserver（实测过
   * `.react-grid-item` 的 `transform` 在整个拖拽过程中只字不变——网格
   * 布局本身没有重新计算；`document.documentElement.clientWidth` 也全程
   * 没变——不存在滚动条宽度变化触发的联动。实测数据：字号从 1.5rem 拖到
   * 4.0rem，`<h1>` 高度从 32px 长到 85px，弹层顶部和滑杆自身的屏幕 Y 坐标
   * 跟着同步下移了 47px）。
   *
   * 修复：只在弹层打开期间，把包裹容器的高度**锁定**成打开那一刻 `<h1>`
   * 的实际高度（`titleWrapperHeight`），而不是让它继续跟着 `<h1>` 的
   * `fontSize` 实时变化。容器保持默认的 `overflow: visible`——锁定的是
   * "参与页面流、决定弹层锚点"的那个高度，不是裁切框，`<h1>` 字号变大后
   * 视觉上正常溢出到容器外面，不会被剪掉，也不会影响 `<h1>` 自己的可点击
   * 区域（子元素的盒子不会因为父元素显式 height 更小而被压缩）。关闭弹层
   * 时清空这个值，容器立刻恢复"高度 = h1 高度"的正常响应式布局，不影响
   * 平时（没在编辑标题时）的页面外观。
   */
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [titleWrapperHeight, setTitleWrapperHeight] = useState<number | null>(null)
  useLayoutEffect(() => {
    if (!showTitleStyleEditor) {
      setTitleWrapperHeight(null)
      return
    }
    setTitleWrapperHeight(titleRef.current?.getBoundingClientRect().height ?? null)
    // 依赖数组只放 showTitleStyleEditor，不放 titleStyle：只在弹层从关到开
    // 的那一刻测一次当前高度并锁定，后续 titleStyle 变化（包括滑杆拖动
    // 本身）不应该重新测量——重新测量就等于没修，锁定的意义就是"不要跟着
    // 当前值实时变"（项目用 oxlint，没有 exhaustive-deps 规则，这里是
    // 故意漏写依赖，不是疏漏）
  }, [showTitleStyleEditor])
  const [isGlassSelectionMode, setIsGlassSelectionMode] = useState(false)
  const [glassTargetIds, setGlassTargetIds] = useState<Set<string>>(new Set())
  const [showShortcutHelp, setShowShortcutHelp] = useState(false)
  const [showSaveExitDialog, setShowSaveExitDialog] = useState(false)
  const [downloadConfigOnExit, setDownloadConfigOnExit] = useState(false)
  /** 模块卡片透明度/毛玻璃（全局外观设置，存进 profile.json 跟着导出） */
  const moduleAppearance = profileData.moduleAppearance ?? DEFAULT_MODULE_APPEARANCE
  /** 外观风格预设，跟深浅色主题是独立维度（第二十八轮，见 src/stylePreset.ts）。 */
  const stylePreset = profileData.stylePreset ?? 'minimal'
  const handleStylePresetChange = (style: typeof stylePreset) =>
    setProfileData((previous) => ({ ...previous, stylePreset: style }))
  /**
   * 按钮统一配色（第二十九轮）："查看项目详情→"这类详情入口按钮全站
   * 共用一个可调色令牌 --cta-bg，不是逐个按钮单独配色——两个方案的取舍
   * 见 SESSION_SUMMARY。缺省（undefined）时移除内联覆盖，让 --cta-bg
   * 回落到 index.css 里 `var(--accent-soft-bg)` 的默认定义。
   */
  const handleCtaColorChange = (color: string | undefined) =>
    setProfileData((previous) => ({ ...previous, ctaColor: color }))
  useEffect(() => {
    if (profileData.ctaColor) document.documentElement.style.setProperty('--cta-bg', profileData.ctaColor)
    else document.documentElement.style.removeProperty('--cta-bg')
  }, [profileData.ctaColor])
  // "选择模块应用毛玻璃"的目标是模块和标题栏的并集（第二十八轮起）：两类
  // id 命名空间不重叠（moduleId 形如 "project-1"，标题栏 id 形如
  // "section-project"），共用同一个 Set 不会互相踩踏。这里只取"第一个
  // 命中的目标"，用它已有的 opacity/blur 作为滑杆默认值——跟批量应用时
  // "不区分目标类型统一写入"是同一个思路，看哪个先命中就用哪个，不用
  // 关心具体类型。
  const firstGlassTarget = layoutModules.find((module) => glassTargetIds.has(module.moduleId))
    ?? sectionHeaders.find((header) => glassTargetIds.has(header.id))
  const glassEditorAppearance = firstGlassTarget
    ? {
        opacity: firstGlassTarget.surfaceOpacity ?? moduleAppearance.opacity,
        blur: firstGlassTarget.surfaceBlur ?? moduleAppearance.blur,
      }
    : moduleAppearance
  /** 玻璃变色控件是否可用：至少选中一个目标，且它当前已经是玻璃模式。 */
  const isGlassTintEnabled = firstGlassTarget?.surfaceMode === 'glass'
  const glassTint = firstGlassTarget?.surfaceTint

  /**
   * 壁纸收藏。两个来源做并集：localStorage（本机随手收的）+ profile.json
   * （跟着配置导出/导入的）。localStorage 排在前面，本机新收的更靠前。
   *
   * 之所以两边都存：收藏本质是"这台机器上的浏览偏好"，每收一张就要走一遍
   * "导出配置 → 替换文件 → commit"太重；但只存 localStorage 的话换电脑或者
   * 清缓存就全没了。两条路都留着，代价只是初始化时合并一次。
   */
  const [favorites, setFavorites] = useState<UnsplashFavorite[]>(() =>
    mergeFavorites(loadFavorites(), normalizeFavorites(profileData.unsplashFavorites)),
  )
  /** 收藏相关的提示（超上限 / localStorage 写失败），不自动消失 */
  const [favoriteNotice, setFavoriteNotice] = useState<string | null>(null)

  /** 写回 state + localStorage；写失败按第八轮的方式降级提示，不崩 */
  const commitFavorites = (next: UnsplashFavorite[]) => {
    setFavorites(next)
    if (!saveFavorites(next)) {
      setFavoriteNotice('当前环境无法保存收藏（存储已满或被浏览器禁用）。本次收藏在这个页面里仍然可用，请及时"导出配置"带走。')
    }
  }

  const handleToggleFavorite = (photo: UnsplashPhoto) => {
    const exists = favorites.some((f) => f.id === photo.id)
    if (exists) {
      commitFavorites(favorites.filter((f) => f.id !== photo.id))
      return
    }
    if (favorites.length >= MAX_FAVORITES) {
      setFavoriteNotice(`收藏已达上限 ${MAX_FAVORITES} 张，请先在"收藏"里删掉一些再收藏新的。`)
      return
    }
    setFavoriteNotice(null)
    commitFavorites([photoToFavorite(photo), ...favorites])
  }
  // 窄屏（<768px）走纯 flex 纵向堆叠，不进 react-grid-layout（第六轮）
  const isNarrow = useIsNarrow()
  // 路由：/projects/:slug、/grades、/experience/:slug 三类走各自的详情页，
  // 其余一律主页。必须在所有 hooks 都调用过之后再分支返回，不能提前
  // return，否则 hooks 顺序会在两条路径间不一致（第十七轮新增后两类）
  const routePath = useRoutePath()
  const detailSlug = matchProjectSlug(routePath)
  const isGrades = isGradesRoute(routePath)
  const experienceSlug = matchExperienceSlug(routePath)
  // `/edit` 本身必须在服务器层受 Basic Auth 保护。这里仅根据已通过服务器
  // 校验后返回的路径决定是否展示编辑 UI，不存储、不校验任何前端密码。
  const isEditMode = isEditRoute(routePath)

  // 区块标题条只在 xl（24 列宽屏）断点下渲染，见 withSectionHeaders 和
  // 渲染处的注释。RGL 的 onBreakpointChange 是更新这个状态的地方，但它是
  // 异步通知，首帧渲染时还没触发过——如果初始值瞎猜成 'xl'，访客在
  // lg/md/sm 断点下首帧会先渲染出一批没有对应坐标的标题条子节点（会被
  // react-grid-layout 的兜底逻辑摆到一个奇怪的位置，实测确认过这个问题），
  // 直到 onBreakpointChange 回调赶到才纠正回来。用 window.innerWidth 现算
  // 一次初始断点（下面 resolveBreakpointFromWidth，跟 GRID_BREAKPOINTS
  // 同一套阈值，那组常量本身已经把"视口宽度 vs 容器宽度"的 32px 页面
  // 内边距差值算进去了，见其上方注释），从第一帧就是准的，不用等回调。
  const [activeBreakpoint, setActiveBreakpoint] = useState<'xl' | 'lg' | 'md' | 'sm'>(() =>
    isEditMode || typeof window === 'undefined' ? 'xl' : resolveBreakpointFromWidth(window.innerWidth),
  )

  // 编辑页是固定 24 列坐标系：拖拽、缩放或内容修改后短暂防抖并自动写入
  // 本机草稿。浏览器缩放只改变画板显示比例，不会切换另一套坐标把位置顶回去。
  useEffect(() => {
    if (!isEditMode) return
    const timer = window.setTimeout(() => {
      saveLocalDraft({
        profile: { ...profileData, unsplashFavorites: favorites },
        content: contentData,
        layout: { version: CONFIG_VERSION, modules: layoutModules, trash: recycledModules, sectionHeaders },
      })
    }, 250)
    return () => window.clearTimeout(timer)
  }, [isEditMode, profileData, contentData, layoutModules, recycledModules, sectionHeaders, favorites])
  /** 窄屏纵向堆叠的顺序：按桌面布局的 y 再按 x 排，大致还原视觉阅读顺序，
   *  跟 buildStackedLayout 用的是同一个排序规则，两条路径的先后顺序一致 */
  const stackedModules = [...layoutModules].sort((a, b) => a.y - b.y || a.x - b.x)

  // 上下文编辑器的位置来自真实 DOM 矩形。RGL 用 transform 移动模块，普通的
  // ResizeObserver 观察不到这类位置变化，因此在编辑期间轻量轮询一帧一次；仅
  // 有一个被双击的模块时运行，避免让整页所有卡都参与测量。
  useEffect(() => {
    if (!isEditMode || !activeModuleId) return
    let frame = 0
    const sync = () => {
      const selector = `[data-module-id="${activeModuleId}"]`
      const target = document.querySelector<HTMLElement>(selector)
      if (target) {
        const rect = target.getBoundingClientRect()
        const next = { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left }
        setActiveModuleAnchor((previous) =>
          previous && previous.top === next.top && previous.right === next.right && previous.bottom === next.bottom && previous.left === next.left
            ? previous
            : next,
        )
      }
      frame = window.requestAnimationFrame(sync)
    }
    frame = window.requestAnimationFrame(sync)
    return () => window.cancelAnimationFrame(frame)
  }, [isEditMode, activeModuleId])

  // 上下文编辑器不是模态框：点击当前模块、浮层或它 portal 出去的工具栏时
  // 保持打开；点击画板空白处和其它非模块区域则立即收起，避免选中状态卡住。
  useEffect(() => {
    if (!isEditMode || !activeModuleId) return
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null
      if (!target) return
      if (target.closest('[aria-label="当前模块编辑器"]')) return
      if (target.closest('#module-editor-tools')) return
      if (target.closest(`[data-module-id="${activeModuleId}"]`)) return
      // 裁切面板（ImageCropModal）等弹层通过 ModalShell/PopoverShell 的
      // createPortal 挂到 document.body 下，在 DOM 树上是画板的兄弟节点、
      // 不是任何模块的子节点，上面三条 closest 都命中不到。这类弹层里的每一次
      // 点击（切换裁切形状、旋转、拖动裁切框、确认裁切）都会被误判成"点在
      // 模块外部"，导致 activeModuleId 被清空——crop 相关 UI 又是靠
      // isEditMode && isActiveEditor 门控渲染的，activeModuleId 一清空整个
      // 裁切弹窗连同外置编辑器一起消失，表现为"点哪都被关掉"。两个外壳组件
      // 都在最外层面板 div 上设了 role="dialog"（见 ModalShell.tsx），用这个
      // 属性统一放行，不需要为每个弹层单独加选择器。
      if (target.closest('[role="dialog"]')) return
      const closingId = activeModuleId
      // 先让 DOM input 收到 blur 并提交最后一个标签，再关闭编辑器；否则点击
      // 画布空白处恰好会把正在输入的胶囊内容吞掉。
      window.setTimeout(() => {
        // 若这期间已双击另一张模块，保留新的编辑对象；旧的 anchor 在没有
        // activeModuleId 时不会渲染，下一次激活会用新位置覆盖它。
        setActiveModuleId((current) => current === closingId ? null : current)
      }, 0)
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer, true)
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer, true)
  }, [isEditMode, activeModuleId])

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
   * react-grid-layout 拖拽/缩放某个模块（或者挂载时）触发：newLayout 是当前
   * 编辑页固定使用 24 列真值坐标。访客页的双列/单列布局是派生展示，绝不
   * 反写 layoutModules；这样调整浏览器缩放时也不会用派生布局覆盖已移动位置。
   */
  const handleLayoutChange = (newLayout: Layout[]) => {
    if (!isEditMode) return
    setLayoutModules((prev) => {
      let changed = false
      const next = prev.map((mod) => {
        const updated = newLayout.find((item) => item.i === mod.moduleId)
        if (!updated) return mod
        if (updated.x === mod.x && updated.y === mod.y && updated.w === mod.w && updated.h === mod.h) return mod
        changed = true
        return { ...mod, x: updated.x, y: updated.y, w: updated.w, h: updated.h }
      })
      return changed ? next : prev
    })
    setSectionHeaders((previous) => previous.map((header) => {
      const updated = newLayout.find((item) => item.i === header.id)
      return updated
        ? { ...header, x: updated.x, y: updated.y, w: updated.w, h: updated.h }
        : header
    }))
  }

  const activeModule = layoutModules.find((mod) => mod.moduleId === activeModuleId) ?? null
  const activeSeed = activeModule ? resolveSeed(activeModule, profileData, contentData) : null
  const activeTravelRoute = activeModule?.contentKind === 'widget' && activeModule.templateId === 'travel-map' && activeSeed
    ? {
        route: ((activeSeed as ContentItemSeed).routeStops ?? []).join(' → '),
        visited: ((activeSeed as ContentItemSeed).visitedPlaces ?? []).join('、'),
      }
    : null
  // 日历/时钟小组件的"外观颜色"表单（第十七轮）——只有这两种小组件被
  // 选中时才不是 null，跟上面 activeTravelRoute 是同一个"按 templateId
  // 门控、门控不过就不渲染对应表单区块"的模式。包一层对象而不是直接给
  // `string | undefined`，是为了让"这个小组件类型支不支持调颜色"（外层
  // null）和"支持，但用户还没手动选过、跟随主题"（内层 color: undefined）
  // 这两件事在类型上分得开，不会混在一起。
  const activeAccentColor: { color: string | undefined } | null = activeModule?.contentKind === 'widget'
    && (activeModule.templateId === 'calendar' || activeModule.templateId === 'clock')
    && activeSeed
    ? { color: (activeSeed as ContentItemSeed).accentColor }
    : null
  const activeSurfaceMode: ModuleSurfaceMode | null = activeModule
    ? activeModule.surfaceMode ?? 'transparent'
    : null
  const activeSurfaceAppearance = activeModule
    ? { opacity: activeModule.surfaceOpacity, blur: activeModule.surfaceBlur }
    : null

  const handleActivateModule = (moduleId: string, anchor: ModuleEditorAnchor) => {
    // 双击进入某个模块的元素编辑器时清空框选多选——两种选中状态互斥，
    // 见上面 selectedModuleIds 声明处的注释
    setSelectedModuleIds(new Set())
    setActiveModuleId(moduleId)
    setActiveModuleAnchor(anchor)
  }

  /**
   * 画板空白处按下左键开始框选（第十八轮）。点在某个模块内部（无论是不是
   * 拖拽手柄）一律不拦截，交给模块自己已有的交互——这个判断必须在最前面，
   * 否则会把"点击模块开始拖拽"误判成"在空白处开始框选"。
   */
  const handleBoardMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!isEditMode || event.button !== 0) return
    const target = event.target as HTMLElement
    // RGL 的右下缩放控制点是网格项的同级 DOM，不在 data-module-id 里面。若
    // 不单独排除它，拖动缩放会被误认成“从画板空白处开始框选”。
    if (target.closest('.react-resizable-handle')) return
    if (target.closest('[data-module-id]')) return
    // 裁切面板等弹层通过 createPortal 挂到 document.body 下，在真实 DOM 树上
    // 是画板的兄弟节点——但 React 的合成事件系统按"组件树"而不是"DOM 树"
    // 冒泡，portal 出去的内容在组件树上仍然是画板的子孙，所以弹层里的每一次
    // mousedown 都会冒泡到这个画板级别的处理函数。这里的 closest 判断走的是
    // 真实 DOM（弹层节点确实挂在 document.body 下，物理上不在任何
    // [data-module-id] 元素里面），上面两条排除都截不住，会被当成"点在画板
    // 空白处"处理——不仅错误清空 activeModuleId（连带把裁切弹窗一起卸载，
    // 见 isEditMode && isActiveEditor 门控的注释），还会以弹层内部的屏幕坐标
    // 起手一次框选，产生跟画板毫不相关的框选矩形。用同一个 role="dialog"
    // 判断放行，和上面 closeOnOutsidePointer 那处是同一类问题、同一种修法。
    if (target.closest('[role="dialog"]')) return
    marqueeStartRef.current = { x: event.clientX, y: event.clientY }
    marqueeMovedRef.current = false
    // 开始框选前收起单模块编辑器，避免两套选中状态同时存在
    setActiveModuleId(null)
    setActiveModuleAnchor(null)
  }

  /**
   * 框选的 mousemove/mouseup 监听挂在 window 上（拖动过程中鼠标经常会划出
   * 画板本身，只挂在画板 div 上会在划出的瞬间丢失后续事件）。只在
   * `marqueeStartRef` 有值（也就是刚经历过一次 handleBoardMouseDown）时才
   * 真正做事，其余时间这两个监听器立刻 return，代价可以忽略。
   *
   * 命中判定用真实 DOM 矩形（`getBoundingClientRect`）而不是 layoutModules
   * 里的网格坐标——后者是 24 列的逻辑坐标，跟屏幕像素之间还隔着一层
   * react-grid-layout 自己的换算，直接读渲染结果最不容易算错。
   */
  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      const start = marqueeStartRef.current
      if (!start) return
      if (Math.abs(e.clientX - start.x) > 3 || Math.abs(e.clientY - start.y) > 3) marqueeMovedRef.current = true
      if (!marqueeMovedRef.current) return
      const rect = {
        left: Math.min(start.x, e.clientX),
        top: Math.min(start.y, e.clientY),
        width: Math.abs(e.clientX - start.x),
        height: Math.abs(e.clientY - start.y),
      }
      marqueeRectRef.current = rect
      setMarqueeRect(rect)
    }
    const handleUp = () => {
      const start = marqueeStartRef.current
      const rect = marqueeRectRef.current
      if (start && marqueeMovedRef.current && rect) {
        const box = { left: rect.left, top: rect.top, right: rect.left + rect.width, bottom: rect.top + rect.height }
        const ids = layoutModules
          .filter((mod) => {
            const el = document.querySelector<HTMLElement>(`[data-module-id="${mod.moduleId}"]`)
            if (!el) return false
            const r = el.getBoundingClientRect()
            return !(r.right < box.left || r.left > box.right || r.bottom < box.top || r.top > box.bottom)
          })
          .map((mod) => mod.moduleId)
        setSelectedModuleIds(new Set(ids))
      } else if (start && !marqueeMovedRef.current) {
        // 没有拖动距离，当成"点击空白处取消选中"
        setSelectedModuleIds(new Set())
      }
      marqueeStartRef.current = null
      marqueeRectRef.current = null
      setMarqueeRect(null)
    }
    window.addEventListener('mousemove', handleMove)
    window.addEventListener('mouseup', handleUp)
    return () => {
      window.removeEventListener('mousemove', handleMove)
      window.removeEventListener('mouseup', handleUp)
    }
  }, [layoutModules])

  /**
   * 整模块复制/粘贴（第十八轮）。目标是"当前框选的一批模块"，没有框选时
   * 退回"当前双击打开编辑器的那一个"——这样单个模块也不需要专门框选一次
   * 才能复制。个人信息模块被过滤掉：它是单例，没有 refId，复制没有意义
   * （回收箱那边"个人信息不能彻底删除"是同一个道理）。
   */
  const copySelectedModules = () => {
    const ids = selectedModuleIds.size > 0 ? [...selectedModuleIds] : activeModuleId ? [activeModuleId] : []
    const targets = layoutModules.filter((mod) => ids.includes(mod.moduleId) && mod.contentKind !== 'profile')
    if (targets.length === 0) return
    moduleClipboardRef.current = targets.map((mod) => ({ mod, seed: resolveSeed(mod, profileData, contentData) as ContentItemSeed }))
  }

  /** 粘贴出来的每个模块换一套新 id（moduleId + content 条目 id），坐标整体
   *  右下偏移一格，避免跟原件完全重叠、看起来像没反应——跟画布内元素粘贴
   *  （CanvasModule.tsx 的 PASTE_OFFSET）是同一个理由。 */
  const pasteModuleClipboard = () => {
    const clipboard = moduleClipboardRef.current
    if (clipboard.length === 0) return
    const newModules: LayoutModuleConfig[] = []
    const additionsByKey = new Map<keyof ContentData, ContentItemSeed[]>()
    clipboard.forEach(({ mod, seed }) => {
      const newItemId = `${mod.contentKind}-${createElementId('item')}`
      const newModuleId = `module-${createElementId('card')}`
      const key = contentListKey(mod.contentKind as Exclude<ContentKind, 'profile'>)
      additionsByKey.set(key, [...(additionsByKey.get(key) ?? []), { ...seed, id: newItemId }])
      newModules.push({
        ...mod,
        moduleId: newModuleId,
        refId: newItemId,
        x: Math.max(0, Math.min(24 - mod.w, mod.x + 1)),
        y: mod.y + 1,
      })
    })
    setContentData((prev) => {
      const next = { ...prev }
      additionsByKey.forEach((items, key) => {
        next[key] = [...prev[key], ...items]
      })
      return next
    })
    setLayoutModules((prev) => [...prev, ...newModules])
    setSelectedModuleIds(new Set(newModules.map((mod) => mod.moduleId)))
    setActiveModuleId(null)
    setActiveModuleAnchor(null)
  }

  /** 框选多选状态下批量移到回收箱；跟单模块的 handleRecycleActiveModule
   *  是并行的两条路径，互不影响。 */
  const recycleSelectedModules = () => {
    const targets = layoutModules.filter((mod) => selectedModuleIds.has(mod.moduleId))
    if (targets.length === 0) return
    const message = targets.length > 1
      ? `将选中的 ${targets.length} 个模块移到回收箱？内容会保留，可随时恢复。`
      : '将这个模块移到回收箱？内容会保留，可随时恢复。'
    if (!window.confirm(message)) return
    setLayoutModules((prev) => prev.filter((mod) => !selectedModuleIds.has(mod.moduleId)))
    setRecycledModules((prev) => [...targets, ...prev])
    setSelectedModuleIds(new Set())
  }

  /**
   * 区块标题条上的"✎"按钮：跳去编辑这一组里排在最前面（按 y 再按 x）的
   * 那个模块，等价于双击那张卡片——按 contentKind 现查 `layoutModules`
   * 而不是记着某个固定 moduleId，所以哪怕用户已经把模块拖得东一个西一个，
   * 这个按钮依然能找到"当前真实存在的第一个同类模块"并打开它的编辑器
   * （标题条本身的位置对不对是另一回事，见 SECTION_HEADERS 上面的注释）。
   */
  const activateModuleByKind = (kind: Exclude<ContentKind, 'profile' | 'widget'>) => {
    const target = [...layoutModules]
      .filter((mod) => mod.contentKind === kind)
      .sort((a, b) => a.y - b.y || a.x - b.x)[0]
    if (!target) return
    const el = document.querySelector<HTMLElement>(`[data-module-id="${target.moduleId}"]`)
    if (!el) return
    const rect = el.getBoundingClientRect()
    handleActivateModule(target.moduleId, { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left })
  }

  const handleTravelChange = (field: 'route' | 'visited', value: string) => {
    if (!activeModule || activeModule.contentKind !== 'widget' || activeModule.templateId !== 'travel-map') return
    const values = value.split(field === 'route' ? /(?:→|->|—|–)/ : /[、,，\n]/).map((item) => item.trim()).filter(Boolean)
    setContentData((previous) => ({
      ...previous,
      widgets: previous.widgets.map((item) => item.id === activeModule.refId
        ? { ...item, ...(field === 'route' ? { routeStops: values } : { visitedPlaces: values }) }
        : item),
    }))
  }

  /** 日历/时钟小组件的强调色调整（第十七轮）。传空字符串代表"清除，回到
   *  跟随主题"——写进 `content.json` 时要变成 `undefined` 而不是空字符串，
   *  不然导出的配置里会留一个没意义的 `accentColor: ""`，且下次读取
   *  `resolveChipFill` 式的"字段存在与否"判断会被空字符串污染。 */
  const handleAccentColorChange = (color: string) => {
    if (!activeModule || activeModule.contentKind !== 'widget') return
    if (activeModule.templateId !== 'calendar' && activeModule.templateId !== 'clock') return
    setContentData((previous) => ({
      ...previous,
      widgets: previous.widgets.map((item) =>
        item.id === activeModule.refId ? { ...item, accentColor: color || undefined } : item,
      ),
    }))
  }

  /** 每个非项目模块独立保存背景模式；不复用 profile 的旧全局卡片外观设置。 */
  const handleSurfaceModeChange = (surfaceMode: ModuleSurfaceMode) => {
    if (!activeModule) return
    setLayoutModules((previous) => previous.map((module) =>
      module.moduleId === activeModule.moduleId ? { ...module, surfaceMode } : module,
    ))
  }

  const handleSurfaceAppearanceChange = (appearance: { opacity?: number; blur?: number } | null) => {
    if (!activeModule) return
    setLayoutModules((previous) => previous.map((module) => {
      if (module.moduleId !== activeModule.moduleId) return module
      return appearance
        ? { ...module, surfaceOpacity: appearance.opacity, surfaceBlur: appearance.blur }
        : { ...module, surfaceOpacity: undefined, surfaceBlur: undefined }
    }))
  }

  const toggleGlassTarget = (moduleId: string) => {
    setGlassTargetIds((previous) => {
      const next = new Set(previous)
      if (next.has(moduleId)) next.delete(moduleId)
      else next.add(moduleId)
      return next
    })
  }

  const toggleGlassSelectionMode = () => {
    if (!isGlassSelectionMode) {
      // 进入目标点选时收起元素编辑器和复制/删除框选，避免三种“选中”同时出现。
      setActiveModuleId(null)
      setActiveModuleAnchor(null)
      setSelectedModuleIds(new Set())
    }
    setIsGlassSelectionMode((previous) => !previous)
  }

  // 目标集合是模块和标题栏的并集（见上面 firstGlassTarget 的注释），
  // 两处写入都要各自过一遍：一个 id 只可能命中其中一边，互不影响。
  const applySurfaceModeToGlassTargets = (surfaceMode: ModuleSurfaceMode) => {
    if (glassTargetIds.size === 0) return
    setLayoutModules((previous) => previous.map((module) =>
      glassTargetIds.has(module.moduleId) ? { ...module, surfaceMode } : module,
    ))
    setSectionHeaders((previous) => previous.map((header) =>
      glassTargetIds.has(header.id) ? { ...header, surfaceMode } : header,
    ))
  }

  const handleGlassEditorAppearanceChange = (appearance: { opacity: number; blur: number }) => {
    if (glassTargetIds.size === 0) {
      setProfileData((previous) => ({ ...previous, moduleAppearance: appearance }))
      return
    }
    // 根因（第二十九轮排查确认）：这两根滑杆只写 surfaceOpacity/surfaceBlur，
    // 从不touch surfaceMode。CSS 里只有 `.content-module.surface-glass` 会
    // 读 --module-instance-opacity/--module-instance-blur 这两个变量——
    // `.surface-transparent` 的规则是纯 `background: transparent`，完全不
    // 引用它们。所选模块如果还没点过"应用毛玻璃"（默认就是 transparent），
    // 滑杆拖动确实把新值实时写进了 state 和 DOM 内联变量（用 localStorage
    // 草稿 + computed style 逐项核对过，三个模块同步更新，不是"只写了
    // 第一个/最后一个"），但因为 surfaceMode 不是 glass，这两个变量在
    // CSS 里根本没人读，画布上自然一点变化都看不出——肉眼看到的"滑杆动了、
    // 画面没动"完全是真的，只是写入链路本身没坏。
    // 修复：调这两根滑杆时顺带把还没开毛玻璃的目标一并转成 glass，不再
    // 要求用户先点一次"应用毛玻璃"才能看到调节生效——拖滑杆本身就该有
    // 即时反馈，这是当前唯一合理的默认行为，而不是让用户猜"是不是要先点
    // 别的按钮"。
    setLayoutModules((previous) => previous.map((module) =>
      glassTargetIds.has(module.moduleId)
        ? { ...module, surfaceMode: 'glass', surfaceOpacity: appearance.opacity, surfaceBlur: appearance.blur }
        : module,
    ))
    setSectionHeaders((previous) => previous.map((header) =>
      glassTargetIds.has(header.id)
        ? { ...header, surfaceMode: 'glass', surfaceOpacity: appearance.opacity, surfaceBlur: appearance.blur }
        : header,
    ))
  }

  /**
   * 玻璃底色变色（第二十九轮）。跟不透明度/模糊滑杆是同一套目标写入机制，
   * 但**不会**像那两个一样顺带把 surfaceMode 转成 glass——玻璃变色这个
   * 功能本身要求"已经是玻璃"才有意义（改一个不透明背景的色相看不出
   * 任何效果，跟直接改文字颜色混在一起会让用户搞不清自己在调什么），
   * UI 侧（BackgroundPicker）按 `firstGlassTarget?.surfaceMode === 'glass'`
   * 禁用这个控件、给出"先开启毛玻璃"的提示，这里再补一道防线：调用方
   * 传进来时如果目标还不是 glass，直接跳过不写。
   */
  const handleGlassTintChange = (tint: string | undefined) => {
    if (glassTargetIds.size === 0) return
    setLayoutModules((previous) => previous.map((module) =>
      glassTargetIds.has(module.moduleId) && module.surfaceMode === 'glass'
        ? { ...module, surfaceTint: tint }
        : module,
    ))
    setSectionHeaders((previous) => previous.map((header) =>
      glassTargetIds.has(header.id) && header.surfaceMode === 'glass'
        ? { ...header, surfaceTint: tint }
        : header,
    ))
  }

  /**
   * 批量统一文字色（第二十九轮）："选择模块"面板里新增的批量调色入口，
   * 跟"应用毛玻璃/设为透明"是同一批选中目标、同一次点击立即生效，不
   * 另建选择流程。对模块：把该模块 canvasElements 里所有文字元素的
   * `color` 字段统一改写；只对**已经保存过内容**（canvasElements 不是
   * null）的模块生效——还在用模板默认内容、从没打开保存过的模块没有
   * 素材可以批量改，这类模块本来数量就少（新建的模块），需要改的话
   * 打开一次它自己的编辑器、单独调色即可。对标题栏：直接写 textColor，
   * 这条没有上面的限制，标题栏的文字颜色本来就是单独一个字段。
   * color 传 undefined 时是"批量恢复跟随主题"，跟单个文字元素的
   * "跟随主题"重置按钮是同一个语义。
   */
  const applyBatchTextColor = (color: string | undefined) => {
    if (glassTargetIds.size === 0) return
    const recolor = (elements: CanvasElement[] | null): CanvasElement[] | null =>
      elements === null ? null : elements.map((element) => element.type === 'text' ? { ...element, color } : element)

    const targetModules = layoutModules.filter((module) => glassTargetIds.has(module.moduleId))
    if (targetModules.some((module) => module.contentKind === 'profile')) {
      setProfileData((previous) => ({ ...previous, canvasElements: recolor(previous.canvasElements) }))
    }
    const contentTargets = targetModules.filter((module) => module.contentKind !== 'profile')
    if (contentTargets.length > 0) {
      setContentData((previous) => {
        let next = previous
        contentTargets.forEach((module) => {
          const key = contentListKey(module.contentKind as Exclude<ContentKind, 'profile'>)
          next = {
            ...next,
            [key]: next[key].map((item) =>
              item.id === module.refId ? { ...item, canvasElements: recolor(item.canvasElements) } : item,
            ),
          }
        })
        return next
      })
    }
    setSectionHeaders((previous) => previous.map((header) =>
      glassTargetIds.has(header.id) ? { ...header, textColor: color } : header,
    ))
  }

  /** 兴趣/坐标类小组件在画布内提交的一组胶囊，按各自原本的数据分隔规则存回 oneLiner。 */
  const handleWidgetChipsChange = (module: LayoutModuleConfig, chips: string[]) => {
    if (module.contentKind !== 'widget' || (module.templateId !== 'interests' && module.templateId !== 'location')) return
    const oneLiner = module.templateId === 'location' ? chips.join('\n') : chips.join(' · ')
    setContentData((previous) => ({
      ...previous,
      widgets: previous.widgets.map((item) => item.id === module.refId ? { ...item, oneLiner } : item),
    }))
  }

  /** 从首页暂时移除模块。内容不删，完整布局记录转入回收箱，随时可恢复。 */
  const handleRecycleActiveModule = () => {
    if (!activeModule) return
    if (!window.confirm(`将“${labelFor(activeModule, activeSeed!)}”移到回收箱？内容会保留，可随时恢复。`)) return
    setLayoutModules((prev) => prev.filter((mod) => mod.moduleId !== activeModule.moduleId))
    setRecycledModules((prev) => [activeModule, ...prev])
    setActiveModuleId(null)
    setActiveModuleAnchor(null)
  }

  const handleRestoreModule = (moduleId: string) => {
    const module = recycledModules.find((item) => item.moduleId === moduleId)
    if (!module) return
    const nextY = layoutModules.reduce((max, item) => Math.max(max, item.y + item.h), 0)
    const restored = { ...module, x: 0, y: nextY }
    setLayoutModules((prev) => [...prev, restored])
    setRecycledModules((prev) => prev.filter((item) => item.moduleId !== moduleId))
    setActiveModuleId(restored.moduleId)
  }

  /** 回收箱的彻底删除才会删除项目/教育/经历的源数据；个人信息只允许回收与恢复。 */
  const handleDeleteModuleForever = (moduleId: string) => {
    const module = recycledModules.find((item) => item.moduleId === moduleId)
    if (!module) return
    if (module.contentKind === 'profile') {
      window.alert('个人信息模块不能彻底删除，因为它承载网站身份和全局设置；你可以保留在回收箱中，或恢复到首页。')
      return
    }
    if (!window.confirm(`彻底删除“${module.moduleId}”及其内容数据？此操作无法恢复。`)) return
    setRecycledModules((prev) => prev.filter((item) => item.moduleId !== moduleId))
    const key = contentListKey(module.contentKind)
    setContentData((prev) => ({ ...prev, [key]: prev[key].filter((item) => item.id !== module.refId) }))
  }

  /** 新模块从通用模板创建空白内容；二级文案可在后续接入 AI 生成服务。 */
  const handleAddModule = (
    kind: Exclude<ContentKind, 'profile'>,
    templateId: string,
    placement?: { x: number; y: number },
    sectionKind?: Exclude<ContentKind, 'profile' | 'widget'>,
  ) => {
    const itemId = `${kind}-${createElementId('item')}`
    const moduleId = `module-${createElementId('card')}`
    const blank: ContentItemSeed = kind === 'widget' ? createWidgetSeed(templateId, itemId) : {
      id: itemId,
      title: kind === 'project' ? '新项目' : kind === 'education' ? '新的教育经历' : '新的工作经历',
      oneLiner: '在外置编辑器中完善这段摘要。',
      role: kind === 'education' ? '专业 / 学位方向' : '角色 / 职位',
      techStack: [],
      highlight: '在这里写最重要的一项成果。',
      period: '时间段',
      description: '在外置编辑器中补充完整说明。',
      links: {},
      image: '',
      canvasElements: null,
    }
    // 小组件的网格默认尺寸要跟 templates.ts 的 getDesignSize() 大致对应：
    // 3 列/5 行对应标准档设计画布（200x170），4 列对应 collection 用的宽档
    // （280x170），6 列/5 行给旅行航迹留够横向路线的空间。三档都明显小于
    // 标准模块的 6 列/9 行，这正是"小组件在画板上应该看起来小"这条要求。
    const width = kind !== 'widget' ? 6 : templateId === 'travel-map' ? 6 : templateId === 'collection' ? 4 : 3
    const height = getPixelMinimum({ contentKind: kind, templateId }, boardWidth, GRID_COLS.xl).minH
    const sectionPlacement = !placement && sectionKind
      ? appendToSectionGrid(layoutModules, sectionKind, width, height)
      : null
    const nextY = layoutModules.reduce((max, item) => Math.max(max, item.y + item.h), 0)
    const module: LayoutModuleConfig = {
      moduleId,
      contentKind: kind,
      refId: itemId,
      x: placement ? Math.max(0, Math.min(24 - width, placement.x)) : sectionPlacement ? sectionPlacement.x : 0,
      y: placement ? Math.max(0, placement.y) : sectionPlacement ? sectionPlacement.y : nextY,
      w: width,
      h: height,
      templateId,
      surfaceMode: 'transparent',
    }
    const key = contentListKey(kind)
    setContentData((prev) => ({ ...prev, [key]: [...prev[key], blank] }))
    setLayoutModules(sectionPlacement ? [...sectionPlacement.modules, module] : (prev) => [...prev, module])
    if (sectionPlacement && sectionPlacement.shift > 0 && sectionKind) {
      const sectionIndex = SECTION_HEADERS.findIndex((section) => section.kind === sectionKind)
      const laterIds = new Set(SECTION_HEADERS.slice(sectionIndex + 1).map((section) => section.id))
      setSectionHeaders((previous) => previous.map((header) => laterIds.has(header.id)
        ? { ...header, y: header.y + sectionPlacement.shift }
        : header))
    }
    setActiveModuleId(moduleId)
    setActiveModuleAnchor(null)
  }

  const handleBoardDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    if (!isEditMode || !boardRef.current) return
    const raw = event.dataTransfer.getData('application/x-portfolio-module')
    if (!raw) return
    try {
      const payload = JSON.parse(raw) as { kind?: ContentKind; templateId?: string }
      if (!payload.kind || payload.kind === 'profile' || !payload.templateId) return
      const rect = boardRef.current.getBoundingClientRect()
      const x = Math.floor(((event.clientX - rect.left) / rect.width) * 24)
      const y = Math.floor((event.clientY - rect.top) / (ROW_HEIGHT + 10))
      handleAddModule(payload.kind, payload.templateId, { x, y })
    } catch {
      // 非本站素材不处理，避免一次无效拖放让编辑页报错。
    }
  }

  const handleExportConfig = () => {
    // 收藏跟着 profile.json 一起导出，这样换电脑/重新部署之后不会丢
    downloadJsonFile('profile.json', { ...profileData, unsplashFavorites: favorites })
    downloadJsonFile('content.json', contentData)
    // 导出的 layout.json 带上当前结构版本号（第八轮 8-3），这样以后改数据
    // 结构时，导出的文件本身就带着"我是哪一版"的信息，迁移逻辑有据可依
    downloadJsonFile('layout.json', { version: CONFIG_VERSION, modules: layoutModules, trash: recycledModules, sectionHeaders })
  }

  /**
   * 清除本机草稿、从仓库配置文件重新加载（第十八轮新增）。
   *
   * 起因：`loadLocalDraft()` 在浏览器里优先于 `config/*.json`——这是设计
   * 使然（编辑到一半刷新页面不该丢草稿），但也意味着"手动替换了 JSON
   * 文件、重新部署"之后，同一台设备打开 `/edit` 仍然会看到旧的本机草稿，
   * 而不是刚替换上去的新配置，容易让人以为"改的文件没生效"。这个按钮
   * 就是给这种情况一个明确的退出口：清空草稿后整页刷新，`App` 组件重新
   * 挂载时 `loadLocalDraft()` 读到 null，自然回退到 `import` 进来的
   * `config/*.json`。
   */
  const handleClearLocalDraft = () => {
    if (
      !window.confirm(
        '清除本机草稿并从仓库配置重新加载？这台设备上还没导出的改动会丢失（已经下载过 JSON 或已经替换进仓库的内容不受影响）。',
      )
    ) {
      return
    }
    try {
      localStorage.removeItem(LOCAL_DRAFT_KEY)
    } catch (error) {
      console.warn('[App] 清除本机草稿失败:', error)
    }
    window.location.reload()
  }

  /** 打开保存确认：下载配置是可选项，默认不勾选，避免每次退出都弹出三次下载。 */
  const openSaveExitDialog = () => {
    setDownloadConfigOnExit(false)
    setShowSaveExitDialog(true)
  }

  /**
   * 保存到当前浏览器的本机草稿后回访客页。这样站主可以立刻检查真实访客
   * 视图；勾选下载才会额外生成三份 JSON，供替换 config 并重新部署。
   */
  const handleSaveAndExit = () => {
    const saved = saveLocalDraft({
      profile: { ...profileData, unsplashFavorites: favorites },
      content: contentData,
      layout: { version: CONFIG_VERSION, modules: layoutModules, trash: recycledModules, sectionHeaders },
    })
    if (!saved) {
      window.alert('本机草稿没有保存成功。请勾选“下载三份配置文件”后再继续，避免改动丢失。')
      return
    }
    if (downloadConfigOnExit) handleExportConfig()
    setShowSaveExitDialog(false)
    window.setTimeout(() => window.location.assign(href('/')), 0)
  }

  /**
   * 把模块透明度/毛玻璃写到 <html> 上：两个 CSS 变量 + 两个开关属性。
   *
   * 放在 :root 而不是逐个模块传 prop，是因为它是一个全局外观设置——七个
   * 模块没有任何理由各自不同，透传只会多七份一模一样的 prop。
   *
   * 两个开关属性的作用见 index.css：
   *   - data-module-translucent：只有真的调低了透明度才挂 backdrop-filter，
   *     完全不透明时挂上去什么也做不了，却会让浏览器给每个模块建独立合成层
   *     白吃 GPU 内存。默认 100% 的人因此是**零开销**的。
   *   - data-module-low-opacity：透明度低于阈值时给卡片文字加描边阴影。
   */
  useEffect(() => {
    const root = document.documentElement
    const opacity = Math.min(1, Math.max(MIN_MODULE_OPACITY, moduleAppearance.opacity))
    root.style.setProperty('--module-opacity', String(opacity))
    root.style.setProperty('--module-blur', `${moduleAppearance.blur}px`)
    root.dataset.moduleTranslucent = opacity < 1 ? 'true' : 'false'
    root.dataset.moduleLowOpacity = opacity < LOW_OPACITY_THRESHOLD ? 'true' : 'false'
  }, [moduleAppearance])

  /**
   * 全局快捷键（第十轮）：Ctrl/Cmd+S 导出配置、`?` 打开快捷键帮助。
   *
   * 跟 CanvasModule 里那套画布快捷键遵循同一条边界规则（10-2）：焦点停在
   * 任何 input/textarea 上时一律不响应——用户在搜索框里输入问号，期望的是
   * 打出一个"?"，不是弹出帮助面板。Ctrl+S 更要紧：不 preventDefault 的话
   * 浏览器会弹出"保存网页"对话框，那才是用户最不想要的结果。
   */
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || (document.activeElement as HTMLElement | null)?.isContentEditable
      if (isTyping) return

      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        // 访客模式没有可导出的编辑内容，让浏览器的"保存网页"照常工作
        if (!isEditMode) return
        e.preventDefault()
        handleExportConfig()
        return
      }
      if (e.key === '?') {
        e.preventDefault()
        setShowShortcutHelp((prev) => !prev)
        return
      }

      // 整模块复制/粘贴/删除（第十八轮）。全部限定 selectedModuleIds.size > 0
      // （也就是必须先框选）——CanvasModule.tsx 内部已经有一套画布元素级的
      // Ctrl+C/V（双击模块进入编辑器、选中具体文字/图片元素时生效），两套
      // 快捷键用的是同一组按键；不加这个限定的话，双击打开某个模块的编辑器
      // 后再按 Ctrl+C，会同时触发"复制这个元素"和"复制整个模块"，粘贴时
      // 变成一次意外的整模块复制——严格要求先框选，两条路径的触发条件在
      // 时间上不会重叠，天然不冲突。
      if (isEditMode && selectedModuleIds.size > 0) {
        const modifier = e.ctrlKey || e.metaKey
        if (modifier && (e.key === 'c' || e.key === 'C')) {
          e.preventDefault()
          copySelectedModules()
          return
        }
        if (modifier && (e.key === 'v' || e.key === 'V')) {
          e.preventDefault()
          pasteModuleClipboard()
          return
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault()
          recycleSelectedModules()
          return
        }
        if (e.key === 'Escape') {
          setSelectedModuleIds(new Set())
          return
        }
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  })

  /** "更换背景"面板选好颜色/图片时调用：直接写进 profileData，页面背景立即生效，
   *  之后点"导出配置"会带上这次的选择，不需要单独一个"保存"步骤 */
  const handleBackgroundChange = (background: ProfileBackground) => {
    setProfileData((prev) => ({ ...prev, background }))
  }

  // 详情页是独立的普通 DOM 滚动页面，不挂载主页那套网格/画布——既省掉
  // 七个 Konva Stage 的初始化开销，也避免编辑模式的工具栏漏到详情页上
  if (detailSlug) return <ProjectDetailPage slug={detailSlug} profile={profileData} />
  if (isGrades) return <GradesPage profile={profileData} />
  if (experienceSlug) {
    const experienceId = experienceIdForSlug(experienceSlug)
    const experience = experienceId ? contentData.experience.find((item) => item.id === experienceId) ?? null : null
    return <ExperienceDetailPage slug={experienceSlug} profile={profileData} experience={experience} />
  }

  return (
    // 页面最外层容器——包裹所有网格模块的那一层，读 profileData.background 设置背景样式。
    // 窄屏下把左右内边距、垂直间距都收紧一点（px-4 py-10 -> 更小的移动端取值），
    // 避免窄屏上边距占掉太多本就不宽裕的横向空间
    <div
      className="flex min-h-screen flex-col items-center gap-4 px-3 py-6 sm:gap-6 sm:px-4 sm:py-10"
      style={backgroundStyle(profileData.background)}
    >
      {renderBackgroundLayer(profileData.background)}
      {/* Unsplash 署名：编辑模式和访客模式都要显示。这不是可选的装饰，是
          Unsplash API 使用条款的硬性要求（摄影师 + Unsplash 两个链接，都带
          utm 参数），所以**不加** isEditMode 判断——合规跟"谁在看"无关 */}
      {profileData.background.type === 'unsplash' && profileData.background.unsplash && (
        <UnsplashAttribution meta={profileData.background.unsplash} />
      )}
      {/* 快捷键帮助（第十轮）。访客模式也能按 ? 打开——里面确实有几条对访客
          有意义（Esc 关闭面板、双击查看），而且拦着不给看没有任何好处 */}
      {showShortcutHelp && <ShortcutHelp isEditMode={isEditMode} onClose={() => setShowShortcutHelp(false)} />}
      {showSaveExitDialog && (
        <ModalShell
          title="保存并返回访客页"
          onClose={() => setShowSaveExitDialog(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setShowSaveExitDialog(false)}
                className="min-h-[44px] rounded border border-line-strong bg-surface px-4 py-2 text-sm text-ink hover:bg-elevated"
              >
                继续编辑
              </button>
              <button
                type="button"
                onClick={handleSaveAndExit}
                className="min-h-[44px] rounded bg-success-solid px-4 py-2 text-sm font-medium text-on-solid hover:opacity-90"
              >
                保存并返回
              </button>
            </>
          }
        >
          <div className="space-y-3 text-sm leading-relaxed text-ink-soft">
            <p>当前改动会保存为这台设备上的本机预览草稿，返回首页后你能立刻按访客视角检查效果。</p>
            <label className="flex cursor-pointer items-start gap-2 rounded border border-line bg-elevated p-3 text-ink">
              <input
                type="checkbox"
                checked={downloadConfigOnExit}
                onChange={(e) => setDownloadConfigOnExit(e.target.checked)}
                className="mt-1 h-4 w-4 accent-[var(--accent)]"
              />
              <span>
                <span className="block font-medium">同时下载三份配置文件</span>
                <span className="block text-xs leading-relaxed text-ink-soft">
                  下载 profile.json、content.json、layout.json。只有替换仓库 config 文件并重新部署后，其他访客才会看到改动。
                </span>
              </span>
            </label>
            <p className="text-xs text-ink-muted">默认不下载；需要正式发布时再勾选即可。</p>
          </div>
        </ModalShell>
      )}
      <header className="flex w-full flex-wrap items-center justify-between gap-3 border-b border-line pb-3 sm:pb-4" style={{ maxWidth: GRID_MAX_WIDTH }}>
        {/* 标题直接压在"页面背景"上，而背景可能是星空（很暗）、波浪（很亮）、
            或者用户挑的任意一张照片——跟当前是 light 还是 dark 完全无关。
            背景不是"跟随主题"时给标题加一层半透明底衬，让它永远站在
            --bg-surface 上，对比度就永远是实测过的那个值（第五轮，
            见 index.css 的 .on-custom-background）。
            relative 包裹只是给 PopoverShell 之外的锚点用——它自己是
            createPortal 到 body 的，这层 relative 实际上不影响定位，
            留着只是跟站内其它"触发器外面包一层 relative"的写法保持一致，
            万一以后换成不 portal 的锚定面板不用再补。

            titleWrapperHeight 非空时（弹层打开期间）把这层容器的高度锁死，
            阻断"字号滑杆改 h1 高度 -> 容器跟着变高 -> 弹层锚点跟着挪 ->
            滑杆自己也跟着挪"这个自我循环，见上面 titleWrapperHeight 声明
            处的完整根因分析（第三十三轮）。保持默认 overflow: visible，
            h1 字号变大只是视觉上溢出这个固定高度，不会被裁切。 */}
        <div className="relative" style={titleWrapperHeight !== null ? { height: titleWrapperHeight } : undefined}>
          <h1
            ref={titleRef}
            onDoubleClick={isEditMode ? () => setShowTitleStyleEditor((prev) => !prev) : undefined}
            title={isEditMode ? '双击编辑标题样式（字体/字号/颜色/渐变）' : undefined}
            style={{
              fontFamily: profileData.titleStyle?.fontFamily
                ? TITLE_FONT_STACKS[profileData.titleStyle.fontFamily]
                : undefined,
              fontSize: profileData.titleStyle?.fontSize ? `${profileData.titleStyle.fontSize}rem` : undefined,
              ...(profileData.titleStyle?.gradientFrom && profileData.titleStyle?.gradientTo
                ? {
                    backgroundImage: `linear-gradient(90deg, ${profileData.titleStyle.gradientFrom}, ${profileData.titleStyle.gradientTo})`,
                    WebkitBackgroundClip: 'text',
                    backgroundClip: 'text',
                    color: 'transparent',
                    WebkitTextFillColor: 'transparent',
                  }
                : profileData.titleStyle?.color
                  ? { color: profileData.titleStyle.color }
                  : {}),
            }}
            className={`text-xl font-bold text-ink sm:text-2xl ${isEditMode ? 'cursor-pointer' : ''} ${
              profileData.background.type === 'theme' ? '' : 'on-custom-background'
            }`}
          >
            {profileData.siteTitle}
          </h1>
          {showTitleStyleEditor && (
            <TitleStyleEditor
              titleText={profileData.siteTitle}
              onTitleTextChange={(siteTitle) => setProfileData((previous) => ({ ...previous, siteTitle }))}
              value={profileData.titleStyle}
              onChange={(titleStyle) => setProfileData((previous) => ({ ...previous, titleStyle }))}
              onClose={() => setShowTitleStyleEditor(false)}
            />
          )}
        </div>
        {/* 齿轮是一个正常链接，刻意不走 History API：点击必须向 `/edit` 发出
            页面请求，让 Nginx Basic Auth 在服务器层执行校验。 */}
        <div className="flex flex-none flex-wrap items-center gap-2">
          <StylePresetToggle value={stylePreset} onChange={handleStylePresetChange} />
          <ThemeToggle lockedTheme={forcedThemeForStyle(stylePreset)} />
          {!isEditMode && (
            <a
              href={href('/edit')}
              title="进入编辑模式"
              aria-label="进入编辑模式"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded border border-line bg-surface px-3 py-2 text-sm text-ink no-underline hover:bg-elevated"
            >
              ⚙
            </a>
          )}
          {isEditMode && (
            <>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    const next = !showBackgroundPicker
                    setShowBackgroundPicker(next)
                    if (!next) {
                      setIsGlassSelectionMode(false)
                      setGlassTargetIds(new Set())
                    }
                  }}
                  // aria-expanded 让读屏软件知道这个按钮控制着一块可展开区域、
                  // 以及它现在是开还是关（第九轮 9-4）
                  aria-expanded={showBackgroundPicker}
                  className="min-h-[44px] rounded border border-line-strong bg-surface px-3 py-2 text-sm text-ink hover:bg-elevated"
                >
                  🎨 更换背景
                </button>
                {showBackgroundPicker && (
                  <BackgroundPicker
                    background={profileData.background}
                    onChange={handleBackgroundChange}
                    appearance={glassEditorAppearance}
                    onAppearanceChange={handleGlassEditorAppearanceChange}
                    isModuleSelectionMode={isGlassSelectionMode}
                    selectedModuleCount={glassTargetIds.size}
                    onToggleModuleSelectionMode={toggleGlassSelectionMode}
                    onClearModuleSelection={() => setGlassTargetIds(new Set())}
                    onApplySelectedSurfaceMode={applySurfaceModeToGlassTargets}
                    isGlassTintEnabled={isGlassTintEnabled}
                    glassTint={glassTint}
                    onGlassTintChange={handleGlassTintChange}
                    onApplyBatchTextColor={applyBatchTextColor}
                    ctaColor={profileData.ctaColor}
                    onCtaColorChange={handleCtaColorChange}
                    favorites={favorites}
                    onToggleFavorite={handleToggleFavorite}
                    onRemoveFavorite={(id) => commitFavorites(favorites.filter((f) => f.id !== id))}
                    onSelectFavorite={(fav) =>
                      // 从收藏应用为背景：署名信息照常带上（合规），
                      // rawUrl 也带上，这样在新设备上仍然能按屏幕重新生成尺寸。
                      // 注意这里**不**调 trackDownload——收藏项没有
                      // download_location（收藏时故意没存），而且上报应该
                      // 发生在"从搜索结果选用"那一次，不该因为反复从收藏里
                      // 切换背景就重复上报，那会虚增摄影师的下载量
                      handleBackgroundChange({
                        type: 'unsplash',
                        value: fav.regularUrl || fav.rawUrl,
                        unsplash: {
                          id: fav.id,
                          rawUrl: fav.rawUrl || undefined,
                          thumbUrl: fav.thumbUrl,
                          photographerName: fav.photographerName,
                          photographerUrl: fav.photographerUrl,
                          alt: fav.alt,
                          dim: profileData.background.type === 'unsplash' ? profileData.background.unsplash?.dim : undefined,
                        },
                      })
                    }
                    favoriteNotice={favoriteNotice}
                    onDismissFavoriteNotice={() => setFavoriteNotice(null)}
                    onClose={() => {
                      setShowBackgroundPicker(false)
                      setIsGlassSelectionMode(false)
                      setGlassTargetIds(new Set())
                    }}
                  />
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowShortcutHelp(true)}
                title="键盘快捷键（按 ? 也能打开）"
                aria-label="查看键盘快捷键"
                className="min-h-[44px] min-w-[44px] rounded border border-line-strong bg-surface px-3 py-2 text-sm text-ink hover:bg-elevated"
              >
                ?
              </button>
              <button
                type="button"
                onClick={handleClearLocalDraft}
                className="min-h-[44px] rounded border border-line-strong bg-surface px-3 py-2 text-sm text-ink-soft hover:bg-elevated hover:text-ink"
                title="清除这台设备上的本机编辑草稿，重新从仓库配置文件加载——手动替换过 config/*.json 后如果还看到旧内容，用这个"
              >
                ↺ 重新加载配置
              </button>
              <button
                type="button"
                onClick={handleExportConfig}
                className="min-h-[44px] rounded border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-elevated"
                title="下载当前配置，但保留在编辑模式"
              >
                ⬇ 导出
              </button>
              <button
                type="button"
                onClick={openSaveExitDialog}
                className="min-h-[44px] rounded bg-success-solid px-4 py-2 text-sm font-medium text-on-solid hover:opacity-90"
                title="保存本机预览草稿并回到访客模式；可选择是否下载配置"
              >
                保存并退出
              </button>
            </>
          )}
        </div>
      </header>
      {/* 编辑模式在窄屏上不做完整适配（第六轮 6-5）：能打开、不崩溃，但
          拖拽网格、精细调整画布元素这些操作在手机上体验很差，明说一句比
          让用户自己试出来强 */}
      {isEditMode && isNarrow && (
        <div className="w-full rounded border border-line bg-elevated px-3 py-2 text-xs text-ink-soft" style={{ maxWidth: GRID_MAX_WIDTH }}>
          ⚠️ 编辑模式建议在桌面端使用：窄屏下模块改为纵向堆叠展示，不能拖拽调整网格位置。
        </div>
      )}
      {isEditMode && (
        <p className="w-full rounded border border-line bg-elevated px-3 py-2 text-xs leading-relaxed text-ink-soft" style={{ maxWidth: GRID_MAX_WIDTH }}>
          宽屏画板可并排四张标准模块；拖住模块顶部“⠿”移动，右下角蓝色控制点缩放。卡片中央始终保持访客预览，删除会先进入回收箱。
        </p>
      )}
      {isEditMode && (
        <ModuleEditorPanel
          activeLabel={activeModule && activeSeed ? labelFor(activeModule, activeSeed) : null}
          activeModule={activeModule}
          activeAnchor={activeModuleAnchor}
          travelRoute={activeTravelRoute}
          accentColor={activeAccentColor}
          surfaceMode={activeSurfaceMode}
          surfaceAppearance={activeSurfaceAppearance}
          trash={recycledModules}
          labelForModule={(module) => {
            try {
              return labelFor(module, resolveSeed(module, profileData, contentData))
            } catch {
              return module.moduleId
            }
          }}
          onRecycleActive={handleRecycleActiveModule}
          onTravelChange={handleTravelChange}
          onAccentColorChange={handleAccentColorChange}
          onSurfaceModeChange={handleSurfaceModeChange}
          onSurfaceAppearanceChange={handleSurfaceAppearanceChange}
          onAddModule={handleAddModule}
          onRestore={handleRestoreModule}
          onDeleteForever={handleDeleteModuleForever}
        />
      )}
      {/* 框选拖动中的选框（第十八轮）：position:fixed 用视口坐标画，
          跟框选命中判定（handleBoardMouseDown 那个 effect）用的是同一套
          坐标系，不需要换算。pointer-events-none 避免它自己截获鼠标事件
          打断正在进行的拖动。 */}
      {marqueeRect && (
        <div
          className="pointer-events-none fixed z-40 border-2 border-dashed border-accent bg-accent/10"
          style={{ left: marqueeRect.left, top: marqueeRect.top, width: marqueeRect.width, height: marqueeRect.height }}
        />
      )}
      {/* 框选多选后的批量操作条（第十八轮）：跟"正在编辑"浮层是互斥的两种
          状态（见 selectedModuleIds 声明处注释），固定在左上角，跟右侧的
          "新增与回收"素材库遥相呼应。 */}
      {isEditMode && selectedModuleIds.size > 0 && (
        <aside className="fixed left-4 top-24 z-30 flex w-64 flex-col gap-2 rounded-xl border border-line bg-surface p-3 shadow-xl">
          <p className="text-sm font-semibold text-ink">已选中 {selectedModuleIds.size} 个模块</p>
          <p className="text-xs leading-relaxed text-ink-soft">Ctrl/Cmd+C 复制、Ctrl/Cmd+V 粘贴、Delete 移到回收箱，或用下面的按钮。</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={copySelectedModules}
              className="min-h-[36px] flex-1 rounded border border-line-strong px-2 text-xs text-ink hover:bg-elevated"
            >
              复制
            </button>
            <button
              type="button"
              onClick={pasteModuleClipboard}
              className="min-h-[36px] flex-1 rounded border border-line-strong px-2 text-xs text-ink hover:bg-elevated"
            >
              粘贴
            </button>
          </div>
          <button
            type="button"
            onClick={recycleSelectedModules}
            className="min-h-[36px] w-full rounded border border-danger px-2 text-xs text-danger hover:bg-danger-soft"
          >
            移到回收箱
          </button>
          <button
            type="button"
            onClick={() => setSelectedModuleIds(new Set())}
            className="min-h-[32px] w-full rounded px-2 text-xs text-ink-soft hover:bg-elevated"
          >
            取消选择
          </button>
        </aside>
      )}
      {/* w-full 让这个容器跟随视口收缩；style max-width 封顶宽屏下的最大宽度。
          ResponsiveGridLayout（WidthProvider 包过的 Responsive）会量这个容器的
          真实宽度作为网格宽度，按 GRID_BREAKPOINTS 命中对应断点、切换 GRID_COLS
          列数。

          窄屏（<768px）不走这条路，改成下面那个纯 flex 纵向堆叠——原因见
          useIsNarrow 上面的注释（实测 RGL 在 375px 下把 7 个模块叠在了同一个
          位置，而且画布没有缩放、内容被裁掉三分之二）。 */}
      <div className={isEditMode ? 'w-full overflow-x-auto' : 'w-full'}>
        <div
          ref={boardRef}
          className="mx-auto w-full"
          style={{ maxWidth: GRID_MAX_WIDTH, minWidth: isEditMode ? EDIT_MIN_BOARD_WIDTH : undefined }}
          onDragOver={isEditMode ? (event) => event.preventDefault() : undefined}
          onDrop={handleBoardDrop}
          onMouseDown={handleBoardMouseDown}
        >
        {isNarrow && !isEditMode ? (
          <div className="flex w-full flex-col gap-3">
            {stackedModules.map((mod) => {
              const seed = resolveSeed(mod, profileData, contentData)
              return (
                <GridCanvasModule
                  key={mod.moduleId}
                  moduleId={mod.moduleId}
                  contentKind={mod.contentKind}
                  seed={seed}
                  label={labelFor(mod, seed)}
                  detail={detailFor(mod, profileData)}
                  templateId={mod.templateId}
                  surfaceMode={mod.surfaceMode}
                  surfaceOpacity={mod.surfaceOpacity}
                  surfaceBlur={mod.surfaceBlur}
                  surfaceTint={mod.surfaceTint}
                  onWidgetChipsChange={(chips) => handleWidgetChipsChange(mod, chips)}
                  onSave={(elements) => handleModuleSave(mod, elements)}
                  isEditMode={isEditMode}
                  isActiveEditor={activeModuleId === mod.moduleId}
                  onActivate={(anchor) => handleActivateModule(mod.moduleId, anchor)}
                  // 没有外部给定高度，模块按内容自然撑开
                  fillHeight={false}
                />
              )
            })}
          </div>
        ) : (
        <ResponsiveGridLayout
          // RGL 会在断点首次进入时从上一档派生缺失子项；区块标题在 lg/md/sm
          // 不渲染，若不重挂，浏览器缩放后再回到 xl 就可能继承到左下角的
          // 兜底坐标。按当前断点重建可确保始终采用 sectionHeaders 的真值坐标。
          key={`${isEditMode ? 'edit' : `view-${activeBreakpoint}`}-grid`}
          className={isEditMode ? 'border border-dashed border-line' : ''}
          layouts={isEditMode ? {
            // 编辑页永远只有这一套固定坐标，窗口缩放不触发重排。
            xl: withSectionHeaders(toBoardLayout(layoutModules, boardWidth), sectionHeaders),
          } : {
            xl: withSectionHeaders(toBoardLayout(layoutModules, boardWidth), sectionHeaders),
            // 普通桌面两个一排、平板和手机一个一排纵向堆叠，都是从宽屏
            // 洞洞板派生的，见
            // buildStackedLayout 的注释
            lg: buildStackedLayout(layoutModules, GRID_COLS.lg, 2, boardWidth),
            md: buildStackedLayout(layoutModules, GRID_COLS.md, 1, boardWidth),
            sm: buildStackedLayout(layoutModules, GRID_COLS.sm, 1, boardWidth),
          }}
          onLayoutChange={handleLayoutChange}
          // 区块标题条（"教育经历"/project/"工作经历"）只在 xl 断点的坐标里
          // 存在（见 withSectionHeaders），lg/md/sm 的布局数组里没有它们——
          // RGL 要求当前生效断点的布局数组必须覆盖到每一个渲染出来的子节点，
          // 所以下面渲染标题条的 <div> 时必须用 activeBreakpoint === 'xl'
          // 兜住，不能让访客在较窄的桌面宽度下命中 lg 断点时还渲染出这几个
          // 没有对应坐标的子节点。编辑模式固定只有 xl 一档，天然满足。
          onBreakpointChange={(breakpoint) => setActiveBreakpoint(breakpoint as 'xl' | 'lg' | 'md' | 'sm')}
          breakpoints={isEditMode ? { xl: 0 } : GRID_BREAKPOINTS}
          cols={isEditMode ? { xl: 24 } : GRID_COLS}
          rowHeight={ROW_HEIGHT}
          draggableHandle=".grid-drag-handle"
          compactType={null}
          preventCollision
          // 访客浏览模式下网格本身也锁定——不能拖动/缩放任何模块，只能看；
          // 即使是站主编辑模式，平板/手机断点下的布局是算出来的堆叠结果，
          // 不允许拖拽调整（调整了也不会被保存，容易让人误以为改动生效了）
          // 玻璃目标点选是一个短暂的专用模式；此时锁住网格拖拽/缩放，避免
          // 用户点到顶部手柄或右下控制点时把“选择模块”误变成移动模块。
          isDraggable={isEditMode && !isGlassSelectionMode}
          isResizable={isEditMode && !isGlassSelectionMode}
          resizeHandles={['se']}
          onResizeStart={() => {
            marqueeStartRef.current = null
            marqueeMovedRef.current = false
            marqueeRectRef.current = null
            setMarqueeRect(null)
          }}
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
                  detail={detailFor(mod, profileData)}
                  templateId={mod.templateId}
                  surfaceMode={mod.surfaceMode}
                  surfaceOpacity={mod.surfaceOpacity}
                  surfaceBlur={mod.surfaceBlur}
                  surfaceTint={mod.surfaceTint}
                  onWidgetChipsChange={(chips) => handleWidgetChipsChange(mod, chips)}
                  onSave={(elements) => handleModuleSave(mod, elements)}
                  isEditMode={isEditMode}
                  isActiveEditor={activeModuleId === mod.moduleId}
                  isMultiSelected={selectedModuleIds.has(mod.moduleId)}
                  isAppearanceSelectionMode={isGlassSelectionMode}
                  isAppearanceSelected={glassTargetIds.has(mod.moduleId)}
                  onAppearanceTargetToggle={() => toggleGlassTarget(mod.moduleId)}
                  onActivate={(anchor) => handleActivateModule(mod.moduleId, anchor)}
                />
              </div>
            )
          })}
          {(isEditMode || activeBreakpoint === 'xl') &&
            sectionHeaders.map((header) => {
              const section = SECTION_HEADERS.find((item) => item.id === header.id)
              if (!section) return null
              return (
              <div key={header.id}>
                <SectionHeader
                  label={header.label}
                  isEditMode={isEditMode}
                  onLabelChange={(label) => setSectionHeaders((previous) => previous.map((item) => item.id === header.id ? { ...item, label } : item))}
                  onAdd={() => handleAddModule(section.kind, section.templateId, undefined, section.kind)}
                  onEdit={
                    layoutModules.some((mod) => mod.contentKind === section.kind)
                      ? () => activateModuleByKind(section.kind)
                      : undefined
                  }
                  surfaceMode={header.surfaceMode}
                  surfaceOpacity={header.surfaceOpacity}
                  surfaceBlur={header.surfaceBlur}
                  surfaceTint={header.surfaceTint}
                  textColor={header.textColor}
                  onTextColorChange={(textColor) => setSectionHeaders((previous) => previous.map((item) => item.id === header.id ? { ...item, textColor } : item))}
                  isAppearanceSelectionMode={isGlassSelectionMode}
                  isAppearanceSelected={glassTargetIds.has(header.id)}
                  onAppearanceTargetToggle={() => toggleGlassTarget(header.id)}
                />
              </div>
              )
            })}
        </ResponsiveGridLayout>
        )}
        </div>
      </div>
      {/* 页脚备案号：编辑模式和访客模式都显示（监管要求跟"谁在看"无关，
          同 UnsplashAttribution）。两个备案号都为空时组件自己返回 null，
          这里不需要再判一次 */}
      <BeianFooter
        icpLicense={profileData.icpLicense}
        policeLicense={profileData.policeLicense}
        onCustomBackground={profileData.background.type !== 'theme'}
      />
    </div>
  )
}

export default App
