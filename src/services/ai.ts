import type { AITextAnalysis } from '../domain/models'
import { supabase } from '../lib/supabase'
import { aiProxyUrl } from '../lib/runtimeConfig'

// AI 传输层：浏览器只调用同源 BFF，模型密钥永远不下发到前端。
// 代理未配置或未登录时明确抛错，不返回「演示释义」这类假数据。

const AI_TIMEOUT_MS = 30_000

export class AIUnavailableError extends Error {
  constructor(message = 'AI 服务未配置：请启动 BFF 并确认已登录云端账号。') {
    super(message)
    this.name = 'AIUnavailableError'
  }
}

function aiBase(): string {
  if (!aiProxyUrl) throw new AIUnavailableError()
  return aiProxyUrl
}

async function authHeaders(): Promise<Record<string, string>> {
  if (!supabase) throw new AIUnavailableError('AI 仅在云端模式可用，请先配置 Supabase 并登录。')
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session?.access_token) throw new AIUnavailableError('登录状态已失效，请重新登录后再使用 AI。')
  return { Authorization: `Bearer ${data.session.access_token}` }
}

async function postJson<T>(path: string, body: unknown, timeoutMs = AI_TIMEOUT_MS): Promise<T> {
  const response = await fetch(`${aiBase()}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok) {
    const raw = await response.json().catch(() => null)
    const detail = raw && typeof raw.error === 'string' ? raw.error : ''
    throw new Error(detail || `AI 服务返回 ${response.status}`)
  }
  return (await response.json()) as T
}

async function callDoubaoAPI(prompt: string, systemPrompt?: string): Promise<string> {
  const data = await postJson<{ text?: string }>('/responses', { input: prompt, system: systemPrompt })
  if (!data.text) throw new Error('AI 服务返回了空结果')
  return data.text
}

export type AICitation = { type: 'book' | 'chapter' | 'note'; id: string; title: string; snippet: string; to: string }

export type ChatOptions = {
  systemPrompt?: string
  mode?: 'chat' | 'rag'
  bookId?: string
  onCitations?: (citations: AICitation[]) => void
}

/**
 * 聊天流：消费 BFF 的 SSE（event: delta / data: {"content":"..."}）。
 * 注意：一个网络包里可能包含多个 SSE 事件，必须全部处理，不能遇到第一个 delta 就返回。
 */
export async function streamDoubaoAPI(
  messages: Array<{ role: string; content: string }>,
  options: ChatOptions = {},
  signal?: AbortSignal,
): Promise<ReadableStream<string>> {
  const response = await fetch(`${aiBase()}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify({
      messages,
      system: options.systemPrompt,
      mode: options.mode ?? 'chat',
      bookId: options.bookId,
    }),
    signal: signal ?? AbortSignal.timeout(120_000),
  })
  if (!response.ok) {
    const raw = await response.json().catch(() => null)
    throw new Error((raw && typeof raw.error === 'string' && raw.error) || `AI 服务返回 ${response.status}`)
  }
  if (!response.body) throw new Error('AI 服务未返回流式响应')

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  function handleBlock(controller: ReadableStreamDefaultController<string>, block: string): 'continue' | 'done' {
    const lines = block.split('\n')
    const event = lines.find((line) => line.startsWith('event:'))?.slice(6).trim() ?? 'message'
    const payload = lines.find((line) => line.startsWith('data:'))?.slice(5).trim()
    if (!payload) return 'continue'
    let parsed: Record<string, unknown>
    try {
      parsed = JSON.parse(payload) as Record<string, unknown>
    } catch {
      return 'continue'
    }
    if (event === 'meta' && Array.isArray(parsed.citations)) {
      options.onCitations?.(parsed.citations as AICitation[])
      return 'continue'
    }
    if (event === 'delta' && typeof parsed.content === 'string' && parsed.content) {
      controller.enqueue(parsed.content)
      return 'continue'
    }
    if (event === 'error') {
      controller.error(new Error(typeof parsed.error === 'string' ? parsed.error : 'AI 生成失败'))
      return 'done'
    }
    if (event === 'done') {
      controller.close()
      return 'done'
    }
    return 'continue'
  }

  return new ReadableStream<string>({
    async pull(controller) {
      while (true) {
        while (true) {
          const boundary = buffer.indexOf('\n\n')
          if (boundary < 0) break
          const block = buffer.slice(0, boundary)
          buffer = buffer.slice(boundary + 2)
          if (handleBlock(controller, block) === 'done') return
        }

        const { done, value } = await reader.read()
        if (done) {
          if (buffer.trim()) handleBlock(controller, buffer)
          buffer = ''
          controller.close()
          return
        }
        buffer += decoder.decode(value, { stream: true })
      }
    },
    cancel(reason) {
      void reader.cancel(reason)
    },
  })
}

async function aiAnalyzeTextWithDoubao(text: string): Promise<AITextAnalysis> {
  const prompt = `请对以下文本进行深度分析，包括文本解读、写作亮点、深层含义和背景信息：\n\n${text}`
  const systemPrompt = `你是一个专业的文学分析助手。请从四个方面分析给定文本：\n1. 文本解读\n2. 写作亮点\n3. 深层含义\n4. 背景信息\n请使用中文，分析深入、具体。`
  const response = await callDoubaoAPI(prompt, systemPrompt)
  const sections = response.split(/\n{2,}/)
  let textInterpretation = ''
  let writingHighlights = ''
  let deepMeaning = ''
  let backgroundInfo = ''
  sections.forEach((section) => {
    if (section.includes('文本解读') || section.includes('字面意义')) textInterpretation = section.replace(/^.*?：/, '').trim()
    else if (section.includes('写作亮点') || section.includes('写作技巧')) writingHighlights = section.replace(/^.*?：/, '').trim()
    else if (section.includes('深层含义') || section.includes('主题')) deepMeaning = section.replace(/^.*?：/, '').trim()
    else if (section.includes('背景信息') || section.includes('作者') || section.includes('时代背景')) backgroundInfo = section.replace(/^.*?：/, '').trim()
  })
  if (!textInterpretation) textInterpretation = response
  return { text, textInterpretation, writingHighlights, deepMeaning, backgroundInfo }
}

export type AIAssistantHistoryItem = {
  role: 'user' | 'assistant'
  content: string
  payload?: { kind: 'book_cards'; bookIds: string[] }
}

export async function aiTranslate(text: string, to: 'zh' | 'en' | 'ja' | 'ko' | 'modern' | 'classic'): Promise<string> {
  const content = text.trim()
  if (!content) return ''
  const data = await postJson<{ text?: string }>('/translate', { text: content, to })
  if (!data.text) throw new Error('AI 未返回译文')
  return data.text
}

export async function aiAnalyzeText(text: string): Promise<AITextAnalysis> {
  // 失败必须抛给调用方，避免把错误当成赏析结果持久化
  return aiAnalyzeTextWithDoubao(text)
}

export function speakText(text: string, voiceHint?: 'en-US' | 'en-GB' | 'zh-CN', onEnd?: () => void) {
  const content = text.trim()
  if (!content) return
  if (!('speechSynthesis' in window)) return
  stopSpeak()
  const utterance = new SpeechSynthesisUtterance(content)
  utterance.rate = 0.95
  utterance.pitch = 1.0
  const setVoice = () => {
    const voices = window.speechSynthesis.getVoices()
    if (voices.length === 0) return false
    let voice = voiceHint ? voices.find((item) => item.lang === voiceHint) : undefined
    if (!voice && voiceHint) {
      const prefix = voiceHint.split('-')[0]
      voice = voices.find((item) => item.lang.startsWith(prefix))
    }
    if (voice) utterance.voice = voice
    return true
  }
  if (!setVoice()) {
    window.speechSynthesis.onvoiceschanged = () => {
      setVoice()
      window.speechSynthesis.onvoiceschanged = null
      window.speechSynthesis.speak(utterance)
    }
  } else {
    window.speechSynthesis.speak(utterance)
  }
  utterance.onend = () => onEnd?.()
  utterance.onerror = () => onEnd?.()
}

export function stopSpeak() {
  if (!('speechSynthesis' in window)) return
  window.speechSynthesis.cancel()
}

export async function aiWordExplain(word: string): Promise<{ phonetic?: string; pos?: string; meaning: string; example: string }> {
  const content = word.trim()
  if (!content) return { meaning: '', example: '' }
  const data = await postJson<{ phonetic?: string; pos?: string; meaning?: string; example?: string }>('/word', { word: content })
  return {
    phonetic: data.phonetic,
    pos: data.pos,
    meaning: data.meaning ?? '',
    example: data.example ?? '',
  }
}