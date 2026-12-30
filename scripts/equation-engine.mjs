// Static imports only. No MathJax loader, browser DOM, font lookup or remote resources.
// Only the worker runs this compiler. Documents store plain numeric glyph contours.
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/accents.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/accents-b-i.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/arrows.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/calligraphic.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/double-struck.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/fraktur.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/greek.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/latin.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/marrows.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/math.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/mshapes.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/script.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/shapes.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/symbols.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/symbols-b-i.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/variants.js'
import { MathJaxMhchemFontExtension } from '@mathjax/mathjax-mhchem-font-extension/mjs/svg.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/sans-serif.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/sans-serif-b.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/sans-serif-bi.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/sans-serif-i.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/sans-serif-r.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/monospace.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/latin-i.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/latin-b.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/latin-bi.js'
import '@mathjax/mathjax-newcm-font/mjs/svg/dynamic/PUA.js'
import { mathjax } from '@mathjax/src/js/mathjax.js'
import { TeX } from '@mathjax/src/js/input/tex.js'
import { SVG } from '@mathjax/src/js/output/svg.js'
import { liteAdaptor } from '@mathjax/src/js/adaptors/liteAdaptor.js'
import { RegisterHTMLHandler } from '@mathjax/src/js/handlers/html.js'
import '@mathjax/src/js/input/tex/ams/AmsConfiguration.js'
import '@mathjax/src/js/input/tex/boldsymbol/BoldsymbolConfiguration.js'
import '@mathjax/src/js/input/tex/braket/BraketConfiguration.js'
import '@mathjax/src/js/input/tex/mathtools/MathtoolsConfiguration.js'
import '@mathjax/src/js/input/tex/mhchem/MhchemConfiguration.js'
const adaptor = liteAdaptor({ fontSize: 16 })
RegisterHTMLHandler(adaptor)
const tex = new TeX({
  packages: ['base', 'ams', 'mathtools', 'boldsymbol', 'braket', 'mhchem'],
  formatError: (jax, err) => {
    throw Error(String(err.message || 'Invalid equation.'))
  },
})
const svg = new SVG({ fontCache: 'none', displayAlign: 'left' })
const html = mathjax.document('', { InputJax: tex, OutputJax: svg })
const convert = (text, display = true) =>
  html.convert(text, { display, em: 16, ex: 8, containerWidth: 100000 })
for (const k of [
  'accents',
  'accents-b-i',
  'arrows',
  'calligraphic',
  'double-struck',
  'fraktur',
  'greek',
  'latin',
  'marrows',
  'math',
  'mshapes',
  'script',
  'shapes',
  'symbols',
  'symbols-b-i',
  'variants',
  'sans-serif',
  'sans-serif-b',
  'sans-serif-bi',
  'sans-serif-i',
  'sans-serif-r',
  'monospace',
  'latin-i',
  'latin-b',
  'latin-bi',
  'PUA',
])
  svg.font.CLASS.dynamicFiles[k].setup(svg.font)
mathjax.asyncIsSynchronous = true
svg.font.loadDynamicFileSync = () => {
  throw Error('Use an included math symbol or another font variant.')
}
svg.font.addExtension(MathJaxMhchemFontExtension)

// The compact SVG output uses scaled and translated paths in font units.
// Flatten these into a single editable path. Never import or interpolate an SVG string.
const check = (ok, message = 'Use a supported math symbol or its TeX command.') => {
  if (!ok) throw Error(message)
}
const attr = (node, name) => adaptor.getAttribute(node, name)
const num = (n) => {
  const value = Number(n ?? 0)
  check(Number.isFinite(value) && Math.abs(value) < 1e7, 'This equation is too large.')
  return value
}
const round = (x) => Math.round(num(x) * 1000) / 1000
function transform(node, [sx, sy, tx, ty]) {
  const text = (attr(node, 'transform') || '').trim()
  const rest = text.replace(/(translate|scale)\(([-+\d.eE ,]+)\)/g, (_, op, raw) => {
    const [x, y] = raw.trim().split(/[, ]+/).map(num)
    if (op === 'translate') {
      tx += sx * x
      ty += sy * (y ?? 0)
    } else {
      sx *= x
      sy *= y ?? x
    }
    return ''
  })
  check(!rest.trim())
  return [sx, sy, tx, ty]
}
function outlines(root) {
  const view = attr(root, 'viewBox').split(/[ ,]+/).map(num)
  let [left, top, w, h] = view
  check(w > 0 && h > 0, 'Enter a visible equation.')
  let right = left + w,
    bottom = top + h,
    count = 0
  const chunks = []
  const append = (data) => {
    count += data.length
    check(count < 950000, 'Reduce the number of characters in this equation.')
    chunks.push(data)
  }
  function visit(node, prior, depth, clip) {
    check(depth < 128, 'Use fewer nested expressions.')
    const kind = adaptor.kind(node)
    if (kind === '#text') return
    const matrix = transform(node, prior)
    const [sx, sy, tx, ty] = matrix
    const point = (x, y) => {
      let a = round(tx + sx * x),
        b = round(ty + sy * y)
      if (clip) {
        a = Math.min(clip[2], Math.max(clip[0], a))
        b = Math.min(clip[3], Math.max(clip[1], b))
      }
      left = Math.min(left, a)
      top = Math.min(top, b)
      right = Math.max(right, a)
      bottom = Math.max(bottom, b)
      return a + ' ' + b
    }
    const rect = (x, y, w, h, back = false) => {
      const p = [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
      ]
      if (back) p.reverse()
      append('M' + p.map((v) => point(...v)).join('L') + 'Z')
    }
    if (kind === 'g' || kind === 'svg') {
      check(attr(node, 'data-mml-node') !== 'merror', 'Check the TeX syntax.')
      if (attr(node, 'visibility') === 'hidden' || attr(node, 'display') === 'none') return
      // Extensible delimiters use a short viewport to crop a straight shaft.
      if (depth > 0 && kind === 'svg') {
        const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((k) => num(attr(node, k)))
        const [u, v, w, h] = attr(node, 'viewBox').split(/[ ,]+/).map(num)
        check(w > 0 && h > 0 && width > 0 && height > 0)
        const a = tx + sx * x,
          b = ty + sy * y,
          c = a + sx * width,
          r = b + sy * height
        const box = [Math.min(a, c), Math.min(b, r), Math.max(a, c), Math.max(b, r)].map(round)
        const nested = [
          (sx * width) / w,
          (sy * height) / h,
          a - (sx * u * width) / w,
          b - (sy * v * height) / h,
        ]
        for (const child of adaptor.childNodes(node)) visit(child, nested, depth + 1, box)
      } else for (const v of adaptor.childNodes(node)) visit(v, matrix, depth + 1, clip)
    } else if (kind === 'path') {
      const d = attr(node, 'd') || ''
      if (!d) return
      check(/^[MLCQZ\d.,+\s-]+$/.test(d))
      const values = d.match(/[MLCQZ]|[+-]?(?:\d+(?:\.\d*)?|\.\d+)/g)
      let text = '',
        letter = ''
      for (let i = 0; i < values.length;) {
        const value = values[i++]
        if (/^[MLCQZ]$/.test(value)) {
          text += value
          letter = value
          continue
        }
        check(i < values.length && letter)
        text += (/[0-9]$/.test(text) ? ' ' : '') + point(num(value), num(values[i++]))
      }
      append(text)
    } else if (kind === 'rect') {
      const [x, y, width, height, sw] = ['x', 'y', 'width', 'height', 'stroke-width'].map((k) =>
        num(attr(node, k)),
      )
      if (!width || !height) return
      if (sw && attr(node, 'fill') === 'none') {
        rect(x - sw / 2, y - sw / 2, width + sw, height + sw)
        if (sw < Math.min(width, height)) rect(x + sw / 2, y + sw / 2, width - sw, height - sw, true)
      } else if (attr(node, 'fill') !== 'none') rect(x, y, width, height)
    } else if (kind === 'line') {
      const [x1, y1, x2, y2, sw] = ['x1', 'y1', 'x2', 'y2', 'stroke-width'].map((k) => num(attr(node, k)))
      check(x1 === x2 || y1 === y2, 'Use a horizontal or vertical rule.')
      const weight = sw || 60,
        vertical = x1 === x2
      const x = Math.min(x1, x2),
        y = Math.min(y1, y2),
        length = vertical ? Math.abs(y2 - y1) : Math.abs(x2 - x1)
      const dash = attr(node, 'class') === 'mjx-dashed' ? weight * 3 : Infinity
      for (let i = 0; i < length; i += 2 * dash) {
        const n = Math.min(length - i, dash)
        if (vertical) rect(x - weight / 2, y + i, weight, n)
        else rect(x + i, y - weight / 2, n, weight)
      }
    } else if (kind === 'text') {
      const char = adaptor.textContent(node)
      if (!char.trim()) return
      throw Error(
        'There is no embedded glyph for “' + char.slice(0, 20) + '”. Use a supported TeX command.',
      )
    } else throw Error('Try a simpler expression without external links, custom fonts or tags.')
  }
  visit(root, [1, 1, 0, 0], 0)
  check(count > 0, 'Enter a visible equation.')
  return { d: chunks.join(''), view: [left, top, right - left, bottom - top].map(round) }
}
export function typeset(job) {
  tex.reset()
  const result = convert(job.tex, job.display)
  return { ...job, ...outlines(adaptor.firstChild(result)) }
}
