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
    const entries = names
      .filter(([key]) => s.extraTicks?.some((v) => v.axis === key) || s[key + 'OnlyTicks'])
      .map(([key, title]) => check(key + 'OnlyTicks', 'Only custom ticks on ' + title))
      .join('')
    return (
      section('Second Y axis', secondControls, right, 'otherAxis') +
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
  return { settings, scales, assign, action }
})()
