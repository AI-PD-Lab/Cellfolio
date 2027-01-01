import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { checkApplication, files } from '../desktop/application-files.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
test('The staged desktop modules can start and read a layered drawing without files from the build tree', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cellfolio-files-'))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  assert.equal(new Set(files).size, files.length)
  for (const entry of files) {
    const source = path.join(root, entry),
      target = path.join(dir, entry)
    // The entire public tree ships together. Reuse those assets without
    // duplicating the full icon catalog in every local test.
    if (entry === 'public') await fs.symlink(source, target, 'junction')
    else await fs.cp(source, target)
  }
  await fs.writeFile(
    path.join(dir, 'package.json'),
    JSON.stringify({ name: 'cellfolio', version: '0.0.0', type: 'module', main: 'desktop/main.cjs' }),
  )
  const engine = await checkApplication(dir)
  assert.ok(engine.author.ExampleShelf.files().length > 0)
  const name = '10-multiple-fills.af'
  const bytes = (await fs.readFile(new URL('./fixtures/affinity/' + name, import.meta.url))).toString(
    'base64',
  )
  const result = await engine.readAffinity({ name, bytes })
  const d = engine.validate(engine.author.AffinityDocuments.convert(result, name).project)
  assert.ok(d.things.some((o) => o.appearance?.paints?.length > 1))
  assert.match(await engine.graphics().svg(d), /<linearGradient/)
  assert.equal(await fs.stat(path.join(dir, 'scripts/affinity/upstream')).catch(() => null), null)
})
