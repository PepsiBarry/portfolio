import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

/**
 * 跨模块图片尺寸参考线的视觉呈现（第二十九轮）。
 *
 * 具体形式不是字面意义上"画一条线连接两张图"：那需要精确定位另一个
 * 模块内部 Stage 子元素的屏幕坐标，跨两棵独立的 React/Konva 树，还要
 * 应对滚动/断点缩放的实时变化，复杂度和风险都明显更高，而"这两张图
 * 尺寸接近"这条信息本身不需要字面连线才能传达清楚。改成两个更简单、
 * 更稳的元素：
 *   1. 高亮目标模块的整张卡片（只需要那个模块最外层 `data-module-id`
 *      容器的 `getBoundingClientRect()`，不需要知道它内部图片元素的
 *      精确子坐标）。
 *   2. 在当前正在缩放的模块旁边钉一个文字提示，写清楚"跟哪个模块的图片
 *      尺寸接近、具体尺寸是多少"。
 *
 * 两个矩形都是 portal 到 `document.body` 的 `fixed` 定位元素——原因跟
 * ModalShell.tsx 顶部注释里那条"backdrop-filter/transform 会改变
 * fixed 元素包含块"的坑完全一样：这个提示要跨两个不同的模块卡片，
 * 必须相对视口定位，不能被任何一个模块自己的 backdrop-filter 或
 * react-grid-layout 的 transform 意外锚定。
 *
 * `pointer-events-none`：纯视觉提示，不能挡住用户继续拖拽 resize 手柄
 * 或误吞其它交互。
 */
interface ImageSizeHintOverlayProps {
  sourceModuleId: string
  targetModuleId: string
  targetLabel: string
  /** 匹配到的目标图片尺寸（屏幕像素），用于提示文案 */
  width: number
  height: number
}

export default function ImageSizeHintOverlay({
  sourceModuleId,
  targetModuleId,
  targetLabel,
  width,
  height,
}: ImageSizeHintOverlayProps) {
  const [, forceUpdate] = useState(0)

  // resize 手势期间用户理论上可能滚动页面（比如触控板惯性）；轻量订阅一下
  // scroll/resize 保证矩形不会长时间停留在错误位置，不追求逐帧跟手。
  useEffect(() => {
    const handle = () => forceUpdate((n) => n + 1)
    window.addEventListener('scroll', handle, true)
    window.addEventListener('resize', handle)
    return () => {
      window.removeEventListener('scroll', handle, true)
      window.removeEventListener('resize', handle)
    }
  }, [])

  const sourceRect = document.querySelector(`[data-module-id="${sourceModuleId}"]`)?.getBoundingClientRect()
  const targetRect = document.querySelector(`[data-module-id="${targetModuleId}"]`)?.getBoundingClientRect()
  if (!targetRect) return null

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[90]">
      <div
        className="absolute rounded-lg border-2 border-dashed border-accent"
        style={{
          left: targetRect.left - 3,
          top: targetRect.top - 3,
          width: targetRect.width + 6,
          height: targetRect.height + 6,
        }}
      />
      {sourceRect && (
        <div
          className="absolute max-w-xs rounded bg-accent px-2 py-1 text-xs font-medium text-accent-ink shadow-lg"
          style={{ left: sourceRect.left + 8, top: Math.max(8, sourceRect.top - 32) }}
        >
          ≈ 与「{targetLabel}」的图片尺寸相近（{Math.round(width)}×{Math.round(height)}）
        </div>
      )}
    </div>,
    document.body,
  )
}
