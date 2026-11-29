import { nanoid } from 'nanoid'
import { AppError } from '../domain/errors'
import { runtimeMode } from './runtimeConfig'
import { supabase } from './supabase'

export const IMAGE_MAX_BYTES = 5 * 1024 * 1024
export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif'
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const EXT_BY_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

export function validateImageFile(file: File): void {
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new AppError('VALIDATION_ERROR', '只支持 JPG / PNG / WebP / GIF 图片')
  }
  if (file.size > IMAGE_MAX_BYTES) {
    throw new AppError('VALIDATION_ERROR', '图片不能超过 5MB')
  }
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new AppError('INTERNAL', '图片读取失败'))
    reader.readAsDataURL(file)
  })
}

/**
 * 云端模式上传到 Supabase Storage，返回公开 URL；本地模式退回 data URL。
 * 图片会存到 uploads/<uid>/ 下，Storage RLS 只允许本人写入。
 */
export async function uploadImage(file: File): Promise<string> {
  validateImageFile(file)
  if (runtimeMode !== 'cloud' || !supabase) return readFileAsDataUrl(file)

  const { data: auth, error: authError } = await supabase.auth.getUser()
  if (authError || !auth.user) throw new AppError('UNAUTHORIZED', '请先登录后再上传图片')

  const extension = EXT_BY_TYPE[file.type] ?? 'jpg'
  const path = `${auth.user.id}/${nanoid()}.${extension}`
  const { error } = await supabase.storage.from('uploads').upload(path, file, {
    cacheControl: '31536000',
    contentType: file.type,
    upsert: false,
  })
  if (error) {
    throw new AppError('INTERNAL', `图片上传失败：${error.message}。若提示 bucket 不存在，请先执行 supabase/migrations/0004_storage.sql`)
  }
  const { data } = supabase.storage.from('uploads').getPublicUrl(path)
  if (!data.publicUrl) throw new AppError('INTERNAL', '图片上传后未获得公开地址')
  return data.publicUrl
}

export async function uploadImages(files: FileList | File[], limit = 9): Promise<string[]> {
  const list = Array.from(files).slice(0, limit)
  const urls: string[] = []
  for (const file of list) urls.push(await uploadImage(file))
  return urls
}