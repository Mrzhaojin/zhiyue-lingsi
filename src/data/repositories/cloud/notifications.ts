import { AppError } from '../../../domain/errors'
import type { NotificationRepository } from '../types'
import { mapNotification } from './mappers'
import { client, currentUid, fail } from './shared'
import type { Row } from './shared'

export const cloudNotificationRepository: NotificationRepository = {
  async list(_userId: string) {
    const { data, error } = await client().from('notifications').select('*').order('created_at', { ascending: false })
    const rows = fail(data, error) as unknown as Row[]
    return rows.map(mapNotification)
  },

  async unreadCount(_userId: string) {
    const { count, error } = await client()
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .is('read_at', null)
    if (error) throw new AppError('INTERNAL', error.message)
    return count ?? 0
  },

  async markRead(id: string) {
    const { error } = await client().from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id)
    if (error) throw new AppError('INTERNAL', error.message)
  },

  async markAllRead(_userId: string) {
    const uid = await currentUid()
    const { error } = await client()
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', uid)
      .is('read_at', null)
    if (error) throw new AppError('INTERNAL', error.message)
  },
}