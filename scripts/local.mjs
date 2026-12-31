import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { root, engine } from './common.mjs'
import { diskStore, origin, port } from './store.mjs'
import { handle } from '../server/api.mjs'
import { scienceService, scienceLimit } from './science.mjs'
const science = scienceService()
const store = diskStore()
http
  .createServer(async (req, res) => {
    try {
      if (
        req.headers.host !== new URL(origin).host ||
        (req.headers.origin && req.headers.origin !== origin)
      ) {
        res.writeHead(403)
        return res.end('Use ' + origin)
      }
      const url = new URL(req.url, origin)
      if (url.pathname.startsWith('/api/') || url.pathname === '/mcp') {
        if (
          url.pathname === '/mcp' &&
          req.method === 'POST' &&
          !req.headers['content-type']?.includes('application/json')
        ) {
          res.writeHead(415)
          return res.end('Expected JSON')
        }
        const limit = ['/api/science', '/api/affinity-document'].includes(url.pathname) ? scienceLimit : store.maxBytes
        const chunks = []
        let size = 0
        for await (const buf of req) {
          size += buf.length
          if (size > limit) {
            res.writeHead(413)
            return res.end('Too large')
          }
          chunks.push(buf)
        }
        const response = await handle(
          new Request(url, {
            method: req.method,
            headers: req.headers,
            body: chunks.length ? Buffer.concat(chunks) : undefined,
          }),
          engine,
          store,
          undefined,
          science,
        )
        res.writeHead(response.status, Object.fromEntries(response.headers))
        return res.end(Buffer.from(await response.arrayBuffer()))
      }
      const file = url.pathname === '/' ? '/index.html' : url.pathname
      const example = engine.author.ExampleShelf.file(file)
      if (!example && !/^\/(?:[a-zA-Z0-9.-]+\.(?:html|css|js|woff2|ttf|txt)|icons\/\d+\.bin)$/.test(file))
        throw Error('Unknown file')
      const data = await readFile(root + (example || 'public' + file))
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader(
        'Content-Type',
        {
          js: 'application/javascript',
          css: 'text/css',
          html: 'text/html',
          woff2: 'font/woff2',
          ttf: 'font/ttf',
          txt: 'text/plain',
          png: 'image/png',
          cellfolio: 'application/json',
        }[file.split('.').pop()] || 'application/octet-stream',
      )
      res.end(data)
    } catch {
      res.writeHead(404)
      res.end('Not found')
    }
  })
  .listen(port, '127.0.0.1', () => console.log('Cellfolio is running at ' + origin))
