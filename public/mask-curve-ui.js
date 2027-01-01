// Optional response curves for layer and effect selections. The points are
// part of the mask. Only the current point and sample histogram live here.
function createMaskCurveEditor({ q, b, num, both, help, pick, round, tones }) {
  const R = EffectRange
  let at = 0,
    owner = null
  const memory = new WeakMap()
  const keep = (x) => Math.round(x * 1e5) / 1e5
  const clip = (x, l = 0, h = 1) => Math.max(l, Math.min(x, h))
  const max = (m) => (m.channel === 'hue' ? 180 : 255)
  const show = (x) => round(x)
  const density = (v, m) => {
    const data = tones.data(v)
    if (!data || m.channel === 'detail') return null
    if (m.channel === 'luminance') return data.counts.rgb
    if (data.counts[m.channel]) return data.counts[m.channel]
    // Compute the other distributions lazily and use visible pixels only.
    if (!data.other) {
      data.other = { hue: Array(360).fill(0), alpha: Array(256).fill(0), chroma: Array(256).fill(0) }
      for (let i = 0; i < data.pixels.length; i += 4) {
        const p = data.pixels,
          a = p[i + 3]
        if (!a) continue
        const c = R.fromRGB(p[i] / 255, p[i + 1] / 255, p[i + 2] / 255, a / 255)
        data.other.alpha[a]++
        data.other.chroma[Math.round(c.chroma * 255)] += a
        if (c.chroma > 0.004) data.other.hue[Math.floor(c.hue)] += a
      }
    }
    if (m.channel !== 'hue') return data.other[m.channel]
    const counts = Array(256).fill(0)
    data.other.hue.forEach((value, i) => {
      const dist = Math.abs(i + 0.5 - m.center)
      counts[Math.round((255 * Math.min(dist, 360 - dist)) / 180)] += value
    })
    return counts
  }
  const formatX = (m, x) => show(x * max(m))
  function view(v) {
    const m = v.range
    if (m !== owner) {
      at = 0
      owner = m
    }
    const opts = (k, label, on) => b('reachCurve:' + k, '', label, '', '', 'aria-pressed="' + on + '"')
    const tabs =
      '<div class="range-tabs">' +
      opts('limits', 'Limits', !m.curve) +
      opts('curve', 'Curve', !!m.curve) +
      '</div>'
    if (!m.curve) return tabs + '<div id="reachPlot" aria-hidden="true"></div>'
    at = Math.min(m.curve.length - 1, at)
    const p = m.curve[at]
    const name = m.channel === 'hue' ? 'Distance (°)' : 'Input'
    return (
      tabs +
      `<div class="ap-live-curve" id="apLiveCurve" tabindex="0" role="group" aria-label="Mask response curve. Arrow keys move the selected point. Shift moves ten steps. Delete removes an interior point."></div>` +
      '<div class="ap-curve-actions">' +
      pick(
        'maskCurve.point',
        'Point',
        at,
        m.curve.map((_, i) => [i, String(i + 1) + ' of ' + m.curve.length]),
      ) +
      b(
        'reachCurve:add',
        'plus',
        '',
        'Add a point in the widest gap',
        '',
        m.curve.length >= 32 ? 'disabled' : '',
      ) +
      b(
        'reachCurve:delete',
        'minus',
        '',
        'Remove this point',
        '',
        !at || at === m.curve.length - 1 ? 'disabled' : '',
      ) +
      '</div>' +
      both(
        num('maskCurve.x', name, formatX(m, p[0]), 0, max(m), 0.1),
        num('maskCurve.y', 'Coverage (%)', show(100 * p[1]), 0, 100, 0.1),
      ) +
      pick('maskCurve.interpolation', 'Between points', m.interpolation, [
        ['smooth', 'Smooth'],
        ['linear', 'Straight'],
      ]) +
      help(
        m.channel === 'hue'
          ? 'Input is the shortest distance from the center hue. The left edge matches it exactly.'
          : 'Click to add a point. Drag to move it. Higher points select more of that tone.',
      )
    )
  }
  function update(v) {
    const m = v.range,
      el = q('#apLiveCurve')
    if (!el || !m?.curve) return
    const hist = density(v, m)
    const curve = TonalAdjustments.curve(m.curve, m.interpolation)
    const X = (t) => 8 + 240 * t,
      Y = (t) => 104 - 96 * t
    let bars = ''
    if (hist) {
      const size = Math.log1p(Math.max(...hist)) || 1
      hist.forEach((t, i) => {
        if (t) bars += `M${round(X(i / 255))} 104v-${round((Math.log1p(t) * 93) / size)}`
      })
    }
    const ramp =
      { red: '#DD2647', blue: '#3C69F7', green: '#26B876', chroma: '#E5587F' }[m.channel] || '#fff'
    const line = Array.from(
      { length: 256 },
      (_, i) => round(X(i / 255)) + ',' + round(Y(curve(i / 255))),
    ).join(' ')
    const dots = m.curve
      .map(
        ([x, y], i) =>
          `<g data-live-point="${i}"><circle cx="${X(x)}" cy="${Y(y)}" r="7" fill="transparent"/><circle cx="${X(x)}" cy="${Y(y)}" r="${i === at ? 4.8 : 3.3}" fill="${i === at ? '#6744ce' : 'white'}" stroke="${i === at ? 'white' : '#5136b1'}" stroke-width="1.5"/></g>`,
      )
      .join('')
    const tint =
      m.channel === 'hue'
        ? Array.from({ length: 7 }, (_, i) => `hsl(${(m.center + i * 30) % 360} 85% 50%)`).join(',')
        : '#16172b,' + ramp
    el.innerHTML = `<svg viewBox="0 0 256 112" aria-hidden="true"><rect x="8" y="8" width="240" height="96" fill="#fafbff" stroke="#dedfee"/><path d="M68 8V104M128 8V104M188 8V104M8 32H248M8 56H248M8 80H248" stroke="#e5e6f0"/><path d="${bars}" stroke="#c7c3d9" stroke-width="1"/><polyline points="${line}" fill="none" stroke="#6042be" stroke-width="2.2"/>${dots}</svg><div style="background:linear-gradient(to right,${tint})"></div>`
    el.setAttribute(
      'aria-label',
      'Mask curve point ' +
        (at + 1) +
        ', input ' +
        formatX(m, m.curve[at][0]) +
        ', coverage ' +
        show(m.curve[at][1] * 100) +
        ' percent. Use the arrow keys to move it.',
    )
    const x = q('[data-bind="maskCurve.x"]'),
      y = q('[data-bind="maskCurve.y"]'),
      p = q('[data-bind="maskCurve.point"]')
    if (x && y && p) {
      x.disabled = at === 0 || at === m.curve.length - 1
      if (x !== document.activeElement) x.value = formatX(m, m.curve[at][0])
      if (y !== document.activeElement) y.value = show(m.curve[at][1] * 100)
      p.value = at
    }
  }
  function insert(m, x, y) {
    if (m.curve.length >= 32) return false
    const i = m.curve.findIndex((p) => p[0] >= x)
    if (i <= 0 || x - m.curve[i - 1][0] < 0.0002 || m.curve[i][0] - x < 0.0002) return false
    m.curve.splice(i, 0, [keep(x), keep(y)])
    at = i
    return true
  }
  function action(v, k) {
    const m = v.range
    if (k === 'curve') {
      if (m.curve) return false
      Object.assign(m, memory.get(m) || { curve: R.points(m), interpolation: 'smooth' })
      at = m.curve.length > 2 ? 1 : 0
    } else if (k === 'limits') {
      if (!m.curve) return false
      memory.set(m, { curve: m.curve, interpolation: m.interpolation })
      delete m.curve
      delete m.interpolation
      at = 0
    } else if (k === 'add') {
      const list = m.curve
      let i = 1
      for (let j = 2; j < list.length; j++)
        if (list[j][0] - list[j - 1][0] > list[i][0] - list[i - 1][0]) i = j
      const x = (list[i][0] + list[i - 1][0]) / 2
      return insert(m, x, TonalAdjustments.curve(list, m.interpolation)(x))
    } else if (k === 'delete') {
      if (!at || at >= m.curve.length - 1) return false
      m.curve.splice(at, 1)
      at--
    } else return false
    return true
  }
  function set(m, x, y) {
    const list = m.curve
    if (at > 0 && at < list.length - 1 && x !== list[at][0]) {
      // Preserve precise imported anchors when no rounded position fits.
      const lo = Math.ceil(list[at - 1][0] * 1e5 - 1e-8) + 10
      const hi = Math.floor(list[at + 1][0] * 1e5 + 1e-8) - 10
      if (lo <= hi) list[at][0] = clip(Math.round(x * 1e5), lo, hi) / 1e5
    }
    list[at][1] = keep(clip(y))
  }
  function field(v, k, value) {
    const m = v.range
    if (k === 'point') {
      at = +value
      return 'view'
    }
    if (k === 'interpolation') m.interpolation = value
    else {
      const [x, y] = m.curve[at]
      set(m, k === 'x' ? value / max(m) : x, k === 'y' ? value / 100 : y)
    }
    update(v)
    return true
  }
  function position(e, box) {
    const x = (((e.clientX - box.left) * 256) / box.width - 8) / 240
    const y = (104 - ((e.clientY - box.top) * 112) / box.height) / 96
    return [clip(x), clip(y)]
  }
  function begin(v, e, box) {
    const i = e.target.closest('[data-live-point]')?.dataset.livePoint
    if (i != null) at = +i
    else if (!insert(v.range, ...position(e, box))) return false
    update(v)
    return true
  }
  function move(v, e, box) {
    set(v.range, ...position(e, box))
    update(v)
  }
  function key(v, e) {
    const m = v.range
    if (e.key === 'Delete' || e.key === 'Backspace') return action(v, 'delete')
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return false
    const [x, y] = m.curve[at],
      step = e.shiftKey ? 10 : 1
    set(
      m,
      x + (step * ((e.key === 'ArrowRight') - (e.key === 'ArrowLeft'))) / max(m),
      y + (step * ((e.key === 'ArrowUp') - (e.key === 'ArrowDown'))) / 100,
    )
    update(v)
    return true
  }
  return { view, update, field, action, begin, move, key }
}
