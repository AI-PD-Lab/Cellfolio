import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { pathToFileURL } from 'node:url'
import bridge from '../desktop/documents.cjs'
import { engine } from '../scripts/common.mjs'

const project = (name = 'Notes') => JSON.stringify({ ...engine.template(3), name })
async function setup(t, config = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'figure-files-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const filename = path.join(root, 'δ • draft.cellfolio'),
    recent = [],
    opened = []
  const local = bridge.documents({
    chooseOpen: async () => filename,
    chooseSave: async () => filename,
    validate: (value) => engine.validate(value),
    remember: (path) => recent.push(path),
    show: (path) => opened.push(path),
    ...config,
  })
  const post = (action, key, body, options = {}) =>
    local.handle(
      new Request(options.url || 'cellfolio://studio/api/documents', {
        method: options.method || 'POST',
        headers: {
          origin: options.origin || 'cellfolio://studio',
          ...(action && { 'X-Cellfolio-Document': action }),
          ...(key && { 'X-Cellfolio-Key': key }),
        },
        body,
      }),
    )
  return { post, filename, root, local, recent, opened }
}
test('File Save As and Save use a per-document handle and retain the original on invalid data', async (t) => {
  const { post, root, filename, local, recent, opened } = await setup(t)
  const initial = project('First')
  const result = await (await post('save', null, initial)).json()
  assert.equal(result.name, path.basename(filename))
  assert.match(result.key, /^[a-f0-9-]{36}$/)
  assert.deepEqual(recent, [filename])
  assert.equal(await fs.readFile(filename, 'utf-8'), initial)
  const res = await post('open')
  const key = res.headers.get('x-cellfolio-key')
  assert.notEqual(key, result.key)
  assert.equal(decodeURIComponent(res.headers.get('x-cellfolio-name')), result.name)
  assert.equal(await res.text(), initial)
  assert.equal((await post('save', key, '{}')).status, 422)
  assert.equal(await fs.readFile(filename, 'utf8'), initial)
  if (process.platform !== 'win32') {
    await fs.chmod(filename, 0o640)
    assert.equal((await post('save', key, project())).status, 409)
  }
  const fresh = (await post('open')).headers.get('x-cellfolio-key')
  assert.equal((await (await post('save', fresh, project('Edited'))).json()).key, fresh)
  assert.equal(await fs.readFile(filename, 'utf8'), project('Edited'))
  if (process.platform !== 'win32') assert.equal((await fs.stat(filename)).mode & 0o777, 0o640)
  assert.equal((await post('save', result.key, project('Stale'))).status, 409)
  assert.equal((await post('save', fresh, project('Second edit'))).status, 200)
  assert.equal((await post('show', fresh)).status, 204)
  assert.deepEqual(opened, [filename])
  assert.deepEqual(await fs.readdir(root), [result.name])
  assert.equal((await post('release', fresh)).status, 204)
  assert.equal((await post('save', fresh, project())).status, 409)
  local.clear()
  assert.equal((await post('show', result.key)).status, 409)
})
test('Concurrent edits, deletion, read-only files, invalid input and symlinks do not silently replace files', async (t) => {
  const { post, filename, root } = await setup(t)
  const { key } = await (await post('save', null, project('Before'))).json()
  const other = path.join(root, 'Replacement.cellfolio')
  await fs.writeFile(other, project('Edited'))
  await fs.rename(other, filename)
  assert.equal((await post('save', key, project())).status, 409)
  assert.equal(await fs.readFile(filename, 'utf8'), project('Edited'))
  await fs.unlink(filename)
  assert.equal((await post('save', key, project())).status, 409)
  assert.deepEqual(await fs.readdir(root), [])
  await fs.writeFile(filename, 'malformed')
  assert.equal((await post('open')).status, 422)
  if (process.platform === 'win32') return
  await fs.writeFile(filename, project())
  await fs.chmod(filename, 0o444)
  const readOnly = (await post('open')).headers.get('x-cellfolio-key')
  assert.equal((await post('save', readOnly, project('Other'))).status, 403)
  await fs.rename(filename, other)
  await fs.symlink(other, filename)
  assert.equal((await post('open')).status, 400)
  assert.equal((await post('save', null, project('Other'))).status, 400)
  assert.equal(await fs.readFile(other, 'utf8'), project())
})
test('Only explicit project files are accepted from the OS. Pending opens are independent of Save As and foreign imports', async (t) => {
  const { post, root, filename, local, recent } = await setup(t, {
    chooseOpen: () => path.join(root, 'data.csv'),
    chooseSave: () => path.join(root, 'data.csv'),
  })
  const second = path.join(root, 'b.CELLFOLIO')
  await fs.writeFile(filename, project())
  await fs.writeFile(second, project('Other'))
  await fs.writeFile(path.join(root, 'data.csv'), 'a,b\n1,2\n')
  local.fromArgs([
    '--mcp',
    'https://example.test/fig.cellfolio',
    'file://example.test/remote.cellfolio',
    'file:////example.test/remote.cellfolio',
    'file:///bad%00name.cellfolio',
    'file:///broken%%.cellfolio',
    pathToFileURL(filename).href + '?query',
    pathToFileURL(filename).href + '#hash',
    'unknown.cellfolio',
    path.join(root, 'data.csv'),
    pathToFileURL(filename).href,
    filename,
    pathToFileURL(second).href,
  ])
  assert.equal(await (await post('pending')).text(), project())
  assert.equal(await (await post('pending')).text(), project('Other'))
  assert.deepEqual(recent, [filename, second])
  assert.equal((await post('pending')).status, 204)
  const csv = await post('open')
  assert.equal(csv.headers.get('x-cellfolio-key'), null)
  assert.equal(await csv.text(), 'a,b\n1,2\n')
  assert.equal((await post('save', null, project())).status, 400)
  assert.equal(await fs.readFile(path.join(root, 'data.csv'), 'utf8'), 'a,b\n1,2\n')
})
test('Reject paths, unknown requests, external origins and nested operations. Cancellation leaves no file', async (t) => {
  let finish
  const pause = new Promise((resolve) => (finish = resolve))
  const { post, root, filename } = await setup(t, {
    chooseOpen: () => pause,
    chooseSave: (name) => {
      assert.equal(name, 'Paper.cellfolio')
      return null
    },
  })
  assert.equal((await post('save', filename.split('/').slice(-2, -1).join(), project())).status, 409)
  assert.equal((await post('open', null, null, { method: 'GET' })).status, 403)
  assert.equal((await post('open', null, null, { origin: 'https://example.com' })).status, 403)
  assert.equal(
    (await post('open', null, null, { url: 'cellfolio://studio/api/documents?file=bad' })).status,
    403,
  )
  assert.equal((await post()).status, 403)
  assert.equal((await post('read')).status, 400)
  const opening = post('open')
  assert.equal((await post('save', null, project())).status, 423)
  finish(null)
  assert.equal((await opening).status, 204)
  assert.equal((await post('save', null, project('../../Paper'))).status, 204)
  assert.deepEqual(await fs.readdir(root), [])
})
test('Opening a package returns a draft with no writeback handle, including on an OS file-open event', async (t) => {
  const { local, root, post, recent } = await setup(t)
  const { data } = await engine.author.ProjectPackage.collect(
    engine.template(3),
    engine.author,
    engine.graphics(),
    { includeSources: true, artwork: false, previews: false },
  )
  const pathToFile = path.join(root, 'Complete figure.cfpack')
  await fs.writeFile(pathToFile, data)
  assert.equal(local.enqueue(pathToFile), true)
  const response = await post('pending')
  assert.equal(response.headers.get('x-cellfolio-key'), null)
  const decoded = engine.author.ProjectPackage.read(new Uint8Array(await response.arrayBuffer()))
  assert.equal(decoded.name, engine.template(3).name)
  assert.deepEqual(recent, [])
})
