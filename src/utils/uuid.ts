/**
 * 生成唯一 id，三级降级，**永远不会抛异常**。
 *
 * ===== 为什么需要这个文件（真机实测崩溃）=====
 *
 * 原来两处直接调用了 `crypto.randomUUID()`。在电脑上怎么测都没问题，一到
 * 手机上通过局域网地址访问（`http://192.168.3.214:4173`）就**整页进错误
 * 边界**，报 `crypto.randomUUID is not a function`。
 *
 * 根因：`crypto.randomUUID()` 属于**仅安全上下文（secure context）可用**的
 * API。安全上下文的定义是 HTTPS、`localhost`、或 `127.0.0.1`——**局域网 IP
 * 的 HTTP 地址不算**。所以在开发机上访问 `localhost:5173` 永远是安全上下文、
 * 这个 API 永远存在，而手机通过 `192.168.x.x` 访问时它压根不存在。
 *
 * 这一类问题的共同特征：**在 localhost 上无论怎么测都发现不了**。以后写涉及
 * 浏览器 API 的代码时，要主动查一下它是不是"仅安全上下文可用"。
 *
 * ===== 三级降级 =====
 *
 * 1. `crypto.randomUUID()` —— 有就用，最省事也最规范。
 * 2. `crypto.getRandomValues()` 手动拼一个符合 RFC 4122 v4 格式的 UUID。
 *    **关键点：`getRandomValues` 本身并不受安全上下文限制**（受限制的只有
 *    `randomUUID` 和 `crypto.subtle`），所以在局域网 HTTP 下这一级基本一定
 *    能命中，而且拿到的是真正的密码学随机数，质量跟第一级一样。
 * 3. `Math.random()` + 时间戳 + 自增计数器。只有在 `crypto` 对象整个不存在
 *    （非常老的浏览器、某些嵌入式 WebView）时才会走到。
 *
 * 每一级都**先检测再调用**，包括不假设 `crypto` 这个全局对象本身存在——
 * 直接写 `crypto.xxx` 在 `crypto` 未定义时会抛 ReferenceError，那就又变成
 * 一个白屏 bug 了。
 *
 * ===== 关于第三级的强度 =====
 *
 * 这些 id 只用来区分画布元素，**不是安全凭证**，不需要抗预测，只需要不撞。
 * 所以第三级用 `Math.random()` 是可以接受的；为了降低"同一毫秒内连续创建
 * 多个元素"时的碰撞概率，额外把时间戳和一个自增计数器异或进去。
 */

/** 第三级用的自增计数器：同一毫秒内多次调用也能保证互不相同 */
let fallbackCounter = 0

/** 拿到全局 crypto 对象；不存在时返回 undefined 而不是抛异常 */
function getCrypto(): Crypto | undefined {
  // globalThis 在浏览器/Node/WebWorker 里都有；用可选链避免任何一层不存在时报错
  return typeof globalThis !== 'undefined' ? globalThis.crypto : undefined
}

/** 把 16 个字节格式化成 RFC 4122 v4 的 8-4-4-4-12 形式 */
function formatUuidV4(bytes: Uint8Array): string {
  // 第 7 个字节的高 4 位固定为 0100（版本号 4）
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  // 第 9 个字节的高 2 位固定为 10（RFC 4122 变体）
  bytes[8] = (bytes[8] & 0x3f) | 0x80

  const hex: string[] = []
  for (let i = 0; i < 16; i++) hex.push(bytes[i].toString(16).padStart(2, '0'))

  return (
    hex.slice(0, 4).join('') +
    '-' +
    hex.slice(4, 6).join('') +
    '-' +
    hex.slice(6, 8).join('') +
    '-' +
    hex.slice(8, 10).join('') +
    '-' +
    hex.slice(10, 16).join('')
  )
}

/** 第三级：Math.random() + 时间戳 + 自增计数器 */
function pseudoRandomBytes(): Uint8Array {
  const bytes = new Uint8Array(16)
  let time = Date.now()
  let counter = ++fallbackCounter
  for (let i = 0; i < 16; i++) {
    // 时间戳只有约 6 个字节的信息量，counter 更少，移完就只剩 Math.random()
    // 在起作用——这正是想要的：低位靠随机，高位靠时间和计数保证不撞
    bytes[i] = (Math.floor(Math.random() * 256) ^ (time & 0xff) ^ (counter & 0xff)) & 0xff
    time = Math.floor(time / 256)
    counter = Math.floor(counter / 256)
  }
  return bytes
}

/**
 * 生成一个 UUID v4 格式的字符串。三级降级见文件头注释。
 */
export function uuid(): string {
  const cryptoObj = getCrypto()

  // 第一级：原生 randomUUID（仅安全上下文可用）
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    try {
      return cryptoObj.randomUUID()
    } catch {
      // 理论上不会走到这里；真走到了就继续往下降级，不让它冒出去
    }
  }

  // 第二级：getRandomValues 自己拼（不受安全上下文限制，局域网 HTTP 下可用）
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    try {
      return formatUuidV4(cryptoObj.getRandomValues(new Uint8Array(16)))
    } catch {
      // 同上，继续降级
    }
  }

  // 第三级：纯 JS 兜底
  return formatUuidV4(pseudoRandomBytes())
}

/**
 * 画布元素 id 的统一生成入口：`${type}-${uuid()}`。
 *
 * 单独包一层是因为项目里有三处要造这个 id（模板生成、新增元素、粘贴），
 * 之前它们各写各的（有的用 randomUUID、有的用 `Date.now()+Math.random()`），
 * 格式不统一还各自都有可能出问题。收敛到一个函数之后，以后要改 id 规则
 * 只有一个地方要动。
 */
export function createElementId(type: string): string {
  return `${type}-${uuid()}`
}
