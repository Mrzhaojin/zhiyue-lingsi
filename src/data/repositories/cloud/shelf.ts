import { AppError } from '../../../domain/errors'
import type { ShelfRepository } from '../types'
import { mapShelf } from './mappers'
import { client, currentUid, fail } from './shared'
import type { Row } from './shared'

export const cloudShelfRepository: ShelfRepository = {
  async list(_userId: string) {
    const { data, error } = await client().from('shelves').select('*').order('created_at', { ascending: false })
    const rows = fail(data, error) as unknown as Row[]
    return rows.map(mapShelf)
  },

  async has(_userId: string, bookId: string) {
    const { count, error } = await client()
      .from('shelves')
      .select('book_id', { count: 'exact', head: true })
      .eq('book_id', bookId)
    if (error) throw new AppError('INTERNAL', error.message)
    return (count ?? 0) > 0
  },

  async add(_userId: string, bookId: string) {
    const uid = await currentUid()
    const { error } = await client().from('shelves').upsert({ user_id: uid, book_id: bookId })
    if (error) throw new AppError('INTERNAL', error.message)
  },

  async remove(_userId: string, bookId: string) {
    const uid = await currentUid()
    const { error } = await client().from('shelves').delete().eq('user_id', uid).eq('book_id', bookId)
    if (error) throw new AppError('INTERNAL', error.message)
  },
}