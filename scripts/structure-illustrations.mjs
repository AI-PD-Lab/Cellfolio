// Maintenance only. The 3D editor ships all drawings in the repository.
// Supply RCSB mmCIF archives named CODE.cif.gz, matching desktop/accessions.txt.
import path from 'node:path'
import fs from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { engine as E, root, catalog } from './common.mjs'
const folder = process.argv[2]
if (!folder) throw Error('Provide the folder containing the public mmCIF archives.')
const codes = (await fs.readFile(root + 'desktop/accessions.txt', 'utf8')).trim().split(/\s+/)
const proteins = {}
const table = ['code\tmodel\tchains\tpositions\thelical\tsheet\tsha256_mmcif']
const P = E.author.ProteinArt
let total = 0
for (const code of codes) {
  if (!/^[0-9][A-Z0-9]{3}$/.test(code) || !catalog.some((c) => c.id === 'p' + code) || proteins[code])
    throw Error('Check the accession list.')
  const raw = gunzipSync(await fs.readFile(path.join(folder, code + '.cif.gz')), {
    maxOutputLength: P.limit,
  })
  const source = raw.toString('utf8')
  if (
    !source
      .trimStart()
      .toUpperCase()
      .startsWith('DATA_' + code)
  )
    throw Error('Wrong entry for ' + code)
  const parsed = P.parse(source)
  const drawing = P.sketch(parsed)
  const marks = drawing.chains.map((c) => c.secondary).join('.')
  const digest = createHash('sha256').update(raw).digest('hex')
  table.push(
    [
      code,
      parsed.model,
      parsed.chains.length,
      parsed.count,
      marks.match(/H/g)?.length || 0,
      marks.match(/E/g)?.length || 0,
      digest,
    ].join('\t'),
  )
  const chains = drawing.chains.map(({ key, xyz, breaks, secondary }) => {
    const bytes = Buffer.alloc(xyz.length * 2)
    xyz.forEach((v, i) => bytes.writeInt16LE(v, i * 2))
    return [key, breaks, secondary || '', bytes.toString('base64')]
  })
  proteins[code] = [drawing.model, chains]
  total += parsed.count
}
const output =
  '// CC0 PDB illustrations. See docs/structure-sources.md and scripts/structure-illustrations.mjs.\nconst StructureDrawings={\n' +
  Object.entries(proteins)
    .map(([k, v]) => JSON.stringify(k) + ':' + JSON.stringify(v))
    .join(',\n') +
  '\n}\n'
const dest = root + 'public/structure-drawings.js'
const manifest = root + 'desktop/structure-sources.tsv'
if (process.argv.includes('--check')) {
  if (
    output !== (await fs.readFile(dest, 'utf8')) ||
    table.join('\n') + '\n' !== (await fs.readFile(manifest, 'utf8'))
  )
    throw Error('The local data do not reproduce the included illustrations.')
} else {
  await fs.writeFile(dest, output)
  await fs.writeFile(manifest, table.join('\n') + '\n')
}
console.log(codes.length + ' illustrations, ' + total + ' positions, ' + output.length + ' bytes')
