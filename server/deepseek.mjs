import { config } from './config.mjs'

function upstreamError(status) {
  if (status === 401 || status === 403) return Object.assign(new Error('上游模型鉴权失败'), { status: 502 })
  if (status === 429) return Object.assign(new Error('上游模型限流，请稍后重试'), { status: 429 })
  return Object.assign(new Error('上游模型服务异常'), { status: 502 })
}

function headers() {
  return {
    Authorization: `Bearer ${config.deepseek.apiKey}`,
    'Content-Type': 'application/json',
  }
}

export async function complete({ messages, maxTokens = config.deepseek.maxOutputTokens, temperature = config.deepseek.temperature, signal }) {
  const response = await fetch(`${config.deepseek.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({
      model: config.deepseek.model,
      messages,
      max_tokens: maxTokens,
      temperature,
      stream: false,
      ...(config.deepseek.thinkingDisabled ? { thinking: { type: 'disabled' } } : {}),
    }),
    signal: signal ?? AbortSignal.timeout(config.requestTimeoutMs),
  })
  if (!response.ok) throw upstreamError(response.status)
  const data = await response.json()
  const message = data?.choices?.[0]?.message
  const text = typeof message?.content === 'string' ? message.content.trim() : ''
  if (!text) throw Object.assign(new Error('模型未返回内容'), { status: 502 })
  return { text, usage: data?.usage ?? null, finishReason: data?.choices?.[0]?.finish_reason }
}

/** 逐段产出 SSE；reasoning_content 不向前端暴露，避免把思维链当正文。 */
export async function* streamChat({ messages, maxTokens = config.deepseek.maxOutputTokens, temperature = config.deepseek.temperature, signal, onUsage, onFinish }) {
  const response = await fetch(`${config.deepseek.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({
      model: config.deepseek.model,
      messages,
      max_tokens: maxTokens,
      temperature,
      stream: true,
      stream_options: { include_usage: true },
      ...(config.deepseek.thinkingDisabled ? { thinking: { type: 'disabled' } } : {}),
    }),
    signal,
  })
  if (!response.ok || !response.body) throw upstreamError(response.status)

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('data:')) continue
        const payload = trimmed.slice(5).trim()
        if (!payload || payload === '[DONE]') continue
        let parsed
        try {
          parsed = JSON.parse(payload)
        } catch {
          continue
        }
        if (parsed.usage) onUsage?.(parsed.usage)
        const finishReason = parsed?.choices?.[0]?.finish_reason
        if (finishReason) onFinish?.(finishReason)
        const delta = parsed?.choices?.[0]?.delta
        const content = typeof delta?.content === 'string' ? delta.content : ''
        if (content) yield content
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

export function parseJsonLoose(text) {
  const stripped = text.replace(/```json/gi, '```').replace(/```/g, '').trim()
  const start = stripped.indexOf('{')
  const end = stripped.lastIndexOf('}')
  if (start < 0 || end <= start) throw Object.assign(new Error('模型返回格式不符合要求'), { status: 502 })
  try {
    return JSON.parse(stripped.slice(start, end + 1))
  } catch {
    throw Object.assign(new Error('模型返回 JSON 解析失败'), { status: 502 })
  }
}