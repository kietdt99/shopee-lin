import { readdir, readFile } from 'node:fs/promises'
import { basename, dirname, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const distDir = resolve(projectRoot, 'dist')
const assetsDir = resolve(distDir, 'assets')
const manifest = JSON.parse(await readFile(resolve(distDir, '.vite/manifest.json'), 'utf8'))
const files = await readdir(assetsDir, { withFileTypes: true })
const jsFiles = files.filter((file) => file.isFile() && file.name.endsWith('.js'))
const cssFiles = files.filter((file) => file.isFile() && file.name.endsWith('.css'))

if (!jsFiles.length) throw new Error('No built JavaScript assets found. Run the production build first.')

const jsByName = new Map(jsFiles.map((file) => [file.name, resolve(assetsDir, file.name)]))
const entry = manifest['index.html']

if (!entry?.isEntry || !entry.file) throw new Error('No JavaScript entry point found in the Vite build manifest.')

const initialNames = new Set()
const visitedManifestKeys = new Set()

function includeInitialModule(key) {
  if (visitedManifestKeys.has(key)) return
  const chunk = manifest[key]
  if (!chunk?.file?.endsWith('.js')) throw new Error(`Built JavaScript import was not found in the manifest: ${key}`)
  visitedManifestKeys.add(key)
  const name = basename(chunk.file)
  if (!jsByName.has(name)) throw new Error(`Built JavaScript asset was not found: ${name}`)
  initialNames.add(name)
  for (const importedKey of chunk.imports ?? []) includeInitialModule(importedKey)
  for (const cssFile of chunk.css ?? []) {
    const cssName = basename(cssFile)
    if (cssFiles.some((file) => file.name === cssName)) initialCssNames.add(cssName)
  }
}

const initialCssNames = new Set()
includeInitialModule('index.html')

async function gzipSize(fileName) {
  return gzipSync(await readFile(jsByName.get(fileName))).byteLength
}

let initialJsBytes = 0
for (const fileName of initialNames) initialJsBytes += await gzipSize(fileName)

let deferredJsBytes = 0
for (const file of jsFiles) {
  if (!initialNames.has(file.name)) deferredJsBytes += await gzipSize(file.name)
}

let cssBytes = 0
for (const file of cssFiles) {
  if (initialCssNames.has(file.name)) cssBytes += gzipSync(await readFile(resolve(assetsDir, file.name))).byteLength
}

// Budgets are based on shipped transfer size: eager app code stays capped at
// 250 KiB, while explicitly lazy features (OCR/QR) get a separate 1,600 KiB cap.
const budgets = { initialJs: 250 * 1024, deferredJs: 1600 * 1024, css: 50 * 1024 }
const sizes = { initialJs: initialJsBytes, deferredJs: deferredJsBytes, css: cssBytes }
const labels = { initialJs: 'Initial JS gzip', deferredJs: 'Deferred JS gzip', css: 'CSS gzip' }

for (const type of Object.keys(budgets)) {
  const kb = (sizes[type] / 1024).toFixed(1)
  const budgetKb = (budgets[type] / 1024).toFixed(0)
  console.log(`${labels[type]}: ${kb} KiB / ${budgetKb} KiB budget`)
  if (sizes[type] > budgets[type]) throw new Error(`${labels[type]} exceeds its checked-in performance budget.`)
}
