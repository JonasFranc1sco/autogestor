import { copyFileSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'

const releaseDir = resolve('release')
const downloadsDir = resolve('public', 'downloads')
const allowedExtensions = new Set(['.exe', '.AppImage', '.deb', '.rpm'])

mkdirSync(downloadsDir, { recursive: true })

const copied = []
for (const entry of readdirSync(releaseDir)) {
  const srcPath = join(releaseDir, entry)
  const stat = statSync(srcPath)
  if (!stat.isFile()) continue
  if (entry.includes('__uninstaller')) continue
  const ext = extname(entry)
  if (!allowedExtensions.has(ext)) continue
  if (ext === '.exe' && stat.size < 5 * 1024 * 1024) {
    console.error(`Instalador .exe suspeito/incompleto ignorado (${stat.size} bytes): ${entry}`)
    process.exit(1)
  }

  const destPath = join(downloadsDir, entry)
  copyFileSync(srcPath, destPath)
  copied.push(entry)
}

if (copied.length === 0) {
  console.error('Nenhum instalador final encontrado em release/')
  process.exit(1)
}

console.log(`Instaladores copiados para public/downloads/: ${copied.join(', ')}`)
