import { useEffect, useRef, useState } from 'react'
import { Rect, Image as KonvaImage, Transformer } from 'react-konva'
import type Konva from 'konva'
import { PLACEHOLDER_IMAGE_CONTENT } from '../types'
import { useTransformable, setStageCursor, useDragTransformHandlers, snapTransformBox } from './canvasElementHooks'
import { decodeGifFrames, releaseGifFrames, playGifFrames, type GifFrame } from '../gifPlayback'
import type { EditableElementProps } from './EditableText'

/**
 * 画布里的图片元素。从 CanvasModule.tsx 拆出来单独成文件（第七轮代码整理）。
 */

interface EditableImageProps extends EditableElementProps {
  onRequestImagePick: () => void
}

export default function EditableImage({
  element,
  elements,
  stageSize,
  isSelected,
  isEditMode,
  onSelect,
  onRequestImagePick,
  onChange,
  onInteractionUpdate,
}: EditableImageProps) {
  const shapeRef = useRef<Konva.Rect | Konva.Image>(null)
  const trRef = useRef<Konva.Transformer>(null)
  // 画到 Konva Image 节点上的图源：静态图是 HTMLImageElement，动图是当前帧的
  // ImageBitmap（两者都属于 CanvasImageSource，Konva 都能直接画）
  const [displayImage, setDisplayImage] = useState<CanvasImageSource | null>(null)
  const hasRealImage = element.content !== PLACEHOLDER_IMAGE_CONTENT
  // GIF 走原样读取（不经 canvas 重编码，见 imageProcessing.ts），data URL 前缀
  // 能可靠反映这一点。用来决定要不要尝试逐帧解码播放。
  const isGif = hasRealImage && element.content.startsWith('data:image/gif')

  // extraDeps 必须跟着 displayImage（是否有真的 <Image> 在渲染），不能用 hasRealImage：
  // hasRealImage 在 element.content 一变成真实图片时就同步变 true，但那一刻
  // <Rect> -> <Image> 的节点类型切换还没发生——切换要等图片异步加载完、
  // displayImage 变成非 null 才真正触发。如果这里跟着 hasRealImage，等真正切换
  // 节点类型那一次渲染，hasRealImage 早已经是 true、值没有变化，effect 依赖
  // 数组不变，React 就不会重新执行，Transformer 会一直绑定在已经被卸载/销毁的
  // 旧 <Rect> 节点上——这正是"选中框跟图片对不上、像是残留的另一层"这个 bug
  // 的根因。displayImage !== null 才是跟 Rect/Image 切换时机严格同步的信号。
  useTransformable(isEditMode && isSelected, shapeRef, trRef, [displayImage !== null])
  const { handleDragMove, handleDragEnd, handleTransformEnd } = useDragTransformHandlers(
    element,
    elements,
    stageSize,
    shapeRef,
    onChange,
    onInteractionUpdate,
  )

  /**
   * 加载要显示的图片。两条路径：
   *   - GIF：先尝试用 WebCodecs 的 ImageDecoder 把每一帧解出来，自己按帧时长
   *     驱动播放（见 src/gifPlayback.ts）。这里**不能**用"隐藏挂一个 <img>
   *     让浏览器自己播 + 不断 drawImage 到画布"那套老办法：实测确认过
   *     `ctx.drawImage(img)` 拿到的永远是第一帧，哪怕那个 <img> 正在屏幕上
   *     正常播放动画，所以老办法的重绘循环只是在把同一帧反复画一遍，画布上
   *     看到的必然是静止画面（这正是这一轮修的 bug，详细实测记录见
   *     gifPlayback.ts 顶部注释）。
   *   - 静态图，以及 GIF 解码不可用/失败时的兜底：老老实实 new Image()，
   *     显示单帧。ImageDecoder 目前只有 Chromium 系支持，其它浏览器会走到
   *     这条兜底路径，表现跟修复前一致（首帧静止），不会更糟。
   */
  useEffect(() => {
    if (!hasRealImage) {
      setDisplayImage(null)
      return
    }

    // 这一轮 effect 是否已经作废（内容切换/组件卸载）。异步流程每一步之后都要
    // 检查，避免上一张图片的解码结果覆盖掉新图片
    let cancelled = false
    let stopPlayback: (() => void) | null = null
    let frames: GifFrame[] | null = null

    const loadStatic = () => {
      const img = new window.Image()
      img.onload = () => {
        if (!cancelled) setDisplayImage(img)
      }
      img.src = element.content
    }

    if (isGif) {
      decodeGifFrames(element.content).then((decoded) => {
        if (cancelled) {
          releaseGifFrames(decoded)
          return
        }
        if (!decoded) {
          // 浏览器不支持逐帧解码、或者这张 GIF 其实只有一帧：退回静态显示
          loadStatic()
          return
        }
        frames = decoded
        // 第一帧通过 React state 渲染出来（这一步才会把 <Rect> 占位切换成
        // <Image> 节点）；后续换帧直接改 Konva 节点属性 + batchDraw，不走
        // React 重渲染——帧率高的 GIF 每秒可能要换几十帧，走 React 会让整个
        // 组件树跟着重渲染，没必要，画布层面直接更新就够了
        stopPlayback = playGifFrames(decoded, (frame) => {
          const node = shapeRef.current
          if (!node || !('image' in node)) {
            setDisplayImage(frame.bitmap)
            return
          }
          ;(node as Konva.Image).image(frame.bitmap)
          node.getLayer()?.batchDraw()
        })
      })
    } else {
      loadStatic()
    }

    return () => {
      cancelled = true
      stopPlayback?.()
      // 延后一拍再释放位图：Konva 节点此刻可能还指着最后一帧，立即 close 掉
      // 会让紧接着的那次重绘拿到一个已经失效的 ImageBitmap。等 React 完成
      // 卸载/重渲染（把 image 换成新图或移除节点）之后再释放最稳妥
      const toRelease = frames
      if (toRelease) setTimeout(() => releaseGifFrames(toRelease), 0)
    }
  }, [hasRealImage, isGif, element.content])

  const handleClick = () => {
    // 访客浏览模式下点击图片不做任何事——不选中、更不弹文件选择框
    if (!isEditMode) return
    onSelect()
    // 仅在还是占位色块时，点击才直接弹出文件选择；已经有真实图片后，
    // 单击只做选中，双击才重新换图——避免每次想选中/拖动图片都弹系统对话框
    if (!hasRealImage) onRequestImagePick()
  }

  const handleDblClick = () => {
    if (!isEditMode) return
    onRequestImagePick()
  }

  const commonProps = {
    x: element.x,
    y: element.y,
    width: element.width,
    height: element.height,
    rotation: element.rotation,
    // 访客浏览模式（isEditMode=false）下不可拖拽——只展示内容本身
    draggable: isEditMode,
    onClick: handleClick,
    onTap: handleClick,
    onDblClick: handleDblClick,
    onDblTap: handleDblClick,
    onMouseEnter: isEditMode
      ? (e: Konva.KonvaEventObject<MouseEvent>) => setStageCursor(e, 'move')
      : undefined,
    onMouseLeave: isEditMode
      ? (e: Konva.KonvaEventObject<MouseEvent>) => setStageCursor(e, 'default')
      : undefined,
    onDragMove: isEditMode ? handleDragMove : undefined,
    onDragEnd: isEditMode ? handleDragEnd : undefined,
    onTransformEnd: isEditMode ? handleTransformEnd : undefined,
  }

  return (
    <>
      {displayImage ? (
        <KonvaImage ref={shapeRef as React.RefObject<Konva.Image>} image={displayImage} {...commonProps} />
      ) : (
        <Rect
          ref={shapeRef as React.RefObject<Konva.Rect>}
          fill="#93c5fd"
          stroke="#3b82f6"
          strokeWidth={1}
          {...commonProps}
        />
      )}
      {isEditMode && isSelected && (
        <Transformer
          ref={trRef}
          rotateEnabled={false}
          keepRatio={element.lockAspectRatio ?? true}
          boundBoxFunc={(oldBox, newBox) => {
            if (newBox.width < 20 || newBox.height < 20) return oldBox
            // 锁定比例时不做吸附：吸附会单独改动某一条边，必然破坏宽高比，
            // 跟"锁定比例"这个用户明确打开的开关直接冲突——两者只能二选一，
            // 用户既然锁了比例，就以保持比例为准
            if (element.lockAspectRatio ?? true) return newBox
            return snapTransformBox(element.id, newBox, elements, stageSize, trRef.current, onInteractionUpdate)
          }}
        />
      )}
    </>
  )
}
