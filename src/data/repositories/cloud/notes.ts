import { AppError } from '../../../domain/errors'
import type { Note } from '../../../domain/models'
import type { ListNotesInput, NoteRepository, PageResult } from '../types'
import { mapNote, mapPost } from './mappers'
import { client, currentUid, cursorOffset, escapeLike, nextCursor } from './shared'
import type { Row } from './shared'

const NOTE_SELECT = '*, post:posts!notes_post_fk(stats,deleted_at)'

async function selectNote(id: string): Promise<Note | null> {
  const { data, error } = await client().from('notes').select(NOTE_SELECT).eq('id', id).maybeSingle()
  if (error) throw new AppError('INTERNAL', error.message)
  if (!data) return null
  const note = mapNote(data as unknown as Row)
  return note.deletedAt ? null : note
}

export const cloudNoteRepository: NoteRepository = {
  async list(input: ListNotesInput): Promise<PageResult<Note>> {
    const offset = cursorOffset(input.cursor)
    let query = client()
      .from('notes')
      .select(NOTE_SELECT)
      .is('deleted_at', null)
      .range(offset, offset + input.limit - 1)

    if (input.onlyPublished !== false) query = query.eq('status', 'published')
    if (input.authorId) query = query.eq('author_id', input.authorId)
    if (input.topic) query = query.contains('tags', [input.topic])
    if (input.query) {
      const keyword = escapeLike(input.query)
      query = query.or(`title.ilike.%${keyword}%,content_text.ilike.%${keyword}%`)
    }
    query = query.order('created_at', { ascending: false })

    const { data, error } = await query
    if (error) throw new AppError('INTERNAL', error.message)
    const items = ((data as unknown as Row[]) ?? []).map(mapNote)
    if (input.sort === 'hot') items.sort((a, b) => b.stats.likes + b.stats.comments - (a.stats.likes + a.stats.comments))
    return { items, nextCursor: nextCursor(offset, items.length, input.limit) }
  },

  async listByAuthor(authorId: string, status?: Note['status']): Promise<Note[]> {
    let query = client()
      .from('notes')
      .select(NOTE_SELECT)
      .eq('author_id', authorId)
      .is('deleted_at', null)
      .order('updated_at', { ascending: false })
    if (status) query = query.eq('status', status)
    const { data, error } = await query
    if (error) throw new AppError('INTERNAL', error.message)
    return ((data as unknown as Row[]) ?? []).map(mapNote)
  },

  async get(id: string) {
    return selectNote(id)
  },

  async save(input) {
    const uid = await currentUid()
    const base: Row = {
      author_id: uid,
      title: input.title,
      content_text: input.contentText,
      image_urls: input.imageUrls ?? [],
      tags: input.tags ?? [],
      template: input.template ?? 'minimal',
      status: input.status ?? 'draft',
    }
    if (input.source !== undefined) base.source = input.source
    if (input.shareCardDataUrl !== undefined) base.share_card_data_url = input.shareCardDataUrl

    if (input.id) {
      const { data, error } = await client().from('notes').update(base).eq('id', input.id).select(NOTE_SELECT).single()
      if (error) throw new AppError('INTERNAL', error.message)
      return mapNote(data as unknown as Row)
    }
    const { data, error } = await client().from('notes').insert(base).select(NOTE_SELECT).single()
    if (error) throw new AppError('INTERNAL', error.message)
    return mapNote(data as unknown as Row)
  },

  async publish(id, actorId) {
    const uid = await currentUid()
    if (uid !== actorId) throw new AppError('FORBIDDEN', '只能发布自己的笔记')
    const { data: postId, error } = await client().rpc('publish_note', { p_note_id: id })
    if (error) throw new AppError('INTERNAL', error.message)
    const note = await selectNote(id)
    const postRow = await client().from('posts').select('*, note:notes!posts_note_fk(id)').eq('id', String(postId)).maybeSingle()
    if (!note || postRow.error || !postRow.data) throw new AppError('INTERNAL', '发布后读取失败')
    return { note, post: mapPost(postRow.data as unknown as Row) }
  },

  async unpublish(id, actorId) {
    const uid = await currentUid()
    if (uid !== actorId) throw new AppError('FORBIDDEN', '只能取消发布自己的笔记')
    const { error } = await client().rpc('unpublish_note', { p_note_id: id })
    if (error) throw new AppError('INTERNAL', error.message)
  },

  async remove(id) {
    const { error } = await client().rpc('soft_delete_note', { p_note_id: id })
    if (error) throw new AppError('INTERNAL', error.message)
  },

  async restore(id) {
    const { error } = await client().rpc('restore_note', { p_note_id: id })
    if (error) throw new AppError('INTERNAL', error.message)
  },
}