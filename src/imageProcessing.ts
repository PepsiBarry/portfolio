/**
 * 图片体积控制：选择图片时校验文件大小（超过阈值给提示，不强制拦截——
 * 缩放本身通常也能把体积明显降下来），写入前统一用 canvas 等比缩放到
 * 最大边长不超过对应用途的上限，再转 base64 存储。纯前端处理，不引入
 * 任何第三方依赖，只用浏览器原生 canvas API。
 *
 * 被两处共用：CanvasModule 里画布图片元素的选图逻辑、"更换背景"面板里
 * 上传背景图的逻辑（见各自调用处），是同一份处理逻辑，不重复实现。
 *
 * GIF 是特例，单独处理（见 processGifFile）：canvas 重绘+转 JPEG/WebP 这条
 * 压缩流程会把动图拍扁成静止的单帧（`drawImage` 只取当前帧，`toDataURL`
 * 只能导出静态格式），所以 GIF 从一开始就不能走下面这条通用压缩流程——
 * `processImageFile` 按 `file.type` 分流，GIF 走原样读取 base64 的路径，
 * 不重新编码。GIF 不压缩就意味着体积控制必须靠硬性大小上限而不是"只提示
 * 不阻止"，见 MAX_GIF_FILE_SIZE_BYTES。
 *
 * 不同用途用不同的最大边长（第五轮起）：头像、裁切工具产出的图片（见
 * ImagePurpose 'thumbnail'）显示尺寸通常不大，压到 MAX_THUMBNAIL_DIMENSION
 * 就够清晰；画布里的大图/背景图（'canvas'）保留更大的 MAX_IMAGE_DIMENSION
 * 上限。调用方按场景传 purpose，不传时默认当作 'canvas'（历史行为）。
 *
 * WebP 检测（第五轮起）：同等画质下 WebP 通常比 JPEG 体积更小，浏览器支持
 * 的话优先输出 WebP；不支持则退回 JPEG。检测结果只测一次、缓存起来，不用
 * 每次选图都重新测。
 */

/** 超过这个体积（字节）会弹一次提示，但不阻止继续处理 */
export const MAX_IMAGE_FILE_SIZE_BYTES = 2 * 1024 * 1024
/** 画布大图/背景图：缩放后最长边不超过这个像素值 */
export const MAX_IMAGE_DIMENSION = 1200
/** 头像/裁切工具产出的图片：显示尺寸通常不大，用更小的上限进一步压缩体积 */
export const MAX_THUMBNAIL_DIMENSION = 600
/**
 * GIF 专属的硬性大小上限：GIF 不走 canvas 压缩（会杀死动画），体积完全
 * 取决于原始文件，所以超过这个值直接拒绝，不像普通图片那样只是提示一下
 * 仍然继续处理——继续处理也无法把体积降下来，允许通过只会让 localStorage/
 * 导出的 JSON 体积失控。
 */
export const MAX_GIF_FILE_SIZE_BYTES = 5 * 1024 * 1024

/** 图片用途：决定压缩时用哪个最大边长上限，见文件顶部注释 */
export type ImagePurpose = 'canvas' | 'thumbnail'

/** 处理结果：dataUrl 供直接使用；originalBytes/compressedBytes 供调用方拼"压缩前后对比"提示 */
export interface ProcessedImageResult {
  dataUrl: string
  originalBytes: number
  compressedBytes: number
}

function maxDimensionFor(purpose: ImagePurpose): number {
  return purpose === 'thumbnail' ? MAX_THUMBNAIL_DIMENSION : MAX_IMAGE_DIMENSION
}

/** data URL 的 base64 payload 长度换算成大致字节数，用来估算压缩后的体积
 *  （忽略末尾 1-2 个 padding 字符带来的误差，够用于给用户看的提示文案） */
function estimateDataUrlBytes(dataUrl: string): number {
  const commaIndex = dataUrl.indexOf(',')
  const base64Length = commaIndex >= 0 ? dataUrl.length - commaIndex - 1 : dataUrl.length
  return Math.round((base64Length * 3) / 4)
}

/** 把字节数格式化成人类可读的 "3.2MB" / "420KB" 这种简短文案，供调用方拼接提示 */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)}MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)}KB`
  return `${bytes}B`
}

/**
 * 检测当前浏览器是否支持把图片编码成 WebP。用编码方向直接测，比"喂一张
 * base64 测试图去解码"更可靠——`canvas.toDataURL('image/webp')` 在不支持
 * WebP 编码的浏览器里会静默退化成 PNG，读返回的 data URL 前缀就能确定
 * 编码是否真的成功，不依赖某一段固定 base64 测试图片能否被正确解码
 * （解码方向在某些环境下即使浏览器实际支持 WebP 编码也可能测出假阴性，
 * 实测踩过这个坑）。只测一次，结果缓存在模块作用域里，后续调用直接复用。
 */
let webpSupportPromise: Promise<boolean> | null = null
function supportsWebP(): Promise<boolean> {
  if (!webpSupportPromise) {
    webpSupportPromise = new Promise((resolve) => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = 1
        canvas.height = 1
        resolve(canvas.toDataURL('image/webp').startsWith('data:image/webp'))
      } catch {
        resolve(false)
      }
    })
  }
  return webpSupportPromise
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('读取图片文件失败'))
        return
      }
      resolve(reader.result)
    }
    reader.onerror = () => reject(new Error('读取图片文件失败'))
    reader.readAsDataURL(file)
  })
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('图片解析失败，文件可能已损坏或不是有效的图片格式'))
    img.src = src
  })
}

/**
 * GIF 原样读取成 base64 data URL，不经过 canvas 重绘——canvas 只能画出
 * 静止的当前帧，`drawImage`/`toDataURL` 这条路径完全不保留动画信息，
 * 所以 GIF 必须跳过整条压缩流程，直接用 FileReader 读原始字节。
 * 超过 MAX_GIF_FILE_SIZE_BYTES 时直接 reject，调用方需要用弹窗等方式
 * 明确提示"GIF文件过大，请压缩后重新上传"（不像普通图片那样继续处理）。
 * originalBytes === compressedBytes：如实反映"没有压缩"这件事，调用方
 * 拼"压缩前后对比"提示时可以按这个判断跳过展示（对 GIF 展示"未压缩"没有
 * 信息量）。
 */
async function processGifFile(file: File): Promise<ProcessedImageResult> {
  if (file.size > MAX_GIF_FILE_SIZE_BYTES) {
    throw new Error('GIF文件过大，请压缩后重新上传')
  }
  const dataUrl = await readFileAsDataUrl(file)
  return { dataUrl, originalBytes: file.size, compressedBytes: file.size }
}

/**
 * 把用户选择的图片文件读取、按需等比缩放、转成 base64 data URL。
 * - GIF：见 processGifFile，跳过下面整条压缩流程。
 * - 文件大小超过 MAX_IMAGE_FILE_SIZE_BYTES 时用 window.alert 提示一下，
 *   不需要复杂 UI，也不阻止继续处理——缩放这一步通常也能让体积明显下降。
 * - 缩放：只在原图最长边超过 maxDimensionFor(purpose) 时才缩小，等比缩放，
 *   不改变宽高比，也不会把本来就小的图片放大。
 * - 输出格式：浏览器支持 WebP 时优先输出 WebP（同等画质体积更小，且原生
 *   支持透明通道，PNG 也能受益）；不支持 WebP 时，PNG 原样保留 PNG（避免
 *   带透明背景的 logo 类图片被拍平成黑底），其余格式转成 JPEG。
 */
export async function processImageFile(file: File, purpose: ImagePurpose = 'canvas'): Promise<ProcessedImageResult> {
  if (file.type === 'image/gif') {
    return processGifFile(file)
  }
  if (file.size > MAX_IMAGE_FILE_SIZE_BYTES) {
    window.alert(
      `图片文件有点大（约 ${(file.size / 1024 / 1024).toFixed(1)}MB），建议选择 2MB 以内的图片。已经自动压缩，可能需要几秒。`,
    )
  }

  const originalDataUrl = await readFileAsDataUrl(file)
  const img = await loadImageElement(originalDataUrl)

  let width = img.naturalWidth
  let height = img.naturalHeight
  const maxDimension = maxDimensionFor(purpose)
  const longestSide = Math.max(width, height)
  if (longestSide > maxDimension) {
    const scale = maxDimension / longestSide
    width = Math.round(width * scale)
    height = Math.round(height * scale)
  }

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('当前浏览器不支持 canvas 2d，无法处理图片')
  }
  ctx.drawImage(img, 0, 0, width, height)

  const isPng = file.type === 'image/png'
  const webpSupported = await supportsWebP()
  let outputType: string
  let quality: number | undefined
  if (webpSupported) {
    outputType = 'image/webp'
    // PNG 源图片可能带透明通道，给稍高一点的 quality 降低有损压缩对边缘的影响
    quality = isPng ? 0.9 : 0.85
  } else if (isPng) {
    outputType = 'image/png'
    quality = undefined
  } else {
    outputType = 'image/jpeg'
    quality = 0.85
  }

  const dataUrl = canvas.toDataURL(outputType, quality)
  return {
    dataUrl,
    originalBytes: file.size,
    compressedBytes: estimateDataUrlBytes(dataUrl),
  }
}
