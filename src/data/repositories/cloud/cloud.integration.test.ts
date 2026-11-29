// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { AppError } from '../../../domain/errors'
import { supabase } from '../../../lib/supabase'
import { cloudRepositories } from '.'

function envValue(key: string): string {
  if (!existsSync('.env.local')) return ''
  for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const match = line.match(new RegExp('^' + key + '\\s*=\\s*(.*)$'))
    if (match) return match[1].trim()
  }
  return ''
}

const email = envValue('CLOUD_TEST_EMAIL')
const password = envValue('CLOUD_TEST_PASSWORD')
const live = process.env.RUN_CLOUD_REPOS === '1' && Boolean(supabase) && Boolean(email && password)

describe.skipIf(!live)('云端仓储（真实 Supabase 集成）', () => {
  beforeAll(async () => {
    const { error } = await supabase!.auth.signInWithPassword({ email, password })
    expect(error).toBeNull()
  })

  it('资料与书库可读', async () => {
    const me = await cloudRepositories.profiles.current()
    expect(me.id).toBeTruthy()
    expect(me.nickname.length).toBeGreaterThan(0)
    const books = await cloudRepositories.books.list({ limit: 5 })
    expect(Array.isArray(books.items)).toBe(true)
    const config = await cloudRepositories.admin.getConfig()
    expect(Array.isArray(config.bannedKeywords)).toBe(true)
  })

  it('笔记：保存 → 发布 → 帖子 join → 互动 → 取消发布 → 软删', async () => {
    const note = await cloudRepositories.notes.save({ authorId: '', title: '云端仓储集成笔记', contentText: '集成测试正文' })
    expect(note.status).toBe('draft')

    const { post } = await cloudRepositories.notes.publish(note.id, note.authorId)
    expect(post.kind).toBe('note')
    const viewed = await cloudRepositories.posts.get(post.id)
    expect(viewed?.contentText).toBe('集成测试正文')

    await cloudRepositories.interactions.toggle(note.authorId, 'like', 'post', post.id)
    expect(await cloudRepositories.interactions.has(note.authorId, 'like', 'post', post.id)).toBe(true)
    await cloudRepositories.interactions.toggle(note.authorId, 'like', 'post', post.id)

    await cloudRepositories.notes.unpublish(note.id, note.authorId)
    expect(await cloudRepositories.posts.get(post.id)).toBeNull()

    await cloudRepositories.notes.remove(note.id)
    expect(await cloudRepositories.notes.get(note.id)).toBeNull()
  })

  it('帖子：创建 → 更新 → 评论 → 软删', async () => {
    const created = await cloudRepositories.posts.create({
      authorId: '',
      title: '云端仓储集成帖',
      contentText: '原始正文',
      imageUrls: [],
      tags: ['#集成测试'],
    })
    const updated = await cloudRepositories.posts.update(created.id, { title: '云端仓储集成帖（已更新）' })
    expect(updated.title).toContain('已更新')

    const comment = await cloudRepositories.comments.create({
      postId: created.id,
      authorId: created.authorId,
      contentText: '集成评论',
      imageUrls: [],
    })
    expect(comment.id).toBeTruthy()
    const comments = await cloudRepositories.comments.listByPost(created.id)
    expect(comments.some((item) => item.contentText === '集成评论')).toBe(true)

    await cloudRepositories.posts.remove(created.id)
    expect(await cloudRepositories.posts.get(created.id)).toBeNull()
  })

  it('书架 / 进度 / 生词 / 通知 / AI 记录', async () => {
    const books = await cloudRepositories.books.list({ limit: 1 })
    const me = await cloudRepositories.profiles.current()
    if (books.items.length) {
      const bookId = books.items[0].id
      await cloudRepositories.shelf.add(me.id, bookId)
      expect(await cloudRepositories.shelf.has(me.id, bookId)).toBe(true)
      expect((await cloudRepositories.shelf.list(me.id)).some((item) => item.bookId === bookId)).toBe(true)
      await cloudRepositories.shelf.remove(me.id, bookId)

      await cloudRepositories.reading.saveProgress({ userId: me.id, bookId, chapterId: 'chapter-x', progress: 0.4 })
      const progress = await cloudRepositories.reading.getProgress(me.id, bookId)
      expect(progress?.chapterId).toBe('chapter-x')
      await cloudRepositories.reading.removeHistory(me.id, bookId)
    }

    const vocab = await cloudRepositories.reading.addVocab({ userId: me.id, type: 'word', text: 'ephemeral' })
    expect((await cloudRepositories.reading.vocab(me.id, 'word')).some((item) => item.id === vocab.id)).toBe(true)
    await cloudRepositories.reading.removeVocab(vocab.id)

    expect(Array.isArray(await cloudRepositories.notifications.list(me.id))).toBe(true)

    const thread = await cloudRepositories.assistant.createThread(me.id, '集成测试对话')
    await cloudRepositories.assistant.appendMessage({
      threadId: thread.id,
      userId: me.id,
      role: 'user',
      content: '你好',
    })
    expect((await cloudRepositories.assistant.listMessages(thread.id)).length).toBeGreaterThan(0)
    await cloudRepositories.assistant.deleteThread(thread.id)
  })

  it('云端模式明确不支持本地 JSON 备份', async () => {
    await expect(cloudRepositories.backup.exportJson()).rejects.toBeInstanceOf(AppError)
  })
})