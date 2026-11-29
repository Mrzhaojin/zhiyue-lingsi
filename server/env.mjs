import { existsSync, readFileSync } from 'node:fs'

/** 只读取服务端 env 文件；不依赖 dotenv，避免额外依赖。 */
export function loadServerEnv(files = ['.env.server', '.env.local']) {
  for (const file of files) {
    if (!existsSync(file)) continue
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/)
      if (!match) continue
      const [, key, raw] = match
      if (process.env[key] === undefined) process.env[key] = raw.trim()
    }
  }
}

export function requireEnv(key) {
  const value = process.env[key]
  if (!value) throw new Error(`缺少服务端环境变量 ${key}，请检查 .env.server`)
  return value
}