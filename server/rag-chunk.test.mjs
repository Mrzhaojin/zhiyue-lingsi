import assert from 'node:assert/strict'
import test from 'node:test'
import { chunkText } from './rag-chunk.mjs'

test('短文本不切分', () => {
  assert.deepEqual(chunkText('红楼梦开篇'), ['红楼梦开篇'])
})

test('长文本按上限切分并带重叠', () => {
  const text = '第一句。'.repeat(300)
  const chunks = chunkText(text, { maxChars: 100, overlap: 20 })
  assert.ok(chunks.length > 1)
  for (const chunk of chunks) assert.ok(chunk.length <= 100, chunk.length + '')
  assert.ok(chunks.every((chunk) => chunk.length > 0))
})

test('空文本返回空数组', () => {
  assert.deepEqual(chunkText('   '), [])
})

test('连续空白被归一化', () => {
  assert.deepEqual(chunkText('a\n\n b   c'), ['a b c'])
})