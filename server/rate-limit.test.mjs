import assert from 'node:assert/strict'
import test from 'node:test'
import { createConcurrencyGuard, createRateLimiter } from './rate-limit.mjs'

test('每分钟限额生效并返回 retryAfter', () => {
  const limiter = createRateLimiter({ perMinute: 2, perDay: 100 })
  assert.equal(limiter.check('u1').ok, true)
  assert.equal(limiter.check('u1').ok, true)
  const blocked = limiter.check('u1')
  assert.equal(blocked.ok, false)
  assert.ok(blocked.retryAfter > 0)
})

test('不同用户互不影响', () => {
  const limiter = createRateLimiter({ perMinute: 1, perDay: 100 })
  assert.equal(limiter.check('a').ok, true)
  assert.equal(limiter.check('a').ok, false)
  assert.equal(limiter.check('b').ok, true)
})

test('并发守卫满额后拒绝，释放后恢复', () => {
  const guard = createConcurrencyGuard(1)
  assert.equal(guard.tryAcquire(), true)
  assert.equal(guard.tryAcquire(), false)
  guard.release()
  assert.equal(guard.tryAcquire(), true)
})