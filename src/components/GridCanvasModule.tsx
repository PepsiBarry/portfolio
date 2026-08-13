import CanvasModule from './CanvasModule'
import type { CanvasElement, ContentKind, ContentSeed } from '../types'

/**
 * react-grid-layout 网格项里承载 CanvasModule 的外壳。
 *
 * 内外两层拖拽事件隔离的做法：外层 <GridLayout> 配置了
 * draggableHandle=".grid-drag-handle"——这是一个"白名单"选择器，
 * react-grid-layout 只允许从匹配这个选择器的元素上发起拖拽来移动网格项，
 * 别处一律不响应。所以只要把这条手柄做成模块里唯一带有
 * .grid-drag-handle 的元素，下面 CanvasModule 的整片区域（画布、
 * 工具栏按钮、锁定比例勾选框……不管以后内部再加什么新交互）就永远
 * 不需要额外处理，天然不会被外层"抢"走鼠标事件。
 * 比起"黑名单"式的 draggableCancel，这里不用惦记着给每个新增的内部
 * 交互元素都补一个 cancel class，更简单也更不容易漏。
 *
 * 网格项右下角的缩放手柄是 react-grid-layout/react-resizable 自己渲染
 * 的独立 DOM 节点，直接叠在网格项右下角，跟上面的拖拽白名单机制无关，
 * 不需要额外处理。缩放网格项时，CanvasModule 内部的 ResizeObserver 会
 * 测量到新的容器尺寸并同步调整 Konva Stage 的大小。
 */
interface GridCanvasModuleProps {
  moduleId: string
  contentKind: ContentKind
  seed: ContentSeed
  /** 拖拽手柄条上显示的模块标签，由调用方（App.tsx）根据内容类型/种子数据算好传入 */
  label: string
  /** 点击"保存"时把当前画布内容上报给上层（App.tsx），供"导出配置"使用 */
  onSave: (elements: CanvasElement[]) => void
  /** 站主编辑模式（?edit=1）还是访客浏览模式，透传给 CanvasModule，也控制这里拖拽手柄条自己的视觉提示 */
  isEditMode: boolean
}

export default function GridCanvasModule({
  moduleId,
  contentKind,
  seed,
  label,
  onSave,
  isEditMode,
}: GridCanvasModuleProps) {
  return (
    <div className="flex h-full w-full flex-col overflow-hidden rounded-lg border border-gray-300 bg-white shadow-sm">
      {/* 访客浏览模式下这条手柄条不再是拖拽入口（外层 GridLayout 也已经
          isDraggable={false}），去掉 ⠿ 图标和 cursor-move，避免视觉上暗示
          "这个能拖"这个实际不存在的能力 */}
      <div
        className={`grid-drag-handle flex-none select-none border-b border-gray-200 bg-gray-50 px-2 py-1 text-xs text-gray-500 ${
          isEditMode ? 'cursor-move' : ''
        }`}
      >
        {isEditMode ? `⠿ ${label}` : label}
      </div>
      <div className="min-h-0 min-w-0 flex-1">
        <CanvasModule
          moduleId={moduleId}
          contentKind={contentKind}
          seed={seed}
          onSave={onSave}
          isEditMode={isEditMode}
        />
      </div>
    </div>
  )
}
