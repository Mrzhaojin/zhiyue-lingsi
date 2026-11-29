import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const files = execSync('git ls-files', { encoding: 'utf8' })
  .split(/\r?\n/)
  .filter(Boolean)
  .filter((file) => !file.endsWith('.lock') && !file.endsWith('.png') && !file.endsWith('.jpg') && !file.endsWith('.ico'))

const patterns = [
  { name: 'DeepSeek key', regex: /sk-[a-zA-Z0-9]{24,}/ },
  { name: 'Supabase secret', regex: /sb_secret_[a-zA-Z0-9]{10,}/ },
  { name: 'service_role JWT', regex: /service_role[\s\S]{0,40}eyJ[a-zA-Z0-9_-]{20,}/ },
]

let failed = false
for (const file of files) {
  let content = ''
  try {
    content = readFileSync(file, 'utf8')
  } catch {
    continue
  }
  for (const pattern of patterns) {
    if (pattern.regex.test(content)) {
      console.error(`❌ ${file} 命中 ${pattern.name}`)
      failed = true
    }
  }
}
if (failed) {
  console.error('发现疑似密钥，已阻止；请立即轮换并从历史提交中清理。')
  process.exit(1)
}
console.log('✅ 已跟踪文件未发现明文密钥')