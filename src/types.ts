/**
 * 共享类型定义。
 *
 * 架构调整后只有一种模块类型——自由画布模块（见 CLAUDE.md）。
 * 个人信息、每个项目、教育经历、实习经历都是这一种模块的实例，
 * 区别只是内容类型（ContentKind）和对应的种子数据（ContentSeed）不同，
 * 用来在首次创建时生成不同的默认画布元素（见 src/templates.ts）。
 */

import type { StylePreset } from './stylePreset'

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
   * 仅 text 类型使用的圆角色块底色；用于标签、分格卡片等内容视觉，不是编辑器 UI。
   *
   * 第十六轮（小组件视觉重做）起，这个字段除了可以是字面颜色值，也可以是
   * 语义令牌关键字——`'chip-soft'` / `'chip-neutral'` / `'chip-strong'` /
   * `'chip-cta'`（第二十九轮新增，详情入口按钮专用，见 canvasTheme.ts），
   * 由 `src/canvasTheme.ts` 的 `resolveChipFill()` 在渲染时解析成当前主题
   * 对应的具体颜色。跟 `color` 字段"存不存在决定要不要跟随主题"是同一类
   * 判断，只是这里额外多了"关键字 vs 字面值"这一层：模板生成的小组件底色
   * 用关键字（跟随主题），如果以后允许用户在编辑器里手动选一个具体颜色，
   * 那种情况才会写入字面值（不跟随主题，等同用户创作意图）。
   */
  backgroundColor?: string
  /** 文本作为模块内跳转入口时的站内路径；缺失即普通可编辑文字。 */
  linkHref?: string
  /**
   * 仅 text 类型使用，`backgroundColor` 色块的圆角半径（第十六轮）。不写时
   * 渲染层回退到 10（原有的"轻微圆角"效果，向后兼容旧数据）。模板可以按
   * 需要传更大的值——比如传 `height/2` 做成两端全圆的"胶囊"标签，或者传
   * 一个正方形元素宽高的一半做成圆点/圆形指示灯。
   */
  cornerRadius?: number
  /**
   * 仅 image 类型使用（第十六轮）。`'circle'` 时占位色块按外接圆渲染，
   * 提示这里应该放一张头像；一旦用户换上真实图片，圆形与否取决于那张图片
   * 本身有没有透明通道（比如用外置编辑器的"圆形裁切"上传），这里不对已有
   * 图片做二次裁切/遮罩——不写这个字段就是普通矩形，向后兼容旧数据。
   */
  imageShape?: 'circle'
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
export type ContentKind = 'profile' | 'project' | 'education' | 'experience' | 'widget'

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

/** 玻璃模块未单独设置时的全局默认：55% 底色既能看出背景虚化，也仍可读。 */
export const DEFAULT_MODULE_APPEARANCE: ModuleAppearance = { opacity: 0.55, blur: 8 }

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

/**
 * 三年成绩进度图里的一个数据点（第十五轮）。
 * `year` 是柱子下方标注的学年短标签（如 `"2023/24"`），`percentage` 是
 * 加权平均分（0~100）。数组长度不写死为 3——组件按实际长度动态分配柱子
 * 宽度，其他人 fork 之后如果换成 2 年或 4 年的数据也不需要改代码。
 */
export interface DegreeScorePoint {
  year: string
  percentage: number
}

/**
 * 单门课程的成绩（第三十轮，成绩详情页"三年完整成绩"模块）。
 * `score` 是 0~100 的百分制原始分，不是等级制字母——GradesPage 按固定
 * 区间给它上色（40-49/50-59/60-69/70-79/80-100 五档，跟这批数据内部的
 * 相对高低无关），区间边界改动看 GradesPage.tsx 的 SCORE_TIERS。
 *
 * `nameZh`/`nameEn`（第三十一轮）：课程官方名称是英文（联合培养项目成绩单
 * 原文），中文是译名，两个都要展示——卡片里中文在上（主要阅读语言）、
 * 英文在下（对照原文，字号更小更淡），不是"取一个丢一个"的关系。
 */
export interface DegreeCourseResult {
  nameZh: string
  nameEn: string
  score: number
}

/** 一个学年的完整成绩单：学年标签 + 该学年所有课程 */
export interface DegreeYearResult {
  year: string
  courses: DegreeCourseResult[]
}

/**
 * "个人信息"模块里学位信息展示的数据（第十五轮）。整个字段可选——没有这份
 * 数据（老配置 / 不需要展示学位信息的 fork）时，画布上完全不渲染这一块，
 * 不是留白占位。
 *
 * 这批数据只用于**展示**，不包含任何身份识别信息（学号/证件号/出生日期/
 * 住址等）——那些不应该出现在公开网站上，也不属于"学位信息展示"这个功能
 * 的范畴，见 CLAUDE.md。
 */
export interface DegreeInfo {
  /** 学位等级标签，如 "一等荣誉学位" */
  levelLabel: string
  /** 总评分标签，如 "Overall 76.32%" */
  overallLabel: string
  /** 信息图标悬停/点击后弹出的说明文字 */
  tooltip: string
  /** 三年（或任意年数）加权平均分变化，按时间顺序排列 */
  scoreHistory: DegreeScorePoint[]
  /** 一等学位分数线（百分比数值，如 70），画一条横穿图表的虚线标注 */
  honoursThreshold: number
  /** 分数线旁边的文字标注，如 "一等学位线" */
  thresholdLabel: string
  /** 图表下方的一句话说明 */
  summary: string
  /** 奖学金金额（第三十一轮，成绩详情页第四张数据卡片，含币种符号，如
   *  "£1,500"——是展示用的现成字符串，不是数值，不需要页面再拼币种） */
  scholarshipAmount: string
  /** 三年完整成绩单，按学年分组（第三十轮，成绩详情页"三年完整成绩"模块） */
  courseResults: DegreeYearResult[]
}

/** 可选字体，语义关键字而不是原始 CSS font-family 字符串——跟
 *  CanvasElement.backgroundColor 的 'chip-soft' 那套关键字约定一样，
 *  实际字体栈由 TitleStyleEditor.tsx 统一维护，改字体只用改一个地方。
 *  缺失/'system' 都表示跟随全站默认无衬线字体。 */
export type TitleFontFamily = 'system' | 'noto-serif-sc' | 'ma-shan-zheng'

/** 主标题（"XX 的作品集"）的艺术字样式（第二十九轮）。整个字段可选，
 *  缺失就是当前的固定样式（无衬线、跟随主题的 text-ink）。 */
export interface TitleStyle {
  fontFamily?: TitleFontFamily
  /** 字号，rem；缺失用现有的 text-xl/sm:text-2xl 响应式默认值。 */
  fontSize?: number
  /** 纯色文字色；跟 gradientFrom/To 互斥——渐变优先级更高，两者都设置时
   *  以渐变为准（渲染层判断 gradientFrom 是否存在，不看 color）。 */
  color?: string
  /** 渐变文字的起止色；两者都有值才生效（CSS background-clip:text）。 */
  gradientFrom?: string
  gradientTo?: string
}

/** profile.json 的种子数据结构 */
export interface ProfileSeed {
  name: string
  /**
   * 全站标题（第三十三轮）：主页大标题、以及各详情页浏览器标签页标题/
   * 分享预览标题的完整文本，比如 `"赵柏闻 的作品集"`。以前这几处标题都是
   * 代码里拼出来的 `${name} 的作品集`，用户没法去掉或改动"的作品集"这
   * 四个字；这个字段是自由文本，不再由 `name` 拼接生成——`name` 继续只
   * 给"个人信息"模块自己用，两处文字本来就是独立的，不需要重新耦合。
   * 缺失时 `normalizeProfile` 用 `${name} 的作品集` 兜底，老配置不需要
   * 迁移，效果跟改动前完全一样。
   */
  siteTitle: string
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
  /** 外观风格预设（简约/科技/科技活力），跟深浅色主题是独立维度，
   *  见 src/stylePreset.ts。缺失时按 'minimal'（默认简约风）处理。 */
  stylePreset?: StylePreset
  /**
   * 详情入口按钮（"查看项目详情→"/"查看成绩详情→"这类）的统一强调色
   * （第二十九轮）。缺失时跟随 `--accent-soft-bg` 令牌（三种外观风格
   * 各自的默认值），设置后覆盖全站所有这类按钮，不是逐个按钮单独调——
   * 见 CLAUDE.md/SESSION_SUMMARY 里"按钮统一配色"选型说明。
   */
  ctaColor?: string
  /** 主标题（"XX 的作品集"）的艺术字样式；缺失就是现有固定样式。 */
  titleStyle?: TitleStyle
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
  /**
   * 学位信息展示（第十五轮）。可选——没有这个字段时"个人信息"模块完全不
   * 渲染学位标签和成绩图表，不是空白占位。
   */
  degree?: DegreeInfo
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
  /** 旅行航迹小组件可选数据。其余内容类型忽略这两个字段。 */
  routeStops?: string[]
  visitedPlaces?: string[]
  /**
   * 小组件实例自己的强调色（第十七轮，日历/时钟小组件用）——十六进制
   * 颜色值，比如 `"#f97316"`。不存在就跟随主题的 `--accent`，判断规则
   * 跟 `CanvasElement.color`（画布文字颜色）是同一个模式："字段存不存在"
   * 本身就是"用户有没有显式指定过"的标记，见 `canvasTheme.ts` 顶部注释。
   * 其余内容类型/小组件类型忽略这个字段。
   */
  accentColor?: string
  /**
   * 标签小组件每枚胶囊在自身可用区域里的归一化位置（0..1）。key 是标签索引，
   * 而不是文字内容，因此改字不会改变位置；归一化坐标让模块缩放后仍保持相对
   * 位置，并由渲染层按胶囊真实尺寸钳制在边界内。
   */
  chipPositions?: Record<string, { x: number; y: number }>
  /** 旧版“自动排版 + 像素偏移”的兼容字段；新渲染不再使用。 */
  chipOffsets?: Record<string, { x: number; y: number }>
  /** 首次创建（未保存过）时为 null，此时由模板生成初始画布元素 */
  canvasElements: CanvasElement[] | null
}

export type ContentSeed = ProfileSeed | ContentItemSeed
