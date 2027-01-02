// Measure local spill across each of the four current boundaries. A catalogue
// source may hold other diagrams far outside its viewport. A global bounding
// box would reveal those, so ignore disconnected marks beyond a short margin.
// This audit never touches a source pack. --write updates frame metadata only.
import { read, root, sourceSvg, catalog } from './common.mjs'
import { Resvg } from '@resvg/resvg-js'
import { runInNewContext } from 'node:vm'
import { writeFileSync } from 'node:fs'

const [A, framed] = runInNewContext(
  read('public/art.js') + ';' + read('public/artwork-frame.js') + ';[ArtworkFrame,framedArtwork]',
)
const { bio, authors } = runInNewContext(read('public/data.js') + ';({bio,authors})')
const index = new Map(bio.map((row) => [row.id, row]))
const write = process.argv.includes('--write')
const font = {
  loadSystemFonts: false,
  fontFiles: ['DejaVuSans.ttf', 'DejaVuSans-Bold.ttf'].map((name) => root + 'public/' + name),
  defaultFontFamily: 'DejaVu Sans',
  sansSerifFamily: 'DejaVu Sans',
}
// Labels can extend beyond the end of a leader by a gap or a whole word.
// Include the rest of each label, but leave the second drawing outside the
// intentionally cropped viewport of the two-diagram source.
const labelled = (s, id) => s.includes('<text') && id !== 'lib7e6908289f60751a'
function measure(s, b, size, id) {
  const full = labelled(s, id)
  // The letter labels on the narrow ribbon drawings lie below the glyph.
  const textMargin = ['b1298', 'b1299', 'b1320', 'b1323'].includes(id) ? 0.85 : 0.4
  const scale = size / Math.max(b.w, b.h),
    pad = Math.round(size * (full ? textMargin : 0.035))
  const w = Math.ceil(b.w * scale) + 2 * pad,
    h = Math.ceil(b.h * scale) + 2 * pad
  const enlarged = A.markup(s, {
    x: -pad / (scale * b.w),
    y: -pad / (scale * b.h),
    w: w / (scale * b.w),
    h: h / (scale * b.h),
  })
  const xml = enlarged.replace(/<svg\b[^>]*>/i, (t) =>
    t
      .replace(/\swidth=(["'])[^"']+\1/i, ' width="' + w + '"')
      .replace(/\sheight=(["'])[^"']+\1/i, ' height="' + h + '"'),
  )
  const img = new Resvg(xml, { font: s.includes('<text') ? font : { loadSystemFonts: false } }).render()
  if (img.width !== w || img.height !== h) throw Error('Unexpected image dimensions.')
  let x = w,
    y = h,
    r = -1,
    d = -1
  const p = img.pixels
  // Require at least one nearby painted pixel for each line in the extra
  // band. This filters detached off-canvas objects, including editor debris.
  const cols = new Uint8Array(w),
    rows = new Uint8Array(h)
  for (let j = 0, k = 3; j < h; j++)
    for (let i = 0; i < w; i++, k += 4)
      if (p[k] >= 20) {
        if (i < x) x = i
        if (i > r) r = i
        if (j < y) y = j
        if (j > d) d = j
        cols[i] = 1
        rows[j] = 1
      }
  if (r < 0) throw Error('No visible marks.')
  const side = (axis, start, step, offset) => {
    let n = 0
    while (axis[start + n * step] && n <= pad) n++
    return Math.max(0, n + offset)
  }
  const right = pad + b.w * scale,
    bottom = pad + b.h * scale
  const extra = full
    ? [pad - x, pad - y, r + 1 - right, d + 1 - bottom].map((v) => Math.max(0, v))
    : [
        side(cols, pad - 1, -1, 0),
        side(rows, pad - 1, -1, 0),
        side(cols, Math.ceil(right), 1, Math.ceil(right) - right),
        side(rows, Math.ceil(bottom), 1, Math.ceil(bottom) - bottom),
      ]
  return {
    extra,
    scale,
    pad,
    ink: {
      x: b.x + (x - pad) / scale,
      y: b.y + (y - pad) / scale,
      w: (r - x + 1) / scale,
      h: (d - y + 1) / scale,
    },
  }
}
function margin(s, b, id) {
  let m = measure(s, b, 420, id)
  const compact = Math.max(m.ink.w / b.w, m.ink.h / b.h) < 0.48
  if (!compact && !labelled(s, id) && Math.max(...m.extra) < 1) return
  m = measure(s, b, 1000, id)
  if (Math.max(...m.extra) >= m.pad) throw Error('Review marks crossing the outer inspection band.')
  if (!compact && Math.max(...m.extra) < 1) return
  const border = Math.max(0.006 * Math.min(b.w, b.h), (labelled(s, id) ? 5 : 2.5) / m.scale)
  let x, y, w, h
  if (compact) {
    const zoom = Math.max(m.ink.w / b.w, m.ink.h / b.h) * 1.045
    w = b.w * zoom
    h = b.h * zoom
    x = m.ink.x + (m.ink.w - w) / 2
    y = m.ink.y + (m.ink.h - h) / 2
  } else {
    const [l, t, r, d] = m.extra.map((n) => n / m.scale + border)
    // Keep the catalogue proportions and all existing object dimensions.
    const zoom = Math.max((b.w + l + r) / b.w, (b.h + t + d) / b.h)
    w = b.w * zoom
    h = b.h * zoom
    x = b.x + (b.w - w - l + r) / 2
    y = b.y + (b.h - h - t + d) / 2
  }
  return [x, y, w, h].map((v) => +v.toFixed(7))
}
const problems = [],
  updated = []
for (const o of catalog) {
  try {
    const s = framed(sourceSvg(o), o.frame),
      b = A.sourceBox(s)
    const frame = margin(s, b, o.id)
    if (!frame) continue
    // A compact domain in a fixed-size adjustable template needs spare room
    // for other configurations. Its template controls the artboard.
    if (o.adjustable && frame[2] < b.w) continue
    const row = index.get(o.id)
    if (!row) throw Error('Correct the generated drawing in its definition.')
    const verification = measure(framed(s, frame), A.sourceBox(framed(s, frame)), 720, o.id)
    if (Math.max(...verification.extra) >= 1) throw Error('Review the proposed frame.')
    updated.push(row.id)
    row.frame = frame
  } catch (e) {
    problems.push([o.id, e.message])
  }
}
console.log(
  'Checked',
  catalog.length,
  'icons. Frame proposals',
  updated.length,
  'Manual checks',
  problems.length,
)
if (problems.length) console.log(problems)
if (write) {
  if (problems.length) throw Error('Resolve manual checks before updating frames.')
  writeFileSync(
    root + 'public/data.js',
    'const authors=' + JSON.stringify(authors) + ',bio=' + JSON.stringify(bio),
  )
} else if (updated.length) console.log(updated.slice(0, 20))
if (problems.length || (!write && updated.length)) process.exitCode = 1
