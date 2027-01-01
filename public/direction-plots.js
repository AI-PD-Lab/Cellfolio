// An angular result keeps its raw sector counts, estimated direction and
// bootstrap offsets apart. Rotating a chart never changes the reported angles.
const DirectionPlots = (() => {
  const flags = ['directionSummary', 'directionMarks', 'directionMean', 'directionArc', 'directionFraction']
  const choices = { directionBars: ['area', 'radius', 'none'], directionLength: ['resultant', 'full'] }
  const colors = ['directionMeanColor', 'directionArcColor']
  const visual = [...flags, ...colors, ...Object.keys(choices)]
  const num = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi
  function read(d, valid, whole) {
    valid(
      d &&
        [180, 360].includes(d.period) &&
        typeof d.compass === 'boolean' &&
        whole(d.n, 1, 1000000) &&
        num(d.resultant, 0, 1) &&
        num(d.level, 0.5, 0.99999),
      'Check the angular summary.',
    )
    const { period, n, resultant, level, compass, mean } = d
    valid(
      resultant === 0 ? mean === null : num(mean, 0, period) && mean < period,
      'Check the mean direction.',
    )
    const out = { period, n, resultant, level, compass, mean }
    if (d.intervalNote != null) {
      valid(
        d.offsets == null && ['unstable', 'small', 'zero'].includes(d.intervalNote),
        'Check the interval status.',
      )
      out.intervalNote = d.intervalNote
    }
    if (d.offsets != null) {
      valid(
        mean != null &&
          Array.isArray(d.offsets) &&
          d.offsets.length === 2 &&
          d.offsets[0] <= d.offsets[1] &&
          d.offsets.every((x) => num(x, -period / 4, period / 4)),
        'The interval must follow the mean direction.',
      )
      out.offsets = d.offsets.slice()
    }
    if (d.readings != null) {
      valid(
        Array.isArray(d.readings) &&
          d.readings.length === n &&
          n <= 2000 &&
          d.readings.every((x) => num(x, 0, period) && x < period),
        'Check each angle.',
      )
      out.readings = d.readings.slice()
    }
    return out
  }
  function check(p, valid, whole) {
    const d = p.direction,
      rows = p.series[0].points
    valid(
      p.series.length === 1 && d && rows.length >= 3 && rows.length <= 72,
      'Use a single circular frequency table.',
    )
    const step = d.period / rows.length
    let total = 0
    for (const [j, [lo, hi, n]] of rows.entries()) {
      valid(
        Math.abs(lo - (j - 0.5) * step) < 1e-7 &&
          Math.abs(hi - (j + 0.5) * step) < 1e-7 &&
          whole(n, 0, d.n),
        'Check the sector edges and counts.',
      )
      total += n
    }
    valid(total === d.n, 'The frequency counts must add up to the sample size.')
    if (!d.readings) return
    let x = 0,
      y = 0
    const counts = rows.map(() => 0)
    for (const raw of d.readings) {
      const f = raw / d.period
      counts[Math.floor(f * rows.length + 0.5 + 1e-12) % rows.length]++
      const a = f * Math.PI * 2
      x += Math.cos(a)
      y += Math.sin(a)
    }
    const a = ((d.mean || 0) / d.period) * Math.PI * 2
    valid(
      Math.hypot(x / d.n - d.resultant * Math.cos(a), y / d.n - d.resultant * Math.sin(a)) < 1e-8 &&
        counts.every((n, i) => n === rows[i][2]),
      'The direction and counts must match the measured angles.',
    )
  }
  const short = (v) => String(+v.toPrecision(3)).replace('-', '−')
  function formatAngle(x, d, s) {
    if (x === null) return 'undefined'
    const digits = Math.min(6, s.digits ?? 1)
    const v = ((x % d.period) + d.period) % d.period
    return (+v.toFixed(digits) % d.period) + '°'
  }
  function draw(c, g, u) {
    const { fs, label, path, line, ink, bg, hair, mute, xy, s } = g
    const d = u.p.direction
    const { rad, tau } = u
    const data = u.active[0]
    const axis = d.period === 180
    const summary = s.directionSummary !== false
    const stats = d.offsets && s.directionArc !== false
    const noInterval =
      s.directionArc !== false &&
      {
        unstable: 'Mean interval unstable',
        small: 'Mean interval needs five readings',
        zero: 'No interval for a zero resultant',
      }[d.intervalNote]
    const raw = d.readings && s.directionMarks !== false
    const mean = d.mean != null && s.directionMean !== false
    const marks = s.directionBars !== 'none'
    const area = s.directionBars !== 'radius'
    const decimals = s.digits ?? 1
    const relative = !!s.directionFraction
    const field = {
      ...g,
      s: { ...s, startAngle: s.startAngle ?? (d.compass ? 0 : 90), clockwise: s.clockwise ?? d.compass },
    }
    const k = u.key([])
    const finalRow = k.bottom
    if (summary) k.bottom -= fs * (stats || noInterval ? 3.2 : 1.75)
    const { r, cx, cy, point, at, arc, strip, outside } = SpecialPlots.frame(
      field,
      u,
      k,
      fs * 4.6,
      fs * 2.7,
    )
    const rows = data.points
    const max = Math.max(...rows.map((p) => p[2]))
    const limit = s.yMax ?? max
    if (limit < max) throw Error('Use an outer count of at least ' + max + '.')
    const levels = s.gridLevels ?? 3
    const groupColor = data.color
    const meanColor = s.directionMeanColor || (g.dark ? '#fff5b5' : '#202d4d')
    const arcColor = s.directionArcColor || (g.dark ? '#ffb378' : '#c84d18')
    const value = (n) => (relative ? +((100 * n) / d.n).toFixed(Math.min(4, decimals)) + '%' : String(n))
    const ring = (radius, color, width) =>
      path('M' + at(radius, 0) + arc(radius, 0, Math.PI) + arc(radius, Math.PI, tau), color, width)
    const passes = axis ? [0, Math.PI] : [0]
    function frequency(a, b, hi, n, paint) {
      // Try a horizontal label first, then a short radial label. Test each
      // corner against the actual sector and reserve the mean arrow.
      const text = value(n)
      const mid = (a + b) * 0.5
      const screen = field.s.startAngle * rad - Math.PI / 2 + (field.s.clockwise ? mid : -mid)
      const angle = Math.atan2(Math.sin(screen), Math.cos(screen))
      const turn = Math.abs(angle) > Math.PI / 2 ? angle - Math.sign(angle) * Math.PI : angle
      const rel = (x) => Math.atan2(Math.sin(x), Math.cos(x))
      const target = d.mean * rad
      for (const size of [fs * 0.82, fs * 0.71]) {
        const w = u.estimate(text, size) * 0.5 + 1,
          h = size * 0.6
        for (const rot of [0, turn])
          for (const offset of [0, -0.17, 0.17]) {
            const t = mid + offset * (b - a)
            const axisAngle = screen + (field.s.clockwise ? 1 : -1) * offset * (b - a)
            const sin = Math.abs(Math.sin(axisAngle - rot)),
              cos = Math.abs(Math.cos(axisAngle - rot))
            const along = w * cos + h * sin,
              across = h * cos + w * sin
            const center = Math.min(0.73 * hi, hi - along - 2)
            if (center <= along + 2 || Math.hypot(center + along, across) > hi - 1) continue
            if (Math.atan2(across, center - along) > Math.min(t - a, b - t)) continue
            if (
              mean &&
              passes.some((delta) => {
                const diff = rel(t - target - delta)
                return (
                  Math.cos(diff) > 0 && Math.abs(Math.sin(diff)) * (center - along) < across + fs * 0.45
                )
              })
            )
              continue
            const [x, y] = point(center, t)
            label(
              x - Math.sin(rot) * size * 0.32,
              y + Math.cos(rot) * size * 0.32,
              text,
              size,
              'middle',
              u.shade(paint),
              false,
              undefined,
              rot / rad,
            )
            return
          }
      }
    }
    const radius = (n) => r * (area ? Math.sqrt(n / limit) : n / limit)
    if (s.grid !== 'none') {
      for (let j = 1; j <= levels; j++)
        ring(radius((j * limit) / levels), j === levels ? u.mix(mute, bg, 0.5) : hair, 1)
      for (let a = 0; a < 360; a += 45)
        line(cx, cy, ...point(r, a * rad), hair, 0.9, s.grid === 'dotted' ? 'dot' : 'solid')
    }
    if (marks) {
      for (const [start, end, n] of rows) {
        if (!n) continue
        const hi = radius(n)
        const gap = u.clamp((s.padAngle ?? 1) * 0.5, 0, (end - start) * 0.42)
        const edge = s.fill === 'outline' ? groupColor : bg
        const paint = SpecialPlots.toneFill(g, u, groupColor, 0.6)
        for (const offset of passes) {
          const a = (start + gap) * rad + offset,
            b = (end - gap) * rad + offset
          strip(a, b, 0, hi, paint, edge, s.fill === 'outline' ? data.weight : 0.9)
          if (s.values) frequency(a, b, hi, n, paint)
        }
      }
    }
    if (raw) {
      for (const value of d.readings)
        for (const offset of passes) {
          const a = value * rad + offset
          line(
            ...point(r + fs * 0.11, a),
            ...point(r + fs * 0.52, a),
            groupColor,
            Math.max(1, data.weight * 0.68),
          )
        }
    }
    if (stats) {
      const [from, to] = d.offsets.map((v) => (v + d.mean) * rad)
      const rr = r + fs * 0.8
      for (const turn of passes) {
        const a = from + turn,
          b = to + turn
        if (to > from) path('M' + at(rr, a) + arc(rr, a, b), arcColor, Math.min(5, fs * 0.26))
        for (const t of [a, b])
          line(...point(rr - fs * 0.18, t), ...point(rr + fs * 0.18, t), arcColor, 1.9)
      }
    }
    const length = r * (s.directionLength === 'full' ? 1 : d.resultant)
    if (mean && length >= 0.75) {
      const thickness = Math.min(r / 8, Math.max(3, fs * 0.6), length * 0.36)
      for (const turn of passes) {
        const to = d.mean * rad + turn,
          [x, y] = point(length, to)
        const ux = (x - cx) / length,
          uy = (y - cy) / length
        const base = (n, m = 0) => xy(x - ux * n + uy * m, y - uy * n - ux * m)
        const z = thickness
        const arrow = 'M' + xy(cx, cy) + 'L' + base(z * 1.34)
        const tip = 'M' + xy(x, y) + 'L' + base(z * 1.6, z * 0.57) + 'L' + base(z * 1.6, -z * 0.57) + 'Z'
        path(arrow, bg, z * 0.56)
        path(tip, bg, 2, bg)
        path(arrow, meanColor, z * 0.32)
        path(tip, 'none', 0, meanColor)
      }
      g.marker(cx, cy, Math.max(2, fs * 0.22), 'circle', meanColor)
    }
    if (s.labels !== false) {
      for (let a = 0; a < 360; a += 45)
        outside(a * rad, a + '°', r + fs * (stats ? 1.56 : raw ? 1.23 : 0.86), fs * 0.87)
    }
    if (summary) {
      const maxWidth = k.right - 26
      const title = [
        (axis ? 'Axis ' : 'Mean ') + formatAngle(d.mean, d, s),
        'R ' + short(d.resultant),
        'n ' + d.n,
      ]
      if (marks && s.scaleLabels !== false) title.push('Outer ring ' + value(limit))
      label(
        cx,
        finalRow - fs * (stats || noInterval ? 1.86 : 0.43),
        title.join('   ·   '),
        fs * 0.93,
        'middle',
        ink,
        true,
        maxWidth,
      )
      if (noInterval)
        label(cx, finalRow - fs * 0.43, noInterval, fs * 0.91, 'middle', mute, false, maxWidth)
      if (stats) {
        const edges = d.offsets.map((v) => formatAngle(v + d.mean, d, s))
        label(
          cx,
          finalRow - fs * 0.43,
          short(d.level * 100) + '% interval   ' + edges[0] + ' to ' + edges[1],
          fs * 0.91,
          'middle',
          arcColor,
          false,
          maxWidth,
        )
      }
    }
    k.draw()
  }
  function controls(c, tools) {
    const {
      section,
      both,
      check,
      num,
      picker,
      select,
      help,
      appearance,
      ratio,
      reset,
      theme,
      lines,
      labels,
    } = tools
    const d = c.plot.direction,
      s = c.style
    const bars = s.directionBars !== 'none'
    const dark = s.theme === 'dark'
    return (
      section(
        'Distribution',
        theme +
          ratio +
          select(
            'directionBars',
            'Frequency',
            [
              ['area', 'Sector area'],
              ['radius', 'Sector radius'],
              ['none', 'Hide sectors'],
            ],
            'area',
          ) +
          (bars
            ? both(num('yMax', 'Outer count', '', 1, 1e6), num('padAngle', 'Gap (°)', 1, 0, 12, 0.1)) +
              check('directionFraction', 'Use percentages') +
              check('values', 'Label sectors') +
              check('scaleLabels', 'Show outer scale', true)
            : '') +
          (d.readings
            ? check('directionMarks', 'Mark individual angles', true)
            : help('Individual ticks are available up to 2,000 readings.')) +
          (d.period === 180
            ? help('Opposite sectors show the same axial observations. Each measurement is counted once.')
            : ''),
        true,
      ) +
      section(
        'Mean and interval',
        check('directionSummary', 'Show summary', true) +
          (d.mean != null
            ? both(
                check('directionMean', 'Mean arrow', true),
                picker('directionMeanColor', 'Arrow', dark ? '#fff5b5' : '#202d4d'),
              )
            : help('The resultant is zero. No mean arrow is defined.')) +
          (d.mean != null && s.directionMean !== false
            ? select(
                'directionLength',
                'Arrow length',
                [
                  ['resultant', 'Resultant length (R)'],
                  ['full', 'Full radius'],
                ],
                'resultant',
              )
            : '') +
          (d.offsets
            ? both(
                check('directionArc', 'Interval arc', true),
                picker('directionArcColor', 'Arc', dark ? '#ffb378' : '#c84d18'),
              )
            : help('See the result tables for interval availability.')) +
          num('digits', 'Angle decimals', 1, 0, 6, 1),
        true,
      ) +
      section(
        'Orientation',
        both(
          num('startAngle', 'Zero (° from top)', d.compass ? 0 : 90, -360, 360, 1),
          check('clockwise', 'Clockwise', d.compass),
        ) +
          check('labels', 'Label directions', true) +
          both(
            num('gridLevels', 'Rings', 3, 2, 12, 1),
            select(
              'grid',
              'Guides',
              [
                ['both', 'Spokes'],
                ['dotted', 'Dotted'],
                ['none', 'None'],
              ],
              'both',
            ),
          ) +
          help(
            'Rotation and orientation change only the display. Values in the tables stay in their original frame.',
          ),
        true,
      ) +
      section('Series', lines) +
      section('Titles and text', labels) +
      section('Page', appearance) +
      reset
    )
  }
  function revision(q) {
    const settings = (settings, note) => ({ settings, note, method: 'direction_stats' })
    const change = (values, note) => ({ values, note, clear: [], angular: true })
    if (/^(?:show|use) (?:a |the )?full[ -](?:length|radius) mean arrow$/.test(q))
      return change(
        { directionLength: 'full', directionMean: true },
        'Extended the mean arrow to the outer ring.',
      )
    if (/^(?:scale|size) (?:the )?mean arrow by (?:the )?(?:resultant length|r)$/.test(q))
      return change(
        { directionLength: 'resultant', directionMean: true },
        'Scaled the arrow by the resultant length.',
      )
    let m
    if (
      (m = q.match(
        /^(?:switch to|use|run|apply|choose) (?:a |the )?(kuiper|rayleigh)(?:'s)?(?: uniformity)? test$/,
      ))
    )
      return settings(
        { angleTest: m[1] },
        'Selected the ' + (m[1] === 'kuiper' ? 'Kuiper' : 'Rayleigh') + ' test of uniformity.',
      )
    if (
      (m = q.match(
        /^(?:switch to|use|run|apply) (?:a |the )?v[ -]test (?:toward|with target|at|towards) ([+\-−]?\d+(?:\.\d+)?) *(°|degrees?|radians?)$/,
      ))
    ) {
      const v = Number(m[1].replace('−', '-'))
      return {
        ...settings({ angleTest: 'v', angleTarget: v }, 'Tested uniformity toward the chosen direction.'),
        targetUnit: m[2].startsWith('rad') ? 'rad' : 'deg',
      }
    }
    if (
      /^(?:switch to|use|show) (?:axial (?:data|orientations?|angles?)|axes with 180° period|(?:an? )?180[ -]degree period)$/.test(
        q,
      )
    )
      return settings({ angleKind: 'axis' }, 'Counted opposite angles as the same axis.')
    if (
      /^(?:switch to|use|show) (?:directed (?:data|angles?|headings)|directional (?:data|angles?)|(?:a )?360[ -]degree period)$/.test(
        q,
      )
    )
      return settings({ angleKind: 'direction' }, 'Treated opposite directions separately.')
    if ((m = q.match(/^(?:use|set|show) (\d+) (?:direction |angular |circular )?sectors$/)))
      return settings({ sectorCount: Number(m[1]) }, 'Regrouped the display into ' + m[1] + ' sectors.')
    if (
      (m = q.match(
        /^(?:use|run) (\d+) (?:angle|direction|circular) (?:bootstrap )?(resamples|simulations)$/,
      ))
    )
      return settings(
        { [m[2] === 'resamples' ? 'angleBoot' : 'angleDraws']: Number(m[1]) },
        'Set the number of ' + m[2] + ' to ' + m[1] + '.',
      )
    if (
      (m = q.match(
        /^(show|hide|remove|add) (?:the )?(mean arrow|interval arc|angular summary|individual angles|angle ticks)$/,
      ))
    ) {
      const key = {
        'mean arrow': 'directionMean',
        'interval arc': 'directionArc',
        'angular summary': 'directionSummary',
        'angle ticks': 'directionMarks',
        'individual angles': 'directionMarks',
      }[m[2]]
      const enabled = ['show', 'add'].includes(m[1])
      return change({ [key]: enabled }, (enabled ? 'Showed ' : 'Hid ') + m[2] + '.')
    }
    if ((m = q.match(/^(?:use|show) (?:the )?sector (area|radius)(?: for frequency)?$/)))
      return change({ directionBars: m[1] }, 'Set sector ' + m[1] + ' to encode frequency.')
    return null
  }
  SpecialPlots.register('directionStats', { directionSector: 3 }, check, draw)
  return { read, controls, flags, visual, colors, choices, revision }
})()
