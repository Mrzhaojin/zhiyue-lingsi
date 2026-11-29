const MARKER = '/storage/v1/object/public/uploads/'

export function extractUploadPath(url) {
  if (typeof url !== 'string') return null
  const index = url.indexOf(MARKER)
  if (index < 0) return null
  const path = decodeURIComponent(url.slice(index + MARKER.length))
  return path || null
}

function isRecent(deletedAt, graceDays) {
  if (!deletedAt) return true
  const deleted = Date.parse(deletedAt)
  if (!Number.isFinite(deleted)) return true
  return Date.now() - deleted < graceDays * 24 * 60 * 60 * 1000
}

/** 收集仍然有效的引用：未删除内容 + 回收期内内容 + 当前头像。 */
export async function collectReferences(client, userId, graceDays) {
  const [posts, notes, profile] = await Promise.all([
    client.from('posts').select('id,image_urls,deleted_at').eq('author_id', userId),
    client.from('notes').select('id,image_urls,deleted_at').eq('author_id', userId),
    client.from('profiles').select('avatar_url').eq('id', userId).maybeSingle(),
  ])
  if (posts.error) throw new Error('读取帖子引用失败：' + posts.error.message)
  if (notes.error) throw new Error('读取笔记引用失败：' + notes.error.message)

  const referenced = new Set()
  for (const row of [...(posts.data ?? []), ...(notes.data ?? [])]) {
    if (!isRecent(row.deleted_at, graceDays)) continue
    for (const url of row.image_urls ?? []) {
      const path = extractUploadPath(url)
      if (path) referenced.add(path)
    }
  }
  const avatar = extractUploadPath(profile.data?.avatar_url ?? '')
  if (avatar) referenced.add(avatar)
  return referenced
}

export async function listUserObjects(client, userId) {
  const { data, error } = await client.storage.from('uploads').list(userId, { limit: 1000 })
  if (error) throw new Error('列出 Storage 对象失败：' + error.message)
  return (data ?? []).map((item) => ({ path: userId + '/' + item.name, createdAt: item.created_at, name: item.name }))
}

export async function runCleanup({ client, userId, graceDays = 30, dryRun = false }) {
  const referenced = await collectReferences(client, userId, graceDays)
  const objects = await listUserObjects(client, userId)
  const cutoff = Date.now() - graceDays * 24 * 60 * 60 * 1000
  const candidates = objects.filter((object) => {
    if (referenced.has(object.path)) return false
    const createdAt = Date.parse(object.createdAt ?? '')
    return !Number.isFinite(createdAt) || createdAt < cutoff
  })
  if (candidates.length && !dryRun) {
    const { error } = await client.storage.from('uploads').remove(candidates.map((object) => object.path))
    if (error) throw new Error('删除孤儿对象失败：' + error.message)
  }
  return {
    scanned: objects.length,
    referenced: objects.filter((object) => referenced.has(object.path)).length,
    deleted: candidates.length,
    dryRun,
    graceDays,
    candidates: candidates.map((object) => object.path),
  }
}