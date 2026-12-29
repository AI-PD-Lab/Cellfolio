import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname } from 'node:path'
import { engine } from './common.mjs'
import { service } from '../server/api.mjs'

const [input, prefix = 'output/figure'] = process.argv.slice(2)
if (!input) throw Error('Usage: npm run render -- figure.json output/figure')
const spec = JSON.parse(readFileSync(input, 'utf8'))
let doc
if (spec.things) doc = engine.validate(spec)
else {
  const api = service(
    engine,
    {
      write: async (record) => {
        doc = record.doc
      },
    },
    '',
  )
  await api.execute('create_figure', spec)
}
const renderer = engine.graphics()
const outputs = [
  [prefix + '.svg', await renderer.svg(doc)],
  [prefix + '.cellfolio', JSON.stringify(doc, null, 2)],
  [prefix + '.credits.txt', renderer.credits(doc) + '\n'],
]
mkdirSync(dirname(prefix), { recursive: true })
for (const [file] of outputs)
  if (existsSync(file)) throw Error(file + ' already exists. Choose a new output prefix.')
for (const [file, body] of outputs) {
  writeFileSync(file, body, { flag: 'wx' })
  console.log(file)
}
