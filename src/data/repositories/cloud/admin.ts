import { AppError } from '../../../domain/errors'
import type { AdminRepository } from '../types'
import { client, fail } from './shared'
import type { Row } from './shared'

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

export const cloudAdminRepository: AdminRepository = {
  async getConfig() {
    const { data, error } = await client().from('admin_config').select('*').eq('id', 'global').maybeSingle()
    const row = (fail(data, error) ?? {}) as unknown as Row
    return {
      pinnedPostIds: strings(row.pinned_post_ids),
      featuredPostIds: strings(row.featured_post_ids),
      bannedKeywords: strings(row.banned_keywords),
    }
  },

  async updateConfig(patch) {
    const update: Row = {}
    if (patch.pinnedPostIds) update.pinned_post_ids = patch.pinnedPostIds
    if (patch.featuredPostIds) update.featured_post_ids = patch.featuredPostIds
    if (patch.bannedKeywords) update.banned_keywords = patch.bannedKeywords
    if (!Object.keys(update).length) return
    const { error } = await client().from('admin_config').update(update).eq('id', 'global')
    if (error) throw new AppError('INTERNAL', error.message)
  },

  async stats() {
    const count = async (table: string, deleted = false) => {
      let query = client().from(table).select('*', { count: 'exact', head: true })
      if (deleted) query = query.is('deleted_at', null)
      const { count: value, error } = await query
      if (error) throw new AppError('INTERNAL', error.message)
      return value ?? 0
    }
    return {
      users: await count('profiles'),
      books: await count('books'),
      posts: await count('posts', true),
      notes: await count('notes', true),
      comments: await count('comments', true),
    }
  },
}