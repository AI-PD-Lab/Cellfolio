// Calibrated source coordinates, intensity curves and distance-time rasters.
// Drawing and hit testing share the same transforms, including half-pixel edges.
const ScanCanvas = (() => {
  const palette = ['#6047d7', '#079897', '#ce4f32', '#315bb0', '#bd4182', '#946900']
  const bound = (x, a, b) => Math.max(a, Math.min(x, b))
  const num = (x, p = 4) =>
    Number.isFinite(x) ? Number(x.toPrecision(p)).toString().replace(/^-/, '−') : '—'
  function surface(canvas) {
    const { width: w, height: h } = canvas.getBoundingClientRect()
    if (!w || !h) return null
    const ratio = bound(window.devicePixelRatio || 1, 1, 2),
      c = canvas.getContext('2d')
    const width = Math.round(w * ratio),
      height = Math.round(h * ratio)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    c.setTransform(width / w, 0, 0, height / h, 0, 0)
    c.clearRect(0, 0, w, h)
    c.lineJoin = c.lineCap = 'round'
    c.font = '11px -apple-system, system-ui, sans-serif'
    c.textBaseline = 'middle'
    return { c, w, h }
  }
  function draw(c, pts, color, width = 1, dash = []) {
    c.beginPath()
    let down = false
    for (const [x, y] of pts) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) down = false
      else if (down) c.lineTo(x, y)
      else {
        c.moveTo(x, y)
        down = true
      }
    }
    c.setLineDash(dash)
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
    c.setLineDash([])
  }
  function dot(c, xy, r, color, outline = '#fff', line = 1.5) {
    c.beginPath()
    c.arc(...xy, r, 0, Math.PI * 2)
    c.fillStyle = color
    c.fill()
    if (line) {
      c.lineWidth = line
      c.strokeStyle = outline
      c.stroke()
    }
  }
  function title(c, x, y, text, align = 'center', color = '#60687e') {
    c.fillStyle = color
    c.textAlign = align
    c.fillText(text, x, y)
  }
  function range(a) {
    let lo = Infinity,
      hi = -Infinity
    for (const x of a)
      if (Number.isFinite(x)) {
        lo = Math.min(x, lo)
        hi = Math.max(x, hi)
      }
    return hi === -Infinity ? [0, 1] : [lo, hi]
  }
  function decode(scan) {
    const bytes = Uint8Array.from(atob(scan.values), (ch) => ch.charCodeAt(0)),
      data = new Float32Array(bytes.buffer)
    if (data.length !== scan.samples * scan.rows)
      throw Error('The scan dimensions do not match the result.')
    const [lo, hi] = range(data)
    return { ...scan, data, values: undefined, lo, hi }
  }
  // Quantile stretch is only for viewing a map. All readings use the original float samples.
  const ramps = {
    Night: MatrixPlots.palettes.night,
    Ember: MatrixPlots.palettes.ember,
    Gray: MatrixPlots.palettes.mono,
    Invert: MatrixPlots.palettes.negative,
  }
  function raster(scan, style, stretch) {
    const { data, samples, rows } = scan
    let { lo, hi } = scan
    if (stretch) {
      const picks = []
      for (let j = 0; j < data.length; j += Math.max(1, Math.floor(data.length / 30000)))
        if (Number.isFinite(data[j])) picks.push(data[j])
      picks.sort((a, b) => a - b)
      const low = picks[Math.floor(picks.length * 0.008)],
        high = picks[Math.floor(picks.length * 0.998)]
      if (high > low) {
        lo = low
        hi = high
      }
    }
    const ramp = ramps[style].map((v) => [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)))
    const canvas = document.createElement('canvas')
    canvas.width = samples
    canvas.height = rows
    const c = canvas.getContext('2d'),
      img = c.createImageData(samples, rows)
    const rgb = Array.from({ length: 256 }, (_, i) => {
      const x = (i / 255) * (ramp.length - 1),
        k = Math.min(Math.floor(x), ramp.length - 2)
      return ramp[k].map((v, j) => v + (ramp[k + 1][j] - v) * (x - k))
    })
    for (let i = 0; i < data.length; i++) {
      const color = Number.isFinite(data[i])
        ? rgb[hi > lo ? bound(Math.round((255 * (data[i] - lo)) / (hi - lo)), 0, 255) : 127]
        : [142, 147, 160]
      img.data[4 * i] = color[0]
      img.data[4 * i + 1] = color[1]
      img.data[4 * i + 2] = color[2]
      img.data[4 * i + 3] = 255
    }
    c.putImageData(img, 0, 0)
    return { canvas, lo, hi, inverted: style === 'Invert' }
  }
  function source(canvas, { image, shape, zoom, pan, points, reverse, scan, col, dragging, hover, focus }) {
    const pane = surface(canvas)
    if (!pane) return null
    const { c, w, h } = pane
    const s = Math.min(w / shape.x, h / shape.y) * zoom
    const l = (w - shape.x * s) / 2 + pan[0],
      t = (h - shape.y * s) / 2 + pan[1]
    const xy = ([x, y]) => [x * s + l, y * s + t]
    const pos = ([x, y]) => [bound((x - l) / s, 0, shape.x), bound((y - t) / s, 0, shape.y)]
    if (image) {
      c.imageSmoothingEnabled = s < 6
      c.drawImage(image, l, t, shape.x * s, shape.y * s)
    }
    c.save()
    c.beginPath()
    c.rect(l, t, shape.x * s, shape.y * s)
    c.clip()
    if (!dragging && scan?.width > 1) {
      for (const path of scan.edges) draw(c, path.map(xy), '#f4fcff', 1, [4, 4])
    }
    const screen = points.map(xy),
      start = reverse ? screen.length - 1 : 0
    draw(c, screen, '#102038', 3)
    draw(c, screen, '#64f8db', 1.45)
    c.restore()
    screen.forEach((v, i) => {
      const end = i === 0 || i === screen.length - 1
      if (end || hover || dragging || focus === i)
        dot(c, v, focus === i ? 5.5 : end ? 4.5 : 2.6, i === start ? '#51ecc7' : '#fff', '#1b2850')
      if (end) {
        const x = bound(v[0], 12, w - 12),
          y = v[1] > 23 ? v[1] - 16 : v[1] + 17
        dot(c, [x, y], 8.3, '#212a45', '#d9edfa', 1)
        title(c, x, y + 0.5, i === start ? 'A' : 'B', 'center', '#fff')
      }
    })
    if (!dragging && scan && col != null) dot(c, xy(scan.centers[col]), 5, '#ffb234', '#fff', 1.7)
    return { xy, pos, screen, s, l, t, w, h }
  }
  function ticks(lo, hi, count) {
    const small = (hi - lo) / Math.max(count, 2)
    if (!Number.isFinite(small) || small <= 0) return [lo, hi]
    const base = 10 ** Math.floor(Math.log10(small))
    const step = [1, 2, 2.5, 5, 10].find((v) => v >= small / base - 1e-10) * base
    const a = Math.ceil(lo / step - 1e-9),
      b = Math.floor(hi / step + 1e-9)
    if (a >= b || !Number.isFinite(a) || !Number.isFinite(b) || b - a > 24) return [lo, hi]
    return Array.from({ length: b - a + 1 }, (_, i) => (a + i) * step)
  }
  function axes(pane, scan, low, high, ytitle, down) {
    const { c, w, h } = pane
    const pad = Math.min(
      93,
      Math.max(48, ...[low, high, (low + high) / 2].map((n) => c.measureText(num(n, 3)).width + 27)),
    )
    const L = pad,
      R = Math.max(L + 1, w - 24),
      T = 12,
      B = Math.max(T + 1, h - 40)
    const X = (d) => L + d * (R - L)
    const Y = (y) => (down ? T + y * (B - T) : B - y * (B - T))
    const nx = bound(Math.floor((R - L) / 77), 1, 7),
      ny = bound(Math.floor((B - T) / 34), 1, 6)
    for (const v of ticks(0, scan.length, nx)) {
      const x = X(v / scan.length)
      if (!down)
        draw(
          c,
          [
            [x, T],
            [x, B],
          ],
          '#edf0f6',
        )
      draw(
        c,
        [
          [x, B],
          [x, B + 3],
        ],
        '#8f9ab1',
      )
      title(c, x, B + 13, num(v, 4))
    }
    for (const v of ticks(low, high, ny)) {
      const y = Y((v - low) / (high - low))
      if (!down)
        draw(
          c,
          [
            [L, y],
            [R, y],
          ],
          '#ebedf5',
        )
      draw(
        c,
        [
          [L - 3, y],
          [L, y],
        ],
        '#8f9ab1',
      )
      title(c, L - 8, y, num(v, 5), 'right')
    }
    title(c, (L + R) / 2, B + 29, 'Distance (' + scan.unit + ')')
    c.save()
    c.translate(10, (B + T) / 2)
    c.rotate(-Math.PI / 2)
    title(c, 0, 0, ytitle)
    c.restore()
    return {
      L,
      R,
      T,
      B,
      X,
      Y,
      fraction: (x) => bound((x - L) / (R - L), 0, 1),
      index: (y) => Math.round(bound((y - T) / (B - T), 0, 1) * (scan.rows - 1)),
    }
  }
  function chart(canvas, scan, col, row) {
    const pane = surface(canvas)
    if (!pane || !scan) return null
    const { c } = pane
    const n = scan.samples,
      k = scan.kind === 'kinetics'
    const lo = scan.lo,
      hi = scan.hi
    const pad = (hi - lo || Math.max(1, Math.abs(hi))) * 0.07
    const ymin = lo - pad,
      ymax = hi + pad
    const a = axes(pane, scan, ymin, ymax, 'Intensity', false)
    const { L, R, T, B, X, Y } = a
    const lines = k ? [row] : Array.from({ length: scan.rows }, (_, i) => i)
    draw(
      c,
      [
        [L, T],
        [L, B],
        [R, B],
      ],
      '#b2b9cd',
    )
    if (col != null)
      draw(
        c,
        [
          [X(col / (n - 1)), T],
          [X(col / (n - 1)), B],
        ],
        '#a3abc0',
        1,
        [3, 3],
      )
    for (const i of lines) {
      const color = palette[k ? 0 : i % palette.length]
      const path = Array.from({ length: n }, (_, j) => [
        X(j / (n - 1)),
        Y((scan.data[i * n + j] - ymin) / (ymax - ymin)),
      ])
      draw(c, path, color, 1.8)
      if (col != null && Number.isFinite(path[col][1])) dot(c, path[col], 4, color)
    }
    return a
  }
  function map(canvas, scan, texture, { selected, traces, live, active, row, col, visible, hoverRow }) {
    const pane = surface(canvas)
    if (!pane || scan?.kind !== 'kinetics' || !texture) return null
    const { c } = pane
    const a = axes(pane, scan, scan.positions[0], scan.positions.at(-1), scan.axisLabel, true)
    const { L, R, T, B, X, Y } = a,
      dx = (R - L) / (scan.samples - 1),
      dy = (B - T) / (scan.rows - 1)
    c.save()
    c.beginPath()
    c.rect(L - 2, T - 2, R - L + 4, B - T + 4)
    c.clip()
    c.imageSmoothingEnabled = true
    c.imageSmoothingQuality = 'medium'
    c.drawImage(texture.canvas, L - dx / 2, T - dy / 2, R - L + dx, B - T + dy)
    const white = ['#fafcff', '#132033']
    const hair = white[texture.inverted ? 1 : 0]
    const pos = ([p, v]) => [X(v), Y(scan.planes.indexOf(p) / (scan.rows - 1))]
    const y = Y(row / (scan.rows - 1))
    draw(
      c,
      [
        [L, y],
        [R, y],
      ],
      hair,
      1,
      [3, 5],
    )
    if (col != null) {
      const x = X(col / (scan.samples - 1)),
        r = Y((hoverRow ?? row) / (scan.rows - 1))
      draw(
        c,
        [
          [x, T],
          [x, B],
        ],
        hair,
        1,
        [2, 6],
      )
      dot(c, [x, r], 3.7, '#ffb234')
    }
    c.restore()
    const hit = []
    if (visible)
      traces.forEach((tr, i) => {
        const track = scan.tracks[i],
          draft = live?.index === i
        const anchors = draft ? live.anchors : tr.anchors
        const path =
          !draft && track
            ? track.rows.map((r, j) => [X(track.columns[j] / (scan.samples - 1)), Y(r / (scan.rows - 1))])
            : anchors.map(pos)
        draw(c, path, '#11192e', i === selected ? 3.5 : 2.65)
        draw(c, path, tr.color, i === selected ? 1.9 : 1.35, draft ? [4, 3] : [])
        anchors.forEach((point, j) => {
          const v = pos(point)
          dot(
            c,
            v,
            i === selected && j === active ? 5.5 : i === selected ? 4.25 : 3.3,
            tr.color,
            i === selected ? '#fff' : '#12213f',
            1.5,
          )
          hit.push({ i, j, v })
        })
      })
    return { ...a, hit }
  }
  function monitor(box, chart) {
    const p = chart?.plot
    if (!p?.raster) return
    const image = box.querySelector('svg image'),
      svg = image?.ownerSVGElement
    if (!image || !svg) return
    const tip = document.createElement('output')
    tip.className = 'scanValue'
    tip.hidden = true
    box.append(tip)
    const { values, width, height } = p.raster
    const [x0, x1, y0, y1] = p.bounds
    const frame = image.closest('g[clip-path]')?.previousElementSibling?.querySelector('clipPath rect')
    const point = svg.createSVGPoint()
    let data
    svg.addEventListener('pointermove', (e) => {
      const ctm = image.getScreenCTM()
      if (!ctm) return
      point.x = e.clientX
      point.y = e.clientY
      if (frame) {
        const m = image.parentNode.getScreenCTM()
        if (m) {
          const loc = point.matrixTransform(m.inverse())
          if (!frame.isPointInFill(loc)) {
            tip.hidden = true
            return
          }
        }
      }
      const { x, y } = point.matrixTransform(ctm.inverse())
      if (x < 0 || x >= 1 || y < 0 || y >= 1 || !Number.isFinite(x + y)) {
        tip.hidden = true
        return
      }
      if (!data) {
        const bin = atob(values),
          bytes = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
        data = new DataView(bytes.buffer)
      }
      const i = Math.floor(x * width),
        j = Math.floor(y * height)
      const dx = x0 + ((x1 - x0) * (i + 0.5)) / width,
        dy = y0 + ((y1 - y0) * (j + 0.5)) / height
      tip.textContent = [
        (chart.style?.x ?? p.x) + ' ' + num(dx, 5),
        (chart.style?.y ?? p.y) + ' ' + num(dy, 5),
        'Intensity ' + num(data.getFloat32((j * width + i) * 4, true), 6),
      ].join('   ·   ')
      tip.hidden = false
    })
    svg.addEventListener('pointerleave', () => (tip.hidden = true))
  }
  return { monitor, decode, raster, source, chart, map, ramps, palette, num, bound }
})()
