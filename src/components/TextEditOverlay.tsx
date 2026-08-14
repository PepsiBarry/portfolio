import type { CanvasElement } from '../types'

/**
 * 双击文字元素进入编辑时，用这个 HTML 覆盖层接管显示与交互（字号输入框 +
 * 内容文本域），替代 Konva 节点本身——原生 textarea 比在 canvas 里自己做
 * 一个文字输入控件简单可靠得多（光标、选区、输入法这些浏览器都是免费的）。
 * 从 CanvasModule.tsx 拆出来单独成文件（第七轮代码整理）。
 *
 * 定位坐标（left/top）直接用 editingElement.x/y，是因为这层覆盖层被放在
 * CanvasModule 里那个跟 Stage 共享同一个 CSS transform: scale() 的容器内，
 * 坐标系跟 Stage 内部坐标 1:1 对齐，不需要额外换算——见 CanvasModule.tsx
 * 里这个组件的调用处的注释。
 */
interface TextEditOverlayProps {
  editingElement: CanvasElement
  overlayRef: React.RefObject<HTMLDivElement>
  onChange: (patch: Partial<CanvasElement>) => void
}

export default function TextEditOverlay({ editingElement, overlayRef, onChange }: TextEditOverlayProps) {
  return (
    <div
      ref={overlayRef}
      className="absolute flex flex-col gap-1"
      style={{
        left: editingElement.x,
        top: editingElement.y,
        width: Math.max(editingElement.width, 120),
      }}
    >
      <input
        type="number"
        min={8}
        max={96}
        value={editingElement.fontSize ?? 20}
        onChange={(e) =>
          onChange({
            fontSize: Number(e.target.value) || 1,
          })
        }
        className="w-16 rounded border border-blue-400 px-1 text-xs"
        title="字号"
      />
      <textarea
        autoFocus
        value={editingElement.content}
        onChange={(e) => onChange({ content: e.target.value })}
        style={{
          width: Math.max(editingElement.width, 120),
          height: Math.max(editingElement.height, 40),
          fontSize: editingElement.fontSize ?? 20,
        }}
        className="resize-none rounded border border-blue-400 bg-white p-1 leading-tight outline-none"
      />
    </div>
  )
}
