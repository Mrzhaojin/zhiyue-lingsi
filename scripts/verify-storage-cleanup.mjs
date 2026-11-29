import { existsSync, readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { runCleanup } from './lib/storage-cleanup.mjs'

function envValue(key) {
  if (!existsSync('.env.local')) return ''
  for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const match = line.match(new RegExp('^' + key + '\\s*=\\s*(.*)$'))
    if (match) return match[1].trim()
  }
  return ''
}

const url = envValue('VITE_SUPABASE_URL')
const key = envValue('VITE_SUPABASE_ANON_KEY')
const client = createClient(url, key, { auth: { persistSession: false } })
const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log((ok ? '✅ ' : '❌ ') + name + (detail ? ' — ' + detail : ''))
}

const { data: auth, error } = await client.auth.signInWithPassword({ email: envValue('CLOUD_TEST_EMAIL'), password: envValue('CLOUD_TEST_PASSWORD') })
if (error) throw error
const uid = auth.user.id
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const stamp = Date.now()
const orphanPath = uid + '/orphan-' + stamp + '.png'
const refPath = uid + '/ref-' + stamp + '.png'

const orphan = await client.storage.from('uploads').upload(orphanPath, png, { contentType: 'image/png' })
const ref = await client.storage.from('uploads').upload(refPath, png, { contentType: 'image/png' })
check('准备孤儿对象', !orphan.error, orphan.error?.message)
check('准备被引用对象', !ref.error, ref.error?.message)

const refUrl = client.storage.from('uploads').getPublicUrl(refPath).data.publicUrl
const note = await client.from('notes').insert({ author_id: uid, title: 'cleanup verify', content_text: 'ref image', status: 'draft', image_urls: [refUrl] }).select('id').single()
check('创建引用该对象的笔记', !note.error, note.error?.message)

const first = await runCleanup({ client, userId: uid, graceDays: 0, dryRun: false })
check('孤儿对象被清理', first.candidates.includes(orphanPath), JSON.stringify(first.candidates))
check('被引用对象保留', !first.candidates.includes(refPath))

const list = await client.storage.from('uploads').list(uid, { limit: 1000 })
const names = (list.data ?? []).map((item) => uid + '/' + item.name)
check('Storage 中孤儿已删除', !names.includes(orphanPath))
check('Storage 中被引用对象仍在', names.includes(refPath))

if (note.data?.id) await client.rpc('soft_delete_note', { p_note_id: note.data.id })
const second = await runCleanup({ client, userId: uid, graceDays: 0, dryRun: false })
check('软删后引用释放，对象在宽限期 0 下被清理', second.candidates.includes(refPath), JSON.stringify(second.candidates))

const failed = results.filter((item) => !item.ok)
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' 项通过')
process.exit(failed.length ? 1 : 0)