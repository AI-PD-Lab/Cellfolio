// Progressive disclosure for the scale, series assignments and worksheet marks.
// All controls write to the same chart.style object exposed in chart_guide.
const AxisUI = (() => {
  const scales = [
    ['linear', 'Linear'],
    ['log', 'Logarithmic · base 10'],
    ['log2', 'Logarithmic · base 2'],
    ['sqrt', 'Square root'],
    ['symlog', 'Symmetric log'],
    ['asinh', 'Inverse hyperbolic sine'],
    ['logit', 'Logit · proportions'],
  ]
  const formats = [
    ['auto', 'Automatic'],
    ['fixed', 'Decimal'],
    ['scientific', 'Scientific'],
    ['percent', 'Percent'],
    ['engineering', 'Engineering'],
    ['si', 'SI prefixes'],
    ['duration', 'Seconds → h:mm:ss'],
    ['days', 'Days → h:mm:ss'],
    ['clock', 'Hours → h:mm'],
    ['date', 'Days → YYYY-MM-DD'],
    ['yearMonth', 'Days → YYYY-MM'],
    ['unix', 'Unix seconds → date'],
  ]
  function settings(c, tools) {
    const { section, both, field, b, help, txt, select, num, check, picker, series, swatches } = tools
    const s = c.style || {},
      p = c.plot
    const assign = GraphAxes.eligible(p) && series.size > 1 && Math.max(...series.keys()) < 384
    const horizontal = s.horizontal ?? p.horizontal
    const second = s.secondAxis ?? (s.tones?.some((a) => a.axis === 'right') ? 'series' : 'none')
    const right = second !== 'none',
      side = horizontal ? 'top' : 'right'
    const first = horizontal ? 'Bottom' : 'Left',
      last = horizontal ? 'Top' : 'Right'
    const names = [['x', 'X'], ['y', 'Y'], ...(right ? [['right', last + ' Y']] : [])]
    const format = (k) =>
      both(
        select(
          k + 'Format',
          'Labels',
          k === 'y' ? [['', 'Use graph format'], ...formats] : formats,
          k === 'y' ? '' : 'auto',
        ),
        num(k + 'Digits', 'Digits', '', 0, 12, 1),
      ) +
      both(
        txt(k + 'Prefix', 'Before', k === 'y' ? s.prefix || '' : ''),
        txt(k + 'Suffix', 'After', k === 'y' ? s.suffix || '' : ''),
      ) +
      (['date', 'yearMonth', 'unix'].includes(s[k + 'Format'])
        ? help('Dates start on January 1, 1970 UTC. Set the step between dates in the input units.')
        : '')
    let secondControls = select(
      'secondAxis',
      'Second scale',
      [
        ['none', 'Off'],
        ...(assign ? [['series', 'Separate data series']] : []),
        ['units', 'Convert units'],
      ],
      second,
    )
    let title = ''
    if (second === 'series') {
      const entries = Array.from(series)
      const assigned = s.tones?.some((a) => a.axis)
      const placement = ([i]) =>
        s.tones?.[i]?.axis || (!assigned && i === entries.at(-1)?.[0] ? 'right' : 'left')
      const primary = entries.find((v) => placement(v) === 'left'),
        secondary = entries.find((v) => placement(v) === 'right')
      title = secondary?.[1] || ''
      secondControls +=
        help('Keep at least one visible series on each scale. A curve and its error bars move together.') +
        entries
          .map(([i, name]) =>
            field('tone.' + i + '.axis', name, placement([i]), 'select', {
              choices: [
                ['left', first + ' axis'],
                ['right', last + ' axis'],
              ],
            }),
          )
          .join('') +
        select('rightScale', 'Scale', scales, 'linear') +
        both(num('rightMin', 'Minimum', ''), num('rightMax', 'Maximum', '')) +
        both(num('rightStep', 'Step', '', 1e-100, 1e100), num('rightTicks', 'Ticks', 5, 2, 30, 1)) +
        both(check('rightZero', 'Include zero'), check('invertRight', 'Reverse')) +
        both(
          ...[primary, secondary].map((v, i) =>
            picker(
              i ? 'rightColor' : 'leftColor',
              i ? last : first,
              s.tones?.[v?.[0]]?.color || swatches[(v?.[0] || 0) % swatches.length],
            ),
          ),
        )
    } else if (second === 'units') {
      secondControls +=
        help(
          'Convert each Y tick by multiplying and then adding. For °C to °F, multiply by 1.8 and add 32.',
        ) +
        both(num('rightFactor', 'Multiply by', 1), num('rightOffset', 'Then add', 0)) +
        picker('rightColor', last + ' axis', '#202D46')
    }
    if (right) secondControls += txt('rightTitle', last + ' title', title) + format('right')
    const extra = (s.extraTicks || [])
      .map((mark, i) => {
        const bind = (key, label, type, v, options) =>
          field('tick.' + i + '.' + key, label, mark[key] ?? v, type, options)
        return (
          '<div class="dl-annotation">' +
          both(
            bind('axis', 'Axis', 'select', 'x', { choices: names }),
            bind('value', 'Position', 'number', 0),
          ) +
          '<div class="lab-row">' +
          bind('label', 'Label', 'text', '', { maxlength: 100, placeholder: 'Automatic' }) +
          b('removeTick:' + i, 'trash-2', '', 'Remove tick') +
          '</div></div>'
        )
      })
      .join('')
    const refs = (s.references || [])
      .map((mark, i) => {
        const bind = (key, label, type, v, options) =>
          field('ref.' + i + '.' + key, label, mark[key] ?? v, type, options)
        const band = mark.end != null
        return (
          '<div class="dl-annotation"><div class="lab-row">' +
          bind('label', 'Caption', 'text', '', { maxlength: 100, placeholder: 'Optional' }) +
          b('removeRef:' + i, 'trash-2', '', 'Remove reference') +
          '</div>' +
          both(
            bind('axis', 'Axis', 'select', 'y', { choices: names }),
            bind('place', 'Caption at', 'select', 'far', {
              choices: [
                ['near', 'Start'],
                ['middle', 'Center'],
                ['far', 'End'],
              ],
            }),
          ) +
          both(
            bind('value', band ? 'From' : 'Value', 'number', 0),
            bind('end', band ? 'To' : 'End for band', 'number', '', { placeholder: 'Line' }),
          ) +
          both(
            bind('color', 'Color', 'color', swatches[0]),
            bind('textColor', 'Text', 'color', mark.color || swatches[0]),
          ) +
          (band
            ? bind('strength', 'Color strength', 'number', 0.17, { min: 0, max: 1, step: 0.01 }) +
              bind('border', 'Boundary lines', 'check', false)
            : '') +
          (!band || mark.border
            ? both(
                bind('pattern', 'Line', 'select', 'dash', { choices: ['solid', 'dash', 'dot'] }),
                bind('width', 'Width', 'number', 1.35, { min: 0.1, max: 10 }),
              )
            : '') +
          bind('front', 'Draw over data', 'check', false) +
          '</div>'
        )
      })
      .join('')
    const cuts = s.axisBreaks || []
    const available = names.filter(([key]) =>
      key === 'x' ? !p.categories?.length : key === 'y' && second !== 'series',
    )
    const gapControls = cuts
      .map((q, i) => {
        const bind = (k, name, v, min, max) =>
          field('gap.' + i + '.' + k, name, q[k] ?? v, 'number', { min, max, placeholder: 'Auto' })
        const final = !cuts.some((c) => c.axis === q.axis && c.from > q.from)
        return (
          '<div class="dl-annotation"><div class="lab-row"><strong>' +
          q.axis.toUpperCase() +
          ' break</strong><div class="spacer"></div>' +
          b('removeGap:' + i, 'trash-2', '', 'Remove break') +
          '</div>' +
          both(bind('from', 'End at', ''), bind('to', 'Restart at', '')) +
          '<h4>Before</h4>' +
          both(bind('weight', 'Width ratio', 1, 0.01, 100), bind('step', 'Tick step', '', 1e-100, 1e100)) +
          (final
            ? '<h4>After</h4>' +
              both(
                bind('lastWeight', 'Width ratio', 1, 0.01, 100),
                bind('lastStep', 'Tick step', '', 1e-100, 1e100),
              )
            : '') +
          '</div>'
        )
      })
      .join('')
    const addGap = available
      .filter(([key]) => cuts.filter((c) => c.axis === key).length < 2)
      .map(([key, title]) => b('addGap:' + key, 'plus', title + ' break', '', 'lab-link'))
      .join('')
    let note = 'Choose a break to hide an interval. All values remain in the worksheet and analysis.'
    if (cuts.length && cuts.every((c) => ['from', 'to'].every((k) => Number.isFinite(c[k])))) {
      const n = p.series.reduce(
        (count, row) =>
          count +
          (s.tones?.[row.paint]?.hidden
            ? 0
            : row.points.filter((pt) =>
                cuts.some((c) => pt[c.axis === 'x' ? 0 : 1] > c.from && pt[c.axis === 'x' ? 0 : 1] < c.to),
              ).length),
        0,
      )
      note = gapNote(n)
    }
    const gaps =
      cuts.length || available.length
        ? section(
            'Axis breaks',
            (cuts.length
              ? select(
                  'breakLayout',
                  'Segment lengths',
                  [
                    ['equal', 'Equal'],
                    ['proportional', 'In proportion to range'],
                  ],
                  'equal',
                ) +
                both(
                  select(
                    'breakSymbol',
                    'Mark',
                    [
                      ['slashes', 'Slashes'],
                      ['zigzag', 'Zigzag'],
                      ['gap', 'Gap'],
                    ],
                    'slashes',
                  ),
                  num('breakSpace', 'Gap', 22, 8, 80, 1),
                )
              : '') +
              gapControls +
              addGap +
              '<div class="dl-gap-note">' +
              help(note) +
              '</div>',
            !!cuts.length,
            'axisGaps',
          )
        : ''
    const entries = names
      .filter(([key]) => s.extraTicks?.some((v) => v.axis === key) || s[key + 'OnlyTicks'])
      .map(([key, title]) => check(key + 'OnlyTicks', 'Only custom ticks on ' + title))
      .join('')
    return (
      (p.raster ? '' : section('Second Y axis', secondControls, right, 'otherAxis') + gaps) +
      section(
        'Tick labels',
        (!p.categories?.length ? '<h4>X axis</h4>' + format('x') : '') +
          '<h4>Y axis</h4>' +
          format('y') +
          extra +
          b('addTick', 'plus', 'Custom tick', '', 'lab-link') +
          entries +
          (p.categories?.length ? help('Category positions start at 0.') : ''),
        false,
        'axisTicks',
      ) +
      section(
        'Reference lines and bands',
        refs +
          b('addRef', 'plus', 'Reference line', '', 'lab-link') +
          b('addBand', 'plus', 'Range band', '', 'lab-link') +
          help('Positions follow data values. Add an end value to turn a line into a band.'),
        false,
        'axisRefs',
      )
    )
  }
  function assign(style, plot) {
    if (style.secondAxis !== 'series' || style.tones?.some((a) => a.axis) || !plot) return
    const ids = Array.from(new Set(plot.series.map((a) => a.paint))).filter(
      (n) => !style.tones?.[n]?.hidden,
    )
    const tones = (style.tones ??= [])
    if (ids.length < 2 || Math.max(...ids) >= 384) return
    while (tones.length <= Math.max(...ids)) tones.push({})
    for (const n of ids) tones[n].axis = n === ids.at(-1) ? 'right' : 'left'
  }
  function action(plot, s, action, arg) {
    if (action === 'removeGap') {
      s.axisBreaks.splice(+arg, 1)
      if (!s.axisBreaks.length) delete s.axisBreaks
      return true
    }
    if (action === 'addGap') {
      const key = arg
      const prior = (s.axisBreaks || []).filter((v) => v.axis === key).sort((a, b) => a.from - b.from)
      if (prior.length >= 2) throw Error('Use up to two breaks on one axis.')
      const rows =
        plot?.series
          .filter((a) => !s.tones?.[a.paint]?.hidden)
          .flatMap((a) => a.points.map((v) => v[key === 'x' ? 0 : 1])) || []
      const lo = s[key + 'Min'] ?? Math.min(...rows),
        hi = s[key + 'Max'] ?? Math.max(...rows)
      const mode = s[key + 'Scale']
      const log = mode === 'log' || mode === 'log2'
      const f = log ? Math.log : (n) => n
      const inv = log ? Math.exp : (n) => n
      if (!(hi > lo) || !Number.isFinite(f(lo)))
        throw Error('Enter wider limits in Axes and grid before adding a break.')
      const sorted = Array.from(new Set([lo, ...rows.filter((v) => v >= lo && v <= hi), hi])).sort(
        (a, b) => a - b,
      )
      let spread = -Infinity,
        pair
      for (let i = 1; i < sorted.length; i++) {
        const a = sorted[i - 1],
          b = sorted[i]
        if (prior.some((q) => q.from < b && q.to > a)) continue
        const score = (f(b) - f(a)) * (1 - 0.05 * Math.abs((f(a) + f(b) - f(lo) - f(hi)) / (f(hi) - f(lo))))
        if (score > spread) {
          spread = score
          pair = [a, b]
        }
      }
      if (!pair) throw Error('Adjust the first break before adding another.')
      const at = (t) => Number(inv(f(pair[0]) + (f(pair[1]) - f(pair[0])) * t).toPrecision(10))
      const q = { axis: key, from: at(0.2), to: at(0.8) }
      if (!(q.from < q.to))
        throw Error('Rescale your measurements or enter wider limits before adding a break.')
      ;(s.axisBreaks ??= []).push(q)
      s.equal = false
      return true
    }
    if (action === 'removeRef' || action === 'removeTick') {
      const key = action === 'removeRef' ? 'references' : 'extraTicks'
      const [removed] = s[key].splice(Number(arg), 1)
      if (key === 'extraTicks' && !s[key].some((t) => t.axis === removed.axis))
        delete s[removed.axis + 'OnlyTicks']
      if (!s[key].length) delete s[key]
      return true
    }
    if (!['addTick', 'addBand', 'addRef'].includes(action)) return false
    const tick = action === 'addTick'
    const field = tick ? 'extraTicks' : 'references'
    const list = (s[field] ??= [])
    if (list.length >= (tick ? 120 : 80)) throw Error('Remove an earlier item first.')
    const log = s.yScale === 'log' || s.yScale === 'log2'
    const data =
      plot?.series
        .filter(
          (a) =>
            !s.tones?.[a.paint]?.hidden &&
            (s.secondAxis !== 'series' || s.tones?.[a.paint]?.axis !== 'right'),
        )
        .flatMap((a) => a.points.map((v) => v[1])) || []
    const lo = s.yMin ?? (data.length ? Math.min(...data) : 0),
      hi = s.yMax ?? (data.length ? Math.max(...data) : 1)
    const at = (f) => Number((log && lo > 0 ? lo * (hi / lo) ** f : lo + (hi - lo) * f).toPrecision(8))
    list.push({
      axis: 'y',
      value: at(action === 'addBand' ? 0.32 : 0.5),
      ...(action === 'addBand' ? { end: at(0.68) } : {}),
    })
    return true
  }
  const gapNote = (n) =>
    n
      ? n + ' plotted coordinates inside the breaks. All observations still contribute to the analysis.'
      : 'No point centers in the breaks. All input values are kept.'
  return { settings, scales, assign, action, gapNote }
})()
