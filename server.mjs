import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const types = {
  html: 'text/html; charset=utf-8',
  css: 'text/css',
  js: 'text/javascript',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  woff2: 'font/woff2',
  txt: 'text/plain'
}

// Only serve files directly inside public/. Expenses stay in the browser.
const server = createServer(async (request, response) => {
  const path = request.url.split('?')[0]
  const file = path === '/' ? 'index.html' : path.slice(1)
  if (!/^[\w-]+\.[a-z0-9]+$/.test(file) || !['GET', 'HEAD'].includes(request.method)) {
    return response.writeHead(404).end('Not found')
  }
  try {
    const content = await readFile(new URL('./public/' + file, import.meta.url))
    response.writeHead(200, { 'Content-Type': types[file.split('.')[1]], 'Cache-Control': 'no-cache' })
    response.end(content)
  } catch {
    response.writeHead(404).end('Not found')
  }
})

const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 3000)
server.listen(port, host, () => console.log(`Saku is running at http://${host}:${port}`))
