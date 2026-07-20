import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'

const port = Number(process.env.PORT || 4178)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
createServer(async (request, response) => {
  const target = request.url === '/' ? 'index.html' : request.url.slice(1)
  try {
    const contents = await readFile(join(import.meta.dirname, target), 'utf8')
    response.writeHead(200, { 'Content-Type': types[extname(target)] || 'text/plain' })
    response.end(contents)
  } catch { response.writeHead(404); response.end('Not found') }
}).listen(port, '127.0.0.1', () => console.log(`Fixture ready at http://127.0.0.1:${port}`))
