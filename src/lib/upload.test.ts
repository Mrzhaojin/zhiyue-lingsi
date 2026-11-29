import { describe, expect, it } from 'vitest'
import { AppError } from '../domain/errors'
import { IMAGE_MAX_BYTES, uploadImage, uploadImages, validateImageFile } from './upload'

function makeFile(content: string, type: string, name: string) {
  return new File([content], name, { type })
}

describe('图片上传校验', () => {
  it('拒绝非图片类型', () => {
    const file = makeFile('hello', 'text/plain', 'a.txt')
    expect(() => validateImageFile(file)).toThrow(AppError)
  })

  it('拒绝超过 5MB 的图片', () => {
    const file = makeFile('x', 'image/png', 'big.png')
    Object.defineProperty(file, 'size', { value: IMAGE_MAX_BYTES + 1 })
    expect(() => validateImageFile(file)).toThrow(/5MB/)
  })

  it('本地模式返回 data URL', async () => {
    const file = makeFile('image-bytes', 'image/png', 'ok.png')
    const url = await uploadImage(file)
    expect(url.startsWith('data:image/png;base64,')).toBe(true)
  })

  it('批量上传限制数量并保持顺序', async () => {
    const files = [
      makeFile('a', 'image/png', 'a.png'),
      makeFile('b', 'image/jpeg', 'b.jpg'),
    ]
    const urls = await uploadImages(files)
    expect(urls).toHaveLength(2)
    expect(urls[0].startsWith('data:image/png')).toBe(true)
    expect(urls[1].startsWith('data:image/jpeg')).toBe(true)
  })
})