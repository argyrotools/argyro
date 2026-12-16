import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// PORT and VITE_CACHE_DIR let several dev servers run side by side without sharing a port or Vite's cache.
const port = Number(process.env.PORT) || undefined

export default defineConfig({
  plugins: [react()],
  cacheDir: process.env.VITE_CACHE_DIR || 'node_modules/.vite',
  server: { host: 'localhost', port: port ?? 5173, strictPort: true },
  preview: { host: 'localhost', port: port ?? 4173, strictPort: true },
})
