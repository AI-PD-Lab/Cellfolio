import { engine as E } from '../scripts/common.mjs'
import { Resvg } from '@resvg/resvg-js'
import { mathjax } from '@mathjax/src/js/mathjax.js'
import { TeX } from '@mathjax/src/js/input/tex.js'
import { SVG } from '@mathjax/src/js/output/svg.js'
import { liteAdaptor } from '@mathjax/src/js/adaptors/liteAdaptor.js'
import { RegisterHTMLHandler } from '@mathjax/src/js/handlers/html.js'
import '@mathjax/src/js/input/tex/ams/AmsConfiguration.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { service } from '../server/api.mjs'
const Q = E.author.EquationArt
const memory = () => {
  const entries = new Map()
  return {
    write: async (r) => entries.set(r.id, structuredClone(r)),
    read: async (k) => structuredClone(entries.get(k)),
  }
}
test('Flattening glyphs preserves the reference renderer, including bars, fractions, cases and long delimiters', async () => {
  const ad = liteAdaptor({ fontSize: 16 })
  RegisterHTMLHandler(ad)
  const tex = new TeX({ packages: ['base', 'ams'] })
  const svg = new SVG({ fontCache: 'none', displayAlign: 'left' })
  const html = mathjax.document('', { InputJax: tex, OutputJax: svg })
  const tests = [
    'x^2 + \\frac{a}{b}',
    '\\begin{aligned}a&= b \\\\x&= 1 \\end{aligned}',
    '\\begin{bmatrix}3&4\\\\2&1\\end{bmatrix}',
    '\\sqrt{\\sum_{i=1}^{n} x_i^2}',
    '\\langle x,y\\rangle=\\sum_{i=1}^{n}\\overline{x_i}\\,y_i',
    '\\left(\\begin{matrix} a \\\\ b \\\\ c \\\\ d \\\\ e \\\\ f\\end{matrix}\\right)',
    '\\overbrace{abcdefghij}',
    '\\vec{\\beta}',
    '\\begin{cases} x^2 &\\text{if } x>0 \\\\ -x &\\text{else}\\end{cases}',
    '\\operatorname{softmax}(x) = \\frac{\\exp(x_i)}{\\sum_j \\exp(x_j)}',
    '\\boxed{\\overline{x}}',
  ].map((tex) => ({ display: true, tex }))
  const compiled = await E.typesetEquations(tests)
  for (const v of compiled) {
    const el = ad.firstChild(html.convert(v.tex, { display: true, em: 16, ex: 8, containerWidth: 100000 }))
    const w = Math.ceil(v.view[2] / 10),
      h = Math.ceil(v.view[3] / 10)
    ad.setAttribute(el, 'viewBox', v.view.join(' '))
    ad.setAttribute(el, 'width', String(w))
    ad.setAttribute(el, 'height', String(h))
    const original = ad.outerHTML(el)
    const imported =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      w +
      '" height="' +
      h +
      '" viewBox="' +
      v.view.join(' ') +
      '"><path fill="black" d="' +
      v.d +
      '"/></svg>'
    const a = new Resvg(original).render().pixels,
      b = new Resvg(imported).render().pixels
    let total = 0,
      error = 0
    for (let i = 3; i < a.length; i += 4) {
      total += a[i]
      error += Math.abs(a[i] - b[i])
    }
    assert.ok(total > 1000 && error / total < 0.001, v.tex + ' difference ' + error / total)
  }
})

const cmd = (options, ids) => ({ op: 'equation', options, ...(ids ? { ids } : {}) })
const blank = { w: 1400, h: 640, things: [], name: 'Local math' }
async function edit(commands, doc = blank) {
  const prepared = await Q.prepare(commands, E.typesetEquations)
  return E.author.edit(doc, commands, [], undefined, prepared).doc
}
test('Every gallery example includes an offline vector expression and survives save and reopen', async () => {
  assert.ok(Q.examples.length >= 24)
  const d = await edit(
    Q.examples.map((item, i) => cmd({ tex: item.tex, alt: item.label, size: 20, x: 12, y: i * 25 })),
  )
  const copy = E.validate(JSON.parse(JSON.stringify(d)))
  assert.deepEqual(copy, d)
  for (const o of d.things) {
    assert.ok(o.equation.d.length > 200)
    assert.ok(!o.src)
    assert.ok(Math.abs(Q.size(o) - 20) < 1e-6)
    assert.ok(Q.describe(o).proportional)
  }
  const s = await E.graphics().svg(d)
  assert.ok(!s.includes('<image'))
  assert.ok(s.includes('<title>Attention</title>'))
  assert.ok(new Resvg(s).render().asPng().length > 1000)
})
test('Formula edits preserve center, font size, layer identity and rotation. Outlines keep the original appearance', async () => {
  const doc = await edit([
    cmd({ id: 'eq', tex: '$$y=3$$', rot: 18, size: 40, color: '#c02550', alt: 'Three' }),
  ])
  const [o] = doc.things
  assert.equal(o.equation.tex, 'y=3')
  const revised = await edit([cmd({ action: 'replace', tex: '\\frac{a}{b}', display: false }, ['eq'])], doc)
  const [b] = revised.things
  assert.equal(b.id, 'eq')
  assert.equal(b.rot, 18)
  assert.equal(b.color, '#c02550')
  assert.equal(Q.size(b), 40)
  assert.equal(b.equation.display, false)
  assert.ok(Math.abs(b.x + b.w / 2 - o.x - o.w / 2) < 1e-6)
  assert.equal(o.equation.tex, 'y=3')
  const curves = await edit([cmd({ action: 'curves' }, ['eq'])], revised)
  assert.equal(curves.things[0].kind, 'path')
  assert.ok(!curves.things[0].equation)
  const pixels = async (d) => new Resvg(await E.graphics().svg(d)).render().pixels
  const a = await pixels(revised),
    c = await pixels(curves)
  let err = 0
  for (let i = 0; i < a.length; i++) err += Math.abs(a[i] - c[i])
  assert.ok(err < 1024)
})
test('Opening uses validated contours. TeX is interpreted only by an explicit local edit', async () => {
  const doc = await edit([cmd({ tex: '\\mathbb{R}', alt: 'x < y & y > 0' })])
  const s = await E.graphics().svg(doc)
  assert.ok(s.includes('<title>x &lt; y &amp; y &gt; 0</title>'))
  const layer = doc.things[0]
  const testData = (data) =>
    E.validate({ ...doc, things: [{ ...layer, equation: { ...layer.equation, ...data } }] })
  for (const value of [
    { tex: '\\input{notes}' },
    { tex: '\\class{x}{y}' },
    { tex: '\\def\\S{X}' },
    { tex: '\\href{x}{y}' },
    { d: 'M0 0"/><image' },
    { tex: 'X'.repeat(3201) },
    { view: [0, 0, 0, 1] },
    { view: [0, 0, Infinity, 1] },
  ])
    assert.throws(() => testData(value))
  const changed = testData({ tex: '\\notacommand' })
  assert.equal(await E.graphics().svg(changed), s)
  await assert.rejects(edit([cmd({ tex: '\\notacommand' })]), /Undefined/)
  await assert.rejects(
    edit([cmd({ tex: '\\frac{x}{' })]),
    /Missing|expected|matching|Extra|argument|brace/i,
  )
  await assert.rejects(Q.prepare([cmd({ tex: 'x' })], null), /local MCP/)
  await assert.rejects(Q.prepare(Array(37).fill(cmd({ tex: 'x' })), E.typesetEquations), /36/)
  await assert.rejects(E.typesetEquations([Q.job({ tex: 'x' })], AbortSignal.abort()), /Cancelled/)
})
test('MCP can draft, inspect, revise and outline equations without disclosing worker data', async () => {
  const { execute } = service(E, memory(), 'https://studio.example')
  const guide = await execute('editor_guide', { command: 'equation' })
  assert.equal(guide.examples.length, Q.examples.length)
  const r = await execute('edit_figure', { commands: [guide.example] })
  const obj = (await execute('inspect_figure', { id: r.id })).objects[0]
  assert.equal(obj.kind, 'equation')
  assert.equal(obj.equation.tex, guide.example.options.tex)
  assert.ok(!obj.equation.d)
  const q = await execute('edit_figure', {
    id: r.id,
    commands: [cmd({ action: 'replace', tex: '\\ce{H2O}', alt: 'Water' }, [obj.id])],
  })
  const s = (await execute('export_figure', { id: q.id, format: 'svg' })).resource.text
  assert.match(s, /<title>Water<\/title>/)
  assert.doesNotMatch(s, /<image|<script/)
  const other = await execute('edit_figure', { id: q.id, commands: [cmd({ action: 'curves' }, [obj.id])] })
  assert.equal((await execute('inspect_figure', { id: other.id })).objects[0].kind, 'path')
})
test('Preflight detects tiny or stretched formula labels', async () => {
  const d = await edit([cmd({ tex: '\\alpha=1', size: 2 })])
  d.things[0].w *= 2
  const before = E.author.Preflight.analyze(d)
  assert.ok(before.issues.some((v) => v.code === 'equationStretch'))
  assert.ok(before.issues.some((v) => v.title?.includes('Equation')))
})
