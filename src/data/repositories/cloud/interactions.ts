import { AppError } from '../../../domain/errors'
import type { InteractionRepository } from '../types'
import { client, currentUid } from './shared'

async function resolvePostId(targetType: 'post' | 'note', targetId: string): Promise<string> {
  if (targetType === 'post') return targetId
  const { data, error } = await client().from('notes').select('published_post_id,status,deleted_at').eq('id', targetId).maybeSingle()
  if (error) throw new AppError('INTERNAL', error.message)
  const postId = data?.published_post_id
  if (!postId || data?.status !== 'published' || data?.deleted_at) throw new AppError('NOT_FOUND', '笔记未发布，不能互动')
  return String(postId)
}

export const cloudInteractionRepository: InteractionRepository = {
  async toggle(_userId, kind, targetType, targetId) {
    await currentUid()
    const postId = await resolvePostId(targetType, targetId)
    const { data, error } = await client().rpc('toggle_interaction', { p_kind: kind, p_target_id: postId })
    if (error) throw new AppError('INTERNAL', error.message)
    return { active: Boolean(data) }
  },

  async has(_userId, kind, targetType, targetId) {
    const postId = await resolvePostId(targetType, targetId)
    const { count, error } = await client()
      .from('interactions')
      .select('id', { count: 'exact', head: true })
      .eq('kind', kind)
      .eq('target_type', 'post')
      .eq('target_id', postId)
    if (error) throw new AppError('INTERNAL', error.message)
    return (count ?? 0) > 0
  },

  async listByUser(_userId, kind) {
    const { data, error } = await client()
      .from('interactions')
      .select('target_id,created_at')
      .eq('kind', kind)
      .order('created_at', { ascending: false })
    if (error) throw new AppError('INTERNAL', error.message)
    return ((data as Array<{ target_id: string; created_at: string }> | null) ?? []).map((row) => ({
      targetType: 'post' as const,
      targetId: row.target_id,
      createdAt: Date.parse(row.created_at),
    }))
  },
}