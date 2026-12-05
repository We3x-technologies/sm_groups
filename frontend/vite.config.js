import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const configuredBackendTarget = env.VITE_BACKEND_TARGET?.trim()
  const backendTarget = configuredBackendTarget || 'http://localhost/sm_groups/backend'
  const backendUrl = new URL(backendTarget)
  let backendPath = backendUrl.pathname.replace(/\/+$/, '')

  if (
    !backendPath
    && ['localhost', '127.0.0.1'].includes(backendUrl.hostname)
    && !backendUrl.port
  ) {
    backendPath = '/sm_groups/backend'
  }

  return {
    base: './',
    plugins: [react()],
    server: {
      proxy: {
        '/backend': {
          target: backendUrl.origin,
          changeOrigin: true,
          rewrite: (path) => `${backendPath}${path.replace(/^\/backend(?=\/|$)/, '')}`,
        },
      },
    },
  }
})
