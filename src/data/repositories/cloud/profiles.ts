import { AppError } from '../../../domain/errors'
import type { User } from '../../../domain/models'
import type { ProfileRepository } from '../types'
import { mapUser } from './mappers'
import { client, currentUid, fail, mapError } from './shared'
import type { Row } from './shared'

async function settingsFor(userId: string, currentId: string | null): Promise<Row | null> {
  if (userId !== currentId) return null
  const { data } = await client().from('user_settings').select('*').eq('user_id', userId).maybeSingle()
  return (data as unknown as Row | null) ?? null
}

async function loadUser(id: string): Promise<User | null> {
  const { data, error } = await client().from('profiles').select('*').eq('id', id).maybeSingle()
  if (error) throw mapError(error)
  if (!data) return null
  const { data: auth } = await client().auth.getUser()
  const currentId = auth.user?.id ?? null
  return mapUser(data as unknown as Row, await settingsFor(id, currentId))
}

export const cloudProfileRepository: ProfileRepository = {
  async get(id: string) {
    return loadUser(id)
  },

  async current() {
    const uid = await currentUid()
    const user = await loadUser(uid)
    if (!user) throw new AppError('NOT_FOUND', '当前账号还没有 profile 记录')
    return user
  },

  async ensure(input) {
    const existing = await loadUser(input.id)
    if (existing) return existing
    const { error } = await client().from('profiles').insert({
      id: input.id,
      nickname: input.nickname,
      role: input.role ?? 'user',
    })
    if (error) throw mapError(error, '创建 profile 失败')
    const created = await loadUser(input.id)
    if (!created) throw new AppError('INTERNAL', '创建 profile 后读取失败')
    return created
  },

  async listByIds(ids: string[]) {
    if (!ids.length) return {}
    const { data, error } = await client().from('profiles').select('*').in('id', ids)
    const rows = fail(data, error) as unknown as Row[]
    const { data: auth } = await client().auth.getUser()
    const currentId = auth.user?.id ?? null
    const result: Record<string, User> = {}
    for (const row of rows) {
      const id = String(row.id)
      result[id] = mapUser(row, await settingsFor(id, currentId))
    }
    return result
  },

  async stats(userId: string) {
    const user = await loadUser(userId)
    if (!user) return { posts: 0, notes: 0 }
    return { posts: user.stats.postsCount, notes: user.stats.notesCount }
  },

  async update(patch: Partial<User>) {
    const uid = await currentUid()
    if (patch.stats) throw new AppError('FORBIDDEN', '统计由系统维护，不能直接修改')
    if (patch.role) throw new AppError('FORBIDDEN', '角色只能由管理员修改')

    const profilePatch: Row = {}
    if (patch.nickname !== undefined) profilePatch.nickname = patch.nickname
    if (patch.bio !== undefined) profilePatch.bio = patch.bio ?? ''
    if (patch.profileTag !== undefined) profilePatch.profile_tag = patch.profileTag ?? null
    if (patch.avatarUrl !== undefined) profilePatch.avatar_url = patch.avatarUrl ?? null
    if (Object.keys(profilePatch).length) {
      const { error } = await client().from('profiles').update(profilePatch).eq('id', uid)
      if (error) throw mapError(error, '更新资料失败')
    }

    if (patch.settings) {
      const settings = patch.settings
      const { error } = await client()
        .from('user_settings')
        .upsert({
          user_id: uid,
          theme: settings.theme,
          reading: settings.reading,
          notifications: settings.notifications,
        })
      if (error) throw mapError(error, '更新设置失败')
    }

    const updated = await loadUser(uid)
    if (!updated) throw new AppError('NOT_FOUND', '资料不存在')
    return updated
  },
}