// Regenerate the offline export library after changing these pinned packages.
// Each library is scoped to its own CommonJS wrapper in both JS runtimes.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { minify } from 'terser'
const root = fileURLToPath(new URL('../', import.meta.url))
const read = (file) => readFileSync(root + 'node_modules/' + file, 'utf8')
const vendor = {
  PDFDocument: 'pdfkit/js/pdfkit.standalone.js',
  SVGtoPDF: 'svg-to-pdfkit/source.js',
  zip: 'fflate/umd/index.js',
}
const bits = [],
  notices = []
const deps = new Set()
function license(pkg) {
  if (deps.has(pkg)) return
  deps.add(pkg)
  const info = JSON.parse(read(pkg + '/package.json'))
  const files = readdirSync(root + 'node_modules/' + pkg).filter((v) => /^(license|copying)(\.|$)/i.test(v))
  if (['brotli', 'dfa'].includes(pkg)) {
    notices.push(
      pkg +
        ' ' +
        info.version +
        ' · ' +
        info.license +
        '\n\n' +
        read('fontkit/LICENSE')
          .replace(/2014-present /, '')
          .trim(),
    )
    if (pkg === 'brotli')
      notices.push(
        read('brotli/dec/decode.js').split('*/')[0].slice(2).trim() +
          '\n' +
          read('sumchecker/LICENSE').trim(),
      )
    return
  }
  if (!files.length) throw Error('Include the license of ' + pkg + '.')
  notices.push(
    [
      pkg + ' ' + info.version + ' · ' + info.license,
      ...files.map((f) =>
        read(pkg + '/' + f)
          .replace(/\r/g, '')
          .trim(),
      ),
    ].join('\n\n'),
  )
  for (const dep of Object.keys(info.dependencies || {})) license(dep)
}
for (const [name, file] of Object.entries(vendor)) {
  license(file.split('/')[0])
  const result = await minify(read(file), {
    mangle: true,
    compress: { passes: 1 },
    format: { comments: /^!/ },
  })
  bits.push(
    name +
      ':(function(){const module={exports:{}},exports=module.exports;\n' +
      result.code +
      '\nreturn module.exports})()',
  )
}
writeFileSync(
  root + 'public/press-lib.js',
  '/*! Offline export libraries. See press-licenses.txt for notices. Built by scripts/vendor.mjs */\nconst PressLib={\n' +
    bits.join(',\n') +
    '\n}\n',
)
writeFileSync(
  root + 'public/press-licenses.txt',
  notices.join('\n\n---------------------------\n\n') + '\n',
)
