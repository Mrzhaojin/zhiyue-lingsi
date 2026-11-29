import { AppError } from '../../../domain/errors'
import type { CommentRepository } from '../types'
import { mapComment } from './mappers'
import { client, fail, nowMs } from './shared'
import type { Row } from './shared'

export const cloudCommentRepository: CommentRepository = {
  async listByPost(postId: string) {
    const { data, error } = await client()
      .from('comments')
      .select('*')
      .eq('post_id', postId)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
    const rows = fail(data, error) as unknown as Row[]
    return rows.map(mapComment)
  },

  async create(input) {
    const { data: id, error } = await client().rpc('add_comment', {
      p_post_id: input.postId,
      p_content: input.contentText,
      p_parent_id: input.parentId ?? null,
    })
    if (error) throw new AppError('INTERNAL', error.message)
    const { data, error: readError } = await client().from('comments').select('*').eq('id', String(id)).maybeSingle()
    if (readError || !data) {
      return {
        id: String(id),
        postId: input.postId,
        authorId: input.authorId,
        contentText: input.contentText,
        imageUrls: input.imageUrls ?? [],
        parentId: input.parentId,
        createdAt: nowMs(),
      }
    }
    return mapComment(data as unknown as Row)
  },
}