import { existsSync, readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { runCleanup } from './lib/storage-cleanup.mjs'

function envValue(key) {
  if (!existsSync('.env.local')) return ''
  for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const match = line.match(new RegExp('^' + key + '\\s*=\\s*(.*)$'))
    if (match) return match[1].trim()
  }
  return ''
}

const args = process.argv.slice(2)
function arg(name, fallback) {
  const hit = args.find((item) => item.startsWith('--' + name + '='))
  return hit ? hit.split('=')[1] : fallback
}
const dryRun = args.includes('--dry-run')
const graceDays = Number(arg('grace-days', '30'))

const client = createClient(envValue('VITE_SUPABASE_URL'), envValue('VITE_SUPABASE_ANON_KEY'), { auth: { persistSession: false } })
const { data, error } = await client.auth.signInWithPassword({
  email: envValue('CLEANUP_EMAIL') || envValue('CLOUD_TEST_EMAIL'),
  password: envValue('CLEANUP_PASSWORD') || envValue('CLOUD_TEST_PASSWORD'),
})
if (error) throw error
const result = await runCleanup({ client, userId: data.user.id, graceDays: Number.isFinite(graceDays) ? graceDays : 30, dryRun })
console.log(JSON.stringify(result, null, 2))