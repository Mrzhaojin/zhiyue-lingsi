import type { PostgrestError } from '@supabase/supabase-js'
import { AppError } from '../../../domain/errors'
import { requireSupabase } from '../../../lib/supabase'

export type Row = Record<string, unknown>

export function client() {
  return requireSupabase()
}

export async function currentUid(): Promise<string> {
  const { data, error } = await client().auth.getUser()
  if (error || !data.user) throw new AppError('UNAUTHORIZED', '请先登录')
  return data.user.id
}

export function mapError(error: PostgrestError | null, fallback = '云端操作失败'): AppError {
  if (!error) return new AppError('INTERNAL', fallback)
  if (error.code === 'PGRST116') return new AppError('NOT_FOUND', '记录不存在')
  if (error.code === '23505') return new AppError('CONFLICT', '记录已存在')
  if (error.code === '42501' || error.code === 'PGRST301') return new AppError('FORBIDDEN', error.message)
  if (error.code === 'PGRST202' || error.code === '42883') return new AppError('UNAVAILABLE', '服务端函数未部署')
  return new AppError('INTERNAL', error.message || fallback)
}

export function fail<T>(data: T, error: PostgrestError | null, fallback?: string): NonNullable<T> {
  if (error) throw mapError(error, fallback)
  if (data === null || data === undefined) throw new AppError('NOT_FOUND', fallback ?? '记录不存在')
  return data as NonNullable<T>
}

export function toMillis(value: unknown, fallback = 0): number {
  if (typeof value === 'number') return value
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) ? parsed : fallback
  }
  return fallback
}

export function toIso(value: number | undefined): string | undefined {
  return typeof value === 'number' ? new Date(value).toISOString() : undefined
}

export function str(row: Row, key: string): string {
  const value = row[key]
  return typeof value === 'string' ? value : ''
}

export function optionalStr(row: Row, key: string): string | undefined {
  const value = row[key]
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

export function num(row: Row, key: string, fallback = 0): number {
  const value = row[key]
  return typeof value === 'number' ? value : fallback
}

export function strArray(row: Row, key: string): string[] {
  const value = row[key]
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

export function cursorOffset(cursor: string | null | undefined): number {
  if (!cursor) return 0
  const parsed = Number(cursor)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
}

export function nextCursor(offset: number, rowCount: number, limit: number): string | null {
  return rowCount === limit ? String(offset + rowCount) : null
}

export function escapeLike(query: string): string {
  return query.replace(/[,()%_]/g, ' ').trim()
}

export function nowMs(): number {
  return Date.now()
}