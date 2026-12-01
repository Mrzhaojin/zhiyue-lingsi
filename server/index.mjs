import { createServer } from 'node:http'
import { bearerToken, userHash, verifyAccessToken } from './auth.mjs'
import { assertConfig, config, safeConfigSummary } from './config.mjs'
import { complete, parseJsonLoose, streamChat } from './deepseek.mjs'
import { applyCors, clientIp, logRequest, readJson, sendJson, sseInit, sseSend } from './http.mjs'
import { createConcurrencyGuard, createRateLimiter } from './rate-limit.mjs'
import { buildRagMessages, retrieve } from './rag.mjs'
import { ensureIndex, ragStatus } from './rag-index.mjs'
import { hybridRetrieve } from './retrieval-v2.mjs'

assertConfig()

const startedAt = Date.now()

const limiter = createRateLimiter({ perMinute: config.rate.perMinute, perDay: config.rate.perDay })
const guard = createConcurrencyGuard(20)

const DEFAULT_CHAT_SYSTEM = [
  '你是“智阅灵思”的阅读助手。',
  '用中文回答，结构清晰：先给结论，再分点说明，适当使用 Markdown 标题、列表和表格。',
  '回答要具体、可执行；不确定时直接说明，不要编造。不要输出思考过程。',
  '除非用户要求展开，否则控制在 500 字以内。',
].join('')

const TRANSLATE_TARGETS = {
  zh: '中文',
  en: '英文',
  ja: '日文',
  ko: '韩文',
  modern: '现代汉语',
  classic: '文言文',
}

function normalizeMessages(raw) {
  if (!Array.isArray(raw) || raw.length === 0) throw Object.assign(new Error('messages 不能为空'), { status: 400 })
  if (raw.length > 20) throw Object.assign(new Error('消息条数过多'), { status: 400 })
  const messages = []
  let total = 0
  for (const item of raw) {
    const role = item?.role
    const content = item?.content
    if (role !== 'user' && role !== 'assistant') throw Object.assign(new Error('消息角色不合法'), { status: 400 })
    if (typeof content !== 'string' || !content.trim()) throw Object.assign(new Error('消息内容不能为空'), { status: 400 })
    if (content.length > 8_000) throw Object.assign(new Error('单条消息过长'), { status: 400 })
    total += content.length
    messages.push({ role, content })
  }
  if (total > 24_000) throw Object.assign(new Error('对话内容过长'), { status: 400 })
  return messages
}

function lastUserContent(messages) {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === 'user') return messages[i].content
  }
  return ''
}

async function authenticate(req, res) {
  const token = bearerToken(req)
  const user = await verifyAccessToken(token)
  if (!user) {
    sendJson(res, 401, { error: '登录状态无效，请重新登录后再使用 AI' })
    return null
  }
  const limit = limiter.check(user.id)
  if (!limit.ok) {
    res.setHeader('Retry-After', String(limit.retryAfter))
    sendJson(res, 429, { error: 'AI 调用过于频繁，请稍后再试' })
    return null
  }
  return user
}

async function handleChat(req, res, user) {
  const body = await readJson(req)
  const messages = normalizeMessages(body.messages)
  const mode = body.mode === 'rag' ? 'rag' : 'chat'
  const bookId = typeof body.bookId === 'string' ? body.bookId : undefined
  const system = typeof body.system === 'string' ? body.system.slice(0, 4_000) : undefined

  let payload = messages
  let citations = []
  if (mode === 'rag') {
    const query = lastUserContent(messages)
    const hybrid = await hybridRetrieve(query, { bookId })
    citations = hybrid?.citations ?? (await retrieve({ query, bookId }))
    payload = buildRagMessages({ query, sources: citations, system: system ?? DEFAULT_CHAT_SYSTEM })
  } else {
    payload = [{ role: 'system', content: system ?? DEFAULT_CHAT_SYSTEM }, ...messages]
  }

  if (!guard.tryAcquire()) {
    sendJson(res, 429, { error: 'AI 并发已满，请稍后再试' })
    return
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs)
  req.on('close', () => controller.abort())

  let started = false
  try {
    sseInit(res)
    started = true
    sseSend(res, 'meta', { mode, citations })

    let chars = 0
    let finishReason = ''
    for await (const chunk of streamChat({
      messages: payload,
      signal: controller.signal,
      onFinish: (reason) => {
        finishReason = reason
      },
    })) {
      chars += chunk.length
      if (chars > 20_000) break
      sseSend(res, 'delta', { content: chunk })
    }
    if (chars === 0) {
      sseSend(res, 'error', { error: finishReason === 'length' ? '回答被截断，请重试' : '模型未返回内容，请重试' })
      res.end()
      return
    }
    sseSend(res, 'done', { chars, finishReason })
    res.end()
  } catch (error) {
    if (!started) throw error
    sseSend(res, 'error', { error: 'AI 生成中断，请重试' })
    res.end()
  } finally {
    clearTimeout(timeout)
    guard.release()
  }
}

async function handleRetrieve(req, res) {
  const body = await readJson(req)
  const query = typeof body.query === 'string' ? body.query.slice(0, 500) : ''
  if (!query.trim()) throw Object.assign(new Error('query 不能为空'), { status: 400 })
  const bookId = typeof body.bookId === 'string' ? body.bookId : undefined
  const hybrid = await hybridRetrieve(query, { bookId })
  const citations = hybrid?.citations ?? (await retrieve({ query, bookId }))
  sendJson(res, 200, { mode: hybrid?.mode ?? 'lexical', citations, index: ragStatus() })
}

async function handleResponses(req, res) {
  const body = await readJson(req)
  const input = typeof body.input === 'string' ? body.input.slice(0, 12_000) : ''
  if (!input.trim()) throw Object.assign(new Error('input 不能为空'), { status: 400 })
  const system = typeof body.system === 'string' ? body.system.slice(0, 4_000) : undefined
  const result = await complete({
    messages: [
      ...(system ? [{ role: 'system', content: system }] : []),
      { role: 'user', content: input },
    ],
    maxTokens: 3_000,
  })
  sendJson(res, 200, { text: result.text, finishReason: result.finishReason })
}

async function handleTranslate(req, res) {
  const body = await readJson(req)
  const text = typeof body.text === 'string' ? body.text.slice(0, 8_000) : ''
  const target = TRANSLATE_TARGETS[body.to]
  if (!text.trim() || !target) throw Object.assign(new Error('翻译参数不合法'), { status: 400 })
  const result = await complete({
    messages: [
      { role: 'system', content: `你是专业翻译。把用户给出的文本翻译成${target}，只输出译文，不要解释。` },
      { role: 'user', content: text },
    ],
    maxTokens: 1_200,
    temperature: 0.3,
  })
  sendJson(res, 200, { text: result.text })
}

async function handleWord(req, res) {
  const body = await readJson(req)
  const word = typeof body.word === 'string' ? body.word.slice(0, 64).trim() : ''
  if (!word) throw Object.assign(new Error('word 不能为空'), { status: 400 })
  const result = await complete({
    messages: [
      {
        role: 'system',
        content:
          '你是英语词典。输出严格 JSON：{"phonetic":"音标","pos":"词性","meaning":"中文释义","example":"英文例句"}，不要输出多余文字。',
      },
      { role: 'user', content: word },
    ],
    maxTokens: 400,
    temperature: 0.2,
  })
  const parsed = parseJsonLoose(result.text)
  sendJson(res, 200, {
    phonetic: typeof parsed.phonetic === 'string' ? parsed.phonetic : undefined,
    pos: typeof parsed.pos === 'string' ? parsed.pos : undefined,
    meaning: typeof parsed.meaning === 'string' ? parsed.meaning : '',
    example: typeof parsed.example === 'string' ? parsed.example : '',
  })
}

const server = createServer(async (req, res) => {
  const startedAt = Date.now()
  const path = (req.url ?? '/').split('?')[0]
  applyCors(req, res)
  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  try {
    if (req.method === 'GET' && (path === '/healthz' || path === '/api/ai/health')) {
      sendJson(res, 200, {
        ok: true,
        service: 'zhiyue-bff',
        uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
        model: config.deepseek.model,
        rag: ragStatus(),
      })
      return
    }
    if (req.method !== 'POST') {
      sendJson(res, 404, { error: 'Not Found' })
      return
    }
    if (!['/api/ai/chat', '/api/ai/responses', '/api/ai/translate', '/api/ai/word', '/api/ai/retrieve'].includes(path)) {
      sendJson(res, 404, { error: 'Not Found' })
      return
    }

    const user = await authenticate(req, res)
    if (!user) return

    if (path === '/api/ai/chat') await handleChat(req, res, user)
    else if (path === '/api/ai/responses') await handleResponses(req, res)
    else if (path === '/api/ai/translate') await handleTranslate(req, res)
    else if (path === '/api/ai/retrieve') await handleRetrieve(req, res)
    else await handleWord(req, res)

    logRequest({ method: req.method, path, status: res.statusCode, ms: Date.now() - startedAt, userHash: userHash(user) })
  } catch (error) {
    const status = typeof error.status === 'number' ? error.status : 500
    if (!res.headersSent) sendJson(res, status, { error: status >= 500 ? 'AI 服务暂时不可用' : error.message })
    else res.end()
    logRequest({ method: req.method, path, status, ms: Date.now() - startedAt, user: 'error' })
  }
})

server.requestTimeout = config.requestTimeoutMs + 15_000
server.headersTimeout = 20_000

server.listen(config.port, process.env.BFF_HOST ?? '127.0.0.1', () => {
  console.log('[bff] started', JSON.stringify(safeConfigSummary()))
  // 后台构建向量索引；聊天在索引未就绪时回退关键词检索
  ensureIndex().catch((error) => {
    console.error('[rag] 索引构建失败：', error instanceof Error ? error.message : error)
  })
})

function shutdown() {
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(1), 5_000)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)