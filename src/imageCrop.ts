/**
 * 图片裁切的纯几何/canvas 计算，不依赖任何 UI 框架，方便单独推理和复用。
 * 被 src/components/ImageCropModal.tsx 使用；坐标系统一说明见下面每个函数
 * 的注释——核心原则是"交互层用的是屏幕显示像素，真正裁切用的是图片的
 * 原始像素"，两者只用一个 displayScale 换算，避免大图缩小显示后裁出来
 * 的反而是模糊的低分辨率结果。
 */

export type CropShape = 'circle' | 'square' | 'rect' | 'polygon'

/** 圆形/正方形/矩形三种预设共用的裁切框，坐标单位是"旋转后的原图"的原始像素 */
export interface CropBox {
  x: number
  y: number
  width: number
  height: number
}

/** 任意形状模式下用户描出的闭合多边形顶点，坐标单位同上 */
export type CropPolygon = { x: number; y: number }[]

/** 预览/交互区域允许的最大显示尺寸（css px），实际裁切精度不受这个限制——
 *  这只是给用户操作用的取景框大小，最终输出永远基于原图原始分辨率计算 */
export const CROP_DISPLAY_MAX_SIZE = 360

/**
 * 把原图旋转 rotationDeg（0/90/180/270）之后画到一个新 canvas 上，尺寸跟着
 * 旋转角度自动交换宽高（90/270 时）。90 度旋转按钮只需要这四个角度，不需要
 * 任意角度的插值/裁边逻辑，实现上比自由角度旋转简单得多。
 */
export function buildRotatedCanvas(img: HTMLImageElement, rotationDeg: number): HTMLCanvasElement {
  const normalized = ((rotationDeg % 360) + 360) % 360
  const swapDims = normalized === 90 || normalized === 270
  const w = swapDims ? img.naturalHeight : img.naturalWidth
  const h = swapDims ? img.naturalWidth : img.naturalHeight
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  ctx.translate(w / 2, h / 2)
  ctx.rotate((normalized * Math.PI) / 180)
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2)
  return canvas
}

/** 旋转后源图适配 CROP_DISPLAY_MAX_SIZE 取景框的显示比例：只缩小不放大，
 *  避免小图被硬拉伸导致取景框反而更难精细操作——放大预览用 CSS 处理即可 */
export function computeDisplayScale(sourceWidth: number, sourceHeight: number): number {
  return Math.min(CROP_DISPLAY_MAX_SIZE / sourceWidth, CROP_DISPLAY_MAX_SIZE / sourceHeight, 1)
}

/** 圆形/正方形默认裁切框：以源图中心为中心的正方形，边长取宽高中较小值的 80% */
export function defaultSquareBox(sourceWidth: number, sourceHeight: number): CropBox {
  const size = Math.min(sourceWidth, sourceHeight) * 0.8
  return { x: (sourceWidth - size) / 2, y: (sourceHeight - size) / 2, width: size, height: size }
}

/** 矩形默认裁切框：以源图中心为中心，宽高各取 80% */
export function defaultRectBox(sourceWidth: number, sourceHeight: number): CropBox {
  const width = sourceWidth * 0.8
  const height = sourceHeight * 0.8
  return { x: (sourceWidth - width) / 2, y: (sourceHeight - height) / 2, width, height }
}

/** 把裁切框限制在源图范围内，防止拖拽/缩放把框拖出图片边界 */
export function clampBox(box: CropBox, sourceWidth: number, sourceHeight: number): CropBox {
  const width = Math.min(Math.max(box.width, 10), sourceWidth)
  const height = Math.min(Math.max(box.height, 10), sourceHeight)
  const x = Math.min(Math.max(box.x, 0), sourceWidth - width)
  const y = Math.min(Math.max(box.y, 0), sourceHeight - height)
  return { x, y, width, height }
}

/**
 * 圆形/正方形专用的裁切框限制：宽高必须永远相等，不能像 clampBox 那样
 * 各自独立夹到源图边界——源图不是正方形时（比如很宽的横图），普通 clampBox
 * 会把 width 和 height 分别夹到不同的上限，夹完两边就不相等了，圆形/正方形
 * 的约束反而在拖到边界时被打破。这里统一用一个边长（不超过源图较短的那条
 * 边）来夹，宽高永远保持一致。
 */
export function clampSquareBox(box: CropBox, sourceWidth: number, sourceHeight: number): CropBox {
  const maxSize = Math.min(sourceWidth, sourceHeight)
  const size = Math.min(Math.max(box.width, 10), maxSize)
  const x = Math.min(Math.max(box.x, 0), sourceWidth - size)
  const y = Math.min(Math.max(box.y, 0), sourceHeight - size)
  return { x, y, width: size, height: size }
}

/**
 * 渲染最终裁切结果：圆形/正方形/矩形按 box 直接裁一块矩形区域（圆形额外
 * 加一个圆形裁切路径，裁切框以外的部分保持透明）；任意形状按 polygon 的
 * 包围盒裁一块矩形画布，再用多边形路径裁出实际形状，多边形以外部分透明。
 * 统一输出 PNG（保留透明通道），交给调用方再走 processImageFile 的通用
 * 压缩流程——圆形/多边形的透明背景如果被转成 JPEG 会被拍成黑底，所以这里
 * 不自己做格式转换，全部走 PNG，由 processImageFile 按它自己的规则处理。
 */
export function renderCrop(
  source: HTMLCanvasElement,
  shape: CropShape,
  box: CropBox | null,
  polygon: CropPolygon | null,
): HTMLCanvasElement {
  const output = document.createElement('canvas')

  if (shape === 'polygon' && polygon && polygon.length >= 3) {
    const xs = polygon.map((p) => p.x)
    const ys = polygon.map((p) => p.y)
    const minX = Math.min(...xs)
    const minY = Math.min(...ys)
    const maxX = Math.max(...xs)
    const maxY = Math.max(...ys)
    const width = Math.max(1, maxX - minX)
    const height = Math.max(1, maxY - minY)
    output.width = width
    output.height = height
    const ctx = output.getContext('2d')
    if (!ctx) return output
    ctx.save()
    ctx.beginPath()
    polygon.forEach((p, i) => {
      const x = p.x - minX
      const y = p.y - minY
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.closePath()
    ctx.clip()
    ctx.drawImage(source, -minX, -minY)
    ctx.restore()
    return output
  }

  if (!box) return output
  output.width = Math.round(box.width)
  output.height = Math.round(box.height)
  const ctx = output.getContext('2d')
  if (!ctx) return output
  ctx.save()
  if (shape === 'circle') {
    const r = Math.min(box.width, box.height) / 2
    ctx.beginPath()
    ctx.arc(box.width / 2, box.height / 2, r, 0, Math.PI * 2)
    ctx.closePath()
    ctx.clip()
  }
  ctx.drawImage(source, -box.x, -box.y)
  ctx.restore()
  return output
}
