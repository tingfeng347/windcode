import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
  publicDir: '../assets',
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8765',
        ws: true,
      },
      '/health': {
        target: 'http://127.0.0.1:8765',
      },
    },
  },
  build: {
    outDir: '../src/windcode/web/static',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        entryFileNames: 'assets/app.js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: asset =>
          asset.name?.endsWith('.css') && asset.name === 'index.css'
            ? 'assets/app.css'
            : 'assets/[name][extname]',
      },
    },
  },
})
