import { ensureIndex, ragStatus } from '../server/rag-index.mjs'

const force = process.argv.includes('--force')
const started = Date.now()
const index = await ensureIndex({ force })
console.log(JSON.stringify({ ...ragStatus(), builtInMs: Date.now() - started, chunks: index.chunks.length }, null, 2))