import { existsSync, readFileSync } from 'node:fs'

function envValue(key) {
  if (!existsSync('.env.local')) return ''
  for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const match = line.match(new RegExp('^' + key + '\\s*=\\s*(.*)$'))
    if (match) return match[1].trim()
  }
  return ''
}

const BASE = 'http://127.0.0.1:8787/api/ai'
const SUPABASE_URL = envValue('VITE_SUPABASE_URL')
const SUPABASE_KEY = envValue('VITE_SUPABASE_ANON_KEY')
const EMAIL = envValue('CLOUD_TEST_EMAIL')
const PASSWORD = envValue('CLOUD_TEST_PASSWORD')

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? ' — ' + detail : ''}`)
}

const health = await fetch(`${BASE}/health`)
const healthBody = await health.text()
check('BFF 健康检查', health.ok && healthBody.includes('deepseek-flash'), `HTTP ${health.status}`)
const healthJson = (() => { try { return JSON.parse(healthBody) } catch { return null } })()
check('RAG 索引已就绪', healthJson?.rag?.status === 'ready' && healthJson.rag.chunks > 0, `${healthJson?.rag?.status ?? 'unknown'} / ${healthJson?.rag?.chunks ?? 0} chunks`)
check('健康响应不含密钥', !healthBody.includes('sk-') && !healthBody.includes('DEEPSEEK'))

const unauthorized = await fetch(`${BASE}/chat`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
})
check('未登录调用被拒绝', unauthorized.status === 401, `HTTP ${unauthorized.status}`)

const tokenRes = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
})
const tokenJson = await tokenRes.json()
const token = tokenJson.access_token
check('测试账号获取 token', Boolean(token), token ? 'ok' : JSON.stringify(tokenJson).slice(0, 120))
const auth = { Authorization: `Bearer ${token}` }

async function sseChat(body) {
  const response = await fetch(`${BASE}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...auth },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120_000),
  })
  const text = await response.text()
  const deltas = [...text.matchAll(/event: delta\ndata: (\{.*?\})\n/g)].map((m) => JSON.parse(m[1]).content).join('')
  const meta = text.match(/event: meta\ndata: (\{.*?\})\n/)
  return { status: response.status, text, deltas, meta: meta ? JSON.parse(meta[1]) : null }
}

const chat = await sseChat({ messages: [{ role: 'user', content: '用一句话说明阅读的价值。' }] })
const doneMatch = chat.text.match(/event: done\ndata: (\{.*?\})\n/)
const doneData = doneMatch ? JSON.parse(doneMatch[1]) : null
check('登录后流式对话', chat.status === 200 && chat.deltas.length > 0, `HTTP ${chat.status}, 字符 ${chat.deltas.length}`)
check('回答没有被截断', doneData?.finishReason === 'stop', `finishReason=${doneData?.finishReason ?? 'missing'}`)
check('回答长度合理（非空壳）', chat.deltas.length > 30, `${chat.deltas.length} 字符`)
check('回答无乱码替换符', !chat.deltas.includes('\uFFFD'))

const rag = await sseChat({ messages: [{ role: 'user', content: '红楼梦讲了什么？' }], mode: 'rag' })
check('RAG 模式返回引用字段', rag.status === 200 && rag.meta && Array.isArray(rag.meta.citations), `引用 ${rag.meta?.citations?.length ?? 'n/a'} 条`)
check('RAG 至少命中一条公开语料', Array.isArray(rag.meta?.citations) && rag.meta.citations.length > 0, `引用 ${rag.meta?.citations?.length ?? 0} 条`)

const retrieve = await fetch(`${BASE}/retrieve`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...auth },
  body: JSON.stringify({ query: '红楼梦的作者是谁' }),
  signal: AbortSignal.timeout(60_000),
})
const retrieveBody = await retrieve.json().catch(() => ({}))
check('检索接口返回引用', retrieve.ok && Array.isArray(retrieveBody.citations) && retrieveBody.citations.length > 0, `mode=${retrieveBody.mode ?? 'n/a'}`)

async function post(path, body) {
  const response = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...auth },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120_000),
  })
  return { status: response.status, body: await response.json().catch(() => ({})) }
}

const translate = await post('/translate', { text: '阅读使人自由。', to: 'en' })
check('翻译接口', translate.status === 200 && typeof translate.body.text === 'string' && translate.body.text.length > 0, translate.body.text?.slice(0, 60))

const word = await post('/word', { word: 'ephemeral' })
check('查词接口', word.status === 200 && typeof word.body.meaning === 'string' && word.body.meaning.length > 0, word.body.meaning?.slice(0, 40))

const responses = await post('/responses', { input: '一句话概括《狂人日记》的主题。', system: '回答不超过 60 字。' })
check('非流式赏析接口', responses.status === 200 && typeof responses.body.text === 'string', responses.body.text?.slice(0, 50))

const corsOk = await fetch(`${BASE}/health`, { headers: { Origin: 'http://localhost:5173' } })
check('允许来源 CORS', corsOk.headers.get('access-control-allow-origin') === 'http://localhost:5173')
const corsBad = await fetch(`${BASE}/health`, { headers: { Origin: 'http://evil.example' } })
check('非白名单来源无 CORS', !corsBad.headers.get('access-control-allow-origin'))

const failed = results.filter((item) => !item.ok)
console.log(`\n${results.length - failed.length}/${results.length} 项通过`)
process.exit(failed.length ? 1 : 0)