import { AppError } from '../../../domain/errors'
import type { Post } from '../../../domain/models'
import type { ListPostsInput, PageResult, PostRepository } from '../types'
import { mapPost } from './mappers'
import { client, currentUid, cursorOffset, escapeLike, nextCursor } from './shared'
import type { Row } from './shared'

const POST_SELECT = '*, note:notes!posts_note_fk(id,title,content_text,image_urls,tags,status,deleted_at)'

function score(post: Post) {
  return post.stats.likes * 3 + post.stats.comments * 2 + post.stats.views
}

async function selectPost(id: string): Promise<Post | null> {
  const { data, error } = await client().from('posts').select(POST_SELECT).eq('id', id).maybeSingle()
  if (error) throw new AppError('INTERNAL', error.message)
  if (!data) return null
  const post = mapPost(data as unknown as Row)
  return post.deletedAt ? null : post
}

export const cloudPostRepository: PostRepository = {
  async list(input: ListPostsInput): Promise<PageResult<Post>> {
    const offset = cursorOffset(input.cursor)
    let query = client()
      .from('posts')
      .select(POST_SELECT)
      .is('deleted_at', null)
      .range(offset, offset + input.limit - 1)

    if (input.authorId) query = query.eq('author_id', input.authorId)
    if (input.topic) query = query.contains('tags', [input.topic])
    if (input.query) {
      const keyword = escapeLike(input.query)
      query = query.or(`title.ilike.%${keyword}%,content_text.ilike.%${keyword}%`)
    }
    query = query.order('created_at', { ascending: false })

    const { data, error } = await query
    if (error) throw new AppError('INTERNAL', error.message)
    const items = ((data as unknown as Row[]) ?? []).map(mapPost)
    if (input.sort === 'hot') items.sort((a, b) => score(b) - score(a))
    return { items, nextCursor: nextCursor(offset, items.length, input.limit) }
  },

  async get(id: string) {
    return selectPost(id)
  },

  async create(input) {
    const uid = await currentUid()
    const { data, error } = await client()
      .from('posts')
      .insert({
        author_id: uid,
        kind: 'original',
        title: input.title,
        content_text: input.contentText,
        image_urls: input.imageUrls,
        tags: input.tags,
      })
      .select(POST_SELECT)
      .single()
    if (error) throw new AppError('INTERNAL', error.message)
    return mapPost(data as unknown as Row)
  },

  async update(id, patch) {
    if (patch.stats) throw new AppError('FORBIDDEN', '计数由服务端维护，不能直接修改')
    const update: Row = {}
    if (patch.title !== undefined) update.title = patch.title
    if (patch.contentText !== undefined) update.content_text = patch.contentText
    if (patch.imageUrls !== undefined) update.image_urls = patch.imageUrls
    if (patch.tags !== undefined) update.tags = patch.tags
    if (!Object.keys(update).length) {
      const current = await selectPost(id)
      if (!current) throw new AppError('NOT_FOUND', '帖子不存在')
      return current
    }
    const { data, error } = await client().from('posts').update(update).eq('id', id).select(POST_SELECT).single()
    if (error) throw new AppError('INTERNAL', error.message)
    return mapPost(data as unknown as Row)
  },

  async remove(id) {
    const { error } = await client().rpc('soft_delete_post', { p_post_id: id })
    if (error) throw new AppError('INTERNAL', error.message)
  },

  async restore(id) {
    const { error } = await client().rpc('restore_post', { p_post_id: id })
    if (error) throw new AppError('INTERNAL', error.message)
  },

  async recordView(id) {
    const { error } = await client().rpc('increment_post_view', { p_post_id: id })
    if (error) throw new AppError('INTERNAL', error.message)
  },
}