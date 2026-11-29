import { AppError } from '../../../domain/errors'
import type { ContentRepository } from '../types'
import { mapNote, mapPost } from './mappers'
import { client } from './shared'
import type { Row } from './shared'

const POST_SELECT = '*, note:notes!posts_note_fk(id,title,content_text,image_urls,tags,status,deleted_at)'
const NOTE_SELECT = '*, post:posts!notes_post_fk(stats,deleted_at)'

export const cloudContentRepository: ContentRepository = {
  async byTag(tag: string) {
    const normalized = tag.startsWith('#') ? tag : `#${tag}`
    const posts = await client()
      .from('posts')
      .select(POST_SELECT)
      .is('deleted_at', null)
      .contains('tags', [normalized])
      .order('created_at', { ascending: false })
    if (posts.error) throw new AppError('INTERNAL', posts.error.message)

    const notes = await client()
      .from('notes')
      .select(NOTE_SELECT)
      .is('deleted_at', null)
      .eq('status', 'published')
      .contains('tags', [normalized])
      .order('created_at', { ascending: false })
    if (notes.error) throw new AppError('INTERNAL', notes.error.message)

    return {
      posts: ((posts.data as unknown as Row[]) ?? []).map(mapPost),
      notes: ((notes.data as unknown as Row[]) ?? []).map(mapNote),
    }
  },

  async postsByIds(ids: string[]) {
    if (!ids.length) return []
    const { data, error } = await client().from('posts').select(POST_SELECT).in('id', ids).is('deleted_at', null)
    if (error) throw new AppError('INTERNAL', error.message)
    return ((data as unknown as Row[]) ?? []).map(mapPost)
  },

  async notesByIds(ids: string[]) {
    if (!ids.length) return []
    const { data, error } = await client().from('notes').select(NOTE_SELECT).in('id', ids).is('deleted_at', null)
    if (error) throw new AppError('INTERNAL', error.message)
    return ((data as unknown as Row[]) ?? []).map(mapNote)
  },
}