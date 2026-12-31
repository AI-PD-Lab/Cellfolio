import fs from 'node:fs'
import { root, read, engine, library, layout, extensions, headlessPaths, drawingSource } from './common.mjs'
const staticFiles = {}
for (const name of fs.readdirSync(root + 'public')) {
  if (name === 'icons') continue
  const type = {
    html: 'text/html; charset=utf-8',
    js: 'application/javascript; charset=utf-8',
    css: 'text/css; charset=utf-8',
    woff2: 'font/woff2',
    ttf: 'font/ttf',
    txt: 'text/plain',
  }[name.split('.').pop()]
  if (!type) continue
  const base64 = /\.(woff2|ttf)$/.test(name)
  staticFiles['/' + name] = {
    type,
    base64,
    data: fs.readFileSync(root + 'public/' + name, base64 ? 'base64' : 'utf8'),
  }
}
fs.mkdirSync(root + 'dist/server', { recursive: true })
fs.cpSync(root + 'public/icons', root + 'dist/client/icons', { recursive: true })
for (const { url, path } of engine.author.ExampleShelf.files())
  fs.cpSync(root + path, root + 'dist/client' + url)
const manifest = root + '.openai/hosting.json'
if (fs.existsSync(manifest)) {
  fs.mkdirSync(root + 'dist/.openai', { recursive: true })
  fs.copyFileSync(manifest, root + 'dist/.openai/hosting.json')
} else {
  fs.rmSync(root + 'dist/.openai/hosting.json', { force: true })
}
const worker = [
  headlessPaths,
  extensions,
  layout,
  'const serviceLibrary=' +
    JSON.stringify(library) +
    ';const engine=createEngine(serviceLibrary);engine.author=createAuthoring(engine,serviceLibrary);',
  'function cloudGraphics(fetchPack){',
  drawingSource(),
  'return createGraphics(fetchPack)}',
  'const staticFiles=' + JSON.stringify(staticFiles) + ';',
  read('server/shelf.mjs').replace(/^export /gm, ''),
  read('server/assets.mjs').replace(/^export /gm, ''),
  read('server/studio.mjs').replace(/^export /gm, ''),
  'const releaseInfo={version:'+JSON.stringify(JSON.parse(read('package.json')).version)+'};',
  read('server/api.mjs').replace(/^import releaseInfo .*$/gm, '')
    .replace(/^import .*(?:studio|assets|shelf)\.mjs'.*$/gm, '')
    .replace(/^export /gm, ''),
  read('server/worker.mjs'),
].join('\n')
fs.writeFileSync(root + 'dist/server/index.js', worker)
await import('../dist/server/index.js')
console.log('Cellfolio built with ' + library.length + ' icons.')
