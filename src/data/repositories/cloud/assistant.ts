import { AppError } from '../../../domain/errors'
import type { AssistantRepository } from '../types'
import { mapAnalysis, mapMessage, mapThread } from './mappers'
import { client, currentUid, fail } from './shared'
import type { Row } from './shared'

export const cloudAssistantRepository: AssistantRepository = {
  async listThreads(_userId: string) {
    const { data, error } = await client().from('ai_chat_threads').select('*').order('updated_at', { ascending: false })
    const rows = fail(data, error) as unknown as Row[]
    return rows.map(mapThread)
  },

  async createThread(_userId: string, title?: string) {
    const uid = await currentUid()
    const { data, error } = await client()
      .from('ai_chat_threads')
      .insert({ user_id: uid, title: title ?? '阅读AI对话' })
      .select('*')
      .single()
    if (error) throw new AppError('INTERNAL', error.message)
    return mapThread(data as unknown as Row)
  },

  async deleteThread(threadId: string) {
    const { error } = await client().from('ai_chat_threads').delete().eq('id', threadId)
    if (error) throw new AppError('INTERNAL', error.message)
  },

  async listMessages(threadId: string) {
    const { data, error } = await client()
      .from('ai_chat_messages')
      .select('*')
      .eq('thread_id', threadId)
      .order('created_at', { ascending: true })
    const rows = fail(data, error) as unknown as Row[]
    return rows.map(mapMessage)
  },

  async appendMessage(input) {
    const uid = await currentUid()
    const row: Row = {
      thread_id: input.threadId,
      user_id: uid,
      role: input.role,
      content: input.content,
    }
    if (input.id) row.id = input.id
    if (input.payload) row.payload = input.payload
    if (input.createdAt) row.created_at = new Date(input.createdAt).toISOString()
    const { data, error } = await client().from('ai_chat_messages').insert(row).select('*').single()
    if (error) throw new AppError('INTERNAL', error.message)
    return mapMessage(data as unknown as Row)
  },

  async listAnalyses(_userId: string) {
    const { data, error } = await client().from('ai_analysis_records').select('*').order('created_at', { ascending: false })
    const rows = fail(data, error) as unknown as Row[]
    return rows.map(mapAnalysis)
  },

  async saveAnalysis(input) {
    const uid = await currentUid()
    const row: Row = {
      user_id: uid,
      analysis: input.analysis,
      book_id: input.bookId ?? null,
      chapter_id: input.chapterId ?? null,
    }
    if (input.id) row.id = input.id
    if (input.createdAt) row.created_at = new Date(input.createdAt).toISOString()
    const { data, error } = await client().from('ai_analysis_records').insert(row).select('*').single()
    if (error) throw new AppError('INTERNAL', error.message)
    return mapAnalysis(data as unknown as Row)
  },

  async deleteAnalysis(id: string) {
    const { error } = await client().from('ai_analysis_records').delete().eq('id', id)
    if (error) throw new AppError('INTERNAL', error.message)
  },
}