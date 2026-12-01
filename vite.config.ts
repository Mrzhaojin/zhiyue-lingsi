import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const apiProxy = {
  '/api': {
    target: 'http://127.0.0.1:8787',
    changeOrigin: false,
  },
  '/healthz': {
    target: 'http://127.0.0.1:8787',
    changeOrigin: false,
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // 本地开发与本地产线演练都把 AI/健康检查转给 BFF；密钥只存在于 BFF 进程
  server: { proxy: apiProxy },
  preview: { proxy: apiProxy },
})