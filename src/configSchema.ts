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
  ModuleAppearance,
  ProfileBackground,
  ProfileSeed,
} from './types'

/** 当前配置结构版本。改动 layout.json 的结构时 +1，并在 migrateLayout 里补迁移逻辑 */
export const CONFIG_VERSION = 1

export interface LayoutModuleConfig {
  moduleId: string
  contentKind: ContentKind
  refId: string | null
  x: number
  y: number
  w: number
  h: number
}

export interface LayoutConfig {
  version: number
  modules: LayoutModuleConfig[]
}

export interface ContentData {
  projects: ContentItemSeed[]
  education: ContentItemSeed[]
  experience: ContentItemSeed[]
}

const VALID_KINDS: ContentKind[] = ['profile', 'project', 'education', 'experience']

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
const EMPTY_LAYOUT: LayoutConfig = { version: CONFIG_VERSION, modules: [] }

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

  const modules: LayoutModuleConfig[] = []
  rawModules.forEach((item, index) => {
    if (!isObject(item)) {
      warn(`layout.json modules[${index}] 不是对象，已跳过`)
      return
    }
    const moduleId = str(item.moduleId)
    const contentKind = item.contentKind
    if (!moduleId) {
      warn(`layout.json modules[${index}] 缺少 moduleId，已跳过`)
      return
    }
    if (typeof contentKind !== 'string' || !VALID_KINDS.includes(contentKind as ContentKind)) {
      warn(`layout.json modules[${index}] 的 contentKind="${String(contentKind)}" 无效，已跳过`)
      return
    }
    modules.push({
      moduleId,
      contentKind: contentKind as ContentKind,
      refId: typeof item.refId === 'string' ? item.refId : null,
      x: num(item.x, 0),
      y: num(item.y, 0),
      // 宽高给一个能看的默认值，不给 0——0 宽的模块等于不可见，
      // 用户会以为模块丢了
      w: num(item.w, 6),
      h: num(item.h, 9),
    })
  })

  if (modules.length === 0) {
    warn('layout.json 里没有任何有效模块，回退到空布局')
    return EMPTY_LAYOUT
  }

  return migrateLayout({ version: num(raw.version, 0), modules })
}

/**
 * 版本迁移。没有 `version` 字段的老文件会被上面当成 version 0。
 *
 * 目前 0 -> 1 只是补上版本号本身（结构没有变化），所以这个函数看起来像是
 * 白写的——它的价值在于**下一次**改结构时有地方可写，而不是等到那时候
 * 再来面对一堆没有版本标记的存量文件。
 */
export function migrateLayout(config: LayoutConfig): LayoutConfig {
  let { version } = config
  const modules = config.modules

  if (version < 1) {
    // 0 -> 1：`version` 字段本身是这一版引入的，结构没有其它变化
    version = 1
  }

  if (version > CONFIG_VERSION) {
    warn(
      `layout.json 的 version=${version} 比当前代码支持的 ${CONFIG_VERSION} 还新，` +
        '将按当前版本尽力解析——如果显示不正常，请更新代码。',
    )
  }

  return { version: CONFIG_VERSION, modules }
}

/* ===================== profile.json ===================== */

const DEFAULT_BACKGROUND: ProfileBackground = { type: 'theme', value: '' }

const FALLBACK_PROFILE: ProfileSeed = {
  name: '我',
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

export function normalizeProfile(raw: unknown): ProfileSeed {
  if (!isObject(raw)) {
    warn('profile.json 不是一个对象，回退到内置默认值')
    return FALLBACK_PROFILE
  }
  const contact = isObject(raw.contact) ? raw.contact : {}
  return {
    name: str(raw.name, FALLBACK_PROFILE.name),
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
    // 收藏跟着配置导入；逐项校验在 unsplashFavorites.ts 里做（跳过坏的那条，
    // 不让整份收藏作废），这里只负责把字段透过来
    unsplashFavorites: Array.isArray(raw.unsplashFavorites) ? (raw.unsplashFavorites as ProfileSeed['unsplashFavorites']) : undefined,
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
    return { projects: [], education: [], experience: [] }
  }
  return {
    projects: normalizeList(raw.projects, 'projects'),
    education: normalizeList(raw.education, 'education'),
    experience: normalizeList(raw.experience, 'experience'),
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
  if (Array.isArray(raw.projects) || Array.isArray(raw.education) || Array.isArray(raw.experience)) {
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
