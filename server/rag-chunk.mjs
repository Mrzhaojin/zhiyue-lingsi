import { createHash } from 'node:crypto'

/** 纯文本切分：优先在句末断开，带重叠；不引外部依赖，便于单测。 */
export function chunkText(text, { maxChars = 700, overlap = 120 } = {}) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (!clean) return []
  if (clean.length <= maxChars) return [clean]

  const chunks = []
  let start = 0
  while (start < clean.length) {
    let end = Math.min(start + maxChars, clean.length)
    if (end < clean.length) {
      const window = clean.slice(start, end)
      const breakAt = Math.max(
        window.lastIndexOf('。'),
        window.lastIndexOf('！'),
        window.lastIndexOf('？'),
        window.lastIndexOf('. '),
        window.lastIndexOf('! '),
        window.lastIndexOf('? '),
      )
      if (breakAt > maxChars * 0.5) end = start + breakAt + 1
    }
    const piece = clean.slice(start, end).trim()
    if (piece) chunks.push(piece)
    if (end >= clean.length) break
    start = Math.max(end - overlap, start + 1)
  }
  return chunks
}

export function contentHash(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}