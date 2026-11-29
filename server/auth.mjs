import { createHash } from 'node:crypto'
import { config } from './config.mjs'

const cache = new Map()
const TTL_MS = 60_000
const MAX_CACHE = 2_000

function cacheKey(token) {
  return createHash('sha256').update(token).digest('hex')
}

export function userHash(user) {
  return user?.id ? createHash('sha256').update(user.id).digest('hex').slice(0, 12) : 'anon'
}

/** 用 Supabase /auth/v1/user 校验 access token；token 不落日志、不进缓存明文 key。 */
export async function verifyAccessToken(token) {
  if (!token) return null
  const key = cacheKey(token)
  const hit = cache.get(key)
  if (hit && hit.expiresAt > Date.now()) return hit.user

  try {
    const response = await fetch(`${config.supabase.url}/auth/v1/user`, {
      headers: { apikey: config.supabase.anonKey, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8_000),
    })
    if (!response.ok) return null
    const raw = await response.json()
    if (!raw || typeof raw.id !== 'string') return null
    const user = { id: raw.id, email: typeof raw.email === 'string' ? raw.email : undefined }
    if (cache.size > MAX_CACHE) cache.clear()
    cache.set(key, { user, expiresAt: Date.now() + TTL_MS })
    return user
  } catch {
    return null
  }
}

export function bearerToken(req) {
  const header = req.headers.authorization
  if (typeof header !== 'string') return ''
  const match = header.match(/^Bearer\s+(.+)$/i)
  return match ? match[1].trim() : ''
}