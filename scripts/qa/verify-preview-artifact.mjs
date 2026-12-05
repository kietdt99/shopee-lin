import { readFile, readdir } from 'node:fs/promises'
import { extname, join, resolve } from 'node:path'
import { validatePreviewBuildEnvironment, PRODUCTION_SUPABASE_PROJECT_REF } from './preview-build-config.mjs'

const artifactRoot = resolve(process.argv[2] ?? 'dist')

function fail(message) {
  throw Object.assign(new Error(message), { safeToDisplay: true })
}

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) files.push(...await collectFiles(path))
    else if (entry.isFile()) files.push(path)
  }
  return files
}

try {
  const config = validatePreviewBuildEnvironment(process.env)
  const files = await collectFiles(artifactRoot)
  const htmlFiles = files.filter((path) => extname(path).toLowerCase() === '.html')
  const jsFiles = files.filter((path) => extname(path).toLowerCase() === '.js')
  if (!htmlFiles.length || !jsFiles.length) fail('Preview artifact must contain HTML and JavaScript files.')

  const html = (await Promise.all(htmlFiles.map((path) => readFile(path, 'utf8')))).join('\n')
  const javascript = (await Promise.all(jsFiles.map((path) => readFile(path, 'utf8')))).join('\n')
  const assetUrls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((match) => match[1])
    .filter((url) => url.startsWith('/') && !url.startsWith('//'))
  if (!assetUrls.length || assetUrls.some((url) => !url.startsWith(config.basePath))) {
    fail('Preview artifact asset paths do not match PREVIEW_BASE_PATH.')
  }
  if (!javascript.includes(config.supabaseUrl)) fail('Preview JavaScript does not contain the configured preview Supabase URL.')
  if (!javascript.includes(config.publishableKey)) fail('Preview JavaScript does not contain the configured publishable key.')
  if (javascript.includes(`${PRODUCTION_SUPABASE_PROJECT_REF}.supabase.co`)) {
    fail('Preview artifact contains the production Supabase project reference.')
  }

  process.stdout.write(`Preview artifact verified (project ${config.projectRef}; ${files.length} files; no production project reference).\n`)
} catch (error) {
  const message = error instanceof Error && error.safeToDisplay
    ? error.message
    : 'Preview artifact verification failed; values and file contents were suppressed.'
  process.stderr.write(`${message}\n`)
  process.exitCode = 1
}
