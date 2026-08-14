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
  /** 仅 image 类型使用，缩放时是否强制保持宽高比 */
  lockAspectRatio?: boolean
}

/** image 元素尚未被赋予真实图片时，content 字段的占位值 */
export const PLACEHOLDER_IMAGE_CONTENT = 'placeholder-image'

/** 内容类型：决定用哪份官方模板生成默认画布元素 */
export type ContentKind = 'profile' | 'project' | 'education' | 'experience'

/**
 * 网站背景：纯色 / 静态图片 / 预设动画 / 用户上传视频（或 GIF）四种。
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
 */
export interface ProfileBackground {
  type: 'color' | 'image' | 'animated' | 'video'
  value: string
}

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
