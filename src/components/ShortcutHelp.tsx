import ModalShell from './ModalShell'

/**
 * 快捷键帮助面板（第十轮 10-3）。
 *
 * 按 `?` 或点工具栏的问号按钮打开。用的是第一轮抽出来的 ModalShell，所以
 * 自动具备：头部固定 / 内容区自己滚 / 高度上限 min(90dvh,900px)（第一轮）、
 * 完整的主题适配（第四五轮）、焦点移入 + Esc 关闭 + Tab 循环 + 关闭后
 * 焦点还给触发按钮（第九轮）。**一行都不用自己写**——这正是当初把弹层
 * 外壳统一起来的收益。
 */

interface ShortcutGroup {
  title: string
  items: { keys: string; desc: string }[]
}

/** Mac 上 Ctrl 要显示成 ⌘。只看平台标识做个粗略判断，判断错了最坏结果是
 *  帮助面板上写着 Ctrl 而实际按 ⌘ 也生效（代码里两个修饰键本来就都认） */
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
const MOD = isMac ? '⌘' : 'Ctrl'

const GROUPS: ShortcutGroup[] = [
  {
    title: '编辑',
    items: [
      { keys: `${MOD} + Z`, desc: '撤销' },
      { keys: `${MOD} + Shift + Z　或　${MOD} + Y`, desc: '重做' },
      { keys: `${MOD} + C`, desc: '复制选中的元素' },
      { keys: `${MOD} + V`, desc: '粘贴到鼠标所在的模块（位置右下偏移 10px）' },
      { keys: `${MOD} + D`, desc: '原地复制选中的元素' },
      { keys: 'Delete　或　Backspace', desc: '删除选中的元素（会二次确认）' },
    ],
  },
  {
    title: '选择与移动',
    items: [
      { keys: `${MOD} + A`, desc: '全选鼠标所在模块内的元素' },
      { keys: 'Shift + 点击', desc: '加选 / 取消选中一个元素' },
      { keys: '空白处拖拽', desc: '框选（相交即选中）' },
      { keys: '方向键', desc: '微移 1px' },
      { keys: 'Shift + 方向键', desc: '微移 10px' },
      { keys: 'Esc', desc: '取消选中；面板打开时关闭面板' },
    ],
  },
  {
    title: '全局',
    items: [
      { keys: `${MOD} + S`, desc: '导出配置（三个 JSON 文件）' },
      { keys: '?', desc: '打开/关闭这个帮助面板' },
      { keys: '双击文字', desc: '进入文字编辑' },
      { keys: '双击图片', desc: '重新选择图片' },
    ],
  },
]

const VISITOR_GROUPS: ShortcutGroup[] = [
  {
    title: '浏览',
    items: [
      { keys: '?', desc: '打开/关闭这个帮助面板' },
      { keys: '⚙', desc: '打开受保护的编辑入口' },
    ],
  },
]

export default function ShortcutHelp({ onClose, isEditMode }: { onClose: () => void; isEditMode: boolean }) {
  // 访客模式不展示无法执行的编辑快捷键，避免把帮助面板变成一张“看得到但
  // 用不了”的功能清单；只保留实际可用的浏览入口。
  const groups = isEditMode ? GROUPS : VISITOR_GROUPS
  return (
    <ModalShell title="键盘快捷键" onClose={onClose}>
      <div className="space-y-4">
        {groups.map((group) => (
          <section key={group.title}>
            <h3 className="mb-1.5 text-xs font-semibold text-ink-soft">{group.title}</h3>
            <dl className="space-y-1">
              {group.items.map((item) => (
                <div key={item.keys} className="flex items-baseline gap-3 text-xs">
                  <dt className="w-52 flex-none">
                    <kbd className="rounded border border-line bg-elevated px-1.5 py-0.5 font-mono text-[11px] text-ink">
                      {item.keys}
                    </kbd>
                  </dt>
                  <dd className="flex-1 text-ink-soft">{item.desc}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        {isEditMode && <p className="text-[11px] leading-relaxed text-ink-muted">
          在文字输入框里打字时，上面这些快捷键全部自动失效——那时候 {MOD} + A
          是"全选这段文字"、{MOD} + C 是"复制这段文字"，跟画布无关。
        </p>}
      </div>
    </ModalShell>
  )
}
