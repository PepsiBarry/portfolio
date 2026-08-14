import type { CanvasElement } from '../types'

/**
 * 编辑模式下画布区域上方的工具栏：操作提示文案、压缩前后对比提示、
 * "+ 添加文字"/"+ 添加图片"按钮、选中图片时的"锁定比例"勾选框。
 * 从 CanvasModule.tsx 拆出来单独成文件（第七轮代码整理）。
 */
interface CanvasToolbarProps {
  compressionToast: string | null
  onAddText: () => void
  onAddImage: () => void
  /** 当前选中的元素；只有选中图片时才显示"锁定比例"这一行 */
  selectedElement: CanvasElement | null
  onChangeLockAspectRatio: (locked: boolean) => void
}

export default function CanvasToolbar({
  compressionToast,
  onAddText,
  onAddImage,
  selectedElement,
  onChangeLockAspectRatio,
}: CanvasToolbarProps) {
  return (
    <>
      <div className="flex-none text-xs text-gray-500">
        拖拽移动 / 四角拖拽缩放 / 双击文字进入编辑，改完点击"保存"
      </div>
      {/* 压缩前后对比提示，选图/裁切确认之后短暂出现——不是黑箱操作，
          让用户知道图片体积发生了什么变化（第五轮） */}
      {compressionToast && <div className="flex-none text-xs text-emerald-600">{compressionToast}</div>}
      {/* flex-wrap：窄屏下按钮排不下一整行时自动换行，而不是被截断或挤出模块边界
          （第四轮响应式要求的"编辑工具栏在窄屏下不被裁切"）；min-h-[44px]
          保证触屏下不小于通用最小可点击尺寸（UX_REVIEW.md F7） */}
      <div className="flex flex-none flex-wrap gap-2">
        <button
          type="button"
          onClick={onAddText}
          className="min-h-[44px] rounded border border-gray-400 px-2 py-1 text-xs hover:bg-gray-100"
        >
          + 添加文字
        </button>
        <button
          type="button"
          onClick={onAddImage}
          className="min-h-[44px] rounded border border-gray-400 px-2 py-1 text-xs hover:bg-gray-100"
        >
          + 添加图片
        </button>
      </div>
      {/* 只对当前选中的图片元素生效；文字框不需要这个选项，选中文字时这里不显示任何东西。
          min-h-[44px] + 整个 label 可点击（不止原生 checkbox 那一小块）扩大触控区域 */}
      {selectedElement?.type === 'image' && (
        <label className="flex min-h-[44px] flex-none items-center gap-1.5 text-xs text-gray-600">
          <input
            type="checkbox"
            checked={selectedElement.lockAspectRatio ?? true}
            onChange={(e) => onChangeLockAspectRatio(e.target.checked)}
            className="h-4 w-4"
          />
          锁定比例（缩放图片时保持宽高比）
        </label>
      )}
    </>
  )
}
