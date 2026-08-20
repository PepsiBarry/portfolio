/**
 * 配置文件的校验、补全与版本迁移（第八轮）。
 *
 * 为什么需要这一层：`config/` 下的三个 JSON 是整站唯一的数据源，而它们是
 * **人工替换**进来的（编辑 -> 导出 -> 手动覆盖文件 -> git commit）。这条
 * 链路里出错的方式很多：只替换了三个文件里的两个、手改 JSON 时漏了个逗号、
 * 从别人的 fork 拿来一份旧结构的文件……原来的代码直接 `layoutJson.modules`
 * 一把梭，任何一处对不上都是整页白屏。
 *
 * **给 HR 看的作品集，白屏是最糟糕的结果**——比少显示一个模块糟糕得多。
 * 所以这里的原则是：能补的补，补不了的跳过，全都不行就回退到内置默认值，
 * 并在控制台留下明确的 warn 说清楚是哪里出了问题，但**永远不抛异常**。
 *
 * 版本号（8-3）：`layout.json` 新增 `version` 字段。没有这个字段的老文件
 * 一律当作 version 0 处理，`migrateLayout()` 负责把它升到当前版本。以后
 * 再改数据结构时，在 `migrateLayout` 里加一段就行，不用担心老配置打不开。
 */

import { DEFAULT_MODULE_APPEARANCE, MIN_MODULE_OPACITY } from './types'
import type {
  CanvasElement,
  ContentItemSeed,
  ContentKind,
  DegreeCourseResult,
  DegreeInfo,
  DegreeScorePoint,
  DegreeYearResult,
  ModuleAppearance,
  ProfileBackground,
  ProfileSeed,
  TitleFontFamily,
  TitleStyle,
} from './types'
import { isStylePreset } from './stylePreset'

/** 当前配置结构版本。改动 layout.json 的结构时 +1，并在 migrateLayout 里补迁移逻辑 */
export const CONFIG_VERSION = 5

/**
 * 非项目模块的独立背景模式。`transparent` 是内容直接叠在页面背景上的
 * 无外壳展示；`glass` 只提供半透明毛玻璃底衬，不恢复项目卡片那种实体边框。
 * 放在 layout.json 的模块实例上，而不是 content.json 的内容种子里：同一份
 * 内容被放成两个模块实例时，各自可以有不同的展示背景。
 */
export type ModuleSurfaceMode = 'transparent' | 'glass'

export interface LayoutModuleConfig {
  moduleId: string
  contentKind: ContentKind
  refId: string | null
  x: number
  y: number
  w: number
  h: number
  /** 新建模块时选用的视觉模板 id；老配置缺失时走内容类型的默认模板 */
  templateId?: string
  /** 非项目模块的独立背景模式；缺失时按 transparent 处理，兼容存量布局。 */
  surfaceMode?: ModuleSurfaceMode
  /** 当前模块自己的玻璃底色不透明度；缺失时继承全局默认值。 */
  surfaceOpacity?: number
  /** 当前模块自己的玻璃模糊半径（px）；缺失时继承全局默认值。 */
  surfaceBlur?: number
  /** 玻璃底色的色相（第二十九轮）；只在 surfaceMode === 'glass' 时有意义。
   *  缺失时玻璃底色是中性灰（--bg-surface），设置后 color-mix 的第一个
   *  参数换成这个颜色，做出"有色玻璃"效果。 */
  surfaceTint?: string
}

/** 可移动的首页分区标题。它是布局资料，而不是 content.json 的个人内容。 */
export interface SectionHeaderLayout {
  id: string
  label: string
  x: number
  y: number
  w: number
  h: number
  /** 标题栏自己的背景模式；跟模块共用同一套"选择模块应用毛玻璃"流程和
   *  同一组 CSS class（第二十八轮）。缺失时按 transparent 处理。 */
  surfaceMode?: ModuleSurfaceMode
  surfaceOpacity?: number
  surfaceBlur?: number
  /** 玻璃底色的色相，语义同 LayoutModuleConfig.surfaceTint。 */
  surfaceTint?: string
  /** 标题文字的固定颜色；不存在就跟随主题（同 CanvasElement.color 的
   *  "存在与否即用户是否显式指定过"这套约定）。 */
  textColor?: string
}

export interface LayoutConfig {
  version: number
  modules: LayoutModuleConfig[]
  /** 首页移除但尚未彻底删除的模块。内容数据仍保留，可随时恢复。 */
  trash: LayoutModuleConfig[]
  /** “教育经历 / project / 工作经历”等可移动浮动标题。 */
  sectionHeaders: SectionHeaderLayout[]
}

export interface ContentData {
  projects: ContentItemSeed[]
  education: ContentItemSeed[]
  experience: ContentItemSeed[]
  widgets: ContentItemSeed[]
}

const VALID_KINDS: ContentKind[] = ['profile', 'project', 'education', 'experience', 'widget']

function warn(message: string, detail?: unknown): void {
  if (detail === undefined) console.warn(`[config] ${message}`)
  else console.warn(`[config] ${message}`, detail)
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 取一个数字字段，不是有限数字就用默认值（NaN / null / "3" 都会被挡下） */
function num(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

/* ===================== layout.json ===================== */

/** 三个配置全挂了时用的兜底布局：一个空的模块列表。页面会是"没有模块"的
 *  状态而不是白屏，顶部工具栏和主题切换仍然可用 */
const EMPTY_LAYOUT: LayoutConfig = { version: CONFIG_VERSION, modules: [], trash: [], sectionHeaders: [] }

/**
 * 把任意输入规整成一份可用的 LayoutConfig。
 *
 * 逐个模块校验：`moduleId` 和 `contentKind` 是硬性要求（没有它们这个模块
 * 根本无法渲染），缺了就**跳过这一条**而不是让整份配置作废——七个模块里
 * 坏了一个，剩下六个照常显示，比整页白屏好得多。位置尺寸缺了补默认值。
 */
export function normalizeLayout(raw: unknown): LayoutConfig {
  if (!isObject(raw)) {
    warn('layout.json 不是一个对象，回退到空布局')
    return EMPTY_LAYOUT
  }
  const rawModules = raw.modules
  if (!Array.isArray(rawModules)) {
    warn('layout.json 缺少 modules 数组，回退到空布局')
    return EMPTY_LAYOUT
  }

  const normalizeModule = (item: unknown, index: number, source: string): LayoutModuleConfig | null => {
    if (!isObject(item)) {
      warn(`layout.json ${source}[${index}] 不是对象，已跳过`)
      return null
    }
    const moduleId = str(item.moduleId)
    const contentKind = item.contentKind
    if (!moduleId) {
      warn(`layout.json ${source}[${index}] 缺少 moduleId，已跳过`)
      return null
    }
    if (typeof contentKind !== 'string' || !VALID_KINDS.includes(contentKind as ContentKind)) {
      warn(`layout.json ${source}[${index}] 的 contentKind="${String(contentKind)}" 无效，已跳过`)
      return null
    }
    return {
      moduleId,
      contentKind: contentKind as ContentKind,
      refId: typeof item.refId === 'string' ? item.refId : null,
      x: num(item.x, 0),
      y: num(item.y, 0),
      // 宽高给一个能看的默认值，不给 0——0 宽的模块等于不可见，
      // 用户会以为模块丢了
      w: num(item.w, 6),
      h: num(item.h, 9),
      templateId: typeof item.templateId === 'string' ? item.templateId : undefined,
      surfaceMode: item.surfaceMode === 'glass' || item.surfaceMode === 'transparent'
        ? item.surfaceMode
        : undefined,
      surfaceOpacity: typeof item.surfaceOpacity === 'number' && Number.isFinite(item.surfaceOpacity)
        ? Math.min(1, Math.max(MIN_MODULE_OPACITY, item.surfaceOpacity))
        : undefined,
      surfaceBlur: typeof item.surfaceBlur === 'number' && Number.isFinite(item.surfaceBlur)
        ? Math.min(20, Math.max(0, item.surfaceBlur))
        : undefined,
      surfaceTint: typeof item.surfaceTint === 'string' && item.surfaceTint ? item.surfaceTint : undefined,
    }
  }

  const modules = rawModules
    .map((item, index) => normalizeModule(item, index, 'modules'))
    .filter((item): item is LayoutModuleConfig => item !== null)
  const rawTrash = Array.isArray(raw.trash) ? raw.trash : []
  const trash = rawTrash
    .map((item, index) => normalizeModule(item, index, 'trash'))
    .filter((item): item is LayoutModuleConfig => item !== null)
  const rawHeaders = Array.isArray(raw.sectionHeaders) ? raw.sectionHeaders : []
  const sectionHeaders = rawHeaders
    .filter(isObject)
    .map((item): SectionHeaderLayout | null => {
      const id = str(item.id)
      const label = str(item.label)
      if (!id || !label) return null
      return {
        id,
        label,
        x: num(item.x, 0),
        y: num(item.y, 0),
        w: Math.max(2, num(item.w, 6)),
        h: Math.max(1, num(item.h, 1)),
        surfaceMode: item.surfaceMode === 'glass' || item.surfaceMode === 'transparent' ? item.surfaceMode : undefined,
        surfaceOpacity: typeof item.surfaceOpacity === 'number' && Number.isFinite(item.surfaceOpacity)
          ? Math.min(1, Math.max(MIN_MODULE_OPACITY, item.surfaceOpacity))
          : undefined,
        surfaceBlur: typeof item.surfaceBlur === 'number' && Number.isFinite(item.surfaceBlur)
          ? Math.min(20, Math.max(0, item.surfaceBlur))
          : undefined,
        surfaceTint: typeof item.surfaceTint === 'string' && item.surfaceTint ? item.surfaceTint : undefined,
        textColor: typeof item.textColor === 'string' && item.textColor ? item.textColor : undefined,
      }
    })
    .filter((item): item is SectionHeaderLayout => item !== null)

  if (modules.length === 0) {
    warn('layout.json 里没有任何有效模块，回退到空布局')
    return EMPTY_LAYOUT
  }

  return migrateLayout({ version: num(raw.version, 0), modules, trash, sectionHeaders })
}

/**
 * 版本迁移。没有 `version` 字段的老文件会被上面当成 version 0。
 *
 * 1 -> 2 把旧的 12 列双栏首页按原有阅读顺序铺到宽屏 24 列洞洞板：每张
 * 标准卡维持 6 列设计宽，不把画布文字压缩；1920px 左右的屏幕因此能自然
 * 放下四张卡。这个迁移只执行一次，之后用户拖拽出来的坐标就是新的真值。
 */
export function migrateLayout(config: LayoutConfig): LayoutConfig {
  let { version } = config
  const modules = config.modules
  const trash = config.trash
  const sectionHeaders = config.sectionHeaders

  if (version < 1) {
    // 0 -> 1：`version` 字段本身是这一版引入的，结构没有其它变化
    version = 1
  }

  if (version < 2) {
    const ordered = [...modules].sort((a, b) => a.y - b.y || a.x - b.x)
    const rowBottoms = [0, 0, 0, 0]
    const boardModules = ordered.map((module, index) => {
      const column = index % 4
      const y = rowBottoms[column]
      rowBottoms[column] += module.h
      return { ...module, x: column * 6, y }
    })
    modules.splice(0, modules.length, ...boardModules)
    version = 2
  }

  // 2 -> 3：模块实例新增 surfaceMode。它是可选字段；缺失时渲染侧按
  // transparent 处理，因此无需给存量布局批量写入同义的默认值。
  if (version < 3) version = 3

  // 3 -> 4：移除第十七轮默认高度留下的无效底部空白。仅收紧旧的精确
  // 默认值，用户已经手动放大的模块不动；标题为空时由 App 的默认标题补齐。
  if (version < 4) {
    modules.forEach((module) => {
      if (module.contentKind === 'profile' && module.templateId === 'compact' && module.h === 9) module.h = 7
      else if (module.contentKind === 'widget' && module.h === 5) module.h = 4
      else if ((module.contentKind === 'project' || module.contentKind === 'education' || module.contentKind === 'experience') && module.h === 9) module.h = 6
    })
    version = 4
  }

  // 4 -> 5：逐模块的 surfaceOpacity / surfaceBlur 都是可选覆盖值。存量模块
  // 缺失时继续继承全局玻璃默认值，不写入冗余字段。
  if (version < 5) version = 5

  if (version > CONFIG_VERSION) {
    warn(
      `layout.json 的 version=${version} 比当前代码支持的 ${CONFIG_VERSION} 还新，` +
        '将按当前版本尽力解析——如果显示不正常，请更新代码。',
    )
  }

  return { version: CONFIG_VERSION, modules, trash, sectionHeaders }
}

/* ===================== profile.json ===================== */

const DEFAULT_BACKGROUND: ProfileBackground = { type: 'theme', value: '' }

const FALLBACK_PROFILE: ProfileSeed = {
  name: '我',
  siteTitle: '我 的作品集',
  englishName: '',
  positioning: '',
  avatar: '',
  location: '',
  contact: { email: '', github: '', linkedin: '' },
  background: DEFAULT_BACKGROUND,
  canvasElements: null,
}

/** 背景字段容错：类型不认识、或者该有 value 却没有，都回退到"跟随主题" */
function normalizeBackground(raw: unknown): ProfileBackground {
  if (!isObject(raw)) return DEFAULT_BACKGROUND
  const type = raw.type
  const value = str(raw.value)
  if (type === 'theme') return { type: 'theme', value: '' }
  if (type === 'color' || type === 'image' || type === 'animated' || type === 'video') {
    if (!value) {
      warn(`profile.json 的 background.type="${type}" 但 value 是空的，回退到跟随主题`)
      return DEFAULT_BACKGROUND
    }
    return { type, value }
  }
  if (type === 'unsplash') {
    const meta = raw.unsplash
    if (!value || !isObject(meta)) {
      warn('profile.json 的 unsplash 背景缺少图片地址或署名信息，回退到跟随主题')
      return DEFAULT_BACKGROUND
    }
    return {
      type: 'unsplash',
      value,
      unsplash: {
        id: str(meta.id),
        // 老配置（第三轮存的）没有 rawUrl，读进来是 undefined，渲染时会
        // 自动退回用 value 里的 regular 地址——不需要迁移代码
        rawUrl: typeof meta.rawUrl === 'string' && meta.rawUrl ? meta.rawUrl : undefined,
        thumbUrl: str(meta.thumbUrl),
        // 署名信息缺失时给一个占位而不是丢弃整个背景——但要留下警告，
        // 因为没有摄影师署名是违反 Unsplash 使用条款的
        photographerName: str(meta.photographerName, 'Unsplash contributor'),
        photographerUrl: str(meta.photographerUrl, 'https://unsplash.com'),
        alt: typeof meta.alt === 'string' ? meta.alt : undefined,
        dim: typeof meta.dim === 'number' && Number.isFinite(meta.dim) ? meta.dim : undefined,
      },
    }
  }
  if (type !== undefined) warn(`profile.json 的 background.type="${String(type)}" 不认识，回退到跟随主题`)
  return DEFAULT_BACKGROUND
}

/** 画布元素数组容错：整体不是数组就当作"没保存过"（走模板）；
 *  单个元素缺关键字段就跳过它，不影响同一模块里其它元素 */
export function normalizeCanvasElements(raw: unknown, where: string): CanvasElement[] | null {
  if (raw === null || raw === undefined) return null
  if (!Array.isArray(raw)) {
    warn(`${where} 的 canvasElements 不是数组，按"未保存过"处理（会套用官方模板）`)
    return null
  }
  const result: CanvasElement[] = []
  raw.forEach((item, index) => {
    if (!isObject(item) || typeof item.id !== 'string' || (item.type !== 'text' && item.type !== 'image')) {
      warn(`${where} 的 canvasElements[${index}] 结构不对，已跳过`)
      return
    }
    result.push({
      id: item.id,
      type: item.type,
      x: num(item.x, 0),
      y: num(item.y, 0),
      width: num(item.width, 100),
      height: num(item.height, 40),
      rotation: num(item.rotation, 0),
      content: str(item.content),
      zIndex: num(item.zIndex, index),
      fontSize: typeof item.fontSize === 'number' ? item.fontSize : undefined,
      backgroundColor: typeof item.backgroundColor === 'string' ? item.backgroundColor : undefined,
      linkHref: typeof item.linkHref === 'string' ? item.linkHref : undefined,
      lockAspectRatio: typeof item.lockAspectRatio === 'boolean' ? item.lockAspectRatio : undefined,
      alt: typeof item.alt === 'string' ? item.alt : undefined,
      // color 是可选的"用户显式指定过颜色"标记，不存在就保持不存在
      // （见 src/canvasTheme.ts 的 resolveTextFill）
      color: typeof item.color === 'string' ? item.color : undefined,
    } as CanvasElement)
  })
  return result
}

/**
 * 模块透明度/毛玻璃设置。缺失（老配置）时返回 undefined，渲染侧用
 * `DEFAULT_MODULE_APPEARANCE` 兜底——不在这里硬塞默认值，是为了让导出的
 * profile.json 在用户从没调过这个设置时保持干净、不多出一个字段。
 *
 * 透明度**在这里就夹到合法区间**：配置文件是人工替换进来的，手改成 0
 * 或者 5 都有可能，夹一道保证界面永远不会变成"卡片完全看不见"。
 */
function normalizeAppearance(raw: unknown): ModuleAppearance | undefined {
  if (!isObject(raw)) return undefined
  const opacity = Math.min(1, Math.max(MIN_MODULE_OPACITY, num(raw.opacity, DEFAULT_MODULE_APPEARANCE.opacity)))
  const blur = Math.min(40, Math.max(0, num(raw.blur, DEFAULT_MODULE_APPEARANCE.blur)))
  return { opacity, blur }
}

const VALID_TITLE_FONTS: TitleFontFamily[] = ['system', 'noto-serif-sc', 'ma-shan-zheng']

/** 主标题艺术字样式（第二十九轮）。整个对象可选，字段各自独立可有可无——
 *  用户可能只想换字体不改颜色，或者只设渐变不管字号。 */
function normalizeTitleStyle(raw: unknown): TitleStyle | undefined {
  if (!isObject(raw)) return undefined
  const fontFamily = typeof raw.fontFamily === 'string' && VALID_TITLE_FONTS.includes(raw.fontFamily as TitleFontFamily)
    ? (raw.fontFamily as TitleFontFamily)
    : undefined
  const fontSize = typeof raw.fontSize === 'number' && Number.isFinite(raw.fontSize)
    ? Math.min(4, Math.max(1, raw.fontSize))
    : undefined
  const color = typeof raw.color === 'string' && raw.color ? raw.color : undefined
  const gradientFrom = typeof raw.gradientFrom === 'string' && raw.gradientFrom ? raw.gradientFrom : undefined
  const gradientTo = typeof raw.gradientTo === 'string' && raw.gradientTo ? raw.gradientTo : undefined
  const style = { fontFamily, fontSize, color, gradientFrom, gradientTo }
  // 全部字段都没意义（老配置压根没这个字段，或者手改成了空对象）就返回
  // undefined，不在导出的 profile.json 里留一个空壳字段
  const hasAnyValue = Object.values(style).some((value) => value !== undefined)
  return hasAnyValue ? style : undefined
}

/** 一个成绩数据点：year 缺失/百分比不是有限数字就跳过这一条，不让整份
 *  degree 数据因为一个坏点作废 */
function normalizeScoreHistory(raw: unknown): DegreeScorePoint[] {
  if (!Array.isArray(raw)) return []
  const result: DegreeScorePoint[] = []
  raw.forEach((item, index) => {
    if (!isObject(item)) return
    const year = str(item.year)
    if (!year) {
      warn(`profile.json 的 degree.scoreHistory[${index}] 缺少 year，已跳过`)
      return
    }
    if (typeof item.percentage !== 'number' || !Number.isFinite(item.percentage)) {
      warn(`profile.json 的 degree.scoreHistory[${index}] 的 percentage 不是有效数字，已跳过`)
      return
    }
    result.push({ year, percentage: item.percentage })
  })
  return result
}

/**
 * 三年完整成绩单（第三十轮，成绩详情页"三年完整成绩"模块）。按学年分组，
 * 组内单科坏了跳过那一条，整组 year 缺失就跳过整组——跟 normalizeScoreHistory
 * 同一个"能补的补、坏点不作废整体"的原则。
 */
function normalizeCourseResults(raw: unknown): DegreeYearResult[] {
  if (!Array.isArray(raw)) return []
  const result: DegreeYearResult[] = []
  raw.forEach((item, index) => {
    if (!isObject(item)) return
    const year = str(item.year)
    if (!year) {
      warn(`profile.json 的 degree.courseResults[${index}] 缺少 year，已跳过`)
      return
    }
    const courses: DegreeCourseResult[] = []
    if (Array.isArray(item.courses)) {
      item.courses.forEach((course, courseIndex) => {
        if (!isObject(course)) return
        const nameZh = str(course.nameZh)
        const nameEn = str(course.nameEn)
        if (!nameZh || !nameEn) {
          warn(`profile.json 的 degree.courseResults[${index}].courses[${courseIndex}] 缺少 nameZh 或 nameEn，已跳过`)
          return
        }
        if (typeof course.score !== 'number' || !Number.isFinite(course.score)) {
          warn(`profile.json 的 degree.courseResults[${index}].courses[${courseIndex}] 的 score 不是有效数字，已跳过`)
          return
        }
        courses.push({ nameZh, nameEn, score: course.score })
      })
    }
    result.push({ year, courses })
  })
  return result
}

/**
 * 学位信息展示（第十五轮）。缺失/不是对象时返回 undefined——这是可选功能，
 * 没配置就完全不渲染，不是回退到一份占位数据。
 *
 * `scoreHistory` 至少要有一个有效数据点才算这份 degree 数据可用，否则图表
 * 没有东西可画，整个学位区块跟没配置一样直接跳过（但仍然警告，方便排查
 * 是不是数据写错了，而不是故意不展示）。
 */
function normalizeDegree(raw: unknown): DegreeInfo | undefined {
  if (!isObject(raw)) return undefined
  const scoreHistory = normalizeScoreHistory(raw.scoreHistory)
  if (scoreHistory.length === 0) {
    warn('profile.json 的 degree.scoreHistory 没有任何有效数据点，已忽略整个 degree 字段')
    return undefined
  }
  return {
    levelLabel: str(raw.levelLabel),
    overallLabel: str(raw.overallLabel),
    tooltip: str(raw.tooltip),
    scoreHistory,
    honoursThreshold: num(raw.honoursThreshold, 70),
    thresholdLabel: str(raw.thresholdLabel),
    summary: str(raw.summary),
    scholarshipAmount: str(raw.scholarshipAmount),
    courseResults: normalizeCourseResults(raw.courseResults),
  }
}

export function normalizeProfile(raw: unknown): ProfileSeed {
  if (!isObject(raw)) {
    warn('profile.json 不是一个对象，回退到内置默认值')
    return FALLBACK_PROFILE
  }
  const contact = isObject(raw.contact) ? raw.contact : {}
  const name = str(raw.name, FALLBACK_PROFILE.name)
  return {
    name,
    // 老配置没有这个字段（第三十三轮新增）：兜底成改动前实际显示的
    // `${name} 的作品集`，效果跟改动前完全一样，不需要迁移
    siteTitle: str(raw.siteTitle, `${name} 的作品集`),
    englishName: str(raw.englishName),
    positioning: str(raw.positioning),
    avatar: str(raw.avatar),
    location: str(raw.location),
    contact: {
      email: str(contact.email),
      github: str(contact.github),
      linkedin: str(contact.linkedin),
    },
    background: normalizeBackground(raw.background),
    // 备案号：`str()` 缺失时返回空字符串，页脚按"空 = 不显示"处理，所以
    // 老配置文件不带这两个字段也不需要迁移，渲染出来就是没有页脚备案信息
    icpLicense: str(raw.icpLicense),
    policeLicense: str(raw.policeLicense),
    moduleAppearance: normalizeAppearance(raw.moduleAppearance),
    stylePreset: isStylePreset(raw.stylePreset) ? raw.stylePreset : undefined,
    ctaColor: typeof raw.ctaColor === 'string' && raw.ctaColor ? raw.ctaColor : undefined,
    titleStyle: normalizeTitleStyle(raw.titleStyle),
    // 收藏跟着配置导入；逐项校验在 unsplashFavorites.ts 里做（跳过坏的那条，
    // 不让整份收藏作废），这里只负责把字段透过来
    unsplashFavorites: Array.isArray(raw.unsplashFavorites) ? (raw.unsplashFavorites as ProfileSeed['unsplashFavorites']) : undefined,
    degree: normalizeDegree(raw.degree),
    canvasElements: normalizeCanvasElements(raw.canvasElements, 'profile.json'),
  }
}

/* ===================== content.json ===================== */

function normalizeItem(raw: unknown, where: string): ContentItemSeed | null {
  if (!isObject(raw) || typeof raw.id !== 'string' || !raw.id) {
    warn(`${where} 缺少 id，已跳过`)
    return null
  }
  return {
    id: raw.id,
    title: str(raw.title, raw.id),
    oneLiner: str(raw.oneLiner),
    role: str(raw.role),
    techStack: Array.isArray(raw.techStack) ? raw.techStack.filter((t): t is string => typeof t === 'string') : [],
    highlight: str(raw.highlight),
    period: str(raw.period),
    description: str(raw.description),
    links: isObject(raw.links)
      ? Object.fromEntries(Object.entries(raw.links).filter(([, v]) => typeof v === 'string') as [string, string][])
      : {},
    image: str(raw.image),
    routeStops: Array.isArray(raw.routeStops) ? raw.routeStops.filter((item): item is string => typeof item === 'string') : undefined,
    visitedPlaces: Array.isArray(raw.visitedPlaces) ? raw.visitedPlaces.filter((item): item is string => typeof item === 'string') : undefined,
    // 十六进制颜色值，缺失就是 undefined（跟随主题），不在这里校验格式是
    // 不是合法的 #rrggbb——写坏了浏览器会当成无效 CSS 颜色忽略，不会崩，
    // 校验的收益跟复杂度不成比例
    accentColor: typeof raw.accentColor === 'string' && raw.accentColor ? raw.accentColor : undefined,
    // chipPositions / chipOffsets 都是更早期"胶囊自由拖拽定位"架构下的
    // 存量字段（第二十八轮改成流式自动换行布局，不再需要存放任何坐标）。
    // 两个字段都只在这里保留读取——继续解析旧配置文件里可能存在的这两个
    // key，避免导入历史 content.json 时因为多出未知字段而报警；当前渲染
    // 完全不读取它们，新导出的配置也不会再写入。
    chipPositions: isObject(raw.chipPositions)
      ? Object.fromEntries(Object.entries(raw.chipPositions)
        .flatMap(([key, value]) => isObject(value)
          && typeof value.x === 'number' && Number.isFinite(value.x)
          && typeof value.y === 'number' && Number.isFinite(value.y)
          ? [[key, {
              x: Math.min(1, Math.max(0, value.x)),
              y: Math.min(1, Math.max(0, value.y)),
            }]]
          : []))
      : undefined,
    chipOffsets: isObject(raw.chipOffsets)
      ? Object.fromEntries(Object.entries(raw.chipOffsets)
        .flatMap(([key, value]) => isObject(value) && typeof value.x === 'number' && typeof value.y === 'number'
          ? [[key, { x: value.x, y: value.y }]]
          : []))
      : undefined,
    canvasElements: normalizeCanvasElements(raw.canvasElements, `${where}#${raw.id}`),
  }
}

function normalizeList(raw: unknown, where: string): ContentItemSeed[] {
  if (!Array.isArray(raw)) {
    if (raw !== undefined) warn(`content.json 的 ${where} 不是数组，按空列表处理`)
    return []
  }
  return raw
    .map((item, index) => normalizeItem(item, `content.json ${where}[${index}]`))
    .filter((item): item is ContentItemSeed => item !== null)
}

export function normalizeContent(raw: unknown): ContentData {
  if (!isObject(raw)) {
    warn('content.json 不是一个对象，回退到空内容')
    return { projects: [], education: [], experience: [], widgets: [] }
  }
  return {
    projects: normalizeList(raw.projects, 'projects'),
    education: normalizeList(raw.education, 'education'),
    experience: normalizeList(raw.experience, 'experience'),
    widgets: normalizeList(raw.widgets, 'widgets'),
  }
}

/* ===================== 外部 JSON 的整体校验（8-6）===================== */

export interface ImportCheckResult {
  ok: boolean
  /** 识别出来的文件类型；ok 为 false 时是 null */
  kind: 'profile' | 'content' | 'layout' | null
  /** ok 为 false 时给用户看的具体原因 */
  message: string
}

/**
 * 判断一份外部 JSON 是不是本项目认识的三种配置之一（8-6）。
 *
 * **目前项目里没有"导入配置"的界面**——配置是构建时 import 进来的，运行时
 * 只有导出没有导入。这个函数是为"以后真的加导入入口"准备的判定逻辑，同时
 * 也是一份可执行的"什么算合法配置"的说明。不加导入 UI 是因为那是清单之外
 * 的新功能，这一轮的职责是健壮性而不是加功能。
 */
export function checkImportedConfig(raw: unknown): ImportCheckResult {
  if (!isObject(raw)) {
    return { ok: false, kind: null, message: '这个文件的内容不是一个 JSON 对象，无法识别。' }
  }
  if (Array.isArray(raw.modules)) return { ok: true, kind: 'layout', message: '' }
  if (Array.isArray(raw.projects) || Array.isArray(raw.education) || Array.isArray(raw.experience) || Array.isArray(raw.widgets)) {
    return { ok: true, kind: 'content', message: '' }
  }
  if (typeof raw.name === 'string' && 'canvasElements' in raw) {
    return { ok: true, kind: 'profile', message: '' }
  }
  return {
    ok: false,
    kind: null,
    message:
      '这不是本项目的配置文件。应该是导出得到的 profile.json（含 name + canvasElements）、' +
      'content.json（含 projects / education / experience 数组）或 layout.json（含 modules 数组）之一。',
  }
}
