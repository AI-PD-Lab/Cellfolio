// Tone controls keep navigation local to the panel. Selecting another channel
// does not add an undo step or create a channel curve in the project.
function createAdjustmentEditor({ q, b, both, help, pick, num, range, hex, round }) {
  const T = TonalAdjustments
  const names = ['RGB', 'Red', 'Green', 'Blue']
  const inks = ['#6041c8', '#cc3c52', '#1a855d', '#226cd9']
  let channel = 'rgb',
    point = 0,
    plane = 0,
    previous
  const clip = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v))
  const snap = (x) => Math.round(x * 10000) / 10000
  const px = (x) => round(x * 255)
  const list = (v) => v.map || v.channels[channel] || T.blank(v.kind)
  const own = (v) => v.map || (v.channels[channel] ??= T.blank(v.kind))
  const change = (v, i) => {
    channel = i
    point = 0
  }
  const colors = ['Red', 'Green', 'Blue']
  const options = (a) => a.map((s, i) => [String(i), s])
  function chooseChannel(v) {
    return (
      '<div class="tone-tabs">' +
      T.channels
        .map((key, i) =>
          b(
            'tone:channel:' + key,
            '',
            names[i],
            names[i] + (v.channels[key] ? ' · edited' : ''),
            '',
            'style="--tone:' + inks[i] + '" aria-pressed="' + (key === channel) + '"',
          ),
        )
        .join('') +
      '</div>'
    )
  }
  let source = null,
    stamp = 0,
    mode = '',
    cursor
  const sampling = (v) => !!(v?.channels || v?.kind === 'gradientMap')
  function hist(v) {
    if (!source || !v?.channels) return
    if (channel === 'rgb') return source.counts.rgb
    const values = source.counts[channel]
    const master = T.channel(v, 'rgb')
    const result = new Float64Array(256)
    for (let i = 0; i < 256; i++) result[Math.round(master(i / 255) * 255)] += values[i]
    return result
  }
  function backdrop(v) {
    const h = hist(v)
    if (!h) return ''
    const top = Math.max(...h)
    if (top <= 0) return ''
    const points = Array.from(
      h,
      (n, i) => round(10 + (i * 220) / 255) + ',' + round(166 - (145 * Math.log1p(n)) / Math.log1p(top)),
    )
    return `<polygon data-histogram="" points="10,166 ${points.join(' ')} 230,166" fill="${inks[T.channels.indexOf(channel)]}" fill-opacity=".15"/>`
  }
  function samplePanel(v) {
    const active = (what) => 'aria-pressed="' + (mode === what) + '"' + (!source ? ' disabled' : '')
    const control = (what, icon, label, title) =>
      b('tone:sample:' + what, icon, label, title, '', active(what))
    if (v.kind === 'levels') {
      return (
        '<div class="tone-sampling">' +
        control('black', 'pipette', 'Black', 'Click the preview to set black') +
        control('white', 'pipette', 'White', 'Click the preview to set white') +
        b(
          'tone:auto',
          'wand-sparkles',
          'Auto',
          'Trim 0.5% at each end of the displayed channel',
          '',
          !source ? 'disabled' : '',
        ) +
        '</div>'
      )
    }
    return (
      '<div class="tone-sampling">' +
      control(
        'pick',
        'pipette',
        v.map ? 'Pick brightness' : 'Pick on image',
        v.map
          ? 'Sample a brightness in the preview to add a gradient stop'
          : 'Press a point on the image and drag up or down to adjust its tone',
      ) +
      '<output id="toneReading" aria-live="polite"></output></div>'
    )
  }
  async function load(v, slot, frame, valid, ready) {
    if (!sampling(v) && !ready) {
      source = null
      cursor = null
      stamp++
      return
    }
    if (source?.owner === v && source.before === slot) return ready?.()
    const token = ++stamp
    source = null
    let url
    try {
      const data = frame(),
        { width, height, scene } = data
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      const pic = new Image()
      const draw = svgDoc(scene, false, true).replace(
        /width="[^"]+" height="[^"]+"/,
        'width="' + width + '" height="' + height + '"',
      )
      if (draw.length > 24e6) return
      url = URL.createObjectURL(new Blob([draw], { type: 'image/svg+xml' }))
      pic.src = url
      await pic.decode()
      if (token !== stamp || !valid()) return
      ctx.drawImage(pic, 0, 0, width, height)
      const pixels = ctx.getImageData(0, 0, width, height).data
      source = { ...data, owner: v, pixels, counts: T.distribution(pixels) }
      // Loading the preview can finish while a point is being dragged.
      // Keep the handles and their pointer targets in the current chart.
      const background = q('#toneChart [data-tone-distribution]')
      if (background && v.channels) background.innerHTML = backdrop(v)
      ready?.()
      const tools = q('.tone-sampling')
      if (tools) tools.outerHTML = samplePanel(v)
      icons()
    } catch {
      // Direct numeric edits stay usable if this layer cannot be sampled.
    } finally {
      if (url) URL.revokeObjectURL(url)
    }
  }
  function invalidate() {
    stamp++
    source = null
    cursor = null
    mode = ''
  }
  function control(v) {
    return sampling(v) && mode && source?.owner === v
  }
  function helpText(v) {
    if (!sampling(v)) return ''
    if (mode === 'black' || mode === 'white')
      return 'Click the first layer in the preview to set its ' + mode + ' level.'
    if (mode === 'pick')
      return v.map
        ? 'Click the preview to add a stop at its brightness.'
        : 'Drag up or down on the preview to adjust that tone.'
    if (v.map) return 'Map brightness to color. The original measurements stay unchanged.'
    return 'The histogram samples the first layer before this adjustment. Display values only.'
  }
  function read(v, p) {
    if (!control(v)) return
    const { x, y, w, h, width, height, pixels } = source
    const i = Math.floor((width * (p.x - x)) / w),
      j = Math.floor((height * (p.y - y)) / h)
    if (i < 0 || j < 0 || i >= width || j >= height) return
    const k = 4 * (j * width + i)
    if (pixels[k + 3] < 8) return
    const c = T.channels.indexOf(channel)
    if (c > 0) return T.channel(v, 'rgb')(pixels[k + c - 1] / 255)
    return (pixels[k] * 0.2126 + pixels[k + 1] * 0.7152 + pixels[k + 2] * 0.0722) / 255
  }
  function hover(v, p) {
    const x = p ? read(v, p) : null
    const line = q('#toneMarker'),
      el = q('#toneReading')
    if (line) {
      line.setAttribute('visibility', x != null ? 'visible' : 'hidden')
      if (x != null) line.setAttribute('transform', 'translate(' + (10 + x * 220) + ' 0)')
    }
    if (el) el.value = x != null ? px(x) + ' / 255' : ''
  }
  function startSample(v, p) {
    const x = read(v, p)
    if (x == null) return false
    const a = own(v)
    if (v.kind === 'levels') {
      if (mode === 'black') a[0] = clip(x, 0, a[1] - 0.000001)
      else a[1] = clip(x, a[0] + 0.000001, 1)
      mode = ''
      return true
    }
    const idx = a.findIndex(([pos]) => Math.abs(pos - x) < 1 / 255)
    if (idx >= 0) point = idx
    else if (!insert(v, x)) return false
    if (v.map) mode = ''
    return true
  }
  function slide(v, base, dy) {
    if (v.kind !== 'curves') return
    own(v)[point][1] = clip(base[point][1] - dy / 200)
    refresh(v)
  }

  function chart(v) {
    const map = !!v.map
    let html = ''
    if (map) {
      const samples = FieldPaint.gradientStops({
        stops: v.map.map(([x, c]) => [x, c, 1]),
        interpolation: v.space,
      })
      html =
        '<defs><linearGradient id="tone-ramp">' +
        samples.map(([p, c]) => `<stop offset="${p}" stop-color="${c}"/>`).join('') +
        '</linearGradient></defs><rect x="10" y="5" width="220" height="27" rx="4" fill="url(#tone-ramp)"/>'
    } else {
      html = `<rect x="10" y="10" width="220" height="156" fill="white" rx="2" stroke="#d7daea"/>
      <path d="M65 10v156 M120 10v156 M175 10v156 M10 49h220 M10 88h220 M10 127h220" stroke="#eceef6" fill="none"/>
      <path d="M10 166L230 10" stroke="#b3b7ce" stroke-dasharray="3 4"/>
      <defs><linearGradient id="tone-axis"><stop stop-color="#18182a"/><stop offset="1" stop-color="#fff"/></linearGradient></defs>
      <rect x="10" y="173" width="220" height="5" fill="url(#tone-axis)" rx="2"/>`
      html +=
        '<g data-tone-distribution="">' +
        backdrop(v) +
        '</g>' +
        '<path id="toneMarker" visibility="hidden" d="M0 10V166" stroke="#1c1c23" stroke-width="1" stroke-dasharray="3,3"/>'
      for (const key of [...T.channels.filter((k) => k !== channel && v.channels[k]), channel]) {
        const fn = T.channel(v, key)
        const points = Array.from({ length: 221 }, (_, i) => i + 10 + ',' + round(166 - 156 * fn(i / 220)))
        html += `<polyline fill="none" stroke="${inks[T.channels.indexOf(key)]}" stroke-width="${key === channel ? 2.3 : 1.2}" opacity="${key === channel ? 1 : 0.48}" points="${points.join(' ')}"/>`
      }
    }
    const p = list(v)
    const knots =
      v.kind === 'levels'
        ? [
            [p[0], p[3]],
            [p[1], p[4]],
          ]
        : p
    point = clip(point, 0, knots.length - 1)
    return (
      html +
      knots
        .map(([x, y], i) => {
          const fill = map ? y : inks[T.channels.indexOf(channel)]
          const active = point === i
          return `<g data-tone-point="${i}" transform="translate(${10 + x * 220} ${map ? 33 : 166 - 156 * y})">
        <circle r="9" fill="transparent"/><circle r="${active ? 6.5 : 5}" fill="${active || map ? fill : '#fff'}" stroke="${active ? '#27213d' : fill}" stroke-width="1.5"/>
        ${active ? '<circle r="5" fill="none" stroke="white" stroke-width="1.45"/>' : ''}</g>`
        })
        .join('')
    )
  }
  function refresh(v) {
    const el = q('#toneChart')
    if (el) el.innerHTML = chart(v)
  }
  function panel(v) {
    if (previous !== v) {
      invalidate()
      point = 0
      plane = 0
      channel = 'rgb'
      previous = v
    }
    const r = (key, title, min, max, step = 0.01) => range('tone.' + key, title, v[key], min, max, step)
    const p = (key, title, min = -1, max = 1) =>
      range('tone.' + key, title + ' (%)', round(100 * v[key]), 100 * min, 100 * max, 1)
    const chartTitle = v.map
      ? 'Click to add a color. Drag to reposition.'
      : v.kind === 'curves'
        ? 'Click to add a point. Drag to change input and output.'
        : 'Drag a point to change the black or white level.'
    const plot = () =>
      `<svg id="toneChart" viewBox="0 0 240 ${v.map ? 44 : 184}" role="img" aria-label="${chartTitle}">${chart(v)}</svg>`
    if (v.channels || v.map) {
      const a = list(v)
      const graph = (v.channels ? chooseChannel(v) : '') + plot() + samplePanel(v)
      const reset = b('tone:reset', 'rotate-ccw', '', 'Reset this channel')
      if (v.kind === 'levels') {
        const f = (i, t) => num('tone.level.' + i, t, px(a[i]), 0, 255, 0.01)
        return (
          graph +
          both(f(0, 'Black input'), f(1, 'White input')) +
          range('tone.level.2', 'Gamma', round(a[2]), 0.1, 10, 0.01) +
          both(f(3, 'Black output'), f(4, 'White output')) +
          LabUI.field('tone.extend', 'Extend beyond input range', !!v.extend, 'check') +
          '<div class="tone-actions">' +
          reset +
          '<span>' +
          names[T.channels.indexOf(channel)] +
          ' levels</span></div>' +
          help(chartTitle)
        )
      }
      const [x, y] = a[point]
      const tools =
        '<div class="tone-actions">' +
        b(
          'tone:minus',
          'minus',
          '',
          'Remove ' + (v.map ? 'color' : 'point'),
          '',
          a.length <= 2 ? 'disabled' : '',
        ) +
        b(
          'tone:plus',
          'plus',
          '',
          'Add ' + (v.map ? 'color' : 'point'),
          '',
          a.length >= (v.map ? 20 : 32) ? 'disabled' : '',
        ) +
        '<span>' +
        (v.map ? 'Color ' : 'Point ') +
        (point + 1) +
        ' of ' +
        a.length +
        '</span>' +
        b('tone:prev', 'chevron-left', '', 'Previous point') +
        b('tone:next', 'chevron-right', '', 'Next point') +
        '</div>'
      if (v.map)
        return (
          graph +
          tools +
          both(
            num('tone.position', 'Position (%)', round(x * 100), 0, 100),
            hex('tone.color', 'Color', y),
          ) +
          pick('tone.space', 'Interpolation', v.space, [
            ['srgb', 'RGB'],
            ['linear', 'Linear RGB'],
            ['oklab', 'Oklab'],
            ['step', 'Steps'],
          ]) +
          help(chartTitle)
        )
      return (
        graph +
        tools +
        both(num('tone.input', 'Input', px(x), 0, 255), num('tone.output', 'Output', px(y), 0, 255)) +
        both(
          pick('tone.preset', 'Preset', '', [
            ['', 'Custom'],
            ['straight', 'Linear'],
            ['contrast', 'Contrast'],
            ['lift', 'Lift shadows'],
            ['print', 'Soft print'],
            ['reverse', 'Negative'],
          ]),
          pick('tone.interpolation', 'Curve', v.interpolation, [
            ['smooth', 'Smooth'],
            ['natural', 'Natural cubic'],
            ['linear', 'Straight'],
          ]),
        ) +
        '<div class="tone-actions">' +
        reset +
        '<span>Reset ' +
        names[T.channels.indexOf(channel)] +
        '</span></div>' +
        help(chartTitle)
      )
    }
    if (v.tones || v.matrix || v.weights) {
      const set = v.tones || v.matrix,
        values = set ? set[plane] : v.weights
      const labels = v.tones
        ? ['Cyan to red', 'Magenta to green', 'Yellow to blue']
        : [...colors, 'Constant']
      const limit = v.tones ? 100 : 200
      const total = values.reduce((sum, n) => sum + n, 0)
      return (
        (set
          ? pick(
              'tone.plane',
              v.tones ? 'Tonal range' : 'Output channel',
              plane,
              options(v.tones ? ['Shadows', 'Midtones', 'Highlights'] : colors),
            )
          : '') +
        values
          .map((n, i) => range('tone.mix.' + i, labels[i] + ' (%)', round(n * 100), -limit, limit, 0.01))
          .join('') +
        (v.tones
          ? help('Adjust one range at a time. The three ranges overlap smoothly.')
          : help(
              'Total ' +
                round(total * 100) +
                '%. For neutral grays keep the three inputs at 100% in total and any constant at zero.',
            )) +
        b(
          'tone:row',
          'rotate-ccw',
          v.tones ? 'Reset this range' : v.matrix ? 'Reset this channel' : 'Reset weights',
        )
      )
    }
    switch (v.kind) {
      case 'threshold':
        return (
          num('tone.cutoff', 'Threshold (0–255)', px(v.cutoff), 0, 255, 1) +
          help('Pixels at or above the threshold appear white.')
        )
      case 'posterize':
        return r('steps', 'Levels per channel', 2, 64, 1)
      case 'invert':
        return help(
          'Inverts all three color channels and preserves transparency. Use opacity to mix in the original.',
        )
      case 'exposure':
        return (
          r('stopsEV', 'Exposure (EV)', -10, 10, 0.05) +
          num('tone.workingGamma', 'Input gamma', v.workingGamma ?? 1, 0.1, 10, 0.01) +
          help('Use 1 to adjust display values directly or 2.2 to approximate exposure in linear light.') +
          p('offset', 'Offset') +
          r('gamma', 'Output gamma', 0.1, 10)
        )
      case 'brightnessContrast':
        return (
          p('brightness', 'Brightness') +
          p('contrast', 'Contrast', 0, 4) +
          LabUI.field('tone.preserveEnds', 'Preserve black and white', !!v.preserveEnds, 'check')
        )
      case 'hsl':
        return (
          r('hue', 'Hue shift (°)', -180, 180, 1) +
          p('saturation', 'Saturation') +
          p('lightness', 'Lightness')
        )
      case 'selective':
        return (
          pick('tone.plane', 'Color range', plane, options(ColorRanges.labels)) +
          v.ranges[plane]
            .map((n, i) =>
              range('tone.mix.' + i, ColorRanges.components[i] + ' (%)', round(n * 100), -100, 100, 1),
            )
            .join('') +
          pick('tone.relative', 'Method', v.relative ? 'relative' : 'absolute', [
            ['relative', 'Relative'],
            ['absolute', 'Absolute'],
          ]) +
          b('tone:row', 'rotate-ccw', 'Reset this range') +
          help(
            'Use positive values to add cyan, magenta, yellow or black. Negative values reduce them in the chosen range.',
          )
        )
      case 'grayMix':
        return (
          v.grays
            .map((n, i) =>
              range('tone.mix.' + i, ColorRanges.labels[i] + ' (%)', round(n * 100), -200, 200, 1),
            )
            .join('') +
          help('Set the shade of gray for each color. A value of 100% maps a pure color to white.')
        )
      case 'recolor':
        return (
          r('hue', 'Hue (°)', 0, 360, 1) + p('saturation', 'Saturation', 0, 1) + p('lightness', 'Lightness')
        )
    }
    return ''
  }

  function position(v, value) {
    const l = own(v)
    const gap = v.map ? 0 : 0.00001
    const lower = point ? l[point - 1][0] + gap : 0
    const upper = point < l.length - 1 ? l[point + 1][0] - gap : 1
    if (lower <= upper) l[point][0] = clip(value, lower, upper)
  }
  function edit(v, key, i, value, finish) {
    let rebuild = finish && (v.channels || v.map || v.tones || v.matrix || v.weights)
    switch (key) {
      case 'plane':
        plane = Number(value)
        return 'panel'
      case 'preset':
        if (!Object.hasOwn(T.presets, value)) return 'panel'
        v.channels[channel] = structuredClone(T.presets[value])
        point = 0
        break
      case 'level': {
        const l = own(v)
        const x = value / 255
        l[i] =
          i === '0'
            ? clip(x, 0, l[1] - 0.000001)
            : i === '1'
              ? clip(x, l[0] + 0.000001, 1)
              : i === '2'
                ? value
                : x
        break
      }
      case 'input':
        position(v, value / 255)
        break
      case 'position':
        position(v, value / 100)
        break
      case 'output':
        own(v)[point][1] = value / 255
        break
      case 'color':
        v.map[point][1] = value
        break
      case 'mix': {
        const data = (v.tones || v.matrix || v.ranges)?.[plane] || v.weights || v.grays
        data[i] = value / 100
        break
      }
      case 'relative':
        v.relative = value === 'relative'
        break
      case 'cutoff':
        v.cutoff = value / 255
        break
      case 'saturation':
      case 'lightness':
      case 'offset':
      case 'brightness':
      case 'contrast':
        v[key] = value / 100
        break
      case 'extend':
      case 'preserveEnds':
      case 'steps':
      case 'hue':
      case 'stopsEV':
      case 'workingGamma':
      case 'gamma':
      case 'space':
      case 'interpolation':
        v[key] = value
        break
      default:
        return 'panel'
    }
    refresh(v)
    return !!rebuild
  }
  function insert(v, x, y) {
    const a = own(v)
    if (a.length >= (v.map ? 20 : 32)) return false
    if (x == null) {
      let gap = -1
      for (let i = 0; i < a.length - 1; i++) {
        const span = a[i + 1][0] - a[i][0]
        if (span > gap) {
          gap = span
          x = a[i][0] + span / 2
        }
      }
    }
    if (!v.map && a.some(([u]) => Math.abs(u - x) < 0.00001)) return false
    const output = v.map ? FieldPaint.rampAt(a, x, v.space)[0] : (y ?? T.channel(v, channel)(x))
    point = a.findIndex((p) => p[0] > x)
    if (point < 0) point = a.length
    a.splice(point, 0, [x, output])
    return true
  }
  function action(v, key, i) {
    switch (key) {
      case 'sample':
        mode = mode === i ? '' : i
        return false
      case 'auto': {
        const bounds = T.extent(hist(v), 0.005)
        if (!bounds?.levels) throw Error('Choose a channel with more than one visible tone.')
        v.channels[channel] = bounds.levels
        mode = ''
        break
      }
      case 'channel':
        change(v, i)
        return false
      case 'prev':
      case 'next': {
        const count = list(v).length
        point = (point + count + (key === 'next' ? 1 : -1)) % count
        return false
      }
      case 'row': {
        const d = Appearance.effect({ kind: v.kind })
        if (v.matrix) v.matrix[plane] = d.matrix[plane]
        else if (v.tones) v.tones[plane] = d.tones[plane]
        else if (v.ranges) v.ranges[plane] = d.ranges[plane]
        else v.weights = d.weights
        break
      }
      case 'reset':
        if (channel === 'rgb') v.channels.rgb = T.blank(v.kind)
        else delete v.channels[channel]
        point = 0
        break
      case 'plus':
        return insert(v)
      case 'minus': {
        const a = own(v)
        if (a.length <= 2) return false
        a.splice(point, 1)
        point = Math.min(point, a.length - 1)
        break
      }
      default:
        return false
    }
    return true
  }
  function spot(v, e, box) {
    const x = clip(((240 * (e.clientX - box.left)) / box.width - 10) / 220)
    const y = clip((166 - (184 * (e.clientY - box.top)) / box.height) / 156)
    return [snap(x), snap(y)]
  }
  function begin(v, e, box) {
    const dot = e.target.closest('[data-tone-point]')
    if (dot) {
      point = Number(dot.dataset.tonePoint)
      return 'pick'
    }
    const [x, y] = spot(v, e, box)
    if (v.kind === 'levels') {
      point = x > (list(v)[0] + list(v)[1]) / 2 ? 1 : 0
      move(v, e, box)
      return 'move'
    }
    return insert(v, x, y) ? 'add' : null
  }
  function move(v, e, box) {
    const [x, y] = spot(v, e, box)
    if (v.kind === 'levels') {
      const l = own(v)
      l[point] = point === 0 ? clip(x, 0, l[1] - 0.000001) : clip(x, l[0] + 0.000001, 1)
      l[point + 3] = y
    } else {
      position(v, x)
      if (!v.map) own(v)[point][1] = y
    }
    refresh(v)
  }
  function restore(v) {
    invalidate()
    if (previous && previous.kind === v?.kind) previous = v
  }
  return {
    panel,
    edit,
    action,
    begin,
    move,
    restore,
    invalidate,
    load,
    data: (v) => (source?.owner === v ? source : null),
    control,
    helpText,
    hover,
    startSample,
    slide,
    list,
  }
}
