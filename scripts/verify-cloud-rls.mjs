import { readFileSync, existsSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

function loadEnv() {
  const env = {}
  if (existsSync('.env.local')) {
    for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
      const match = line.match(/^([A-Z0-9_]+)\s*=\s*(.*)$/)
      if (match) env[match[1]] = match[2].trim()
    }
  }
  return { ...env, ...process.env }
}

const env = loadEnv()
if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_ANON_KEY) throw new Error('缺少 Supabase 配置')
if (!env.CLOUD_TEST_EMAIL || !env.CLOUD_TEST_PASSWORD) throw new Error('缺少 CLOUD_TEST_EMAIL / CLOUD_TEST_PASSWORD')

const user = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false } })
const anon = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false } })
const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? ' — ' + detail : ''}`)
}

const { data: login, error: loginError } = await user.auth.signInWithPassword({
  email: env.CLOUD_TEST_EMAIL,
  password: env.CLOUD_TEST_PASSWORD,
})
if (loginError) throw loginError
const uid = login.user.id

// 1. 建草稿
const { data: note, error: noteError } = await user
  .from('notes')
  .insert({ author_id: uid, title: 'RLS 契约测试笔记', content_text: '仅用于自动化验证，结束会软删除。', status: 'draft' })
  .select('id')
  .single()
check('登录用户可建自己的草稿', !noteError, noteError?.message ?? note?.id)
if (!note) process.exit(1)

// 2. 匿名看不到草稿
const { data: anonDrafts } = await anon.from('notes').select('id').eq('id', note.id)
check('匿名看不到草稿', (anonDrafts ?? []).length === 0)

// 3. 发布
const { data: postId, error: publishError } = await user.rpc('publish_note', { p_note_id: note.id })
check('publish_note 成功', !publishError && Boolean(postId), publishError?.message ?? postId)

// 4. 匿名可见已发布内容
const { data: anonNotes } = await anon.from('notes').select('id').eq('id', note.id)
const { data: anonPosts } = await anon.from('posts').select('id,kind').eq('id', postId)
check('匿名可见已发布笔记', (anonNotes ?? []).length === 1)
check('匿名可见引用型帖子', (anonPosts ?? []).length === 1 && anonPosts[0].kind === 'note')

// 5. 点赞 RPC 与计数
const { data: active, error: likeError } = await user.rpc('toggle_interaction', { p_kind: 'like', p_target_id: postId })
const { data: post } = await anon.from('posts').select('stats').eq('id', postId).single()
check('toggle_interaction 返回 true', !likeError && active === true, likeError?.message)
check('帖子点赞计数 +1', post?.stats?.likes === 1, JSON.stringify(post?.stats))

// 6. 不能自提权
const { error: escalateError } = await user.from('profiles').update({ role: 'admin' }).eq('id', uid)
check('普通用户不能自提权', Boolean(escalateError), escalateError?.message?.split('\n')[0] ?? '没有报错')

// 7. 取消发布 + 软删，清理测试数据
const { error: unpublishError } = await user.rpc('unpublish_note', { p_note_id: note.id })
const { error: deleteError } = await user.rpc('soft_delete_note', { p_note_id: note.id })
check('取消发布', !unpublishError, unpublishError?.message)
check('软删测试笔记', !deleteError, deleteError?.message)
const { data: afterDelete } = await anon.from('notes').select('id').eq('id', note.id)
check('软删后匿名不可见', (afterDelete ?? []).length === 0)

const failed = results.filter((item) => !item.ok)
console.log(`\n${results.length - failed.length}/${results.length} 项通过`)
process.exit(failed.length ? 1 : 0)