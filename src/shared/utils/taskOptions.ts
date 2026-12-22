/**
 * 添加任务时「自定义名称」的应用逻辑，前后端共用。
 *
 * aria2 的 `out`（--out）始终相对 `dir`，且只对 HTTP/FTP/SFTP 下载生效：
 * - BitTorrent / Metalink 下载的文件名由元数据决定，aria2 会忽略 `out`；
 * - 本面板把多行链接拆成多个独立任务，同一个 `out` 会让它们互相覆盖。
 *
 * 因此自定义名称按场景映射到不同的 aria2 选项：
 * - 恰好一个普通链接 → 文件名（out）
 * - 多个链接 / 磁力链接 / 种子上传 → 目录名（追加为 dir 的子目录，整批文件归入其中）
 */

export type OutOptionIgnoreReason = 'multipleUris' | 'bitTorrent'
export type CustomNameTarget = 'file' | 'directory'

/** 将多行链接文本拆成去除首尾空白的非空链接列表 */
export function parseUriList(text: string): string[] {
  return text
    .split('\n')
    .map(uri => uri.trim())
    .filter(uri => uri !== '')
}

/** 是否为 BitTorrent 磁力链接 */
export function isBitTorrentUri(uri: string): boolean {
  return /^magnet:/i.test(uri.trim())
}

/** 返回 `out` 被忽略的原因；null 表示可以应用 */
export function getOutOptionIgnoreReason(uris: string[]): OutOptionIgnoreReason | null {
  if (uris.length > 1) return 'multipleUris'
  if (uris.length === 1 && isBitTorrentUri(uris[0])) return 'bitTorrent'
  return null
}

/** `out` 是否可以应用于给定链接列表 */
export function canApplyOutOption(uris: string[]): boolean {
  return getOutOptionIgnoreReason(uris) === null
}

/** 自定义名称的应用目标：单个普通链接 → 文件名；其余 → 目录名 */
export function getCustomNameTarget(uris: string[]): CustomNameTarget {
  return canApplyOutOption(uris) ? 'file' : 'directory'
}

/** 返回移除 `out` 后的 options 浅拷贝；不含 `out` 时原样返回 */
export function omitOutOption(options: Record<string, string | number>): Record<string, string | number> {
  if (!('out' in options)) return options
  const result: Record<string, string | number> = { ...options }
  delete result.out
  return result
}

/** 在 dir 下追加一级子目录；dir 为空时直接返回 name（交由 aria2 按相对路径解析） */
export function joinDirName(dir: string, name: string): string {
  const base = dir.replace(/\/+$/, '')
  return base === '' ? name : `${base}/${name}`
}

/**
 * 把自定义名称写入 aria2 选项：
 * - 'file'      → options.out = name
 * - 'directory' → options.dir = joinDirName(options.dir ?? baseDir, name)，并移除 out
 * 名称为空时原样返回；dir 未填写时回退到 baseDir。
 */
export function applyCustomName(
  options: Record<string, string | number>,
  name: string,
  target: CustomNameTarget,
  baseDir: string
): Record<string, string | number> {
  const trimmed = name.trim()
  if (trimmed === '') return options

  if (target === 'file') {
    return { ...omitOutOption(options), out: trimmed }
  }

  const currentDir = typeof options.dir === 'string' && options.dir.trim() !== ''
    ? options.dir.trim()
    : baseDir
  return { ...omitOutOption(options), dir: joinDirName(currentDir, trimmed) }
}
