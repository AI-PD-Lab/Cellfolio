// Optional at development time. The desktop distribution contains both
// the inference library and the weights. Runtime performs no downloads.
import fs from 'node:fs/promises'
import path from 'node:path'
import { createReadStream } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { availableParallelism } from 'node:os'
import { electronVersion } from '../desktop/version.mjs'
const root = fileURLToPath(new URL('../', import.meta.url))
const cache = path.resolve(root, '.assistant-build')
const release = '7b923e60af99239b876f33c192b736623ab573cf'
const model =
  'https://huggingface.co/Qwen/Qwen3-0.6B-GGUF/resolve/23749fefcc72300e3a2ad315e1317431b06b590a/'
const manifest = [
  [
    'model.gguf',
    model + 'Qwen3-0.6B-Q8_0.gguf',
    '9465e63a22add5354d9bb4b99e90117043c7124007664907259bd16d043bb031',
  ],
  ['LICENSE-Qwen', model + 'LICENSE', '5de36594c10839788a8c589443a8ef9d8b8d17c65a1b5807206ae037fc36c6bd'],
  [
    'llama.tgz',
    'https://codeload.github.com/ggml-org/llama.cpp/tar.gz/' + release,
    'f9de435f3b356d0be32198a3db551c100dcf2f6a4c85afb9c0f69a986a422fc0',
  ],
]
const out = path.join(cache, 'dist', process.platform + '-' + process.arch)
const windows = process.platform === 'win32'
const sdk = path.join(cache, 'node_headers', 'include', 'node')
const headers =
  process.env.NODE_HEADERS ||
  (windows ? sdk : path.resolve(path.dirname(process.execPath), '../include/node'))
const importLibrary = process.env.NODE_LIBRARY || path.join(cache, 'node.lib')
if (windows) {
  if (process.arch !== 'x64') throw Error('Use an x64 build host for Windows.')
  const base = 'https://artifacts.electronjs.org/headers/dist/v' + electronVersion + '/'
  if (!process.env.NODE_HEADERS)
    manifest.push([
      'electron-headers.tar.gz',
      base + 'node-v' + electronVersion + '-headers.tar.gz',
      '4fca631fff33d3bdee968e834a39bf85b5175d044b80568408b9b453a0187bb6',
    ])
  if (!process.env.NODE_LIBRARY)
    manifest.push([
      'node.lib',
      base + 'win-x64/node.lib',
      '27dd137ec0edade74bbd9499a6e7927bc07586f32355e262ef2e4b0054c477f5',
    ])
}
const build = path.join(cache, 'build', process.platform + '-' + process.arch)
const source = path.join(cache, 'llama.cpp-' + release)
const run = (program, args) => execFileSync(program, args, { stdio: 'inherit', cwd: cache })
async function verify(file, expected) {
  const checksum = createHash('sha256')
  for await (const chunk of createReadStream(file)) checksum.update(chunk)
  if (checksum.digest('hex') !== expected) throw Error('Integrity check failed for ' + path.basename(file))
}
async function exists(file) {
  return fs.stat(file).then(
    (s) => s.isFile(),
    () => false,
  )
}
await fs.mkdir(out, { recursive: true })
for (const [name, url, digest] of manifest) {
  const file = path.join(cache, name)
  if (!(await exists(file))) {
    if (!process.argv.includes('--download'))
      throw Error(
        'Missing ' +
          name +
          '. Run npm run assistant:build -- --download to obtain the pinned model and sources.',
      )
    const temp = file + '.part'
    run('curl', [
      '--proto',
      '=https',
      '--proto-redir',
      '=https',
      '--retry',
      '2',
      '--max-time',
      '1800',
      '-fSL',
      url,
      '-o',
      temp,
    ])
    await verify(temp, digest)
    await fs.rename(temp, file)
  } else await verify(file, digest)
}
if (windows && !process.env.NODE_HEADERS) {
  await fs.mkdir(path.join(cache, 'node_headers'), { recursive: true })
  run('tar', ['-xzf', 'electron-headers.tar.gz', '-C', 'node_headers', '--strip-components', '1'])
}
if (!(await exists(path.join(headers, 'node_api.h'))))
  throw Error('Set NODE_HEADERS to the directory containing node_api.h for the build.')
run('tar', ['-xzf', path.join(cache, 'llama.tgz')])
const options = ['-DLLAMA_SOURCE=' + source, '-DNODE_HEADERS=' + headers, '-DCMAKE_BUILD_TYPE=Release']
if (process.platform === 'darwin')
  options.push(
    '-DCMAKE_OSX_ARCHITECTURES=' + (process.arch === 'x64' ? 'x86_64' : process.arch),
    '-DCMAKE_OSX_DEPLOYMENT_TARGET=13.0',
    '-DGGML_METAL=ON',
  )
if (process.platform === 'win32') {
  if (!(await exists(importLibrary))) throw Error('Missing the GUI runtime import library.')
  options.push('-DNODE_LIBRARY=' + importLibrary, '-A', 'x64')
}
// The baseline library selects the accelerated copy only after checking CPU
// features and OS register support. Both are self-contained native modules.
for (const fast of process.arch === 'x64' ? [false, true] : [false]) {
  const dir = fast ? build + '-avx2' : build
  run('cmake', [
    '-S',
    path.join(root, 'desktop', 'assistant'),
    '-B',
    dir,
    ...options,
    '-DCELLFOLIO_AVX2=' + (fast ? 'ON' : 'OFF'),
  ])
  run('cmake', [
    '--build',
    dir,
    '--config',
    'Release',
    '--target',
    'cellfolio_language',
    '-j' + Math.min(4, availableParallelism()),
  ])
  if (windows && !fast)
    await fs.copyFile(path.join(dir, 'Release', 'CellfolioMCP.exe'), path.join(out, 'CellfolioMCP.exe'))
  const binding = 'cellfolio_language.node'
  await fs.copyFile(
    path.join(dir, (await exists(path.join(dir, binding))) ? '' : 'Release', binding),
    path.join(out, fast ? 'cellfolio_language_avx2.node' : binding),
  )
}
await fs.copyFile(path.join(cache, 'model.gguf'), path.join(out, 'model.gguf'))
await fs.copyFile(path.join(cache, 'LICENSE-Qwen'), path.join(out, 'LICENSE-Qwen.txt'))
await fs.copyFile(path.join(source, 'LICENSE'), path.join(out, 'LICENSE-llama.cpp.txt'))
await fs.copyFile(path.join(source, 'licenses/LICENSE-jsonhpp'), path.join(out, 'LICENSE-jsonhpp.txt'))
await fs.writeFile(
  path.join(out, 'NOTICE.txt'),
  [
    'Cellfolio offline assistant',
    'Qwen3-0.6B-Q8_0 GGUF by the Qwen team, distributed unmodified under Apache-2.0.',
    'https://huggingface.co/Qwen/Qwen3-0.6B-GGUF/tree/23749fefcc72300e3a2ad315e1317431b06b590a',
    'llama.cpp v1.2.0, MIT, statically linked in the Cellfolio Node-API module.',
    'https://github.com/ggml-org/llama.cpp/tree/' + release,
    'See the bundled license files for terms and notices.',
    '',
  ].join('\n'),
)
console.log('Packaged local assistant in ' + out)
