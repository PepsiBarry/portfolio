import { useEffect, useState } from 'react'
import { Responsive, WidthProvider } from 'react-grid-layout'
import type { Layout } from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'
import GridCanvasModule from './components/GridCanvasModule'
import BackgroundPicker from './components/BackgroundPicker'
import AnimatedBackground from './components/AnimatedBackground'
import VideoBackground from './components/VideoBackground'
import UnsplashBackground from './components/UnsplashBackground'
import UnsplashAttribution from './components/UnsplashAttribution'
import ThemeToggle from './components/ThemeToggle'
import ShortcutHelp from './components/ShortcutHelp'
import BeianFooter from './components/BeianFooter'
import {
  CONFIG_VERSION,
  normalizeContent,
  normalizeLayout,
  normalizeProfile,
  type ContentData,
  type LayoutModuleConfig,
} from './configSchema'
import { MODULE_REGISTRY } from './moduleRegistry'
import profileSeedJson from '../config/profile.json'
import contentJson from '../config/content.json'
import layoutJson from '../config/layout.json'
import type {
  CanvasElement,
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
 * "站主编辑模式 / 访客浏览模式"分离：访问 `?edit=1` 时是编辑模式（完整
 * 工具栏：拖拽网格模块、拖拽/添加/编辑画布元素、每个模块的"保存"、顶部
 * "导出配置"）；不带这个参数时是访客浏览模式，网格本身（isDraggable/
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

/** 站主编辑模式的判定：URL 带 ?edit=1。纯前端静态站点，没有登录态/权限
 *  校验——这只是"把编辑工具栏从访客视图里藏起来"的展示层开关，不是真正
 *  的访问控制（谁都可以自己在地址栏加上 ?edit=1），这点在 CLAUDE.md 里
 *  也如实写了。 */
function getIsEditMode(): boolean {
  return new URLSearchParams(window.location.search).get('edit') === '1'
}
const ROW_HEIGHT = 40
/** 网格的宽度上限：宽屏下不会比这个更宽；窄屏下由 WidthProvider 量出容器
 *  实际宽度（受下面包裹 div 的 maxWidth 内联样式约束）自动收缩，不再是
 *  写死的常量 */
const GRID_MAX_WIDTH = 960

/**
 * 三档断点的下边界（px）和对应列数——手机 <768、平板 768~1024、桌面 >1024，
 * 跟 CLAUDE.md 描述的三档对应。react-grid-layout 的 <Responsive> 判定断点用的
 * 是"网格容器实际测量宽度"（WidthProvider 量出来的），不是 window.innerWidth——
 * 网格容器外面还包了一层左右 padding（页面最外层容器的 sm:px-4，视口 ≥640px
 * 时左右各 16px），容器宽度天然比视口窄 32px。这里直接把两个分界线各减 32，
 * 让"容器宽度落在哪个断点"和"视口宽度落在哪个断点"基本对得上，不然纯按
 * 768/1024 配置，实际断点切换的视口宽度会比文档写的数字提前 32px，跟
 * CLAUDE.md 描述的分界产生偏差。 */
const GRID_BREAKPOINTS = { lg: 1024 - 32, md: 768 - 32, sm: 0 }
const GRID_COLS = { lg: 12, md: 6, sm: 2 }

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
function contentListKey(kind: 'project' | 'education' | 'experience'): keyof ContentData {
  return kind === 'project' ? 'projects' : kind
}

/** config/layout.json 的初始内容，只在 App 的 layoutModules state 惰性初始化时读一次 */
const initialLayoutModules = normalizeLayout(layoutJson).modules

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

/** layoutModules（App state）转成桌面断点（lg）要的 layout 数组格式，尺寸约束读注册表 */
function toLgLayout(modules: LayoutModuleConfig[]): Layout[] {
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
function buildStackedLayout(modules: LayoutModuleConfig[], cols: number, perRow: number): Layout[] {
  const sorted = [...modules].sort((a, b) => a.y - b.y || a.x - b.x)
  const result: Layout[] = []
  let y = 0
  for (let i = 0; i < sorted.length; i += perRow) {
    const row = sorted.slice(i, i + perRow)
    const itemW = Math.floor(cols / row.length)
    const rowH = Math.max(...row.map((mod) => mod.h))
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
        minW: Math.min(canvasConstraints.minW, itemW),
        maxW: cols,
        minH: canvasConstraints.minH,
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
  // URL 的 search 部分在这个页面的生命周期里不会变（没有客户端路由），
  // 用 useState 的惰性初始化算一次就够，不需要监听 popstate
  const [isEditMode] = useState(getIsEditMode)
  // 三份配置全部先过一遍 src/configSchema.ts 的校验/补全（第八轮）：字段
  // 缺失补默认值、单条数据结构不对就跳过那一条、整份无法解析才回退到内置
  // 默认值，并在控制台 warn 说清楚哪里出了问题——**任何情况下都不抛异常**。
  // background 缺失会被 normalizeProfile 兜底成"跟随主题"，不再是写死的白色
  const [profileData, setProfileData] = useState<ProfileSeed>(() => normalizeProfile(profileSeedJson))
  const [contentData, setContentData] = useState<ContentData>(() => normalizeContent(contentJson))
  const [layoutModules, setLayoutModules] = useState<LayoutModuleConfig[]>(() => initialLayoutModules)
  const [showBackgroundPicker, setShowBackgroundPicker] = useState(false)
  const [showShortcutHelp, setShowShortcutHelp] = useState(false)
  /** 模块卡片透明度/毛玻璃（全局外观设置，存进 profile.json 跟着导出） */
  const moduleAppearance = profileData.moduleAppearance ?? DEFAULT_MODULE_APPEARANCE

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
  // 当前命中的响应式断点，由 <ResponsiveGridLayout> 的 onBreakpointChange 同步。
  // 只有桌面断点（lg）允许拖拽/缩放网格模块、也只有这个断点的改动会写回
  // layoutModules（进而影响"导出配置"的结果）——原因见 buildStackedLayout
  // 上面的注释
  const [currentBreakpoint, setCurrentBreakpoint] = useState<'lg' | 'md' | 'sm'>('lg')
  // 窄屏（<768px）走纯 flex 纵向堆叠，不进 react-grid-layout（第六轮）
  const isNarrow = useIsNarrow()
  /** 窄屏纵向堆叠的顺序：按桌面布局的 y 再按 x 排，大致还原视觉阅读顺序，
   *  跟 buildStackedLayout 用的是同一个排序规则，两条路径的先后顺序一致 */
  const stackedModules = [...layoutModules].sort((a, b) => a.y - b.y || a.x - b.x)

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
   * 断点下全部模块的 {i, x, y, w, h}。只在桌面断点（lg）时才合并回
   * layoutModules——平板/手机断点的 layout 是算出来的派生数据，那两个断点
   * 下这个回调基本不会因为用户拖拽触发（isDraggable/isResizable 在非 lg
   * 断点是 false），但断点切换时库内部仍会调用一次，这里显式挡住，避免
   * 派生出来的"堆叠布局"意外反写回 layoutModules、把桌面布局污染掉。
   */
  const handleLayoutChange = (newLayout: Layout[]) => {
    if (currentBreakpoint !== 'lg') return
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
    // 收藏跟着 profile.json 一起导出，这样换电脑/重新部署之后不会丢
    downloadJsonFile('profile.json', { ...profileData, unsplashFavorites: favorites })
    downloadJsonFile('content.json', contentData)
    // 导出的 layout.json 带上当前结构版本号（第八轮 8-3），这样以后改数据
    // 结构时，导出的文件本身就带着"我是哪一版"的信息，迁移逻辑有据可依
    downloadJsonFile('layout.json', { version: CONFIG_VERSION, modules: layoutModules })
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
      {showShortcutHelp && <ShortcutHelp onClose={() => setShowShortcutHelp(false)} />}
      <div className="flex w-full max-w-[960px] flex-wrap items-center justify-between gap-3">
        {/* 标题直接压在"页面背景"上，而背景可能是星空（很暗）、波浪（很亮）、
            或者用户挑的任意一张照片——跟当前是 light 还是 dark 完全无关。
            背景不是"跟随主题"时给标题加一层半透明底衬，让它永远站在
            --bg-surface 上，对比度就永远是实测过的那个值（第五轮，
            见 index.css 的 .on-custom-background） */}
        <h1
          className={`text-xl font-bold text-ink sm:text-2xl ${
            profileData.background.type === 'theme' ? '' : 'on-custom-background'
          }`}
        >
          {profileData.name} 的作品集
        </h1>
        {/* 主题切换：编辑模式和访客模式都有（第四轮）。访客也应该能按自己的
            习惯看这个站，深浅色不是编辑功能。访客模式下这里就只有这一个按钮 */}
        <div className="flex flex-none flex-wrap items-center gap-2">
          <ThemeToggle />
          {isEditMode && (
            <>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowBackgroundPicker((prev) => !prev)}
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
                    appearance={moduleAppearance}
                    onAppearanceChange={(next) => setProfileData((prev) => ({ ...prev, moduleAppearance: next }))}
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
                    onClose={() => setShowBackgroundPicker(false)}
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
                onClick={handleExportConfig}
                className="min-h-[44px] rounded bg-success-solid px-4 py-2 text-sm font-medium text-on-solid hover:opacity-90"
                title="把当前编辑内容导出成 profile.json / content.json / layout.json，下载后手动替换 /config 目录下的同名文件并提交仓库"
              >
                ⬇ 导出配置
              </button>
            </>
          )}
        </div>
      </div>
      {/* 编辑模式在窄屏上不做完整适配（第六轮 6-5）：能打开、不崩溃，但
          拖拽网格、精细调整画布元素这些操作在手机上体验很差，明说一句比
          让用户自己试出来强 */}
      {isEditMode && isNarrow && (
        <div className="w-full max-w-[960px] rounded border border-line bg-elevated px-3 py-2 text-xs text-ink-soft">
          ⚠️ 编辑模式建议在桌面端使用：窄屏下模块改为纵向堆叠展示，不能拖拽调整网格位置。
        </div>
      )}
      {/* w-full 让这个容器跟随视口收缩；style max-width 封顶宽屏下的最大宽度。
          ResponsiveGridLayout（WidthProvider 包过的 Responsive）会量这个容器的
          真实宽度作为网格宽度，按 GRID_BREAKPOINTS 命中对应断点、切换 GRID_COLS
          列数。

          窄屏（<768px）不走这条路，改成下面那个纯 flex 纵向堆叠——原因见
          useIsNarrow 上面的注释（实测 RGL 在 375px 下把 7 个模块叠在了同一个
          位置，而且画布没有缩放、内容被裁掉三分之二）。 */}
      <div className="w-full" style={{ maxWidth: GRID_MAX_WIDTH }}>
        {isNarrow ? (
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
                  onSave={(elements) => handleModuleSave(mod, elements)}
                  isEditMode={isEditMode}
                  // 没有外部给定高度，模块按内容自然撑开
                  fillHeight={false}
                />
              )
            })}
          </div>
        ) : (
        <ResponsiveGridLayout
          className="border border-dashed border-line"
          layouts={{
            lg: toLgLayout(layoutModules),
            // 平板两个一排、手机一个一排纵向堆叠，都是从桌面布局派生的，见
            // buildStackedLayout 的注释
            md: buildStackedLayout(layoutModules, GRID_COLS.md, 2),
            sm: buildStackedLayout(layoutModules, GRID_COLS.sm, 1),
          }}
          onLayoutChange={handleLayoutChange}
          onBreakpointChange={(bp) => setCurrentBreakpoint(bp as 'lg' | 'md' | 'sm')}
          breakpoints={GRID_BREAKPOINTS}
          cols={GRID_COLS}
          rowHeight={ROW_HEIGHT}
          draggableHandle=".grid-drag-handle"
          compactType={null}
          preventCollision
          // 访客浏览模式下网格本身也锁定——不能拖动/缩放任何模块，只能看；
          // 即使是站主编辑模式，平板/手机断点下的布局是算出来的堆叠结果，
          // 不允许拖拽调整（调整了也不会被保存，容易让人误以为改动生效了）
          isDraggable={isEditMode && currentBreakpoint === 'lg'}
          isResizable={isEditMode && currentBreakpoint === 'lg'}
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
        </ResponsiveGridLayout>
        )}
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
