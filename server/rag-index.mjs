import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { config } from './config.mjs'
import { embedTexts, embeddingInfo } from './embedding.mjs'
import { chunkText, contentHash } from './rag-chunk.mjs'

const INDEX_VERSION = 2

let index = null
let status = { status: 'idle', chunks: 0, builtAt: 0, error: null }
let building = null

async function rest(path, params = {}) {
  const url = new URL(`${config.supabase.url}/rest/v1/${path}`)
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
  const response = await fetch(url, {
    headers: { apikey: config.supabase.anonKey, Authorization: `Bearer ${config.supabase.anonKey}` },
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) throw new Error(`读取语料失败 ${path}: HTTP ${response.status}`)
  const data = await response.json()
  return Array.isArray(data) ? data : []
}

export async function fetchCorpus() {
  const [books, chapters, notes] = await Promise.all([
    rest('books', { select: 'id,title,author,summary,category,source', limit: '200' }),
    rest('chapters', {
      select: 'id,book_id,ordinal,title,content',
      order: 'book_id.asc,ordinal.asc',
      limit: '1000',
    }),
    rest('notes', {
      select: 'id,title,content_text,tags',
      status: 'eq.published',
      deleted_at: 'is.null',
      limit: '500',
    }),
  ])
  return { books, chapters, notes }
}

function buildChunks(corpus) {
  const titleOf = new Map(corpus.books.map((book) => [book.id, book.title]))
  const chunks = []

  for (const book of corpus.books) {
    const text = `${book.title} ${book.author ?? ''} ${book.summary ?? ''}`.trim()
    if (!text) continue
    chunks.push({
      type: 'book',
      sourceId: String(book.id),
      title: `《${book.title}》${book.author ? ' · ' + book.author : ''}`,
      text,
      to: `/read/${book.id}`,
      bookId: String(book.id),
      ordinal: 0,
    })
  }

  for (const chapter of corpus.chapters) {
    const pieces = chunkText(String(chapter.content ?? ''), {
      maxChars: config.rag.chunkChars,
      overlap: config.rag.chunkOverlap,
    })
    pieces.forEach((piece, ordinal) => {
      chunks.push({
        type: 'chapter',
        sourceId: String(chapter.id),
        title: `《${titleOf.get(chapter.book_id) ?? '未知书目'}》${chapter.title}`,
        text: piece,
        to: `/read/${chapter.book_id}`,
        bookId: String(chapter.book_id),
        ordinal,
      })
    })
  }

  for (const note of corpus.notes) {
    const pieces = chunkText(String(note.content_text ?? ''), {
      maxChars: config.rag.chunkChars,
      overlap: config.rag.chunkOverlap,
    })
    pieces.forEach((piece, ordinal) => {
      chunks.push({
        type: 'note',
        sourceId: String(note.id),
        title: note.title,
        text: piece,
        to: '/notes',
        bookId: undefined,
        ordinal,
      })
    })
  }

  return chunks.map((chunk, index) => ({ ...chunk, id: `${chunk.type}:${chunk.sourceId}:${chunk.ordinal}:${index}` }))
}

function loadCache(hash) {
  try {
    if (!existsSync(config.rag.indexFile)) return null
    const cached = JSON.parse(readFileSync(config.rag.indexFile, 'utf8'))
    const info = embeddingInfo()
    if (cached?.version !== INDEX_VERSION) return null
    if (cached?.model !== info.model || cached?.provider !== info.provider) return null
    if (cached?.contentHash !== hash) return null
    if (!Array.isArray(cached.chunks) || !cached.chunks.length) return null
    return cached
  } catch {
    return null
  }
}

async function build(hash, rawChunks) {
  const info = embeddingInfo()
  const vectors = []
  for (let start = 0; start < rawChunks.length; start += config.embedding.batchSize) {
    const batch = rawChunks.slice(start, start + config.embedding.batchSize)
    const embedded = await embedTexts(batch.map((chunk) => chunk.text))
    vectors.push(...embedded)
  }
  const chunks = rawChunks.map((chunk, position) => ({
    id: chunk.id,
    type: chunk.type,
    sourceId: chunk.sourceId,
    title: chunk.title,
    text: chunk.text,
    to: chunk.to,
    bookId: chunk.bookId,
    vector: vectors[position],
  }))
  const payload = {
    version: INDEX_VERSION,
    provider: info.provider,
    model: info.model,
    dim: chunks[0]?.vector?.length ?? 0,
    builtAt: Date.now(),
    contentHash: hash,
    chunks,
  }
  mkdirSync(dirname(config.rag.indexFile), { recursive: true })
  writeFileSync(config.rag.indexFile, JSON.stringify(payload), 'utf8')
  return payload
}

export async function ensureIndex({ force = false } = {}) {
  if (!force && index) return index
  if (building) return building

  building = (async () => {
    status = { ...status, status: 'building', error: null }
    try {
      const corpus = await fetchCorpus()
      // 用完整语料做指纹：正文/标题/摘要被编辑时也能触发重建
      const hash = contentHash(corpus)
      const cached = force ? null : loadCache(hash)
      let payload = cached
      if (!payload) {
        const chunks = buildChunks(corpus)
        if (!chunks.length) throw new Error('语料为空：请先在 Supabase 执行 seed.sql')
        payload = await build(hash, chunks)
      }
      index = payload
      status = {
        status: 'ready',
        chunks: payload.chunks.length,
        builtAt: payload.builtAt,
        error: null,
        model: payload.model,
        dim: payload.dim,
      }
      console.log(`[rag] index ready: ${payload.chunks.length} chunks, model=${payload.model}`)
      return index
    } catch (error) {
      status = { ...status, status: 'error', error: error instanceof Error ? error.message : '索引构建失败' }
      throw error
    } finally {
      building = null
    }
  })()

  return building
}

export function getIndex() {
  return index
}

export function ragStatus() {
  return {
    mode: 'vector',
    ...status,
    provider: config.embedding.provider,
    model: config.embedding.model,
  }
}