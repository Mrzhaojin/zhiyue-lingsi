import type {
  AIAnalysisRecord,
  AIChatMessage,
  AIChatThread,
  AITextAnalysis,
  Book,
  BookCategory,
  BookSource,
  Comment,
  Note,
  Notification,
  Post,
  ReadingDifficulty,
  ReadingHistory,
  ShelfItem,
  TopicTag,
  User,
  VocabItem,
} from '../../../domain/models'
import { num, optionalStr, str, strArray, toMillis } from './shared'
import type { Row } from './shared'

export const EMPTY_STATS = { likes: 0, comments: 0, collects: 0, views: 0, shares: 0 }

export type Stats = typeof EMPTY_STATS

const DEFAULT_SETTINGS: User['settings'] = {
  theme: 'system',
  reading: { fontSize: 17, lineHeight: 1.9, textColor: '#1f2937', backgroundColor: '#ffffff', fontFamily: 'sans' },
  notifications: { like: true, comment: true, collect: true },
}

function objectOf(value: unknown): Row {
  return value && typeof value === 'object' ? (value as Row) : {}
}

function mapStats(value: unknown): Stats {
  const stats = objectOf(value)
  return {
    likes: num(stats, 'likes'),
    comments: num(stats, 'comments'),
    collects: num(stats, 'collects'),
    views: num(stats, 'views'),
    shares: num(stats, 'shares'),
  }
}

export function mapSettings(value: unknown): User['settings'] {
  const row = objectOf(value)
  const reading = objectOf(row.reading)
  const notifications = objectOf(row.notifications)
  const theme = str(row, 'theme')
  return {
    theme: theme === 'light' || theme === 'dark' ? theme : 'system',
    reading: {
      fontSize: num(reading, 'fontSize', 17),
      lineHeight: typeof reading.lineHeight === 'number' ? reading.lineHeight : 1.9,
      textColor: str(reading, 'textColor') || '#1f2937',
      backgroundColor: str(reading, 'backgroundColor') || '#ffffff',
      fontFamily: reading.fontFamily === 'serif' ? 'serif' : 'sans',
    },
    notifications: {
      like: notifications.like !== false,
      comment: notifications.comment !== false,
      collect: notifications.collect !== false,
    },
  }
}

export function mapUser(row: Row, settingsRow?: Row | null): User {
  const stats = objectOf(row.stats)
  return {
    id: str(row, 'id'),
    role: str(row, 'role') === 'admin' ? 'admin' : 'user',
    nickname: str(row, 'nickname') || '读者',
    avatarUrl: optionalStr(row, 'avatar_url'),
    bio: str(row, 'bio'),
    profileTag: optionalStr(row, 'profile_tag'),
    createdAt: toMillis(row.created_at),
    stats: {
      readingMinutes: num(stats, 'readingMinutes'),
      postsCount: num(stats, 'postsCount'),
      notesCount: num(stats, 'notesCount'),
      followersCount: num(stats, 'followersCount'),
      followingCount: num(stats, 'followingCount'),
    },
    settings: settingsRow ? mapSettings(settingsRow) : DEFAULT_SETTINGS,
  }
}

function mapBookSource(value: unknown): BookSource | undefined {
  const source = objectOf(value)
  if (!Object.keys(source).length) return undefined
  const type = str(source, 'type')
  return {
    type: type === 'public-domain' || type === 'authorized' ? type : 'excerpt',
    title: str(source, 'title'),
    license: str(source, 'license'),
    url: optionalStr(source, 'url'),
    attribution: str(source, 'attribution'),
  }
}

export function mapChapter(row: Row) {
  return { id: str(row, 'id'), title: str(row, 'title'), content: str(row, 'content') }
}

export function mapBook(row: Row, chapters: Row[]): Book {
  return {
    id: str(row, 'id'),
    title: str(row, 'title'),
    author: str(row, 'author'),
    category: (str(row, 'category') || '其他') as BookCategory,
    difficulty: (str(row, 'difficulty') || '入门') as ReadingDifficulty,
    coverUrl: optionalStr(row, 'cover_url'),
    summary: str(row, 'summary'),
    recommendedHeat: num(row, 'recommended_heat'),
    aiReason: str(row, 'ai_reason'),
    hasAudioIntro: Boolean(row.has_audio_intro),
    audioIntroUrl: optionalStr(row, 'audio_intro_url'),
    language: str(row, 'language') === 'en' ? 'en' : 'zh',
    source: mapBookSource(row.source),
    chapters: chapters.map(mapChapter),
  }
}

export function mapTag(row: Row): TopicTag {
  return {
    id: str(row, 'id'),
    name: str(row, 'name'),
    icon: optionalStr(row, 'icon'),
    coverUrl: optionalStr(row, 'cover_url'),
    createdAt: toMillis(row.created_at),
  }
}

export function mapPost(row: Row): Post {
  const embeddedNote = row.note && typeof row.note === 'object' ? (row.note as Row) : null
  const isNotePost = str(row, 'kind') === 'note' && embeddedNote
  const deletedAt = row.deleted_at ? toMillis(row.deleted_at) : undefined
  return {
    id: str(row, 'id'),
    authorId: str(row, 'author_id'),
    kind: str(row, 'kind') === 'note' ? 'note' : 'original',
    noteId: optionalStr(row, 'note_id'),
    deletedAt,
    title: isNotePost ? str(embeddedNote, 'title') : str(row, 'title'),
    contentText: isNotePost ? str(embeddedNote, 'content_text') : str(row, 'content_text'),
    imageUrls: isNotePost ? strArray(embeddedNote, 'image_urls') : strArray(row, 'image_urls'),
    tags: isNotePost ? strArray(embeddedNote, 'tags') : strArray(row, 'tags'),
    createdAt: toMillis(row.created_at),
    updatedAt: toMillis(row.updated_at),
    stats: mapStats(row.stats),
  }
}

export function mapNote(row: Row): Note {
  const embeddedPost = row.post && typeof row.post === 'object' ? (row.post as Row) : null
  const sourceRow = row.source && typeof row.source === 'object' ? (row.source as Row) : null
  return {
    id: str(row, 'id'),
    authorId: str(row, 'author_id'),
    title: str(row, 'title'),
    contentText: str(row, 'content_text'),
    imageUrls: strArray(row, 'image_urls'),
    tags: strArray(row, 'tags'),
    createdAt: toMillis(row.created_at),
    updatedAt: toMillis(row.updated_at),
    status: str(row, 'status') === 'published' ? 'published' : 'draft',
    publishedPostId: optionalStr(row, 'published_post_id'),
    deletedAt: row.deleted_at ? toMillis(row.deleted_at) : undefined,
    template: (str(row, 'template') || 'minimal') as Note['template'],
    shareCardDataUrl: optionalStr(row, 'share_card_data_url'),
    source: sourceRow
      ? {
          bookId: optionalStr(sourceRow, 'bookId'),
          chapterId: optionalStr(sourceRow, 'chapterId'),
          excerpt: optionalStr(sourceRow, 'excerpt'),
        }
      : undefined,
    stats: embeddedPost && !embeddedPost.deleted_at ? mapStats(embeddedPost.stats) : { ...EMPTY_STATS },
  }
}

export function mapComment(row: Row): Comment {
  return {
    id: str(row, 'id'),
    postId: str(row, 'post_id'),
    authorId: str(row, 'author_id'),
    contentText: str(row, 'content_text'),
    imageUrls: strArray(row, 'image_urls'),
    parentId: optionalStr(row, 'parent_id'),
    createdAt: toMillis(row.created_at),
  }
}

export function mapShelf(row: Row): ShelfItem {
  return { userId: str(row, 'user_id'), bookId: str(row, 'book_id'), addedAt: toMillis(row.created_at) }
}

export function mapReading(row: Row): ReadingHistory {
  return {
    id: str(row, 'id'),
    userId: str(row, 'user_id'),
    bookId: str(row, 'book_id'),
    chapterId: str(row, 'chapter_id'),
    progress: num(row, 'progress'),
    updatedAt: toMillis(row.updated_at),
  }
}

export function mapVocab(row: Row): VocabItem {
  return {
    id: str(row, 'id'),
    userId: str(row, 'user_id'),
    type: str(row, 'type') === 'sentence' ? 'sentence' : 'word',
    text: str(row, 'text'),
    createdAt: toMillis(row.created_at),
  }
}

export function mapNotification(row: Row): Notification {
  const type = str(row, 'type')
  const link = row.link && typeof row.link === 'object' ? (row.link as Row) : null
  return {
    id: str(row, 'id'),
    userId: str(row, 'user_id'),
    type: type === 'forum' || type === 'book' ? type : 'system',
    title: str(row, 'title'),
    body: str(row, 'body'),
    createdAt: toMillis(row.created_at),
    readAt: row.read_at ? toMillis(row.read_at) : undefined,
    link: link && str(link, 'to') ? { label: str(link, 'label'), to: str(link, 'to') } : undefined,
  }
}

export function mapThread(row: Row): AIChatThread {
  return {
    id: str(row, 'id'),
    userId: str(row, 'user_id'),
    title: str(row, 'title'),
    createdAt: toMillis(row.created_at),
    updatedAt: toMillis(row.updated_at),
  }
}

export function mapMessage(row: Row): AIChatMessage {
  const payload = row.payload && typeof row.payload === 'object' ? (row.payload as Row) : null
  const bookIds = payload ? strArray(payload, 'bookIds') : []
  return {
    id: str(row, 'id'),
    threadId: str(row, 'thread_id'),
    userId: str(row, 'user_id'),
    role: str(row, 'role') === 'user' ? 'user' : 'assistant',
    content: str(row, 'content'),
    createdAt: toMillis(row.created_at),
    payload: payload && payload.kind === 'book_cards' ? { kind: 'book_cards', bookIds } : undefined,
  }
}

export function mapAnalysis(row: Row): AIAnalysisRecord {
  return {
    id: str(row, 'id'),
    userId: str(row, 'user_id'),
    bookId: optionalStr(row, 'book_id'),
    chapterId: optionalStr(row, 'chapter_id'),
    createdAt: toMillis(row.created_at),
    analysis: objectOf(row.analysis) as unknown as AITextAnalysis,
  }
}