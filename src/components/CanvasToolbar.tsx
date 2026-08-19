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
  /** 修改选中文字的颜色。传 undefined = 删掉字段 = 回到'跟随主题' */
  onChangeColor: (color: string | undefined) => void
  /** 调整选中文字字号；限制留在调用方，工具栏只提供明确的输入入口 */
  onChangeFontSize: (fontSize: number) => void
  /** 当前主题下的默认文字色，取色器在'未指定'状态时显示它作为起点 */
  currentThemeTextColor: string
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
  /** 删除当前选中的一个或多个文字/图片元素；由外置编辑器触发 */
  onDeleteSelected: () => void
  selectedCount: number
}

export default function CanvasToolbar({
  compressionToast,
  onAddText,
  onAddImage,
  selectedElement,
  onChangeLockAspectRatio,
  onChangeAlt,
  onChangeColor,
  onChangeFontSize,
  currentThemeTextColor,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onDeleteSelected,
  selectedCount,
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
        <button
          type="button"
          onClick={onDeleteSelected}
          disabled={selectedCount === 0}
          className="min-h-[44px] rounded border border-danger px-2 py-1 text-xs text-danger hover:bg-danger-soft disabled:opacity-40 disabled:hover:bg-transparent"
        >
          删除选中项
        </button>
      </div>
      {/*
        选中文字元素时的取色器。

        这一格补的是第五轮留下的半截工程：那一轮定好了"`color` 字段存不存在
        就是用户有没有显式指定过颜色"这条规则，也写好了渲染逻辑，但**没有
        任何 UI 能设置它**——所以在此之前所有文字都只能走"跟随主题"分支，
        那半套数据模型形同虚设。

        "跟随主题"按钮做的是**删掉字段**（传 undefined），不是"设成某个
        默认色"——只有删掉字段才能回到"未指定"状态，设成 #1f2937 会被当成
        用户显式选了深灰，dark 模式下就永远是深灰了。这是那条规则最容易
        用错的地方，所以按钮和 handler 都单独走一条路径。
      */}
      {selectedElement?.type === 'text' && (
        <div className="flex min-h-[44px] flex-none flex-wrap items-center gap-2 text-xs text-ink-soft">
          <label className="flex items-center gap-1.5">
            <span>字号</span>
            <input
              type="number"
              min="10"
              max="72"
              value={selectedElement.fontSize}
              onChange={(e) => onChangeFontSize(Number(e.target.value))}
              className="h-8 w-14 rounded border border-line bg-surface px-1 text-xs text-ink"
              title="10 到 72 像素；只影响选中的文字"
            />
          </label>
          <label className="flex items-center gap-1.5">
            <span>文字颜色</span>
            <input
              type="color"
              value={selectedElement.color ?? currentThemeTextColor}
              onChange={(e) => onChangeColor(e.target.value)}
              className="h-8 w-10 cursor-pointer rounded border border-line bg-surface p-0.5"
              title="选一个固定颜色。选了之后这段文字不再跟随深浅色主题"
            />
          </label>
          {selectedElement.color ? (
            <button
              type="button"
              onClick={() => onChangeColor(undefined)}
              className="min-h-[44px] rounded border border-line-strong px-2 py-1 hover:bg-elevated"
              title="回到跟随主题：浅色模式下是深色字，深色模式下是浅色字"
            >
              ↺ 跟随主题
            </button>
          ) : (
            <span className="text-ink-muted">当前跟随主题</span>
          )}
        </div>
      )}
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
