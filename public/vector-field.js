// Charts store endpoints. New worksheets also retain the original displacement
// so style changes never alter a reading, even after a zero length multiplier.
const VectorField = (() => {
  const { profiles, profileName, linearProfile } = WidthPresets
  const names = Object.keys(profiles)
  const wheels = {
    compass: ['#cb463e', '#ba7610', '#728c2a', '#16866c', '#147db9', '#5558b3', '#9a48a1', '#c03b76'],
    tide: ['#ca4d30', '#dd8953', '#caa465', '#769c8c', '#118098', '#31619f', '#705299', '#a84d74'],
    dusk: ['#c74175', '#dc7163', '#bb983e', '#709b50', '#2c9c8b', '#3481c0', '#6c59b7', '#9f4f9c'],
  }
  const measures = { magnitude: 'Length', direction: 'Direction', dx: 'ΔX', dy: 'ΔY' }
  const choices = {
    vectorColor: ['series', ...Object.keys(measures)],
    vectorMark: ['classic', 'open', 'line', ...names],
    vectorAnchor: ['tail', 'center', 'tip'],
    vectorMode: ['raw', 'unit', 'sqrt', 'log'],
    vectorTags: Object.keys(measures),
    vectorPalette: Object.keys(wheels),
  }
  const ranges = {
    vectorSize: [0.0001, 1e6],
    vectorWeight: [0.1, 12],
    vectorMax: [1e-12, 1e150],
    vectorReference: [1e-12, 1e150],
  }
  const flags = ['vectorZero', 'vectorKey']
  const visual = [...Object.keys(choices), ...Object.keys(ranges), ...flags]
  function read(s, out, valid, numeric) {
    if (s.components == null && s.vectorScale == null) return
    const k = s.vectorScale ?? 1
    valid(
      numeric(k, 0, 1e6) && Array.isArray(s.components) && s.components.length === s.points.length,
      'Provide the two original components for each vector.',
    )
    out.components = s.components.map((pair, i) => {
      valid(
        Array.isArray(pair) && pair.length === 2 && pair.every((v) => numeric(v)),
        'Check the two vector components.',
      )
      const p = s.points[i]
      for (let j = 0; j < 2; j++) {
        const end = p[j] + pair[j] * k
        const tolerance =
          32 * Number.EPSILON * Math.max(Math.abs(p[j]), Math.abs(k * pair[j]), Math.abs(p[j + 2]))
        valid(Math.abs(p[j + 2] - end) <= tolerance, 'The vector endpoints and displacements disagree.')
      }
      return pair.slice()
    })
    out.vectorScale = k
  }
  const tau = Math.PI * 2
  function wheelColor(wheel, degrees, mix) {
    const t = ((((degrees % 360) + 360) % 360) * wheel.length) / 360
    const index = Math.floor(t) % wheel.length
    return mix(wheel[index], wheel[(index + 1) % wheel.length], t - Math.floor(t))
  }
  const projected = (mode, r) =>
    mode === 'unit' ? 1 : mode === 'sqrt' ? Math.sqrt(r) : mode === 'log' ? Math.log1p(r) : r
  function prepare(groups, g, u) {
    const vectors = groups.filter((v) => v.shape === 'vectors')
    if (!vectors.length) return null
    const { s } = g
    const field = s.vectorColor || 'series'
    const byAngle = field === 'direction'
    const byValue = !byAngle && field !== 'series'
    const wheel = wheels[s.vectorPalette || 'compass']
    const offset = s.vectorAnchor === 'tip' ? 1 : s.vectorAnchor === 'center' ? 0.5 : 0
    let largest = 0
    if (names.includes(s.vectorMark) && vectors.reduce((n, a) => n + a.points.length, 0) > 6000)
      throw Error('Use classic arrows, open arrows or lines above 6,000 vectors.')
    for (const a of vectors) {
      const size = (a.vectorScale ?? 1) * (s.vectorSize ?? 1)
      a.vectorInfo = []
      a.points = a.points.map((p, i) => {
        const [x, y, x2, y2] = p
        const [dx, dy] = a.components?.[i] || [x2 - x, y2 - y]
        const magnitude = Math.hypot(dx, dy)
        const direction = magnitude === 0 ? null : (Math.atan2(dy, dx) * 360) / tau
        const info = { magnitude, dx, dy, direction }
        a.vectorInfo.push(info)
        if (byValue) largest = Math.max(largest, Math.abs(info[field]))
        // Preserve the exact old coordinates when no geometry change is requested.
        if (!offset && (!s.vectorMode || s.vectorMode === 'raw') && (!s.vectorSize || s.vectorSize === 1))
          return p
        const length = magnitude ? projected(s.vectorMode, magnitude) * size : 0
        const u = magnitude ? (dx / magnitude) * length : 0
        const v = magnitude ? (dy / magnitude) * length : 0
        const points = [x - u * offset, y - v * offset, x + u * (1 - offset), y + v * (1 - offset)]
        if (!points.every((n) => Number.isFinite(n) && Math.abs(n) <= 1e150))
          throw Error('Reduce the display length of the vectors.')
        return points
      })
    }
    const max = s.vectorMax ?? g.vectorMax ?? largest
    const symmetric = field !== 'magnitude'
    const ramp = byValue
      ? MatrixPlots.scale(
          {
            ...g,
            s: { digits: s.digits, ...(symmetric ? { middle: g.dark ? '#dcdde4' : '#9c9fa6' } : {}) },
          },
          u,
          [symmetric ? -max : 0, max],
          symmetric ? 'icefire' : 'viridis',
        )
      : null
    if (field !== 'series')
      for (const a of vectors) {
        for (const row of a.vectorInfo) {
          row.color = byAngle
            ? row.direction == null
              ? g.mute
              : wheelColor(wheel, row.direction, u.mix)
            : ramp.color(row[field])
        }
      }
    let scaleMark
    function key(box, p) {
      const color = field !== 'series' && s.vectorKey !== false
      const reference = s.vectorReference && (!s.vectorMode || s.vectorMode === 'raw')
      if (!color && !reference) return
      const { fs, label, mute, ink, rect } = g
      const width = ((color && byAngle) || reference ? 8.35 : 6.25) * fs
      const height = Math.min(fs * 12, box.bottom - box.top - 10 - (reference ? fs * 3.4 : 0))
      if (height < (color ? (byAngle ? 7.1 : 4) : 0) * fs)
        throw Error('Make the graph taller, reduce the type size or hide the vector key.')
      box.right -= width
      const x = box.right + fs * 0.75,
        y = box.top + fs * 0.5
      if (reference) {
        const scale = vectors[0].vectorScale ?? 1
        if (
          !(s.equal ?? p.equal) ||
          p.categories?.length ||
          s.secondAxis === 'series' ||
          vectors.some((a) => (a.vectorScale ?? 1) !== scale)
        )
          throw Error('Use equal axes and a shared vector multiplier for a length reference.')
        const length = s.vectorReference * scale * (s.vectorSize ?? 1)
        const cy = y + (color ? (byAngle ? fs * 7.7 : height + fs * 1.1) : fs)
        scaleMark = { cx: x + (width - fs * 0.75) / 2, cy, length, room: width - fs * 1.45 }
      }
      if (!color) return
      if (byAngle) {
        compass(g, x, y, width - fs * 0.75, p, wheel, u)
      } else if (!max) {
        label(x, y + fs * 0.8, measures[field], fs * 0.84, 'start', ink, true, width - fs * 0.75)
        rect(x, y + fs * 1.35, fs * 0.84, fs * 0.84, vectors[0].vectorInfo[0]?.color || ramp.color(0))
        label(x + fs * 1.1, y + fs * 2.08, '0', fs * 0.84, 'start', mute)
      } else {
        ramp.legend(x, y, height, width - fs * 0.75, measures[field])
      }
    }
    function reference(units) {
      if (!scaleMark) return
      const { cx, cy, length, room } = scaleMark
      const { fs, ink, label } = g
      const size = units * length
      if (!size || !Number.isFinite(size))
        throw Error('Use a positive length multiplier for the reference vector.')
      if (size < 2 || size > room)
        throw Error(
          'Choose a vector reference between ' +
            u.format((2.1 / (units * length)) * s.vectorReference, { digits: 3 }) +
            ' and ' +
            u.format(((0.99 * room) / (units * length)) * s.vectorReference, { digits: 3 }) +
            ' in data units.',
        )
      draw(g, [cx - size * 0.5, cy], [cx + size * 0.5, cy], vectors[0], null, ink, 'solid')
      label(
        cx,
        cy + fs * 1.48,
        'Length ' + u.format(s.vectorReference, { digits: 4 }),
        fs * 0.84,
        'middle',
        ink,
        true,
        room + fs * 0.6,
      )
    }
    return { largest, key, reference }
  }
  function compass(g, x, y, width, p, wheel, u) {
    const { s, fs, path, xy, label, ink, mute } = g
    const horizontal = s.horizontal ?? p.horizontal ?? false
    const flipY = s.invertY ?? p.invertY ?? false
    const cx = x + width / 2,
      cy = y + fs * 4.05,
      r = fs * 1.67
    const dir = (t) => {
      const x = Math.cos(t) * (s.invertX ? -1 : 1),
        y = Math.sin(t) * (flipY ? -1 : 1)
      return horizontal ? [y, x] : [x, -y]
    }
    const at = (t, f) => {
      const [a, b] = dir(t)
      return xy(cx + a * r * f, cy + b * r * f)
    }
    label(cx, y + fs * 0.84, 'Direction', fs * 0.84, 'middle', ink, true, width)
    const n = 48
    for (let i = 0; i < n; i++) {
      const lo = (tau * (i - 0.61)) / n,
        hi = (tau * (i + 0.61)) / n
      path(
        'M' + at(lo, 1) + 'L' + at(hi, 1) + 'L' + at(hi, 0.55) + 'L' + at(lo, 0.55) + 'Z',
        'none',
        0,
        wheelColor(wheel, (i * 360) / n, u.mix),
      )
    }
    for (const deg of [0, 90, 180, -90]) {
      const [a, b] = dir((deg * tau) / 360)
      label(
        cx + a * fs * 2.71,
        cy + b * fs * 2.19 + fs * 0.26,
        String(deg).replace('-', '−') + '°',
        fs * 0.7,
        'middle',
        mute,
        false,
        fs * 2.2,
      )
    }
  }
  function value(row, s, format) {
    const key = s.vectorTags || 'magnitude'
    if (key === 'direction')
      return row.direction == null ? '–' : format(row.direction, { digits: s.digits ?? 3 }) + '°'
    return format(row[key], s)
  }
  function draw(g, start, end, a, j, tint, pattern) {
    const { s, path, xy, line, marker } = g
    const [x1, y1] = start,
      [x2, y2] = end
    const len = Math.hypot(x2 - x1, y2 - y1)
    if (len < 0.1) {
      if (s.vectorZero !== false) marker(x1, y1, Math.min(2, a.dot), a.marker, tint)
      return
    }
    const mark = s.vectorMark || 'classic'
    const factor = s.vectorWeight ?? 1,
      weight = Math.min(100, a.weight * factor)
    if (names.includes(mark)) {
      const width = Math.min(len * 0.6, 100, Math.max(a.dot * 1.35, a.weight * 3.1) * factor)
      const d = StrokeProfile.straight(
        { profile: profiles[mark], width, smooth: !linearProfile(mark) },
        start,
        end,
        xy,
      )
      path(d, 'none', 0, tint, 'solid', {
        start,
        end,
        mark,
        width,
        index: j,
      })
      return
    }
    const r = Math.min(len * 0.53, Math.max(a.dot * 2 * factor, weight * 3.4)),
      dx = (x2 - x1) / len,
      dy = (y2 - y1) / len
    const trim = mark === 'classic' ? r * 0.65 : 0
    line(x1, y1, x2 - dx * trim, y2 - dy * trim, tint, weight, pattern)
    if (mark === 'line') return
    const tip = xy(x2, y2)
    const left = xy(x2 - dx * r + dy * r * 0.42, y2 - dy * r - dx * r * 0.42)
    const right = xy(x2 - dx * r - dy * r * 0.42, y2 - dy * r + dx * r * 0.42)
    if (mark === 'open') path('M' + left + 'L' + tip + 'L' + right, tint, weight)
    else path('M' + tip + 'L' + left + 'L' + right + 'Z', 'none', 0, tint)
  }
  function release(o, v) {
    if (!v.vector || v.vector.index == null || v.count !== 1 || o.appearance?.masks?.length) return
    const { start, end, mark, width, index } = v.vector
    if (width < 0.1 || !o.matrix?.every((n) => Math.abs(n) < 1e9)) return
    o.layerName = 'Vector ' + (index + 1)
    o.construction = PathStudio.validate({
      settings: { action: 'profile', width, profile: mark, smooth: !linearProfile(mark), tolerance: 0.03 },
      parts: [
        {
          d: 'M' + start.join(' ') + 'L' + end.join(' '),
          matrix: o.matrix,
          stroke: o.color,
          color: o.color,
          noFill: true,
          weight: width,
          name: o.layerName,
        },
      ],
    })
  }
  function controls(s, { select, both, num, check, help, field: input }) {
    const field = s.vectorColor || 'series'
    const colorList = Object.entries(measures)
    return (
      both(
        select(
          'vectorMark',
          'Stroke',
          [
            ['classic', 'Classic arrow'],
            ['open', 'Open arrow'],
            ['line', 'Line'],
            ...names.map((k) => [k, profileName(k)]),
          ],
          'classic',
        ),
        select(
          'vectorAnchor',
          'Place point at',
          [
            ['tail', 'Tail'],
            ['center', 'Center'],
            ['tip', 'Tip'],
          ],
          'tail',
        ),
      ) +
      both(
        select(
          'vectorMode',
          'Length',
          [
            ['raw', 'Proportional'],
            ['unit', 'Equal'],
            ['sqrt', 'Square root'],
            ['log', 'log(1 + length)'],
          ],
          'raw',
        ),
        num('vectorSize', 'Length ×', 1, ...ranges.vectorSize),
      ) +
      both(
        select('vectorColor', 'Color by', [['series', 'Series'], ...colorList], 'series'),
        field === 'direction'
          ? select(
              'vectorPalette',
              'Color wheel',
              [
                ['compass', 'Compass'],
                ['tide', 'Tide'],
                ['dusk', 'Dusk'],
              ],
              'compass',
            )
          : field === 'series'
            ? num('vectorWeight', 'Thickness ×', 1, ...ranges.vectorWeight)
            : num('vectorMax', 'Scale limit', '', ...ranges.vectorMax),
      ) +
      (field === 'series'
        ? ''
        : both(
            num('vectorWeight', 'Thickness ×', 1, ...ranges.vectorWeight),
            check('vectorKey', 'Show key', true),
          )) +
      (!s.vectorMode || s.vectorMode === 'raw'
        ? input(
            'style.vectorReference',
            'Reference length (data units)',
            s.vectorReference ?? '',
            'number',
            {
              step: 'any',
              min: ranges.vectorReference[0],
              max: ranges.vectorReference[1],
              placeholder: 'Off',
            },
          )
        : '') +
      (s.values
        ? both(
            select('vectorTags', 'Values', colorList, 'magnitude'),
            check('vectorZero', 'Show zero dots', true),
          )
        : check('vectorZero', 'Mark zero vectors with a dot', true)) +
      help(
        'Colors and values use the original displacement. Direction starts at +X and increases toward +Y. Use equal axes to preserve angles and show a length reference.',
      ) +
      (names.includes(s.vectorMark)
        ? help('Release separate layers to edit individual widths in Curve Studio.')
        : '')
    )
  }
  function revision(q) {
    const pair = (values, note) => ({ values, note, clear: [], vector: true })
    if (/^(?:hide|remove|clear) (?:the )?vector (?:length reference|reference length|scale arrow)$/.test(q))
      return { values: {}, clear: ['vectorReference'], vector: true, note: 'Removed the reference vector.' }
    let m
    if (
      (m = q.match(
        /^(?:re)?colou?r (?:the |these |my |each )?(?:arrows?|vectors?) by (?:the |their )?(magnitude|speed|length|direction|angle|series|dx|dy|x component|y component)$/,
      ))
    ) {
      const field =
        {
          angle: 'direction',
          speed: 'magnitude',
          length: 'magnitude',
          'x component': 'dx',
          'y component': 'dy',
        }[m[1]] || m[1]
      return pair({ vectorColor: field }, 'Colored the vectors by ' + m[1] + '.')
    }
    if ((m = q.match(/^(?:hide|show|remove) (?:the )?vector (?:colou?r )?(?:key|legend)$/))) {
      return pair(
        { vectorKey: q.startsWith('show') },
        q.startsWith('show') ? 'Enabled the vector color key.' : 'Hid the vector color key.',
      )
    }
    if (
      /^(?:normali[sz]e (?:the )?(?:vectors|arrows)|(?:use|show) (?:equal|unit)[ -]length (?:vectors|arrows))$/.test(
        q,
      )
    )
      return pair({ vectorMode: 'unit' }, 'Used equal vector lengths.')
    if (
      /^(?:(?:use|show) cent(?:ered|red) (?:vectors|arrows)|cent(?:er|re) (?:the )?(?:vectors|arrows))$/.test(
        q,
      )
    )
      return pair({ vectorAnchor: 'center' }, 'Centered the vectors on each reading.')
    if (
      (m = q.match(
        /^(?:use|show) (proportional|log|logarithmic|square root) (?:vectors?|arrows?)(?: lengths?)?$/,
      ))
    )
      return pair(
        { vectorMode: m[1] === 'proportional' ? 'raw' : m[1] === 'square root' ? 'sqrt' : 'log' },
        'Changed the display length of the vectors.',
      )
    if (
      (m = q.match(
        /^(?:set|move|put|place) (?:the )?(?:vectors?|arrows?) (?:anchor )?(?:to |at |on )?(?:the )?(tail|center|centre|tip)s?$/,
      ))
    )
      return pair(
        { vectorAnchor: m[1] === 'centre' ? 'center' : m[1] },
        'Placed each measurement at the ' + m[1] + '.',
      )
    if (
      (m = q.match(
        /^(?:use|show|draw) (?:an? )?([a-z -]+?) (?:for (?:each|the) |as (?:the )?)?(?:arrows?|vectors?)$/,
      ))
    ) {
      const id = choices.vectorMark.find((k) => profileName(k).toLowerCase() === m[1])
      if (id) return pair({ vectorMark: id }, 'Changed the vector stroke to ' + profileName(id) + '.')
    }
    if (
      (m = q.match(
        /^(?:set|change) (?:the )?(?:vector|arrow) (reference length|length|size|width|thickness|scale limit)(?: multiplier)? (?:to |by )?([0-9]*\.?[0-9]+)[x×]?$/,
      ))
    ) {
      const key =
        m[1] === 'reference length'
          ? 'vectorReference'
          : m[1] === 'scale limit'
            ? 'vectorMax'
            : /width|thickness/.test(m[1])
              ? 'vectorWeight'
              : 'vectorSize'
      return pair({ [key]: Number(m[2]) }, 'Set the vector ' + m[1] + ' to ' + m[2] + '.')
    }
    if (
      (m = q.match(
        /^(?:label|mark) (?:the |these |my |each )?(?:arrows?|vectors?) (?:by|with) (?:(?:their|its) )?(lengths?|magnitudes?|angles?|directions?|dx|dy)$/,
      ))
    ) {
      const key = /angle|direction/.test(m[1]) ? 'direction' : /^d[xy]$/.test(m[1]) ? m[1] : 'magnitude'
      return pair(
        { values: true, vectorTags: key },
        'Labeled each vector with its ' + measures[key].toLowerCase() + '.',
      )
    }
    return null
  }
  return { choices, ranges, flags, visual, read, prepare, draw, value, release, controls, revision }
})()
