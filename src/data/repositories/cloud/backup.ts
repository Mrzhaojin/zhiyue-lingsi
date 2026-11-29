import { AppError } from '../../../domain/errors'
import type { BackupRepository } from '../types'

const MESSAGE = '云端模式已由 Supabase 托管数据；请在 Supabase Dashboard 使用数据库备份/恢复，应用内不再提供 JSON 导入导出。'

export const cloudBackupRepository: BackupRepository = {
  async exportJson() {
    throw new AppError('UNAVAILABLE', MESSAGE)
  },
  async importJson() {
    throw new AppError('UNAVAILABLE', MESSAGE)
  },
  async sizeBytes() {
    throw new AppError('UNAVAILABLE', MESSAGE)
  },
}