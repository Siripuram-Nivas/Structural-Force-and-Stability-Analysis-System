import { createRequire } from 'node:module'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const require = createRequire(import.meta.url)
const entry = (id) => require.resolve(id)

// Tests live in ../tests/frontend (outside the frontend/ root used to install
// node_modules), so Node's resolver cannot find packages from there by walking
// up the tree. Point the bare imports those test files use at the exact same
// files the app imports, so React is never loaded twice.
const testAliases = [
  [/^react$/, entry('react')],
  [/^react\/jsx-runtime$/, entry('react/jsx-runtime')],
  [/^react\/jsx-dev-runtime$/, entry('react/jsx-dev-runtime')],
  [/^react-dom$/, entry('react-dom')],
  [/^react-dom\/client$/, entry('react-dom/client')],
  [/^@testing-library\/react$/, entry('@testing-library/react')],
  [/^react-router-dom$/, entry('react-router-dom')],
].map(([find, replacement]) => ({ find, replacement }))

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: testAliases,
  },
  server: {
    port: 5173,
    strictPort: false,
    fs: {
      // Tests live in ../tests/frontend, outside the Vite root (frontend/).
      allow: ['..'],
    },
    proxy: {
      '/api': {
        target: process.env.VITE_PROXY_TARGET || 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    port: Number(process.env.PORT) || 4173,
    allowedHosts: true,
    proxy: {
      '/api': {
        target: process.env.VITE_PROXY_TARGET || 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    environmentOptions: {
      jsdom: { url: 'http://localhost/' },
    },
    globals: true,
    css: false,
    setupFiles: ['./src/test/setup.js'],
    include: ['../tests/frontend/**/*.test.{js,jsx}'],
  },
})
