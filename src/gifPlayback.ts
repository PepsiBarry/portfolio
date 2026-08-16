/**
 * 画布里的 GIF 动画播放。
 *
 * 为什么需要这个文件（这是一个实测确认过的浏览器行为，不是猜测）：
 * 把 GIF 塞进一个 <img>、再用 `ctx.drawImage(img, ...)` 画到 canvas 上，
 * **拿到的永远是第一帧**，即使那个 <img> 本身正在屏幕上正常播放动画。
 * 实测方式：同一张 4 帧动图，同时放一个可见的 <img> 和一段定时
 * `drawImage` 采样——截图能看到 <img> 依次变红/蓝/绿，而 drawImage 采样
 * 出来的像素值 8 次全是第一帧的红色。所以"隐藏挂载一个 <img> + 用
 * requestAnimationFrame 不断重绘 Konva 图层"这条老思路是从根上走不通的：
 * 重绘循环确实在跑，只是每次都把同一帧又画了一遍。
 *
 * 正确做法：不依赖浏览器替我们推进帧，而是自己把 GIF 的每一帧解码出来、
 * 自己按每帧时长驱动播放。用 WebCodecs 的 `ImageDecoder` 做解码，它能直接
 * 给出帧数、每一帧的 ImageBitmap 和这一帧该显示多久。
 *
 * 兼容性取舍：`ImageDecoder` 目前是 Chromium 系（Chrome/Edge）支持，
 * Firefox/Safari 还没有。拿不到这个 API 时直接返回 null，调用方退回"只显示
 * 第一帧"的静态表现——跟修复前的行为一致，不会更糟，属于渐进增强。为这件事
 * 引入一个第三方 GIF 解码库跟项目"不引入第三方依赖"的定位不符，不值得。
 *
 * ⚠️ **还有第二个会拿不到它的情况：非安全上下文**。`ImageDecoder` 属于
 * WebCodecs，跟 `crypto.randomUUID` 一样只在安全上下文（HTTPS / localhost）
 * 可用。手机通过局域网 HTTP 地址（`http://192.168.x.x:4173`）访问时，
 * **即使用的是 Chrome，`window.ImageDecoder` 也是 undefined**——实测确认过。
 *
 * 也就是说：局域网 HTTP 下 GIF 只会显示第一帧，这不是 bug，是安全上下文
 * 限制。下面的 `supportsGifDecoding()` 已经把这种情况一并挡住了（它检测的是
 * "API 存不存在"而不是"浏览器牌子"），所以不会崩，只会静默降级。要在手机上
 * 看到 GIF 真的动，得用 HTTPS 部署后再测。
 */

/** 解码出来的一帧：位图 + 这一帧应该显示多久 */
export interface GifFrame {
  bitmap: ImageBitmap
  durationMs: number
}

/**
 * 单张 GIF 允许解码的最大帧数，以及所有帧加起来的最大像素预算。
 * 解码后的每一帧都是未压缩位图（宽 x 高 x 4 字节），一张分辨率高、帧数多的
 * GIF 全部解码进内存可能占用几百 MB。超过预算时放弃逐帧播放、退回静态首帧，
 * 宁可不播动画也不要把浏览器内存吃爆。
 */
const MAX_FRAMES = 120
const MAX_TOTAL_PIXELS = 24_000_000

/** 某一帧没有声明时长（或声明为 0）时用的兜底值，跟大多数浏览器对 GIF 的处理一致 */
const DEFAULT_FRAME_DURATION_MS = 100

/** 当前浏览器能不能用 ImageDecoder 解 GIF；结果缓存，只测一次 */
let gifDecodeSupport: Promise<boolean> | null = null
function supportsGifDecoding(): Promise<boolean> {
  if (!gifDecodeSupport) {
    gifDecodeSupport = (async () => {
      if (typeof window.ImageDecoder === 'undefined') return false
      try {
        return await window.ImageDecoder.isTypeSupported('image/gif')
      } catch {
        return false
      }
    })()
  }
  return gifDecodeSupport
}

/**
 * 把一张 GIF（base64 data URL）解码成逐帧位图。
 * 返回 null 表示"不要走逐帧播放"，可能是因为：浏览器不支持 ImageDecoder、
 * 这张图只有一帧（静态 GIF，没必要开播放循环）、体积超出上面的内存预算、
 * 或者解码过程本身失败。调用方遇到 null 一律退回静态首帧显示。
 */
export async function decodeGifFrames(dataUrl: string): Promise<GifFrame[] | null> {
  if (!(await supportsGifDecoding())) return null

  try {
    const buffer = await (await fetch(dataUrl)).arrayBuffer()
    const decoder = new window.ImageDecoder({ data: buffer, type: 'image/gif' })
    // tracks.ready 和 completed 都要等：前者保证 selectedTrack 已经就位
    // （不等的话 selectedTrack 是 null），后者保证整个文件都已读入、frameCount
    // 是最终值而不是边下边解的中间值
    await decoder.tracks.ready
    await decoder.completed

    const track = decoder.tracks.selectedTrack
    if (!track || track.frameCount <= 1) {
      decoder.close()
      return null
    }

    const frameCount = Math.min(track.frameCount, MAX_FRAMES)
    const frames: GifFrame[] = []
    let totalPixels = 0

    for (let i = 0; i < frameCount; i++) {
      const { image } = await decoder.decode({ frameIndex: i })
      totalPixels += image.displayWidth * image.displayHeight
      if (totalPixels > MAX_TOTAL_PIXELS) {
        image.close()
        break
      }
      // VideoFrame -> ImageBitmap：Konva 的 Image 节点接受 ImageBitmap 作为
      // image 属性，而 VideoFrame 需要显式 close 释放，转成 ImageBitmap 之后
      // 生命周期更好管理（统一在 releaseGifFrames 里关掉）
      const bitmap = await createImageBitmap(image)
      // duration 单位是微秒，可能为 null（某些 GIF 不声明帧时长）
      const durationMs = image.duration ? image.duration / 1000 : DEFAULT_FRAME_DURATION_MS
      image.close()
      frames.push({ bitmap, durationMs: Math.max(durationMs, 10) })
    }

    decoder.close()
    // 只解出 0/1 帧（比如刚超预算就中断了）就没有播放的意义
    if (frames.length <= 1) {
      releaseGifFrames(frames)
      return null
    }
    return frames
  } catch (err) {
    console.warn('[gifPlayback] GIF 解码失败，退回静态首帧显示:', err)
    return null
  }
}

/** 释放解码出来的位图。ImageBitmap 占的是浏览器侧内存，不 close 掉不会被及时回收 */
export function releaseGifFrames(frames: GifFrame[] | null) {
  if (!frames) return
  for (const frame of frames) frame.bitmap.close()
}

/**
 * 按每帧自带的时长驱动播放，每次该换帧时回调一次当前帧。
 * 用 requestAnimationFrame 而不是 setInterval：一来时间基准更准（按真实
 * 时间戳累加，不会因为定时器漂移越走越偏），二来标签页切到后台时浏览器
 * 本来就会停掉 rAF，天然就实现了"页面不可见时暂停、不空耗性能"，跟项目里
 * 动画背景那边的处理保持一致。
 * 返回一个停止函数，调用方在清理时务必调用。
 */
export function playGifFrames(frames: GifFrame[], onFrame: (frame: GifFrame) => void): () => void {
  let index = 0
  let rafId = 0
  let lastSwitch = performance.now()

  onFrame(frames[0])

  const tick = (now: number) => {
    // 一帧内可能已经过去了好几帧的时长（比如切回标签页那一刻），用 while
    // 把该跳过的帧一次补完，保证动画节奏跟真实时间对得上
    let elapsed = now - lastSwitch
    let switched = false
    while (elapsed >= frames[index].durationMs) {
      elapsed -= frames[index].durationMs
      index = (index + 1) % frames.length
      switched = true
    }
    if (switched) {
      lastSwitch = now - elapsed
      onFrame(frames[index])
    }
    rafId = requestAnimationFrame(tick)
  }
  rafId = requestAnimationFrame(tick)

  return () => cancelAnimationFrame(rafId)
}
