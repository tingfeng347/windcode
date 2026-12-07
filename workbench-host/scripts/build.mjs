import { mkdirSync, writeFileSync } from 'node:fs'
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

// Preview runtime bundle stub until M4 ports client preview/runtime.ts
writeFileSync(
  path.join(outDir, 'preview.js'),
  '// Windcode workbench preview runtime placeholder (populated in M4)\nexport {}\n',
  'utf8',
)
