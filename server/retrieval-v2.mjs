import { config } from './config.mjs'
import { embedTexts } from './embedding.mjs'
import { getIndex, ragStatus } from './rag-index.mjs'
import { extractTerms } from './rag.mjs'

function cosine(a, b) {
  let dot = 0
  const length = Math.min(a.length, b.length)
  for (let i = 0; i < length; i += 1) dot += a[i] * b[i]
  return dot
}

function lexicalScore(terms, chunk) {
  if (!terms.length) return 0
  const haystack = `${chunk.title} ${chunk.text}`.toLowerCase()
  let hits = 0
  for (const term of terms) if (haystack.includes(term)) hits += 1
  return hits / terms.length
}

function snippet(text, max = 180) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max)}…` : clean
}

/** 混合检索：向量 + 关键词，RRF 融合后按来源去重。索引未就绪时返回 null，调用方回退 v1。 */
export async function hybridRetrieve(query, { bookId, topK = config.rag.topK } = {}) {
  const index = getIndex()
  if (!index || !index.chunks?.length) return null

  const terms = extractTerms(query)
  const [queryVector] = await embedTexts([query])
  if (!queryVector) return null

  const semantic = index.chunks
    .map((chunk) => ({ chunk, score: cosine(queryVector, chunk.vector) }))
    .sort((a, b) => b.score - a.score)
  const lexical = index.chunks
    .map((chunk) => ({ chunk, score: lexicalScore(terms, chunk) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score)

  const semanticRank = new Map(semantic.slice(0, 30).map((row, rank) => [row.chunk.id, { rank, score: row.score }]))
  const lexicalRank = new Map(lexical.slice(0, 30).map((row, rank) => [row.chunk.id, rank]))

  const fused = new Map()
  for (const [id, { rank, score }] of semanticRank) {
    if (score < config.rag.minSemanticScore && !lexicalRank.has(id)) continue
    fused.set(id, { semanticScore: score, rrf: 1 / (60 + rank) })
  }
  for (const [id, rank] of lexicalRank) {
    const current = fused.get(id) ?? { semanticScore: 0, rrf: 0 }
    fused.set(id, { ...current, rrf: current.rrf + 1 / (60 + rank) })
  }

  const candidates = []
  for (const chunk of index.chunks) {
    const hit = fused.get(chunk.id)
    if (!hit) continue
    const boost = bookId && chunk.bookId === bookId ? 0.02 : 0
    candidates.push({ chunk, score: hit.rrf + boost, semanticScore: hit.semanticScore })
  }
  candidates.sort((a, b) => b.score - a.score)

  const seen = new Set()
  const citations = []
  for (const { chunk, score, semanticScore } of candidates) {
    const key = `${chunk.type}:${chunk.sourceId}`
    if (seen.has(key)) continue
    seen.add(key)
    citations.push({
      type: chunk.type,
      id: chunk.sourceId,
      title: chunk.title,
      snippet: snippet(chunk.text),
      to: chunk.to,
      bookId: chunk.bookId,
      score: Number(score.toFixed(4)),
      semanticScore: Number(semanticScore.toFixed(4)),
    })
    if (citations.length >= topK) break
  }

  return { citations, mode: 'hybrid', index: ragStatus() }
}