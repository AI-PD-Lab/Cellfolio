// Pin and copy the upstream module verbatim. It is loaded only in an
// isolated worker. None of the optional remote resource APIs are used.
import { readFile, writeFile, copyFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../', import.meta.url))
const pkg = root + 'node_modules/openchemlib/'
const info = JSON.parse(await readFile(pkg + 'package.json', 'utf8'))
const meta = JSON.parse(await readFile(root + 'package.json', 'utf8'))
if (info.license !== 'BSD-3-Clause' || meta.devDependencies.openchemlib !== info.version)
  throw Error('Check the OpenChemLib version and notices before vendoring.')
await copyFile(pkg + 'dist/openchemlib.js', root + 'public/openchemlib.js')
await writeFile(
  root + 'public/openchemlib-license.txt',
  'OpenChemLib JS ' +
    info.version +
    ' · BSD-3-Clause\nhttps://github.com/cheminfo/openchemlib-js\n\n' +
    (await readFile(pkg + 'LICENSE', 'utf8')).trim() +
    '\n\n' +
    (await readFile(root + 'scripts/openchemlib-java.txt', 'utf8')).trim() +
    '\n',
)
