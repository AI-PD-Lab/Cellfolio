// Run from the repository root against an installed copy, never a user project.
import { readFileSync, statSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { resolve, dirname, join } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { createReadStream } from 'node:fs'
const root = resolve(process.argv[2] || '')
const res =
  process.platform === 'darwin' ? resolve(dirname(root), '../Resources') : join(dirname(root), 'resources')
const version = JSON.parse(readFileSync('package.json', 'utf8')).version
const worker = 'CellfolioScience' + (process.platform === 'win32' ? '.exe' : '')
for (const part of [
  'app.asar',
  'graphics/DejaVuSans.ttf',
  'graphics/DejaVuSans-Bold.ttf',
  'assistant/cellfolio_language.node',
  ...(process.arch === 'x64' ? ['assistant/cellfolio_language_avx2.node'] : []),
  'assistant/model.gguf',
  'assistant/NOTICE.txt',
  'science/Notices/Components.txt',
  'science/Notices/Lumen-LICENSE.md',
  'science/' + worker,
]) {
  const file = join(res, part)
  assert.ok(statSync(file).isFile() && statSync(file).size > 0, 'Missing installed component ' + part)
}
const hash = createHash('sha256')
for await (const buf of createReadStream(join(res, 'assistant/model.gguf'))) hash.update(buf)
assert.equal(hash.digest('hex'), '9465e63a22add5354d9bb4b99e90117043c7124007664907259bd16d043bb031')
assert.equal(readFileSync(join(res, 'science/_internal/cellfolio-version.txt'), 'utf8').trim(), version)
function check(file, args) {
  const env = { ...process.env, CELLFOLIO_WITH_SCIENCE: '1', CELLFOLIO_WITH_ASSISTANT: '1' }
  for (const key of [
    'CELLFOLIO_CONNECTED_TEST',
    'CELLFOLIO_LOCAL_MODEL_TEST',
    'CELLFOLIO_PYTHON',
    'CELLFOLIO_SCIENCE',
    'NODE_OPTIONS',
    'IJ_JAR',
    'LUMEN_HOME',
    'CELLFOLIO_LUMEN',
  ])
    delete env[key]
  const result = spawnSync(file, args, { timeout: 360000, encoding: 'utf8', env, maxBuffer: 16000000 })
  if (result.stdout) console.log(result.stdout.slice(-2600))
  if (result.stderr) console.error(result.stderr.slice(-2400))
  if (result.error) throw result.error
  assert.equal(result.status, 0, 'Installed app test failed (' + (result.signal || result.status) + ')')
  return result.stdout
}
const studio = check(root, ['--smoke-test'])
assert.ok(
  studio.includes('Cellfolio desktop test') &&
    studio.includes('Offline check passed without external requests.'),
)
const report = check(process.execPath, ['desktop/mcp-smoke.mjs', root, '--all'])
const summary = JSON.parse(report.trim().split('\n').at(-1))
assert.equal(summary.version, version)
assert.equal(summary.toolsChecked, summary.tools)
assert.ok(summary.operationsChecked >= 95)
assert.ok(summary.tools >= 101 && summary.imageTools >= 431 && summary.methods >= 297)
console.log('Verified Cellfolio ' + version + ' for ' + process.platform + ' ' + process.arch)
