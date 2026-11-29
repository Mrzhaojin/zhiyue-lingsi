import { AppError } from '../../../domain/errors'
import type { Book } from '../../../domain/models'
import type { TopicTag } from '../../../domain/models'
import type { BookFilter, BookRepository, PageResult } from '../types'
import { mapBook, mapTag } from './mappers'
import { client, cursorOffset, escapeLike, fail, nextCursor, nowMs, toMillis } from './shared'
import type { Row } from './shared'

async function loadChapters(bookIds: string[]): Promise<Map<string, Row[]>> {
  const grouped = new Map<string, Row[]>()
  if (!bookIds.length) return grouped
  const { data, error } = await client()
    .from('chapters')
    .select('id,book_id,ordinal,title,content')
    .in('book_id', bookIds)
    .order('ordinal', { ascending: true })
  const rows = fail(data, error) as unknown as Row[]
  for (const row of rows) {
    const bookId = String(row.book_id)
    const list = grouped.get(bookId) ?? []
    list.push(row)
    grouped.set(bookId, list)
  }
  return grouped
}

export const cloudBookRepository: BookRepository = {
  async list(filter: BookFilter): Promise<PageResult<Book>> {
    const offset = cursorOffset(filter.cursor)
    let query = client()
      .from('books')
      .select('*')
      .order('recommended_heat', { ascending: false })
      .range(offset, offset + filter.limit - 1)

    if (filter.category) query = query.eq('category', filter.category)
    if (filter.difficulty) query = query.eq('difficulty', filter.difficulty)
    if (filter.language) query = query.eq('language', filter.language)
    if (filter.minHeat) query = query.gte('recommended_heat', filter.minHeat)
    if (filter.query) {
      const keyword = escapeLike(filter.query)
      query = query.or(`title.ilike.%${keyword}%,author.ilike.%${keyword}%,summary.ilike.%${keyword}%`)
    }

    const { data, error } = await query
    const rows = fail(data, error) as unknown as Row[]
    const chapters = await loadChapters(rows.map((row) => String(row.id)))
    return {
      items: rows.map((row) => mapBook(row, chapters.get(String(row.id)) ?? [])),
      nextCursor: nextCursor(offset, rows.length, filter.limit),
    }
  },

  async get(id: string) {
    const { data, error } = await client().from('books').select('*').eq('id', id).maybeSingle()
    if (error) throw new AppError('INTERNAL', error.message)
    if (!data) return null
    const chapters = await loadChapters([id])
    return mapBook(data as unknown as Row, chapters.get(id) ?? [])
  },

  async tags(): Promise<TopicTag[]> {
    const { data, error } = await client().from('tags').select('*').order('created_at', { ascending: true })
    const rows = fail(data, error) as unknown as Row[]
    return rows.map(mapTag)
  },

  async ensureTag(name: string): Promise<TopicTag> {
    const normalized = name.startsWith('#') ? name : `#${name}`
    const existing = await client().from('tags').select('*').eq('name', normalized).maybeSingle()
    if (!existing.error && existing.data) return mapTag(existing.data as unknown as Row)
    const { data, error } = await client().from('tags').insert({ name: normalized }).select('*').maybeSingle()
    if (!error && data) return mapTag(data as unknown as Row)
    // 标签表写入仅管理员；普通用户发布时返回临时标签，不阻断发布
    return { id: normalized, name: normalized, createdAt: nowMs() }
  },
}

export function tagFromRow(row: Row): TopicTag {
  return { id: String(row.id), name: String(row.name), icon: row.icon ? String(row.icon) : undefined, createdAt: toMillis(row.created_at) }
}