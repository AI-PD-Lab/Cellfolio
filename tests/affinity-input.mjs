// Make small local files so the placement tests need no external assets.
import { engine as E } from '../scripts/common.mjs'
import { encodeDocument } from '../scripts/affinity/drawing.mjs'

export async function pictureFile() {
  const p = {
    name: 'Trial',
    w: 400,
    h: 300,
    things: [
      { kind: 'rect', id: 'r', x: 0, y: 0, w: 400, h: 300, color: '#173259' },
      { kind: 'ellipse', id: 'b', x: 60, y: 40, w: 100, h: 135, color: '#F67C55' },
    ],
  }
  const { bytes } = await E.graphics().png(E.validate(p), { width: 400 })
  const src = 'data:image/png;base64,' + bytes
  const buffer = Buffer.from(bytes, 'base64')
  const layers = ['Example.png', 'Test.png', 'test.PNG'].map((fileName, i) => ({
    type: 'image',
    fileName: 'private/place/' + fileName,
    name: 'Window ' + (i + 1),
    width: 400,
    height: i === 1 ? 150 : 300,
    matrix: [0.7, 0, 45 + i * 330, 0, 0.7, 50],
    original: i === 1 ? Buffer.alloc(0) : buffer,
  }))
  const data = encodeDocument({ pages: [{ name: 'Fields', width: 1050, height: 328, layers }] })
  return { data, buffer, src, file: { name: 'Fields.af', bytes: data.toString('base64') } }
}
