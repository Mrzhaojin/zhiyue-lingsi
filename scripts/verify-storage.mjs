import { existsSync, readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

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


const { data: auth, error: authError } = await client.auth.signInWithPassword({
  email: envValue('CLOUD_TEST_EMAIL'),
  password: envValue('CLOUD_TEST_PASSWORD'),
})
if (authError) throw authError
const authClient = client

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const path = `${auth.user.id}/verify-${Date.now()}.png`
const upload = await client.storage.from('uploads').upload(path, png, { contentType: 'image/png', upsert: false })
check('登录用户可上传到本人目录', !upload.error, upload.error?.message)

const { data: publicData } = client.storage.from('uploads').getPublicUrl(path)
const publicUrl = publicData.publicUrl
const fetched = await fetch(publicUrl)
check('公开 URL 可访问', fetched.ok, `HTTP ${fetched.status} ${fetched.headers.get('content-type') ?? ''}`)
check('公开 URL 是图片', (fetched.headers.get('content-type') ?? '').startsWith('image/'))

const anon = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
const anonUpload = await anon.storage.from('uploads').upload(`${auth.user.id}/anon-${Date.now()}.png`, png, { contentType: 'image/png' })
check('匿名不能上传', Boolean(anonUpload.error), anonUpload.error?.message ?? '匿名上传成功了')

const oversized = Buffer.alloc(5 * 1024 * 1024 + 1, 1)
const bigUpload = await authClient.storage.from('uploads').upload(`${auth.user.id}/big-${Date.now()}.png`, oversized, { contentType: 'image/png' })
check('bucket 拒绝超过 5MB 的文件', Boolean(bigUpload.error), bigUpload.error?.message ?? '超大文件上传成功')

const wrongType = await authClient.storage.from('uploads').upload(`${auth.user.id}/bad-${Date.now()}.txt`, Buffer.from('hello'), { contentType: 'text/plain' })
check('bucket 拒绝非图片 MIME', Boolean(wrongType.error), wrongType.error?.message ?? '文本文件上传成功')

const remove = await client.storage.from('uploads').remove([path])
check('本人可删除自己的对象', !remove.error, remove.error?.message)

const failed = results.filter((item) => !item.ok)
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' 项通过')
process.exit(failed.length ? 1 : 0)