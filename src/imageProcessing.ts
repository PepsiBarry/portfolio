/**
 * 图片体积控制：选择图片时校验文件大小（超过阈值给提示，不强制拦截——
 * 缩放本身通常也能把体积明显降下来），写入前统一用 canvas 等比缩放到
 * 最大边长不超过 MAX_IMAGE_DIMENSION，再转 base64 存储。纯前端处理，
 * 不引入任何第三方依赖，只用浏览器原生 canvas API。
 *
 * 被两处共用：CanvasModule 里画布图片元素的选图逻辑、"更换背景"面板里
 * 上传背景图的逻辑（见各自调用处），是同一份处理逻辑，不重复实现。
 *
 * GIF 是特例，单独处理（见 processGifFile）：canvas 重绘+转 JPEG 这条
 * 压缩流程会把动图拍扁成静止的单帧（`drawImage` 只取当前帧，`toDataURL`
 * 只能导出静态格式），所以 GIF 从一开始就不能走下面这条通用压缩流程——
 * `processImageFile` 按 `file.type` 分流，GIF 走原样读取 base64 的路径，
 * 不重新编码。GIF 不压缩就意味着体积控制必须靠硬性大小上限而不是"只提示
 * 不阻止"，见 MAX_GIF_FILE_SIZE_BYTES。
 */

/** 超过这个体积（字节）会弹一次提示，但不阻止继续处理 */
export const MAX_IMAGE_FILE_SIZE_BYTES = 2 * 1024 * 1024
/** 缩放后图片最长边不超过这个像素值；原图本来就更小则不放大 */
export const MAX_IMAGE_DIMENSION = 1200
/**
 * GIF 专属的硬性大小上限：GIF 不走 canvas 压缩（会杀死动画），体积完全
 * 取决于原始文件，所以超过这个值直接拒绝，不像普通图片那样只是提示一下
 * 仍然继续处理——继续处理也无法把体积降下来，允许通过只会让 localStorage/
 * 导出的 JSON 体积失控。
 */
export const MAX_GIF_FILE_SIZE_BYTES = 5 * 1024 * 1024

/**
 * GIF 原样读取成 base64 data URL，不经过 canvas 重绘——canvas 只能画出
 * 静止的当前帧，`drawImage`/`toDataURL` 这条路径完全不保留动画信息，
 * 所以 GIF 必须跳过整条压缩流程，直接用 FileReader 读原始字节。
 * 超过 MAX_GIF_FILE_SIZE_BYTES 时直接 reject，调用方需要用弹窗等方式
 * 明确提示"GIF文件过大，请压缩后重新上传"（不像普通图片那样继续处理）。
 */
function processGifFile(file: File): Promise<string> {
  if (file.size > MAX_GIF_FILE_SIZE_BYTES) {
    return Promise.reject(new Error('GIF文件过大，请压缩后重新上传'))
  }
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

/**
 * 把用户选择的图片文件读取、按需等比缩放、转成 base64 data URL。
 * - GIF：见 processGifFile，跳过下面整条压缩流程。
 * - 文件大小超过 MAX_IMAGE_FILE_SIZE_BYTES 时用 window.alert 提示一下，
 *   不需要复杂 UI，也不阻止继续处理——缩放这一步通常也能让体积明显下降。
 * - 缩放：只在原图最长边超过 MAX_IMAGE_DIMENSION 时才缩小，等比缩放，
 *   不改变宽高比，也不会把本来就小的图片放大。
 * - 输出格式：PNG 原样保留 PNG（避免带透明背景的 logo 类图片被拍平成
 *   黑底），其余格式统一转成 JPEG（quality 0.85）进一步压缩体积。
 */
export function processImageFile(file: File): Promise<string> {
  if (file.type === 'image/gif') {
    return processGifFile(file)
  }
  if (file.size > MAX_IMAGE_FILE_SIZE_BYTES) {
    window.alert(
      `图片文件有点大（约 ${(file.size / 1024 / 1024).toFixed(1)}MB），建议选择 2MB 以内的图片。已经自动压缩，可能需要几秒。`,
    )
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('读取图片文件失败'))
        return
      }
      const img = new window.Image()
      img.onload = () => {
        let width = img.naturalWidth
        let height = img.naturalHeight
        const longestSide = Math.max(width, height)
        if (longestSide > MAX_IMAGE_DIMENSION) {
          const scale = MAX_IMAGE_DIMENSION / longestSide
          width = Math.round(width * scale)
          height = Math.round(height * scale)
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          reject(new Error('当前浏览器不支持 canvas 2d，无法处理图片'))
          return
        }
        ctx.drawImage(img, 0, 0, width, height)
        const outputType = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
        const quality = outputType === 'image/jpeg' ? 0.85 : undefined
        resolve(canvas.toDataURL(outputType, quality))
      }
      img.onerror = () => reject(new Error('图片解析失败，文件可能已损坏或不是有效的图片格式'))
      img.src = reader.result
    }
    reader.onerror = () => reject(new Error('读取图片文件失败'))
    reader.readAsDataURL(file)
  })
}
