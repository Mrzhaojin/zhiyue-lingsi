import { runtimeMode } from '../../lib/runtimeConfig'
import type { Repositories } from './types'
import { cloudRepositories } from './cloud'
import { localRepositories } from './local'

/**
 * 仓储入口：本地模式读写 IndexedDB，云端模式读写 Supabase。
 * 页面与 feature hooks 只依赖这个对象，不直接依赖具体实现。
 */
export const repositories: Repositories = runtimeMode === 'cloud' ? cloudRepositories : localRepositories

export type * from './types'