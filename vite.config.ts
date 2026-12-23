import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
export default defineConfig({
  root: resolve('src'),
  plugins: [react()],
  base: './',
  server: { fs: { strict: true, allow: [resolve('src'), resolve('node_modules')] } },
  build: { outDir: resolve('dist'), emptyOutDir: true },
})
