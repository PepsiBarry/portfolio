/**
 * "上传视频/GIF 当背景"这条路径专用的文件处理逻辑，跟 src/imageProcessing.ts
 * 是同类但不同量级的问题——图片可以靠 canvas 重绘做等比缩放+转码压缩体积，
 * 视频没有这么便宜的纯前端转码手段（真要做需要引入体积不小的转码库或者
 * 依赖浏览器还在实验阶段的 WebCodecs，跟"纯前端静态站点、不引入第三方依赖"
 * 的项目定位不符），所以这里不做任何压缩，只靠硬性大小上限控制体积，
 * 上限本身也放宽到 20MB（比图片的上限大得多，因为视频天然就大很多）。
 * GIF 作为背景走同一个上限——GIF 同样不经过压缩（原因见 imageProcessing.ts
 * 里 processGifFile 的注释），体积也完全取决于原始文件。
 */

export const MAX_BACKGROUND_MEDIA_SIZE_BYTES = 20 * 1024 * 1024

/** 原样读取视频/GIF 文件成 base64 data URL，不做任何转码/压缩，只做类型和大小校验 */
export function processBackgroundMediaFile(file: File): Promise<string> {
  const isVideo = file.type.startsWith('video/')
  const isGif = file.type === 'image/gif'
  if (!isVideo && !isGif) {
    return Promise.reject(new Error('请选择视频文件或 GIF 动图'))
  }
  if (file.size > MAX_BACKGROUND_MEDIA_SIZE_BYTES) {
    return Promise.reject(
      new Error(`文件太大了（约 ${(file.size / 1024 / 1024).toFixed(1)}MB），请选择 20MB 以内的视频或 GIF`),
    )
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('读取文件失败'))
        return
      }
      resolve(reader.result)
    }
    reader.onerror = () => reject(new Error('读取文件失败'))
    reader.readAsDataURL(file)
  })
}
