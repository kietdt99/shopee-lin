import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dist')
const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
}

createServer(async (request, response) => {
  let pathname
  try { pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname) }
  catch { response.writeHead(400).end(); return }

  const prefix = '/shopee-lin/'
  if (!pathname.startsWith(prefix)) { response.writeHead(404).end(); return }
  const relativePath = pathname.slice(prefix.length) || 'index.html'
  const resolvedPath = path.resolve(root, relativePath)
  if (resolvedPath !== root && !resolvedPath.startsWith(`${root}${path.sep}`)) { response.writeHead(404).end(); return }

  try {
    const contents = await readFile(resolvedPath)
    response.writeHead(200, { 'content-type': contentTypes[path.extname(resolvedPath)] ?? 'application/octet-stream' })
    response.end(contents)
  } catch {
    response.writeHead(404).end()
  }
}).listen(4280, '127.0.0.1')
