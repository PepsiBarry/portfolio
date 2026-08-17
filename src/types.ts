/**
 * 共享类型定义。
 *
 * 架构调整后只有一种模块类型——自由画布模块（见 CLAUDE.md）。
 * 个人信息、每个项目、教育经历、实习经历都是这一种模块的实例，
 * 区别只是内容类型（ContentKind）和对应的种子数据（ContentSeed）不同，
 * 用来在首次创建时生成不同的默认画布元素（见 src/templates.ts）。
 */

export type ElementType = 'text' | 'image'

/** 单个画布元素（文字框或图片框）。与 config/*.json 里保存的 canvasElements 结构一致。 */
export interface CanvasElement {
  id: string
  type: ElementType
  x: number
  y: number
  width: number
  height: number
  rotation: number
  /** text：文字内容；image：PLACEHOLDER_IMAGE_CONTENT 或图片 data URL */
  content: string
  /** 层级顺序，数值越大越靠上层 */
  zIndex: number
  /** 仅 text 类型使用 */
  fontSize?: number
  /**
   * 仅 text 类型使用，文字颜色（第五轮新增）。
   *
   * **可选是有意的，不是偷懒**：这个字段"存不存在"本身就是"用户有没有
   * 显式指定过颜色"的标记。
   * - 不存在（`undefined`）→ 视为未指定，画布渲染时跟随主题的
   *   `--text-primary`，深浅色切换时自动反转，永远不会出现"文字和背景
   *   同色看不见"。
   * - 有值 → 用户显式选过，原样使用，**不做任何主题处理**，这是创作意图。
   *
   * 向后兼容不需要额外的迁移代码：所有历史 layout.json / content.json 里
   * 都没有这个字段，读进来就是 undefined，自然落到"跟随主题"那条分支。
   * 判定逻辑在 src/canvasTheme.ts 的 resolveTextFill()。
   */
  color?: string
  /** 仅 image 类型使用，缩放时是否强制保持宽高比 */
  lockAspectRatio?: boolean
  /**
   * 仅 image 类型使用，图片的替代文本（第九轮 9-6）。
   *
   * Konva 把整个画布画成一张位图，读屏软件和搜索引擎看到的是一片空白——
   * 画布里的文字和图片对它们来说完全不存在。CanvasModule 会用每个元素的
   * 文字内容和这个 alt 生成一段 `.sr-only` 的文字替代挂在模块里，这个字段
   * 是图片那一半的来源。可选，没填就不会为这张图输出描述。
   */
  alt?: string
}

/** image 元素尚未被赋予真实图片时，content 字段的占位值 */
export const PLACEHOLDER_IMAGE_CONTENT = 'placeholder-image'

/** 内容类型：决定用哪份官方模板生成默认画布元素 */
export type ContentKind = 'profile' | 'project' | 'education' | 'experience'

/**
 * 网站背景：跟随主题 / 纯色 / 静态图片 / 预设动画 / 用户上传视频（或 GIF）/
 * Unsplash 在线图库六种。
 * - type "theme"：跟随深浅色主题，用 CSS 令牌 `--bg-page`（第四轮新增，
 *   也是没有配置 background 字段时的默认值）。**这是唯一会跟着 dark 模式
 *   变的背景类型**——其余几种都是用户显式指定的具体颜色/图片/视频，属于
 *   用户内容，不该被主题反转（同一个原则见第五轮画布文字颜色的处理）。
 *   value 不使用，留空字符串。
 * - type "color"：value 是十六进制颜色值（比如 "#f5f5f5"）。
 * - type "image"：value 是图片的 base64 data URL（写入前已经过
 *   src/imageProcessing.ts 的大小校验 + 等比缩放，跟画布图片元素共用
 *   同一份压缩逻辑）。
 * - type "animated"：value 是预设动画背景的 id（见
 *   src/components/AnimatedBackground.tsx 的 ANIMATED_BACKGROUND_PRESETS），
 *   纯代码生成，不存储任何媒体数据。
 * - type "video"：value 是用户上传的视频或 GIF 的 base64 data URL（写入前
 *   经过 src/backgroundMedia.ts 的大小校验，不做转码压缩——视频转码在
 *   纯前端场景下代价太高，只靠硬性大小上限控制体积，见该文件注释）。
 * - type "unsplash"：从 Unsplash 在线图库选的图（第三轮）。value 是
 *   `urls.regular` 的**远程 URL**，不是 base64——Unsplash 的使用条款要求
 *   图片必须直接 hotlink 到它们的 URL，不允许下载转存，所以这一种背景
 *   故意不走 imageProcessing.ts 那套压缩流程。署名所需的元数据放在
 *   `unsplash` 字段里，访客模式加载时靠它渲染角落的署名（见
 *   src/unsplash.ts 和 src/components/UnsplashAttribution.tsx）。
 */
export interface ProfileBackground {
  type: 'theme' | 'color' | 'image' | 'animated' | 'video' | 'unsplash'
  value: string
  /** 仅 type "unsplash" 使用：署名和还原所需的元数据。其它类型不写这个字段 */
  unsplash?: UnsplashBackgroundMeta
}

/**
 * Unsplash 背景的持久化元数据。存进 profile.json，"导出配置"时一起带出，
 * 访客模式加载时用来还原背景 + 渲染署名。
 *
 * 存的全是 URL 和文本，没有图片数据——见上面 type "unsplash" 的说明。
 */
export interface UnsplashBackgroundMeta {
  /** 图片 id */
  id: string
  /**
   * `urls.raw`——不带尺寸参数的原始地址。**存这个而不是某个具体尺寸的成品
   * URL**，是为了换设备打开时能按新设备的屏幕重新生成合适的尺寸：同一份
   * 配置在 1080p 笔记本上取 1920 档、在 4K 显示器上取 3840 档。
   *
   * 可选是为了向后兼容：第三轮存的配置里只有 `value`（regular 地址），
   * 读进来 `rawUrl` 是 undefined，渲染时自动退回用 `value`。
   */
  rawUrl?: string
  /** urls.thumb，大图加载期间当模糊占位用 */
  thumbUrl: string
  /** 摄影师姓名（user.name，不是 username） */
  photographerName: string
  /** 摄影师主页（user.links.html，原始 URL，utm 参数渲染时再加） */
  photographerUrl: string
  /** 图片描述，用作背景的无障碍文本 */
  alt?: string
  /**
   * 遮罩层不透明度（0~0.8），第五轮新增。用户可能选到一张很亮或很暗的照片，
   * 这层遮罩保证前景内容始终清晰可读——light 模式压白纱、dark 模式压黑纱
   * （见 index.css 的 .photo-scrim）。缺省时用 DEFAULT_PHOTO_DIM。
   */
  dim?: number
}

/** 照片背景遮罩的默认不透明度。偏保守：宁可照片淡一点，也不要文字看不清 */
export const DEFAULT_PHOTO_DIM = 0.35

/**
 * 模块卡片的外观设置：透明度 + 毛玻璃模糊半径。
 *
 * 默认完全不透明，也就是"不开这个功能时观感跟以前一模一样"，由用户主动调。
 */
export interface ModuleAppearance {
  /** 卡片底色不透明度，1 = 完全不透明 */
  opacity: number
  /** 毛玻璃模糊半径（px） */
  blur: number
}

export const DEFAULT_MODULE_APPEARANCE: ModuleAppearance = { opacity: 1, blur: 8 }

/**
 * 透明度下限。低于这个值文字就开始压在背景细节上、怎么加阴影都救不回来，
 * 所以不给用户调到那么低——这是硬性可读性要求，不是保守。
 */
export const MIN_MODULE_OPACITY = 0.3

/**
 * 浅色主题的下限更高。浅色卡片是浅底**深字**，压在有暗部的照片上时 30%
 * 的白底根本盖不住，深字直接糊进暗部——实际截图确认过。深色主题是深底
 * 浅字，浅字配深色描边在大多数照片上都立得住，30% 可以接受。
 * CSS 里也用 max() 兜了同一条底线（见 index.css），UI 和渲染两头都挡。
 */
export const MIN_MODULE_OPACITY_LIGHT = 0.5

/** 按当前主题拿透明度下限 */
export function moduleOpacityFloor(theme: string | undefined): number {
  return theme === 'dark' ? MIN_MODULE_OPACITY : MIN_MODULE_OPACITY_LIGHT
}

/** 低于这个透明度时给卡片文字加描边阴影（见 index.css 的 .module-card） */
export const LOW_OPACITY_THRESHOLD = 0.75

/** profile.json 的种子数据结构 */
export interface ProfileSeed {
  name: string
  englishName: string
  positioning: string
  avatar: string
  location: string
  contact: {
    email: string
    github: string
    linkedin: string
  }
  background: ProfileBackground
  /**
   * ICP 备案号（中国大陆境内服务器托管的网站是强制要求，必须在页脚展示，
   * 并链接到工信部备案查询系统）。比如 `"湘ICP备2026035238号"`。
   * 留空或缺失时页脚不显示这一项——境外托管、或者还没办下来的时候就该是空的。
   */
  icpLicense?: string
  /**
   * 公安联网备案号（ICP 之外的另一套备案，在公安机关办理）。格式一般是
   * `"湘公网安备 43010302000000号"`。同样留空则不显示。
   *
   * 跟 ICP 分成两个字段而不是合成一个，是因为两者办理时间不同（ICP 先下来、
   * 公安备案往往晚几周），链接地址也不同，必须能各自独立地有/没有。
   */
  policeLicense?: string
  /** 模块卡片的透明度/毛玻璃设置。可选，缺失时用 DEFAULT_MODULE_APPEARANCE */
  moduleAppearance?: ModuleAppearance
  /**
   * 收藏的 Unsplash 壁纸。主存储是 localStorage（换背景是本机偏好，不该每次
   * 都走"导出→替换文件→commit"那条重链路），这里再存一份是为了跟着配置
   * 导出/导入——换电脑或重新部署之后收藏不丢。两份在 App 里做并集。
   * 类型用结构化字面量而不是 import UnsplashFavorite，避免 types.ts 反向
   * 依赖 unsplashFavorites.ts（那边已经 import 了 unsplash.ts）。
   */
  unsplashFavorites?: {
    id: string
    rawUrl: string
    regularUrl: string
    thumbUrl: string
    photographerName: string
    photographerUrl: string
    alt?: string
  }[]
  /** 首次创建（未保存过）时为 null，此时由模板生成初始画布元素 */
  canvasElements: CanvasElement[] | null
}

/** content.json 里 projects / education / experience 每一项共用的种子数据结构 */
export interface ContentItemSeed {
  id: string
  title: string
  oneLiner: string
  role: string
  techStack: string[]
  highlight: string
  period: string
  description: string
  links: Record<string, string>
  image: string
  /** 首次创建（未保存过）时为 null，此时由模板生成初始画布元素 */
  canvasElements: CanvasElement[] | null
}

export type ContentSeed = ProfileSeed | ContentItemSeed
