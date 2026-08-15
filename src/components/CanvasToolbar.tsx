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
  /** 修改选中图片的替代文本（第九轮 9-6） */
  onChangeAlt: (alt: string) => void
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
}

export default function CanvasToolbar({
  compressionToast,
  onAddText,
  onAddImage,
  selectedElement,
  onChangeLockAspectRatio,
  onChangeAlt,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
}: CanvasToolbarProps) {
  return (
    <>
      <div className="flex-none text-xs text-ink-soft">
        拖拽移动 / 四角拖拽缩放 / 双击文字进入编辑，Ctrl+Z 撤销，改完点击"保存"
      </div>
      {/* 压缩前后对比提示，选图/裁切确认之后短暂出现——不是黑箱操作，
          让用户知道图片体积发生了什么变化（第五轮） */}
      {compressionToast && <div className="flex-none text-xs text-success">{compressionToast}</div>}
      {/* flex-wrap：窄屏下按钮排不下一整行时自动换行，而不是被截断或挤出模块边界
          （第四轮响应式要求的"编辑工具栏在窄屏下不被裁切"）；min-h-[44px]
          保证触屏下不小于通用最小可点击尺寸（UX_REVIEW.md F7） */}
      <div className="flex flex-none flex-wrap gap-2">
        <button
          type="button"
          onClick={onAddText}
          className="min-h-[44px] rounded border border-line-strong px-2 py-1 text-xs hover:bg-elevated"
        >
          + 添加文字
        </button>
        <button
          type="button"
          onClick={onAddImage}
          className="min-h-[44px] rounded border border-line-strong px-2 py-1 text-xs hover:bg-elevated"
        >
          + 添加图片
        </button>
        {/* 撤销/重做：键盘快捷键之外再给一组按钮，触屏设备上没有 Ctrl 键，
            没有按钮就完全用不了这个功能 */}
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="撤销（Ctrl+Z）"
          aria-label="撤销"
          className="min-h-[44px] rounded border border-line-strong px-2 py-1 text-xs hover:bg-elevated disabled:opacity-40 disabled:hover:bg-transparent"
        >
          ↶ 撤销
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title="重做（Ctrl+Shift+Z / Ctrl+Y）"
          aria-label="重做"
          className="min-h-[44px] rounded border border-line-strong px-2 py-1 text-xs hover:bg-elevated disabled:opacity-40 disabled:hover:bg-transparent"
        >
          ↷ 重做
        </button>
      </div>
      {/* 只对当前选中的图片元素生效；文字框不需要这个选项，选中文字时这里不显示任何东西。
          min-h-[44px] + 整个 label 可点击（不止原生 checkbox 那一小块）扩大触控区域 */}
      {selectedElement?.type === 'image' && (
        <>
          <label className="flex min-h-[44px] flex-none items-center gap-1.5 text-xs text-ink-soft">
            <input
              type="checkbox"
              checked={selectedElement.lockAspectRatio ?? true}
              onChange={(e) => onChangeLockAspectRatio(e.target.checked)}
              className="h-4 w-4"
            />
            锁定比例（缩放图片时保持宽高比）
          </label>
          {/* 图片替代文本（第九轮 9-6）。Konva 画出来的画布对读屏软件和搜索
              引擎都是一片空白位图，填了这里，访客模式才会有对应的文字替代
              （见 CanvasModule 里那段 .sr-only 的说明） */}
          <label className="flex min-h-[44px] flex-none items-center gap-1.5 text-xs text-ink-soft">
            <span className="flex-none">图片描述</span>
            <input
              type="text"
              value={selectedElement.alt ?? ''}
              onChange={(e) => onChangeAlt(e.target.value)}
              placeholder="给读屏软件看的一句话，比如：项目首页截图"
              className="min-w-0 flex-1 rounded border border-line px-1.5 py-1 text-xs text-ink placeholder:text-ink-muted"
            />
          </label>
        </>
      )}
    </>
  )
}
