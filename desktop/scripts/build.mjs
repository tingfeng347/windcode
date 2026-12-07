import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const desktopDir = path.resolve(__dirname, '..')
const outDir = path.join(desktopDir, 'electron-dist')

const sharedOptions = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  sourcemap: true,
  external: ['electron'],
  logLevel: 'info',
}

await Promise.all([
  build({
    ...sharedOptions,
    entryPoints: [path.join(desktopDir, 'electron', 'main.ts')],
    outfile: path.join(outDir, 'main.cjs'),
  }),
  build({
    ...sharedOptions,
    entryPoints: [path.join(desktopDir, 'electron', 'preload.ts')],
    outfile: path.join(outDir, 'preload.cjs'),
  }),
])
