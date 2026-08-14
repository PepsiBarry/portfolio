import { useRef, useState } from 'react'
import { processImageFile } from '../imageProcessing'
import ImageCropModal from './ImageCropModal'
import type { ProfileBackground } from '../types'

/**
 * "更换背景"面板：编辑模式下点击顶部"更换背景"按钮弹出。只做两件事——
 * 选一个预设纯色，或者上传一张图片当背景。按需求明确的范围边界，本轮
 * 不做完整的颜色选择器（只给 8 个预设色块点选），也不做动态背景（视频/
 * 动画），这两点都是有意的简化，不是遗漏。
 *
 * 没有做"点击面板外关闭"，只给了一个明确的"关闭"按钮——不需要额外的
 * document 级点击监听，面板本身内容也很少，够用。
 */

/** 8 个预设背景色，覆盖浅色/深色/几个常见强调色，不做完整调色板 */
const PRESET_COLORS = [
  '#ffffff',
  '#f5f5f5',
  '#0f172a',
  '#1e3a8a',
  '#166534',
  '#7c2d12',
  '#581c87',
  '#fef3c7',
]

interface BackgroundPickerProps {
  background: ProfileBackground
  onChange: (background: ProfileBackground) => void
  onClose: () => void
}

export default function BackgroundPicker({ background, onChange, onClose }: BackgroundPickerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  // 跟 CanvasModule 的图片元素共用同一个裁切面板组件（src/components/ImageCropModal.tsx），
  // 不重复实现；背景图选完先裁切，确认之后才真正写进 background
  const [cropFile, setCropFile] = useState<File | null>(null)

  const applyBackgroundImage = (file: File) => {
    // 复用画布图片元素同一套压缩逻辑：校验大小、等比缩放到最长边 1200px；
    // GIF 会在内部被识别出来跳过压缩，原样保留动画
    processImageFile(file)
      .then((dataUrl) => onChange({ type: 'image', value: dataUrl }))
      .catch((err) => {
        console.warn('[BackgroundPicker] 背景图片处理失败:', err)
        window.alert(err instanceof Error && err.message ? err.message : '背景图片处理失败，请换一张图片试试。')
      })
  }

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    // GIF 跳过裁切面板，理由同 CanvasModule：裁切面板内部靠 canvas 画最终结果，
    // 会跟压缩流程一样把动画拍扁成静止的一帧，必须在选择的那一刻就绕开
    if (file.type === 'image/gif') {
      applyBackgroundImage(file)
      return
    }
    setCropFile(file)
  }

  const handleCropConfirm = (croppedFile: File) => {
    setCropFile(null)
    applyBackgroundImage(croppedFile)
  }

  return (
    <div className="absolute right-0 top-full z-50 mt-2 w-64 rounded-lg border border-gray-300 bg-white p-3 shadow-lg">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-medium text-gray-700">更换背景</span>
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-gray-400 hover:text-gray-600"
        >
          关闭
        </button>
      </div>

      <div className="mb-1 text-xs text-gray-500">纯色</div>
      <div className="mb-3 flex flex-wrap gap-2">
        {PRESET_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            onClick={() => onChange({ type: 'color', value: color })}
            title={color}
            className={`h-7 w-7 rounded border-2 ${
              background.type === 'color' && background.value === color
                ? 'border-blue-500'
                : 'border-gray-200'
            }`}
            style={{ backgroundColor: color }}
          />
        ))}
      </div>

      <div className="mb-1 text-xs text-gray-500">图片（静态图/GIF，不支持视频背景）</div>
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="w-full rounded border border-gray-400 px-2 py-1 text-xs hover:bg-gray-100"
      >
        {background.type === 'image' ? '重新上传图片' : '上传图片'}
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileSelected}
        className="hidden"
      />
      {cropFile && (
        <ImageCropModal
          file={cropFile}
          defaultShape="rect"
          onCancel={() => setCropFile(null)}
          onConfirm={handleCropConfirm}
        />
      )}
    </div>
  )
}
