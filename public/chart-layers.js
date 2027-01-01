// Release a numerical plot to ordinary Cellfolio objects. Trace the trusted
// drawing primitives directly, with no HTML or external SVG parsing.
const ChartLayers = (() => {
  const check = (test, why) => {
    if (!test) throw Error(why)
  }
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
  const id = () => crypto.randomUUID()
  const turn = (x, y, angle) => {
    const a = (angle * Math.PI) / 180
    return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]
  }
  function pathFor(v) {
    if (v.kind === 'path') return v.d
    const { x, y, w, h } = v
    if (v.kind === 'ellipse') {
      const d = w / 2 + ' ' + h / 2
      return 'M' + x + ' ' + (y + h / 2) + 'a' + d + ' 0 0 1 ' + w + ' 0a' + d + ' 0 0 1 ' + -w + ' 0Z'
    }
    return 'M' + x + ' ' + y + 'h' + w + 'v' + h + 'h' + -w + 'Z'
  }
  function collect(chart, compact, background = true) {
    const marks = []
    const [W, H] = ScienceData.sizes(chart)
    let serial = 0
    ScientificDrawing.render(chart, (v) => {
      serial++
      if (v.kind === 'rect' && v.x === 0 && v.y === 0 && v.w === W && v.h === H && serial === 1) {
        if (!background) return
        v.sheet = true
      }
      if (v.kind !== 'path' && v.kind !== 'text' && (!v.w || !v.h)) return
      if (v.kind === 'path' && !/[LlHhVvCcSsQqTtAa]/.test(v.d)) return
      const prev = marks.at(-1)
      if (
        compact &&
        prev &&
        v.kind !== 'text' &&
        !v.r &&
        !prev.sheet &&
        prev.kind !== 'text' &&
        !prev.r &&
        prev.panelX === v.panelX &&
        prev.panelY === v.panelY &&
        prev.clip === v.clip &&
        prev.stroke === v.stroke &&
        prev.sw === v.sw &&
        prev.fill === v.fill &&
        prev.pattern === v.pattern &&
        prev.count < 700
      ) {
        const d = pathFor(prev),
          b = pathFor(v)
        if (d.length + b.length < 225000 && b[0] === 'M') {
          prev.kind = 'path'
          prev.d = d + b
          prev.count++
          return
        }
      }
      marks.push({ ...v, count: 1 })
      check(marks.length <= 20000, 'Choose a less dense chart before releasing the layers.')
    })
    return marks
  }
  function convert(source, marks, group, dimensions, receive) {
    const { chart } = source
    const [W, H] = dimensions || ScienceData.sizes(chart)
    const sx = source.w / W,
      sy = source.h / H,
      strokeScale = Math.sqrt(sx * sy)
    const parentAngle = source.rot || 0
    const items = []
    const scope = PathStudio.scope()
    const position = (v, cx, cy, angle = 0) => {
      const [x, y] = turn((cx - W / 2) * sx, (cy - H / 2) * sy, parentAngle)
      v.x = source.x + source.w / 2 + x - v.w / 2
      v.y = source.y + source.h / 2 + y - v.h / 2
      v.rot = (parentAngle + angle) % 360
    }
    for (const v of marks) {
      const o = { kind: v.kind, id: id(), opacity: source.opacity ?? 1, ...(group ? { group } : {}) }
      if (v.kind === 'text') {
        o.align = v.align
        o.text = v.text.replace(/[\n\r\t]/g, ' ')
        if (!o.text) continue
        o.family = chart?.style?.font || 'Arial'
        // Decompose non-uniform scale times rotation into a rotated text
        // frame plus horizontal stretch and shear, retaining its anchor.
        const theta = ((v.rotate || 0) * Math.PI) / 180
        const sn = Math.sin(theta),
          cs = Math.cos(theta)
        const advance = Math.hypot(sx * cs, sy * sn),
          height = (sx * sy) / advance
        const rotation = (Math.atan2(sy * sn, sx * cs) * 180) / Math.PI
        const shear = ((sy * sy - sx * sx) * sn * cs) / (sx * sy)
        const stretch = advance / height
        check(
          stretch >= 0.01 && stretch <= 100 && Math.abs(shear) < 57.28,
          'Reduce the difference between the graph width and height.',
        )
        if (Math.abs(stretch - 1) > 1e-8) o.glyphWidth = stretch * 100
        if (Math.abs(shear) > 1e-8) o.slant = (-Math.atan(shear) * 180) / Math.PI
        o.fs = Math.max(0.01, v.size * height)
        o.h = o.fs * 1.25
        const localWidth = Math.max(v.width * 1.12, v.size * 0.51)
        o.w = localWidth * advance
        if (v.bold) o.bold = true
        o.color = v.fill
        const [dx, dy] = turn(
          localWidth * (v.align === 'start' ? 0.5 : v.align === 'end' ? -0.5 : 0),
          -v.size * 0.345,
          v.rotate || 0,
        )
        position(o, v.x + dx + (v.panelX || 0), v.y + dy + (v.panelY || 0), rotation)
        o.layerName = String(v.full).slice(0, 100)
      } else {
        let { x, y, w, h } = v
        if (v.kind === 'path') {
          check(v.d.length < 1000000, 'Reduce the number of measurements in this curve.')
          const shape = scope.PathItem.create(v.d)
          const b = shape.bounds
          x = b.x
          y = b.y
          w = b.width
          h = b.height
          shape.remove()
          if (!w && !h) continue
          w = Math.max(w, 0.02)
          h = Math.max(h, 0.02)
          o.d = v.d
          o.matrix = [1 / w, 0, 0, 1 / h, -x / w, -y / h]
          o.cap = 'round'
          o.join = 'round'
          if (v.pattern === 'dash') o.dashes = [6, 5]
          if (v.pattern === 'dot') o.dashes = [1, 4]
        }
        check(
          [x, y, w, h].every(Number.isFinite) && w > 0 && h > 0,
          'A plot component has invalid dimensions.',
        )
        if (v.clip) {
          const [a, b, width, height] = v.clip
          const pad = (v.sw || 0) * 0.55
          if (x - pad >= a + width || y - pad >= b + height || x + w + pad <= a || y + h + pad <= b)
            continue
          if (x - pad < a || y - pad < b || x + w + pad > a + width || y + h + pad > b + height) {
            // A normalized path mask remains valid even on horizontal rules
            // that are only a fraction of a point high.
            const l = Math.max(a, x - pad - 2),
              t = Math.max(b, y - pad - 2)
            const right = Math.min(a + width, x + w + pad + 2),
              bottom = Math.min(b + height, y + h + pad + 2)
            o.appearance = {
              masks: [
                {
                  kind: 'path',
                  name: 'Plot boundary',
                  d: 'M0 0H1V1H0Z',
                  matrix: [(right - l) / w, 0, 0, (bottom - t) / h, (l - x) / w, (t - y) / h],
                },
              ],
            }
          }
        }
        o.w = w * sx
        o.h = h * sy
        position(o, x + w / 2 + (v.panelX || 0), y + h / 2 + (v.panelY || 0))
        const fill = v.fill && v.fill !== 'none'
        const stroke = v.stroke && v.stroke !== 'none' && v.sw > 0
        if (!fill && !stroke) continue
        o.color = fill ? v.fill : v.stroke
        if (!fill) o.noFill = true
        if (stroke) {
          o.stroke = v.stroke
          o.weight = clamp(v.sw * (v.kind === 'path' ? 1 : strokeScale), 0.1, 100)
        }
        if (v.kind === 'rect') o.radius = (v.r || 0) * strokeScale
        o.layerName = v.sheet
          ? 'Graph background'
          : v.count > 1
            ? v.count + ' marks'
            : v.kind === 'rect'
              ? 'Block'
              : v.kind === 'ellipse'
                ? 'Point'
                : v.clip
                  ? 'Data curve'
                  : 'Graph path'
      }
      if (v.vector) VectorField.release(o, v)
      receive?.(o, v)
      items.push(o)
    }
    return items
  }
  function preview(o) {
    check(o.kind === 'chart' && o.chart.type === 'scientific', 'Select a scientific graph or result table.')
    const marks = collect(o.chart, true)
    return {
      objects: marks.reduce((s, v) => s + v.count, 0),
      compact: marks.length,
      texts: marks.filter((v) => v.kind === 'text').length,
    }
  }
  function apply(d, sources, options = {}) {
    const { detail = 'auto', keepSource = true, grouped = false, background = true } = options
    check(['auto', 'separate', 'compact'].includes(detail), 'Choose auto, separate or compact layers.')
    check(
      [keepSource, grouped, background].every((b) => typeof b === 'boolean'),
      'Check the layer options.',
    )
    let count = d.things.length
    const out = []
    for (const source of sources) {
      check(
        source.kind === 'chart' && source.chart.type === 'scientific' && !source.locked && !source.hidden,
        'Select a visible, unlocked scientific graph or table.',
      )
      check(!source.symbol, 'Detach the symbol before expanding it.')
      check(
        !source.appearance && !source.shadow && !source.blur && !source.blend,
        'Remove layer effects from the chart before releasing it.',
      )
      if (!keepSource)
        check(
          !d.things.some((v) => v.from === source.id || v.to === source.id),
          'Keep the source for connected arrows.',
        )
      let marks = collect(source.chart, detail !== 'separate', background)
      const available = 1500 - count + (keepSource ? 0 : 1)
      if (detail === 'auto' && marks.reduce((s, v) => s + v.count, 0) <= available)
        marks = collect(source.chart, false, background)
      check(
        marks.length <= available,
        'The artboard has room for ' +
          available +
          ' layers. Try compact layers, fewer points or a new artboard.',
      )
      const layers = convert(source, marks, grouped ? id() : source.group)
      if (source.group)
        for (const o of layers)
          LayerTree.put(o, [...LayerTree.path(source), ...(grouped ? [{ id: o.group }] : [])])
      check(layers.length, 'The graph has no visible parts.')
      const i = d.things.indexOf(source)
      if (keepSource) {
        source.hidden = true
        source.layerName = ('Source · ' + (source.layerName || source.chart.title || 'Graph')).slice(0, 100)
      }
      d.things.splice(i + (keepSource ? 1 : 0), keepSource ? 0 : 1, ...layers)
      count = d.things.length
      out.push(...layers)
    }
    return out
  }
  return { preview, apply, convert }
})()
