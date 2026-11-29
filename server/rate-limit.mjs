export function createRateLimiter({ perMinute, perDay }) {
  const buckets = new Map()
  const minute = 60_000
  const day = 24 * 60 * 60 * 1000

  const timer = setInterval(() => {
    const now = Date.now()
    for (const [key, bucket] of buckets) {
      if (now - bucket.dayStart > day) buckets.delete(key)
    }
  }, 10 * 60_000)
  timer.unref?.()

  return {
    check(key) {
      const now = Date.now()
      let bucket = buckets.get(key)
      if (!bucket) {
        bucket = { minuteStart: now, minuteCount: 0, dayStart: now, dayCount: 0 }
        buckets.set(key, bucket)
      }
      if (now - bucket.minuteStart >= minute) {
        bucket.minuteStart = now
        bucket.minuteCount = 0
      }
      if (now - bucket.dayStart >= day) {
        bucket.dayStart = now
        bucket.dayCount = 0
      }
      if (bucket.minuteCount >= perMinute) return { ok: false, retryAfter: Math.ceil((bucket.minuteStart + minute - now) / 1000) }
      if (bucket.dayCount >= perDay) return { ok: false, retryAfter: Math.ceil((bucket.dayStart + day - now) / 1000) }
      bucket.minuteCount += 1
      bucket.dayCount += 1
      return { ok: true }
    },
    size() {
      return buckets.size
    },
  }
}

export function createConcurrencyGuard(max) {
  let active = 0
  return {
    tryAcquire() {
      if (active >= max) return false
      active += 1
      return true
    },
    release() {
      active = Math.max(0, active - 1)
    },
    active() {
      return active
    },
  }
}