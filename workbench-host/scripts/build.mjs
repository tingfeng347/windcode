import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const hostRoot = path.resolve(__dirname, '..')
const outDir = path.join(hostRoot, 'dist')

mkdirSync(outDir, { recursive: true })

await build({
  entryPoints: [path.join(hostRoot, 'src', 'server.ts')],
  outfile: path.join(outDir, 'server.mjs'),
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  sourcemap: true,
  packages: 'external',
  logLevel: 'info',
})

await build({
  entryPoints: [path.join(hostRoot, 'src', 'preview-entry.ts')],
  outfile: path.join(outDir, 'preview.js'),
  bundle: true,
  platform: 'browser',
  target: 'es2022',
  format: 'esm',
  minify: true,
  logLevel: 'info',
})
