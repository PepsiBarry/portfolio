/**
 * 页脚备案信息（第十一轮）。
 *
 * 中国大陆境内托管的网站，工信部要求在**每一个页面的页脚**展示 ICP 备案号，
 * 并且备案号必须链接到工信部备案查询系统 https://beian.miit.gov.cn/。
 * 办了公安联网备案的还要再挂一条公安备案号，链到公安部的查询页。
 *
 * 三条设计约束，改这个文件前先确认没有破坏：
 *
 * 1. **编辑模式和访客模式都要显示**，跟 UnsplashAttribution 同理——备案展示
 *    是监管要求，跟"谁在看这个页面"无关，所以这里**没有** isEditMode 判断。
 * 2. **两个字段各自独立地可有可无**：ICP 先办下来、公安备案晚几周是常态，
 *    只有一个的时候不该出现空链接或者孤零零一个分隔符。两个都空时整个页脚
 *    不渲染（`return null`），不留一块空白。
 * 3. **必须在任何背景上都读得清**。页面背景可能是用户挑的任意一张照片、
 *    也可能是很亮的波浪或很暗的星空，跟当前 light/dark 主题无关。所以背景
 *    不是"跟随主题"时，套用 .on-custom-background 给文字加半透明底衬——
 *    跟页面标题 <h1> 用的是同一套办法（见 index.css 第五轮那段注释）。
 */

interface BeianFooterProps {
  /** ICP 备案号，比如 "湘ICP备2026035238号"。空字符串表示还没办/不适用 */
  icpLicense?: string
  /** 公安联网备案号，比如 "湘公网安备 43010302000000号"。空表示还没办 */
  policeLicense?: string
  /** 页面背景是不是"跟随主题"——不是的话要给文字加底衬，见上面第 3 条 */
  onCustomBackground: boolean
}

/** 工信部备案查询系统。备案号必须链到这里，这是硬性要求，不能改成别的地址 */
const MIIT_URL = 'https://beian.miit.gov.cn/'

/**
 * 公安备案查询页。备案号里的省份/编号部分是纯展示，查询入口是统一的这一个
 * 地址——不去拼 `?recordcode=` 那种带编号的深链接：那个参数格式各地不一致，
 * 拼错了反而跳到一个查不到结果的页面，不如稳妥地落到查询首页。
 */
const POLICE_URL = 'https://beian.mps.gov.cn/'

export default function BeianFooter({ icpLicense, policeLicense, onCustomBackground }: BeianFooterProps) {
  const icp = icpLicense?.trim()
  const police = policeLicense?.trim()

  // 两个都没有就整个不渲染，不留空白页脚
  if (!icp && !police) return null

  return (
    <footer className="flex w-full max-w-[960px] justify-center px-2 pb-2 pt-1">
      {/* flex-wrap + justify-center：375px 手机宽度下两条备案号放不下时是
          换行居中堆叠，不是横着挤成一行错位或者撑出横向滚动条。
          gap-x/gap-y 分开给，换行之后上下两行之间要有呼吸空间 */}
      <div
        className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-xs leading-relaxed text-ink-soft ${
          onCustomBackground ? 'on-custom-background' : ''
        }`}
      >
        {icp && (
          <a
            href={MIIT_URL}
            target="_blank"
            // noopener 防止新标签页通过 window.opener 反向操作本页；
            // noreferrer 顺带不泄漏来源地址
            rel="noopener noreferrer"
            className="hover:text-ink hover:underline"
          >
            {icp}
          </a>
        )}
        {police && (
          <a
            href={POLICE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-ink hover:underline"
          >
            {police}
          </a>
        )}
      </div>
    </footer>
  )
}
