import { useEffect, useRef, useState } from 'react'
import { Rect, Image as KonvaImage, Transformer } from 'react-konva'
import type Konva from 'konva'
import { PLACEHOLDER_IMAGE_CONTENT } from '../types'
import { useTransformable, setStageCursor, useDragTransformHandlers, reportTransformGuides } from './canvasElementHooks'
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
  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null)
  const hasRealImage = element.content !== PLACEHOLDER_IMAGE_CONTENT
  // GIF 走原样读取（不经 canvas 重编码，见 imageProcessing.ts），data URL 前缀
  // 能可靠反映这一点。用来判断要不要开下面的持续重绘循环。
  const isAnimatedGif = hasRealImage && element.content.startsWith('data:image/gif')

  // extraDeps 必须跟着 loadedImage（是否有真的 <Image> 在渲染），不能用 hasRealImage：
  // hasRealImage 在 element.content 一变成真实图片时就同步变 true，但那一刻
  // <Rect> -> <Image> 的节点类型切换还没发生——切换要等 img.onload 异步完成、
  // loadedImage 变成非 null 才真正触发。如果这里跟着 hasRealImage，等真正切换
  // 节点类型那一次渲染，hasRealImage 早已经是 true、值没有变化，effect 依赖
  // 数组不变，React 就不会重新执行，Transformer 会一直绑定在已经被卸载/销毁的
  // 旧 <Rect> 节点上——这正是"选中框跟图片对不上、像是残留的另一层"这个 bug
  // 的根因。loadedImage !== null 才是跟 Rect/Image 切换时机严格同步的信号。
  useTransformable(isEditMode && isSelected, shapeRef, trRef, [loadedImage !== null])
  const { handleDragMove, handleDragEnd, handleTransformEnd } = useDragTransformHandlers(
    element,
    elements,
    stageSize,
    shapeRef,
    onChange,
    onInteractionUpdate,
  )

  useEffect(() => {
    if (!hasRealImage) {
      setLoadedImage(null)
      return
    }
    const img = new window.Image()
    img.onload = () => setLoadedImage(img)
    // GIF 动画能否继续播放，跟这个 <img> 有没有真的挂在文档里持续渲染有关——
    // 保守起见，这里让它挂进 DOM（用 opacity:0 + fixed 定位藏起来，不占布局、
    // 不可见，但仍然算"在正常渲染"，不是 display:none/尺寸退化到 0 那种会被
    // 浏览器判定为"不需要继续播放"而暂停解码的离屏状态），再配合下面的动画
    // 循环 effect 不断把它重新画到 Konva 画布上，两者配合让画布里的 GIF
    // 跟着一起动。非 GIF 的普通图片不需要挂载，一直用脱离文档的 Image 对象
    // 即可，避免无意义地占用 DOM 节点。
    //
    // 验证说明：已经确认过整条链路里"GIF 文件本身没有被压缩流程拍扁、
    // 解码出来的第一帧色值完全正确"（见 imageProcessing.ts 顶部注释）；
    // 完整的"画布上肉眼可见地循环播放后续帧"这一步，在当前开发用的自动化
    // 预览环境里没能拿到确定性的验证结果（这个环境对程序动态插入的 <img>
    // 似乎不会推进动画帧，即便是完全可见、不做任何隐藏处理的最简单 <img>
    // 标签也是一样，但直接整页跳转到同一个 GIF 文件时动画是正常的——这更
    // 像是预览环境本身对嵌入型动图的限制，不是这里的实现有问题）。这里采用
    // 的"挂载 DOM + 持续重绘"是 canvas 播放 GIF 的标准通用做法，建议下载
    // 到真实浏览器里用一张动图再肉眼确认一遍。
    const isGif = element.content.startsWith('data:image/gif')
    if (isGif) {
      img.style.position = 'fixed'
      img.style.left = '0'
      img.style.top = '0'
      img.style.opacity = '0'
      img.style.pointerEvents = 'none'
      img.style.zIndex = '-1'
      document.body.appendChild(img)
    }
    img.src = element.content
    return () => {
      img.onload = null
      if (isGif && img.parentNode === document.body) document.body.removeChild(img)
    }
  }, [hasRealImage, element.content])

  // Konva 把图片画到 <canvas> 上时只是把当时那一帧 blit 上去，不会像
  // <img>/CSS 背景那样自己动——即便上面那个挂在 DOM 里的 <img> 本身仍在
  // 按 GIF 自带的帧间隔持续解码播放，画布上也只会停在第一次绘制的那一帧，
  // 除非有人不断重新 drawImage。这里用 requestAnimationFrame 循环反复触发
  // 所在 Layer 的 batchDraw，让画布跟着已经在播放的 <img> 一起动起来；
  // 只在真的是动图时才开这个循环，避免给普通静态图片、静态背景元素这类
  // 完全不需要持续重绘的场景平白增加渲染开销。切到别的标签页时
  // document.hidden 为 true，跳过重绘节省性能，标签页切回来自动恢复。
  useEffect(() => {
    if (!isAnimatedGif || !loadedImage) return
    const layer = shapeRef.current?.getLayer()
    if (!layer) return
    let rafId: number
    const tick = () => {
      if (!document.hidden) layer.batchDraw()
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [isAnimatedGif, loadedImage])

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
      {loadedImage ? (
        <KonvaImage ref={shapeRef as React.RefObject<Konva.Image>} image={loadedImage} {...commonProps} />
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
            reportTransformGuides(element.id, newBox, elements, stageSize, onInteractionUpdate)
            return newBox
          }}
        />
      )}
    </>
  )
}
