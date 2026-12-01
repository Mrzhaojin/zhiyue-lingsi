import { get } from 'node:http'
import { get as gets } from 'node:https'

const args = process.argv.slice(2)
function arg(name) {
  const hit = args.find((item) => item.startsWith('--' + name + '='))
  return hit ? hit.split('=').slice(1).join('=') : ''
}

const base = (arg('url') || process.env.SITE_URL || '').replace(/\/$/, '')
if (!base) {
  console.error('缺少站点地址：使用 --url=https://your-domain 或 SITE_URL 环境变量')
  process.exit(2)
}

// 用 node:http(s) 而不是 fetch：避免 Windows 下 undici keep-alive 在进程退出时触发 libuv 断言
function request(url, timeoutMs = 10_000) {
  return new Promise((resolve, reject) => {
    const target = new URL(url)
    const client = target.protocol === 'https:' ? gets : get
    const req = client(
      target,
      { headers: { connection: 'close', 'user-agent': 'zhiyue-healthcheck/1.0' }, agent: false, timeout: timeoutMs },
      (res) => {
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }))
      },
    )
    req.on('timeout', () => req.destroy(new Error('请求超时')))
    req.on('error', reject)
  })
}

const checks = []
async function check(name, fn) {
  try {
    const detail = await fn()
    checks.push({ name, ok: true })
    console.log('✅ ' + name + (detail ? ' — ' + detail : ''))
  } catch (error) {
    checks.push({ name, ok: false })
    console.log('❌ ' + name + ' — ' + (error instanceof Error ? error.message : String(error)))
  }
}

await check('首页可访问', async () => {
  const response = await request(base + '/')
  if (response.status !== 200) throw new Error('HTTP ' + response.status)
  if (!response.body.includes('id="root"')) throw new Error('返回内容不像前端首页')
  return 'HTTP ' + response.status
})

await check('BFF /healthz', async () => {
  const response = await request(base + '/healthz')
  if (response.status !== 200) throw new Error('HTTP ' + response.status)
  const body = JSON.parse(response.body)
  if (!body.ok) throw new Error('health.ok=false')
  return 'uptime=' + (body.uptimeSeconds ?? '?') + 's, rag=' + (body.rag?.status ?? '?')
})

await check('AI 健康检查', async () => {
  const response = await request(base + '/api/ai/health')
  if (response.status !== 200) throw new Error('HTTP ' + response.status)
  const body = JSON.parse(response.body)
  return 'model=' + (body.model ?? '?') + ', chunks=' + (body.rag?.chunks ?? 0)
})

const failures = checks.filter((item) => !item.ok)
console.log('')
console.log(failures.length ? '健康检查失败：' + failures.length + ' 项' : '健康检查通过')
process.exit(failures.length ? 1 : 0)