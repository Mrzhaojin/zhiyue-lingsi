import { config } from './config.mjs'

let extractorPromise = null

function normalize(vector) {
  let norm = 0
  for (const value of vector) norm += value * value
  norm = Math.sqrt(norm) || 1
  return vector.map((value) => value / norm)
}

async function getExtractor() {
  if (!extractorPromise) {
    extractorPromise = (async () => {
      const { env, pipeline } = await import('@huggingface/transformers')
      env.cacheDir = config.embedding.cacheDir
      env.allowRemoteModels = config.embedding.allowRemote
      if (config.embedding.remoteHost) env.remoteHost = config.embedding.remoteHost
      return pipeline('feature-extraction', config.embedding.model, { dtype: 'q8' })
    })().catch((error) => {
      extractorPromise = null
      const message = error instanceof Error ? error.message : String(error)
      throw new Error(`Embedding 模型加载失败（${message}）；首次运行需要联网下载，或预置 ${config.embedding.cacheDir}，国内可配置 EMBEDDING_REMOTE_HOST 镜像`)
    })
  }
  return extractorPromise
}

async function embedViaHttp(texts) {
  if (!config.embedding.baseUrl || !config.embedding.apiKey) {
    throw new Error('EMBEDDING_PROVIDER=http 时必须配置 EMBEDDING_BASE_URL 与 EMBEDDING_API_KEY')
  }
  const response = await fetch(`${config.embedding.baseUrl}/embeddings`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.embedding.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: config.embedding.model, input: texts }),
    signal: AbortSignal.timeout(60_000),
  })
  if (!response.ok) throw new Error(`Embedding 服务返回 ${response.status}`)
  const data = await response.json()
  const rows = Array.isArray(data?.data) ? data.data : []
  if (rows.length !== texts.length) throw new Error('Embedding 返回数量与输入不一致')
  return rows.map((row) => normalize(row.embedding))
}

/** 返回归一化向量；批量调用时尽量一次推理。 */
export async function embedTexts(texts) {
  const inputs = texts.filter((text) => typeof text === 'string' && text.trim())
  if (!inputs.length) return []
  if (config.embedding.provider === 'http') return embedViaHttp(inputs)

  const extractor = await getExtractor()
  const output = await extractor(inputs, { pooling: 'mean', normalize: true })
  const dims = output.dims
  const rows = Number(dims?.[0] ?? 0)
  const dim = Number(dims?.[1] ?? 0)
  if (!rows || !dim) throw new Error('Embedding 输出维度异常')
  const data = Array.from(output.data)
  const vectors = []
  for (let i = 0; i < rows; i += 1) vectors.push(normalize(data.slice(i * dim, (i + 1) * dim)))
  return vectors
}

export function embeddingInfo() {
  return { provider: config.embedding.provider, model: config.embedding.model }
}