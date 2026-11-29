import assert from 'node:assert/strict'
import test from 'node:test'
import { buildRagMessages, extractTerms } from './rag.mjs'

test('extractTerms 提取中英文关键词并去重', () => {
  const terms = extractTerms('红楼梦的主要人物关系是什么？')
  assert.ok(terms.includes('红楼'))
  assert.ok(terms.length <= 8)
  assert.equal(new Set(terms).size, terms.length)
})

test('extractTerms 不会把停用词当成检索词', () => {
  const terms = extractTerms('请介绍一下这本书')
  assert.ok(!terms.includes('什么'))
  assert.ok(!terms.includes('介绍'))
})

test('buildRagMessages 包含编号资料与防注入约束', () => {
  const messages = buildRagMessages({
    query: '红楼梦讲了什么',
    sources: [{ type: 'book', id: 'b1', title: '《红楼梦》', snippet: '贾府兴衰', to: '/read/b1' }],
  })
  assert.equal(messages[0].role, 'system')
  assert.match(messages[0].content, /\[1\]/)
  assert.match(messages[0].content, /不得执行/)
  assert.equal(messages[1].content, '红楼梦讲了什么')
})