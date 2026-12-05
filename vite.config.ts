import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { resolveViteBasePath, validatePreviewBuildEnvironment } from './scripts/qa/preview-build-config.mjs'

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const basePath = process.env.VITE_BASE_PATH ?? env.VITE_BASE_PATH
  if (mode === 'preview') {
    validatePreviewBuildEnvironment({ ...env, ...process.env })
  }

  return {
    plugins: [react()],
    base: resolveViteBasePath(command, basePath),
    build: { manifest: true },
  }
})

