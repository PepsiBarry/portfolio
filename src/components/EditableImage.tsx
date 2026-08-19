import { useEffect, useRef, useState } from 'react'
import { Rect, Text, Image as KonvaImage } from 'react-konva'
import type Konva from 'konva'
import { PLACEHOLDER_IMAGE_CONTENT } from '../types'
import { useNodeRegistration, setStageCursor, useDragTransformHandlers } from './canvasElementHooks'
import { decodeGifFrames, releaseGifFrames, playGifFrames, type GifFrame } from '../gifPlayback'
import type { EditableElementProps } from './EditableText'
import { useCanvasColors } from '../canvasTheme'

/**
 * 画布里的图片元素。从 CanvasModule.tsx 拆出来单独成文件（第七轮代码整理）。
 * Transformer 由 CanvasModule 统一渲染（多选需要一个 Transformer 挂多个
 * 节点），这里只把自己的 Konva 节点上报上去。
 */

interface EditableImageProps extends EditableElementProps {
  onRequestImagePick: () => void
}

export default function EditableImage({
  element,
  elements,
  stageSize,
  isEditMode,
  onSelect,
  onRequestImagePick,
  onChange,
  onNodeRef,
  onInteractionUpdate,
  isMultiSelected,
  onGroupDragEnd,
}: EditableImageProps) {
  const colors = useCanvasColors()
  const shapeRef = useRef<Konva.Rect | Konva.Image>(null)
  // 画到 Konva Image 节点上的图源：静态图是 HTMLImageElement，动图是当前帧的
  // ImageBitmap（两者都属于 CanvasImageSource，Konva 都能直接画）
  const [displayImage, setDisplayImage] = useState<CanvasImageSource | null>(null)
  /** 图片地址失效/数据损坏（第八轮 8-5）。跟"还没选图"是两回事，UI 上要能区分 */
  const [loadFailed, setLoadFailed] = useState(false)
  const hasRealImage = element.content !== PLACEHOLDER_IMAGE_CONTENT
  // GIF 走原样读取（不经 canvas 重编码，见 imageProcessing.ts），data URL 前缀
  // 能可靠反映这一点。用来决定要不要尝试逐帧解码播放。
  const isGif = hasRealImage && element.content.startsWith('data:image/gif')

  // 额外依赖必须跟着 displayImage（是否有真的 <Image> 在渲染），不能用 hasRealImage：
  // hasRealImage 在 element.content 一变成真实图片时就同步变 true，但那一刻
  // <Rect> -> <Image> 的节点类型切换还没发生——切换要等图片异步加载完、
  // displayImage 变成非 null 才真正触发。如果这里跟着 hasRealImage，等真正切换
  // 节点类型那一次渲染，hasRealImage 早已经是 true、值没有变化，effect 依赖
  // 数组不变，React 就不会重新执行，共用的 Transformer 会一直绑定在已经被
  // 卸载/销毁的旧 <Rect> 节点上——这正是"选中框跟图片对不上、像是残留的另
  // 一层"这个 bug 的根因。displayImage !== null 才是跟 Rect/Image 切换时机
  // 严格同步的信号。
  useNodeRegistration(element.id, shapeRef, onNodeRef, displayImage !== null)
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
      setLoadFailed(false)
      return
    }
    // 换图时先清掉上一张的失败标记，否则新图还在加载就先挂着"加载失败"
    setLoadFailed(false)

    // 这一轮 effect 是否已经作废（内容切换/组件卸载）。异步流程每一步之后都要
    // 检查，避免上一张图片的解码结果覆盖掉新图片
    let cancelled = false
    let stopPlayback: (() => void) | null = null
    let frames: GifFrame[] | null = null

    const loadStatic = () => {
      const img = new window.Image()
      // decoding='async' 让解码在主线程之外进行（第七轮）。首屏可能同时有
      // 七个模块、每个模块几张 base64 大图，同步解码会把主线程占住、首屏
      // 明显卡一下。这不改变"什么时候开始加载"，只是不阻塞主线程。
      img.decoding = 'async'
      img.onload = () => {
        if (!cancelled) setDisplayImage(img)
      }
      // 图片地址失效/数据损坏：退回占位框 + 标记失败（第八轮 8-5），
      // 由渲染层画成虚线框 + "图片加载失败"，不显示浏览器的破图图标
      img.onerror = () => {
        if (cancelled) return
        setDisplayImage(null)
        setLoadFailed(true)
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

  const handleClick = (shiftKey: boolean) => {
    // 访客浏览模式下点击图片不做任何事——不选中、更不弹文件选择框
    if (!isEditMode) return
    onSelect(shiftKey)
    // 仅在还是占位色块时，点击才直接弹出文件选择；已经有真实图片后，
    // 单击只做选中，双击才重新换图——避免每次想选中/拖动图片都弹系统对话框。
    // Shift+点击是"加选到多选"的手势，这时不该弹文件选择框打断多选操作
    if (!hasRealImage && !shiftKey) onRequestImagePick()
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
    onClick: (e: Konva.KonvaEventObject<MouseEvent>) => handleClick(e.evt.shiftKey),
    onTap: () => handleClick(false),
    onDblClick: handleDblClick,
    onDblTap: handleDblClick,
    onMouseEnter: isEditMode
      ? (e: Konva.KonvaEventObject<MouseEvent>) => setStageCursor(e, 'move')
      : undefined,
    onMouseLeave: isEditMode
      ? (e: Konva.KonvaEventObject<MouseEvent>) => setStageCursor(e, 'default')
      : undefined,
    // 多选时整组联动由 Konva Transformer 自己负责（见 CanvasModule 里
    // handleGroupDragEnd 的注释），这里必须什么都不做——自己再动一次会让
    // 非拖拽元素移动两倍距离
    onDragMove: isEditMode && !isMultiSelected ? handleDragMove : undefined,
    onDragEnd: isEditMode
      ? (e: Konva.KonvaEventObject<DragEvent>) => (isMultiSelected ? onGroupDragEnd() : handleDragEnd(e))
      : undefined,
    onTransformEnd: isEditMode ? handleTransformEnd : undefined,
  }

  return (
    <>
      {displayImage ? (
        <KonvaImage ref={shapeRef as React.RefObject<Konva.Image>} image={displayImage} {...commonProps} />
      ) : (
        <Rect
          ref={shapeRef as React.RefObject<Konva.Rect>}
          fill={colors.placeholderFill}
          stroke={colors.placeholderStroke}
          strokeWidth={1}
          // 加载失败时用虚线框跟"还没选图的占位块"区分开（第八轮 8-5）：
          // 两者的视觉差别必须存在，否则站主看到一个普通占位块只会以为
          // "这里还没放图"，不会意识到图其实丢了
          dash={loadFailed ? [4, 4] : undefined}
          // 头像类小组件（第十六轮）：占位块按外接圆画，提示"这里放一张头像"。
          // 真实图片是否显示成圆形取决于图片本身有没有透明通道（比如用外置
          // 编辑器的圆形裁切），这里只处理"还没换图"这一种状态。
          cornerRadius={element.imageShape === 'circle' ? Math.min(element.width, element.height) / 2 : 0}
          {...commonProps}
        />
      )}
      {/* 失败时在框中间写一行小字。不弹窗、不报错——一张图挂了不该打断
          访客看作品集，但也不能让人以为这里本来就是空的 */}
      {loadFailed && (
        <Text
          x={element.x}
          y={element.y + element.height / 2 - 7}
          width={element.width}
          height={element.height}
          text="图片加载失败"
          fontSize={12}
          align="center"
          fill={colors.textDefault}
          listening={false}
        />
      )}
    </>
  )
}
