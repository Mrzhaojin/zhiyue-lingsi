import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

const results = []
function add(level, name, detail = '') {
  results.push({ level, name, detail })
  console.log((level === 'ok' ? '✅ ' : level === 'warn' ? '⚠️  ' : '❌ ') + name + (detail ? ' — ' + detail : ''))
}

function envFile(file) {
  const map = {}
  if (!existsSync(file)) return map
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/)
    if (match) map[match[1]] = match[2].trim()
  }
  return map
}

const nodeMajor = Number(process.versions.node.split('.')[0])
add(nodeMajor >= 20 ? 'ok' : 'fail', 'Node.js 版本 >= 20', process.versions.node)

for (const file of ['dist/index.html', 'server/index.mjs', 'deploy/nginx-site.conf', 'deploy/zhijian-bff.service', 'deploy/bff.env.example']) {
  add(existsSync(file) ? 'ok' : 'fail', '文件存在：' + file)
}

const serverEnv = { ...envFile('.env.server'), ...process.env }
for (const key of ['DEEPSEEK_API_KEY', 'SUPABASE_URL', 'SUPABASE_ANON_KEY']) {
  add(serverEnv[key] ? 'ok' : 'fail', '服务端环境变量：' + key, serverEnv[key] ? '已配置' : '缺失')
}

const frontendEnv = { ...envFile('.env.local'), ...process.env }
for (const key of ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']) {
  add(frontendEnv[key] ? 'ok' : 'warn', '前端构建变量：' + key, frontendEnv[key] ? '已配置' : '缺失（构建会进入本地演示模式）')
}
add(frontendEnv.VITE_LOCAL_MODE === 'true' ? 'warn' : 'ok', '生产构建未强制本地模式', 'VITE_LOCAL_MODE=' + (frontendEnv.VITE_LOCAL_MODE || 'false'))

const supabaseUrl = (frontendEnv.VITE_SUPABASE_URL || '').replace(/\/$/, '')
const anonKey = frontendEnv.VITE_SUPABASE_ANON_KEY || ''
if (supabaseUrl && anonKey) {
  for (const table of ['books', 'chapters', 'posts', 'notes', 'profiles']) {
    try {
      const response = await fetch(supabaseUrl + '/rest/v1/' + table + '?select=*&limit=1', {
        headers: { apikey: anonKey, Authorization: 'Bearer ' + anonKey },
        signal: AbortSignal.timeout(10_000),
      })
      add(response.ok ? 'ok' : 'fail', 'Supabase 表可访问：' + table, 'HTTP ' + response.status)
    } catch (error) {
      add('fail', 'Supabase 表可访问：' + table, error.message)
    }
  }
} else {
  add('warn', '跳过 Supabase 表检查', '缺少 URL/anon key')
}

try {
  const response = await fetch('http://127.0.0.1:8787/healthz', { signal: AbortSignal.timeout(3_000) })
  const body = await response.json()
  add(response.ok && body.ok ? 'ok' : 'fail', '本地 BFF 健康检查', 'HTTP ' + response.status + ', rag=' + (body.rag?.status ?? '?'))
} catch {
  add('warn', '本地 BFF 未运行', '如需完整预检请先 npm run bff')
}

try {
  execFileSync(process.execPath, ['scripts/check-secrets.mjs'], { stdio: 'pipe' })
  add('ok', '仓库密钥扫描（check:secrets）')
} catch {
  add('fail', '仓库密钥扫描（check:secrets）', '发现疑似密钥')
}

const failures = results.filter((item) => item.level === 'fail')
console.log('')
console.log(failures.length ? 'Preflight 失败：' + failures.length + ' 项' : 'Preflight 通过（' + results.length + ' 项检查）')
process.exit(failures.length ? 1 : 0)