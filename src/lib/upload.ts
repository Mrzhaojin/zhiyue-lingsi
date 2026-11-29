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

export function computeTargetSize(width: number, height: number, maxDimension = 1600) {
  if (width <= 0 || height <= 0) return { width: 0, height: 0, changed: false }
  const scale = Math.min(1, maxDimension / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    changed: scale < 1,
  }
}

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') return createImageBitmap(file)
  return new Promise((resolve, reject) => {
    const image = new Image()
    const url = URL.createObjectURL(file)
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('图片解码失败'))
    }
    image.src = url
  })
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

/**
 * 上传前压缩：最长边 1600px、WebP 0.82；GIF 保留动画不压缩。
 * 任何一步失败都退回原图，保证上传不被压缩逻辑阻断。
 */
export async function compressImage(file: File, options = { maxDimension: 1600, quality: 0.82, minBytes: 300 * 1024 }): Promise<File> {
  if (file.type === 'image/gif') return file
  if (typeof document === 'undefined') return file
  if (file.size <= options.minBytes) return file
  try {
    const bitmap = await loadBitmap(file)
    const width = 'width' in bitmap ? bitmap.width : 0
    const height = 'height' in bitmap ? bitmap.height : 0
    const target = computeTargetSize(width, height, options.maxDimension)
    if (!target.changed && file.size <= options.minBytes * 2) return file

    const canvas = document.createElement('canvas')
    canvas.width = target.width
    canvas.height = target.height
    const context = canvas.getContext('2d')
    if (!context) return file
    context.drawImage(bitmap as CanvasImageSource, 0, 0, target.width, target.height)
    if ('close' in bitmap && typeof bitmap.close === 'function') bitmap.close()

    const blob = await canvasToBlob(canvas, 'image/webp', options.quality)
    if (!blob || blob.size >= file.size) return file
    const name = file.name.replace(/\.[^.]+$/, '') + '.webp'
    return new File([blob], name, { type: blob.type || 'image/webp', lastModified: Date.now() })
  } catch {
    return file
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
  const prepared = await compressImage(file)
  if (runtimeMode !== 'cloud' || !supabase) return readFileAsDataUrl(prepared)

  const { data: auth, error: authError } = await supabase.auth.getUser()
  if (authError || !auth.user) throw new AppError('UNAUTHORIZED', '请先登录后再上传图片')

  const extension = EXT_BY_TYPE[prepared.type] ?? 'jpg'
  const path = `${auth.user.id}/${nanoid()}.${extension}`
  const { error } = await supabase.storage.from('uploads').upload(path, prepared, {
    cacheControl: '31536000',
    contentType: prepared.type,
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

/** 从 Supabase public URL 中解析出 uploads bucket 内的对象路径；外部 URL 返回 null。 */
export function extractStoragePath(url: string): string | null {
  try {
    const parser = new URL(url)
    const marker = '/storage/v1/object/public/uploads/'
    const index = parser.pathname.indexOf(marker)
    if (index < 0) return null
    const path = decodeURIComponent(parser.pathname.slice(index + marker.length))
    return path || null
  } catch {
    return null
  }
}

/** 尽力删除自己目录下的 Storage 对象；失败不阻断主流程。 */
export async function deleteStorageObjects(urls: string[]): Promise<number> {
  if (runtimeMode !== 'cloud' || !supabase) return 0
  const { data: auth } = await supabase.auth.getUser()
  const uid = auth.user?.id
  if (!uid) return 0
  const paths = urls
    .map((url) => extractStoragePath(url))
    .filter((path): path is string => Boolean(path && path.startsWith(uid + '/')))
  if (!paths.length) return 0
  try {
    const { error } = await supabase.storage.from('uploads').remove(paths)
    return error ? 0 : paths.length
  } catch {
    return 0
  }
}
