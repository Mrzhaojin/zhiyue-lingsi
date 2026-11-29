import type { Repositories } from '../types'
import { cloudAdminRepository } from './admin'
import { cloudAssistantRepository } from './assistant'
import { cloudBackupRepository } from './backup'
import { cloudBookRepository } from './books'
import { cloudCommentRepository } from './comments'
import { cloudContentRepository } from './content'
import { cloudInteractionRepository } from './interactions'
import { cloudNoteRepository } from './notes'
import { cloudNotificationRepository } from './notifications'
import { cloudPostRepository } from './posts'
import { cloudProfileRepository } from './profiles'
import { cloudReadingRepository } from './reading'
import { cloudShelfRepository } from './shelf'

export const cloudRepositories: Repositories = {
  posts: cloudPostRepository,
  notes: cloudNoteRepository,
  interactions: cloudInteractionRepository,
  books: cloudBookRepository,
  shelf: cloudShelfRepository,
  comments: cloudCommentRepository,
  content: cloudContentRepository,
  notifications: cloudNotificationRepository,
  profiles: cloudProfileRepository,
  reading: cloudReadingRepository,
  assistant: cloudAssistantRepository,
  backup: cloudBackupRepository,
  admin: cloudAdminRepository,
}