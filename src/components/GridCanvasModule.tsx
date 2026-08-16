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
  /**
   * 是否撑满父容器高度。在 react-grid-layout 的网格项里必须是 true——网格项
   * 的高度由 RGL 按行数算好写在内联样式上，模块要填满它。窄屏纵向堆叠时
   * （第六轮）没有外部给定高度，必须是 false，让模块按内容自然撑开，
   * 否则 `h-full` 在一个高度 auto 的父节点里会解析成 0，模块直接不可见。
   */
  fillHeight?: boolean
}

export default function GridCanvasModule({
  moduleId,
  contentKind,
  seed,
  label,
  onSave,
  isEditMode,
  fillHeight = true,
}: GridCanvasModuleProps) {
  return (
    <div
      // module-card 负责卡片底色（可调透明度 + 毛玻璃，见 index.css）。
      // 注意这里**去掉了** bg-surface：那是个不透明底色，留着会盖住
      // module-card 用 color-mix 算出来的半透明色，透明度调了也看不出变化。
      // 毛玻璃/文字描边这两个开关挂在 <html> 上（App 统一写），卡片只管带上
      // 这个 class——七个模块不用逐个透传"当前透明度是多少"。
      className={`module-card flex w-full flex-col overflow-hidden rounded-lg border border-line shadow-sm ${
        fillHeight ? 'h-full' : ''
      }`}
    >
      {/* 访客浏览模式下这条手柄条不再是拖拽入口（外层 GridLayout 也已经
          isDraggable={false}），去掉 ⠿ 图标和 cursor-move，避免视觉上暗示
          "这个能拖"这个实际不存在的能力 */}
      <div
        // 标签条文字用 text-ink（主文字色）而不是 text-ink-soft（次要文字色）：
        // 它是这个模块的标题——访客靠它知道"这块是项目还是教育经历"，不是
        // 装饰性的辅助说明。真机复测时反馈 dark 模式下这行字偏暗不易读；
        // 实测 text-ink-soft 在这里是 6.78:1（其实已经过了 4.5:1 的线），
        // 换成 text-ink 之后 12.29:1，作为标题也更合适。
        className={`grid-drag-handle module-card-header flex-none select-none border-b border-line px-2 py-1 text-xs text-ink ${
          isEditMode ? 'cursor-move' : ''
        }`}
      >
        {isEditMode ? `⠿ ${label}` : label}
      </div>
      <div className={`min-w-0 ${fillHeight ? 'min-h-0 flex-1' : ''}`}>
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
