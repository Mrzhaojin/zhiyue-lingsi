import { AppError } from '../../../domain/errors'
import type { ReadingRepository } from '../types'
import { mapReading, mapVocab } from './mappers'
import { client, currentUid, fail } from './shared'
import type { Row } from './shared'

export const cloudReadingRepository: ReadingRepository = {
  async saveProgress(input) {
    const uid = await currentUid()
    const { error } = await client().from('reading_history').upsert({
      user_id: uid,
      book_id: input.bookId,
      chapter_id: input.chapterId,
      progress: input.progress,
    })
    if (error) throw new AppError('INTERNAL', error.message)
  },

  async getProgress(_userId: string, bookId: string) {
    const { data, error } = await client().from('reading_history').select('*').eq('book_id', bookId).maybeSingle()
    if (error) throw new AppError('INTERNAL', error.message)
    return data ? mapReading(data as unknown as Row) : undefined
  },

  async history(_userId: string) {
    const { data, error } = await client().from('reading_history').select('*').order('updated_at', { ascending: false })
    const rows = fail(data, error) as unknown as Row[]
    return rows.map(mapReading)
  },

  async removeHistory(_userId: string, bookId: string) {
    const uid = await currentUid()
    const { error } = await client().from('reading_history').delete().eq('user_id', uid).eq('book_id', bookId)
    if (error) throw new AppError('INTERNAL', error.message)
  },

  async addVocab(input) {
    const uid = await currentUid()
    const { data, error } = await client()
      .from('vocab')
      .insert({ user_id: uid, type: input.type, text: input.text })
      .select('*')
      .single()
    if (error) throw new AppError('INTERNAL', error.message)
    return mapVocab(data as unknown as Row)
  },

  async vocab(_userId: string, type) {
    let query = client().from('vocab').select('*').order('created_at', { ascending: false })
    if (type) query = query.eq('type', type)
    const { data, error } = await query
    const rows = fail(data, error) as unknown as Row[]
    return rows.map(mapVocab)
  },

  async removeVocab(id: string) {
    const { error } = await client().from('vocab').delete().eq('id', id)
    if (error) throw new AppError('INTERNAL', error.message)
  },

  async incrementReadingMinutes(_userId: string, _minutes: number) {
    // 云端阅读时长由服务端统计（后续 RPC），客户端暂不直接改 profiles.stats
  },
}