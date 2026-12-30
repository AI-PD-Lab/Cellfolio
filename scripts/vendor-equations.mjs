// Bundle the typesetter and SVG glyphs into a self-contained worker dependency.
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
const root = fileURLToPath(new URL('../', import.meta.url))
const read = (path) => readFile(root + path, 'utf8')
const meta = JSON.parse(await read('package.json'))
const licenses = []
for (const key of [
  '@mathjax/src',
  '@mathjax/mathjax-newcm-font',
  '@mathjax/mathjax-mhchem-font-extension',
  'mhchemparser',
]) {
  const info = JSON.parse(await read('node_modules/' + key + '/package.json'))
  if (
    info.license !== 'Apache-2.0' ||
    (meta.devDependencies[key] && meta.devDependencies[key] !== info.version)
  )
    throw Error('Review the pinned equation editor sources and license notices.')
  licenses.push(
    key + ' ' + info.version + ' · ' + (info.repository.url || info.repository).replace(/^git\+/, ''),
  )
}
const result = await build({
  absWorkingDir: root,
  entryPoints: ['scripts/equation-engine.mjs'],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  globalName: 'EquationCompiler',
  target: 'es2022',
  minify: true,
  keepNames: true,
  legalComments: 'inline',
  write: false,
  metafile: true,
  banner: {
    js: '/*! Cellfolio equation worker. MathJax, MathJax fonts and mhchemParser, Apache-2.0. See equation-notices.txt. */',
  },
})
const imported = Object.keys(result.metafile.inputs)
if (
  !imported.every(
    (k) =>
      k.startsWith('node_modules/@mathjax/') ||
      k.startsWith('node_modules/mhchemparser/') ||
      k === 'scripts/equation-engine.mjs',
  )
)
  throw Error('Check the dependencies of the equation compiler.')
const lib = result.outputFiles[0].text
if (/(?:\bfetch|\bimport|new Function|\beval)\s*\(/.test(lib))
  throw Error('The formula editor must run offline without dynamic code.')
await writeFile(root + 'public/equation-lib.js', lib)
await writeFile(
  root + 'public/equation-notices.txt',
  [
    'Cellfolio equation typesetter',
    'The files listed below are bundled and minified. The local adapter selects TeX extensions and SVG glyph data and writes path coordinates for the figure editor.',
    ...licenses,
    '',
    (await read('node_modules/@mathjax/src/LICENSE')).trim(),
    '',
  ].join('\n'),
)
console.log('Bundled equation engine and local glyphs', lib.length)
