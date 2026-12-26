import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// SQLite WASM memakai OPFS di worker; OPFS butuh halaman terisolasi.
const isolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

const apiProxy = {
  '/api': {
    target: 'http://localhost:3000',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api/, ''),
  },
  '/v1': {
    target: 'http://localhost:3000',
    changeOrigin: true,
  },
  '/health': {
    target: 'http://localhost:3000',
    changeOrigin: true,
  },
}

function collectFiles(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) files.push(...collectFiles(full))
    else files.push(full)
  }
  return files
}

function serviceWorkerPlugin(): Plugin {
  let root = process.cwd()
  let outDir = 'dist'
  return {
    name: 'jualinaja-service-worker',
    apply: 'build',
    configResolved(config) {
      root = config.root
      outDir = config.build.outDir
    },
    closeBundle() {
      const dist = resolve(root, outDir)
      const files = collectFiles(dist)
        .filter((file) => relative(dist, file) !== 'sw.js')
        .map((file) => `/${relative(dist, file).split(sep).join('/')}`)
        .sort()
      const hash = createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 10)
      const template = readFileSync(resolve(root, 'public/sw.js'), 'utf8')
      const output = template
        .replace('__CACHE_NAME__', `jualinaja-${hash}`)
        .replace('__PRECACHE__', JSON.stringify(files, null, 2))
      writeFileSync(join(dist, 'sw.js'), output)
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorkerPlugin()],
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    exclude: ['@sqlite.org/sqlite-wasm'],
  },
  server: {
    port: 5173,
    headers: isolationHeaders,
    proxy: apiProxy,
  },
  preview: {
    headers: isolationHeaders,
    proxy: apiProxy,
  },
})
