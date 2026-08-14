/**
 * type "video" 时渲染：用户上传的视频或 GIF 当背景，src 是
 * src/backgroundMedia.ts 处理过的 base64 data URL。
 * GIF 走 CSS background-image（浏览器原生支持动画播放，不需要 <video>）；
 * 真正的视频文件走 <video autoplay loop muted playsInline>，铺满容器、
 * 不显示控件——muted 是 autoplay 在大多数浏览器里能不经用户交互就播放的
 * 前提条件，playsInline 避免移动端 Safari 强制全屏播放。
 */
export default function VideoBackground({ src }: { src: string }) {
  const isGif = src.startsWith('data:image/gif')

  if (isGif) {
    return (
      <div
        className="pointer-events-none fixed inset-0 -z-10 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: `url(${src})` }}
      />
    )
  }

  return (
    <video
      className="pointer-events-none fixed inset-0 -z-10 h-full w-full object-cover"
      src={src}
      autoPlay
      loop
      muted
      playsInline
    />
  )
}
