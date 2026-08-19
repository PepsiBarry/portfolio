/**
 * 用 Canvas 2D 的 `measureText` 量文字像素宽度（第十五轮，学位信息横排
 * 布局用——"一等荣誉学位 ⓘ Overall 76.32%" 这一行要把图标和分数接在标签
 * 后面，不能靠猜字宽写死偏移量）。
 *
 * 复用同一个离屏 canvas 上下文，避免每次测量都新建一块 canvas。字体族用
 * 'Arial'，跟 Konva `Text` 节点没显式设置 `fontFamily` 时的默认值一致——
 * 两边用同一个字体测量/渲染，量出来的宽度才跟实际画出来的宽度对得上。
 * 中文字符 Arial 里没有对应字形，浏览器会退回系统默认中文字体，这个退回
 * 行为在 measureText 和 Konva 的 canvas 渲染里是同一套机制，量出来的宽度
 * 仍然可信。
 */

let measureCtx: CanvasRenderingContext2D | null | undefined

function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (measureCtx !== undefined) return measureCtx
  if (typeof document === 'undefined') {
    measureCtx = null
    return null
  }
  measureCtx = document.createElement('canvas').getContext('2d')
  return measureCtx
}

/** 粗略估算：没有 canvas 环境时的兜底（SSR/测试），按半个字号宽一个字符估 */
function roughEstimate(text: string, fontSize: number): number {
  return text.length * fontSize * 0.6
}

export function measureTextWidth(text: string, fontSize: number, bold = false): number {
  const ctx = getMeasureCtx()
  if (!ctx) return roughEstimate(text, fontSize)
  ctx.font = `${bold ? 'bold ' : ''}${fontSize}px Arial`
  return ctx.measureText(text).width
}
