import { existsSync, readFileSync } from 'node:fs'
import { ensureIndex, ragStatus } from '../server/rag-index.mjs'
import { hybridRetrieve } from '../server/retrieval-v2.mjs'

const e2e = process.argv.includes('--e2e')
const dataset = JSON.parse(readFileSync('eval/rag-questions.json', 'utf8'))
await ensureIndex()
console.log('[eval] index', JSON.stringify(ragStatus()))

function matches(citation, expected) {
  if (!citation) return false
  if (expected.type === 'book') return citation.id === expected.id || citation.bookId === expected.id
  return citation.type === expected.type && citation.id === expected.id
}

let hitCount = 0
let reciprocalSum = 0
const misses = []
const answerableScores = []
for (const item of dataset.answerable) {
  const result = await hybridRetrieve(item.question, { topK: 5 })
  const citations = result?.citations ?? []
  const rank = citations.findIndex((citation) => matches(citation, item.expected))
  answerableScores.push(Number((citations[0]?.semanticScore ?? 0).toFixed(4)))
  if (rank >= 0) {
    hitCount += 1
    reciprocalSum += 1 / (rank + 1)
  } else {
    misses.push({ question: item.question, expected: item.expected, got: citations.map((citation) => citation.type + ':' + citation.id) })
  }
  console.log((rank >= 0 ? 'OK   ' : 'MISS ') + item.question + '  rank=' + (rank + 1) + '  top=' + (citations[0]?.title ?? '-'))
}

const recall = hitCount / dataset.answerable.length
const mrr = reciprocalSum / dataset.answerable.length
console.log('')
console.log('Recall@5 = ' + recall.toFixed(3) + '  MRR@5 = ' + mrr.toFixed(3))
console.log('answerable topSemantic =', JSON.stringify(answerableScores))
if (misses.length) console.log('misses =', JSON.stringify(misses, null, 2))

let retrievalPass = recall >= 0.75

if (!e2e) {
  console.log('')
  console.log('提示：拒答质量需端到端评测，使用 npm run eval:rag -- --e2e（需 BFF 运行）')
  process.exit(retrievalPass ? 0 : 1)
}

function envValue(key) {
  if (!existsSync('.env.local')) return ''
  for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const match = line.match(new RegExp('^' + key + '\\s*=\\s*(.*)$'))
    if (match) return match[1].trim()
  }
  return ''
}

const SUPABASE_URL = envValue('VITE_SUPABASE_URL')
const SUPABASE_KEY = envValue('VITE_SUPABASE_ANON_KEY')
const BFF = 'http://127.0.0.1:8787/api/ai'

const health = await fetch(BFF + '/health').catch(() => null)
if (!health || !health.ok) {
  console.log('BFF 未运行，跳过端到端评测')
  process.exit(retrievalPass ? 0 : 1)
}

const tokenRes = await fetch(SUPABASE_URL + '/auth/v1/token?grant_type=password', {
  method: 'POST',
  headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: envValue('CLOUD_TEST_EMAIL'), password: envValue('CLOUD_TEST_PASSWORD') }),
})
const token = (await tokenRes.json()).access_token
if (!token) { console.log('测试账号登录失败，跳过端到端评测'); process.exit(retrievalPass ? 0 : 1) }

async function ask(question) {
  const response = await fetch(BFF + '/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ messages: [{ role: 'user', content: question }], mode: 'rag' }),
    signal: AbortSignal.timeout(180000),
  })
  const text = await response.text()
  const content = [...text.matchAll(/event: delta\ndata: (\{.*?\})\n/g)].map((match) => JSON.parse(match[1]).content).join('')
  const meta = text.match(/event: meta\ndata: (\{.*?\})\n/)
  const citations = meta ? JSON.parse(meta[1]).citations ?? [] : []
  return { content, citations }
}

const REFUSAL = /(无法|没有|未提到|未提及|资料中|不包含|不知道|抱歉|未能|并未)/
let refused = 0
for (const question of dataset.unanswerable) {
  const answer = await ask(question)
  const ok = REFUSAL.test(answer.content)
  if (ok) refused += 1
  console.log((ok ? 'OK   ' : 'LEAK ') + '[refusal] ' + question + '  citations=' + answer.citations.length + '  answer=' + JSON.stringify(answer.content.slice(0, 120)))
}

let grounded = 0
const spotChecks = [
  { question: '《红楼梦》的作者是谁？', keyword: '曹雪芹' },
  { question: 'The Great Gatsby 的作者是谁？', keyword: 'Fitzgerald' },
]
for (const check of spotChecks) {
  const answer = await ask(check.question)
  const ok = answer.citations.length > 0 && answer.content.includes(check.keyword)
  if (ok) grounded += 1
  console.log((ok ? 'OK   ' : 'FAIL ') + '[grounded] ' + check.question + '  citations=' + answer.citations.length + '  keyword=' + check.keyword)
}

const refusalRate = refused / dataset.unanswerable.length
const groundedRate = grounded / spotChecks.length
console.log('')
console.log('Refusal(e2e) = ' + refusalRate.toFixed(3) + '  Grounded = ' + groundedRate.toFixed(3))
const pass = retrievalPass && refusalRate >= 0.75 && groundedRate === 1
process.exit(pass ? 0 : 1)