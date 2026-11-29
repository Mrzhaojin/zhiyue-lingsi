import { loadServerEnv } from './env.mjs'

loadServerEnv()

function list(value, fallback) {
  return (value ?? fallback).split(',').map((item) => item.trim()).filter(Boolean)
}

export const config = {
  port: Number(process.env.BFF_PORT ?? 8787),
  deepseek: {
    apiKey: process.env.DEEPSEEK_API_KEY ?? '',
    baseUrl: (process.env.DEEPSEEK_BASE_URL ?? 'https://api.deepseek.com').replace(/\/$/, ''),
    model: process.env.DEEPSEEK_MODEL ?? 'deepseek-flash',
    maxOutputTokens: Number(process.env.DEEPSEEK_MAX_TOKENS ?? 2048),
    // deepseek-flash 默认会先生成大量 reasoning；对话场景关闭推理，避免正文被截断
    thinkingDisabled: process.env.DEEPSEEK_THINKING !== 'enabled',
    temperature: Number(process.env.DEEPSEEK_TEMPERATURE ?? 0.7),
  },
  supabase: {
    url: (process.env.SUPABASE_URL ?? '').replace(/\/$/, ''),
    anonKey: process.env.SUPABASE_ANON_KEY ?? '',
  },
  allowedOrigins: list(process.env.BFF_ALLOWED_ORIGINS, 'http://localhost:5173'),
  rate: {
    perMinute: Number(process.env.BFF_RATE_PER_MINUTE ?? 20),
    perDay: Number(process.env.BFF_RATE_PER_DAY ?? 300),
  },
  maxBodyBytes: 64 * 1024,
  requestTimeoutMs: 90_000,
  logContent: process.env.BFF_LOG_CONTENT === 'true',
}

export function assertConfig() {
  if (!config.deepseek.apiKey) throw new Error('DEEPSEEK_API_KEY 未配置')
  if (!config.supabase.url || !config.supabase.anonKey) throw new Error('SUPABASE_URL / SUPABASE_ANON_KEY 未配置')
  if (!config.allowedOrigins.length) throw new Error('BFF_ALLOWED_ORIGINS 至少配置一个来源')
}

/** 日志永不输出密钥、token、用户正文。 */
export function safeConfigSummary() {
  return {
    port: config.port,
    model: config.deepseek.model,
    deepseekKey: config.deepseek.apiKey ? '已配置' : '缺失',
    supabase: Boolean(config.supabase.url && config.supabase.anonKey),
    origins: config.allowedOrigins,
    rate: config.rate,
  }
}