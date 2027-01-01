// Changes to a graph are interpreted locally from the user's own words.
// Each clause must match completely. A model response never enters this parser.
const PlotRevision = (() => {
  const clean = (s) =>
    String(s || '')
      .trim()
      .replace(/\s+/g, ' ')
  const check = (v, message) => {
    if (!v) throw Error(message)
  }
  const style = (values, note, clear = []) => ({ values, note, clear })
  const setup = (settings, note, method) => ({ settings, note, method })
  const cap = (s) => s[0].toUpperCase() + s.slice(1)
  const ordinals = [
    'first',
    'second',
    'third',
    'fourth',
    'fifth',
    'sixth',
    'seventh',
    'eighth',
    'ninth',
    'tenth',
  ]
  const quoted = (s) => s.replace(/^["“‘](.+)["”’]$/, '$1').trim()
  function clause(input) {
    const raw = clean(input).replace(
      /^(?:(?:please|(?:could|can|would|will) you(?: please)?|then|now|also) )+/i,
      '',
    )
    const q = raw
      .toLowerCase()
      .replace(/^(?:for|on|in) (?:the |this |that |my )?(?:selected )?(?:graph|chart|plot)[, ]+/, '')
    const angular = DirectionPlots.revision(q)
    if (angular) return angular
    const vector = VectorField.revision(q)
    if (vector) return vector
    let m
    if (
      /^(?:swap|switch|reverse|exchange|flip) (?:the )?(?:(?:x (?:and|&) y |x[/-]y |y[/-]x )?axes|x (?:and|with|&) y|y (?:and|with|&) x|x[/-]y|y[/-]x)$/.test(
        q,
      )
    )
      return { swap: true, note: 'Swapped X and Y.' }
    const draw = q.replace(
      /^(?:(?:change|set|switch|make|convert|turn|use|draw|show|display|plot|render|redraw) )?(?:(?:it|this|that|the (?:selected )?(?:graph|plot|chart|histogram)) )?(?:(?:into|to|as|with) )?(?:an? |the )?/,
      '',
    )
    if ((m = draw.match(/^(auto(?:matic)?|\d{1,5}) (?:equal(?:ly spaced)? )?bins?$/))) {
      const bins = m[1].startsWith('auto') ? 0 : +m[1]
      return setup(
        { bins },
        bins ? 'Histogram with ' + bins + ' bins.' : 'Automatic histogram bins.',
        'hist',
      )
    }
    if (
      (m = draw.match(
        /^(?:(?:histogram|y[ -]?axis|vertical scale) (?:as |to )?)?(counts?|percent(?:ages?)?|fractions?|density)(?: (?:per bin|on (?:the )?y[ -]?axis|instead of (?:counts?|percent|density)))?$/,
      ))
    ) {
      const mode = ['count', 'percent', 'fraction', 'density'].find((k) => m[1].startsWith(k))
      return setup({ binMode: mode }, 'Histogram scale · ' + cap(mode) + '.', 'hist')
    }
    if (
      (m = draw.match(
        /^(?:a |an )?(scatter|scatter ?plot|lines? (?:and|with|\+|&) (?:points|markers)|lines? only|points? only|smooth(?:ed)? lines?|steps?|lollipops?|stems?|area|lines?|points)(?: (?:plot|graph|chart))?$/,
      ))
    ) {
      const label = m[1]
      const mark = /^line.*(?:points|markers)/.test(label)
        ? 'linepoints'
        : /^line/.test(label)
          ? 'line'
          : /^smooth/.test(label)
            ? 'smooth'
            : /^step/.test(label)
              ? 'step'
              : /^(?:lollipop|stem)/.test(label)
                ? 'stem'
                : label === 'area'
                  ? 'area'
                  : 'points'
      const name = {
        line: 'Lines',
        linepoints: 'Lines and points',
        smooth: 'Smooth line',
        step: 'Steps',
        stem: 'Lollipop',
        area: 'Area',
        points: 'Scatter',
      }[mark]
      return setup({ mark }, name + ' · XY graph.', 'xy')
    }
    if (
      (m = draw.match(
        /^(horizontal|100 ?% stacked|percent stacked|grouped|stacked) bars?(?: (?:chart|plot|graph))?$/,
      ))
    ) {
      const barMode = { horizontal: 'horizontal', grouped: 'bar', stacked: 'stack' }[m[1]] || 'percent'
      return setup({ barMode }, cap(m[1]) + ' bars.', 'bars')
    }
    if ((m = draw.match(/^(doughnut|donut|pie)(?: (?:chart|graph|plot))?$/)))
      return setup({ donut: m[1] !== 'pie' }, cap(m[1]) + ' chart.', 'pie')
    if (
      (m = q.match(
        /^(?:show|display|add|include|hide|remove|omit) (?:the )?(?:individual|raw|underlying) (?:data )?(?:values?|observations?|points?|data)$/,
      ))
    ) {
      const showData = /^(?:show|display|add|include)/.test(q)
      return setup(
        { showData },
        showData ? 'Show individual observations.' : 'Hide individual observations.',
      )
    }
    if (/^(?:remove|hide|no|omit) (?:the )?error bars?$/.test(q))
      return setup({ error: 'none' }, 'Mean only, without error bars.')
    if (
      (m = draw.match(
        /^(?:error bars? (?:to |as |showing |of |with |for )?)?(?:(\d+(?:\.\d+)?)\s*% )?(sd|sem|ci|iqr|standard deviation|standard error(?: of the mean)?|confidence (?:level|intervals?)|interquartile range)(?: (?:for |as )?(?:the )?error bars?)?$/,
      ))
    ) {
      const error = /^(?:sd|standard deviation)/.test(m[2])
        ? 'sd'
        : /^(?:sem|standard error)/.test(m[2])
          ? 'sem'
          : /^(?:iqr|interquartile)/.test(m[2])
            ? 'iqr'
            : 'ci'
      if (m[1] && error !== 'ci') return null
      if (m[1]) return setup({ confidence: +m[1] / 100 }, m[1] + '% confidence interval.')
      return setup(
        { error },
        {
          sd: 'Mean ± SD.',
          sem: 'Mean ± SEM.',
          iqr: 'Median and interquartile range.',
          ci: 'Mean and confidence interval.',
        }[error],
      )
    }
    if (
      (m = q.match(
        /^(?:hide|remove|disable|turn off|no|show|restore|enable|add|turn on) (?:the )?(?:(?:chart|plot|graph) )?(grid(?: ?lines)?|legend|title|[xy][ -]?axis (?:title|label))$/,
      ))
    ) {
      const show = /^(?:show|restore|enable|add|turn on)/.test(q),
        name = m[1]
      const note = (show ? 'Show ' : 'Hide ') + name + '.'
      if (name === 'title') return style({ showTitle: show }, note)
      if (name.endsWith('title') || name.endsWith('label'))
        return show
          ? style({}, 'Restore the original ' + name + '.', [name[0]])
          : style({ [name[0]]: '' }, note)
      return name === 'legend'
        ? style({ legend: show ? 'bottom' : 'none' }, note)
        : style({ grid: show ? 'major' : 'none' }, note)
    }
    if (
      (m = q.match(
        /^(?:(?:move|set|place|put|show|position|bring) )?(?:the )?(?:(?:graph|plot|chart) )?legend (?:(?:on |at |to |in )*(?:the )?)(bottom|right|top|inside|auto|automatic)(?: (?:the )?(?:chart|plot|graph))?$/,
      ))
    )
      return style({ legend: m[1] === 'automatic' ? 'auto' : m[1] }, 'Legend · ' + cap(m[1]) + '.')
    if (
      (m = draw.match(/^(major|vertical|dotted|both|horizontal and vertical|horizontal) grid(?: ?lines)?$/))
    )
      return style(
        { grid: m[1] === 'horizontal and vertical' ? 'both' : m[1] === 'horizontal' ? 'major' : m[1] },
        'Grid · ' + cap(m[1]) + '.',
      )
    if (
      (m = draw.match(
        /^(?:a )?(landscape|classic|wide|square|portrait|strip)(?: (?:graph|chart|plot|format|aspect ratio))?$/,
      )) &&
      draw !== q
    )
      return style({ ratio: m[1] }, 'Graph shape · ' + cap(m[1]) + '.')
    if ((m = draw.match(/^(solid|outline|outlined|tint|tinted) (?:bars?|fill)$/)))
      return style({ fill: m[1].replace(/^(outline)d$|^(tint)ed$/, '$1$2') }, cap(m[1]) + ' fill.')
    if (
      (m = draw.match(
        /^(circles?|squares?|diamonds?|triangles?|plus|cross(?:es)?|down|no) (?:markers?|symbols?)$/,
      ))
    )
      return style(
        {
          symbol:
            m[1] === 'no'
              ? 'none'
              : m[1] === 'plus'
                ? 'plus'
                : m[1].replace(/^crosses$/, 'cross').replace(/([a-rt-z])s$/, '$1'),
        },
        cap(m[1]) + ' markers.',
      )
    if (
      (m = q.match(
        /^(?:set |change |make |use )?(?:the )?(?:(?:chart|plot|graph) )?(title |axis |label )?(?:font|text|label|type)? ?size (?:to |of )?(\d+(?:\.\d+)?)(?: ?px)?$/,
      ))
    )
      return style(
        { [m[1] === 'title ' ? 'titleSize' : 'size']: +m[2] },
        (m[1] === 'title ' ? 'Title' : 'Text') + ' size · ' + m[2] + ' px.',
      )
    if (
      (m = q.match(
        /^(?:set |make |change |switch |use )?(?:the )?([xy])(?:[ -]?axis| scale)? (?:to |on |a )*(linear|log(?:arithmic|10|2)?|square root|sqrt|symlog|asinh|logit)(?: scale)?$/,
      )) ||
      ((m = draw.match(
        /^(linear|log(?:arithmic|10|2)?|square root|sqrt|symlog|asinh|logit)(?: scale)? (?:on |for )?(?:the )?([xy])(?:[ -]?axis)?$/,
      )) &&
        (m = [m[0], m[2], m[1]]))
    ) {
      const scale = m[2] === 'square root' ? 'sqrt' : m[2].replace(/^log(?:arithmic|10)$/, 'log')
      return style({ [m[1] + 'Scale']: scale }, m[1].toUpperCase() + ' scale · ' + scale + '.')
    }
    if (
      (m = q.match(
        /^(?:(?:set|change|limit|scale|zoom) )?(?:the )?([xy])(?:[ -]?axis)?(?: (?:limits?|range))? (?:from |to |between )?([−+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*(?:to|and|through|…|–|—)\s*([−+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)$/,
      ))
    ) {
      const start = Number(m[2].replace('−', '-')),
        end = Number(m[3].replace('−', '-'))
      return style(
        { [m[1] + 'Min']: start, [m[1] + 'Max']: end },
        m[1].toUpperCase() + ' range · ' + start + ' to ' + end + '.',
      )
    }
    if (
      (m = q.match(
        /^(?:reset|auto[ -]?scale|restore) (?:the )?([xy])(?:[ -]?axis)?(?: (?:limits?|range))?$/,
      ))
    )
      return style({}, 'Automatic ' + m[1].toUpperCase() + ' range.', [
        m[1] + 'Min',
        m[1] + 'Max',
        m[1] + 'Step',
      ])
    if ((m = q.match(/^(?:invert|reverse) (?:the )?([xy])[ -]?axis$/)))
      return {
        invert: 'invert' + m[1].toUpperCase(),
        note: 'Reversed the ' + m[1].toUpperCase() + ' axis.',
      }
    if (
      (m = raw.match(
        /^(?:label|rename|set|change|title|call) (?:the |this )?(?:graph |chart |plot )?([xy])(?:[ -]?axis)?(?: (?:title|label))?(?: to| as|:)? (.+)$/i,
      )) &&
      (!/^(?:from|between|[\d+.−-]|log|lin|sqrt|axis|range|limits)/i.test(m[2]) ||
        /^(?:label|rename|title|call)/i.test(raw))
    ) {
      const name = quoted(m[2]),
        axis = m[1].toLowerCase()
      if (
        !/^(?:label|rename|title|call)/i.test(raw) &&
        !/ (?:title|label)\b/i.test(raw) &&
        !/^["“‘]/.test(m[2])
      )
        return null
      return style({ [axis]: name }, axis.toUpperCase() + ' label · ' + name)
    }
    if (
      (m = raw.match(
        /^(?:(?:set|change|rename|call|title|name|retitle) (?:the |this )?(?:graph|chart|plot)(?: title)?|(?:set |change |rename )?(?:the )?(?:graph |chart |plot )?title|(?:call|name|rename|title) (?:it|this))(?: to| as|:)? (.+)$/i,
      ))
    ) {
      if (/^(?:set|change) /i.test(raw) && !/\btitle\b/i.test(raw)) return null
      const title = quoted(m[1])
      return style({ title, showTitle: true }, 'Graph title · ' + title)
    }
    if (
      (m = raw.match(
        /^(?:rename|label|call|name) (?:the )?(?:(\w+) )?series(?: (?:#|number )?(\d+))? (?:to |as )?(.+)$/i,
      ))
    ) {
      const series = m[1]?.toLowerCase() || m[2] || 'first',
        name = quoted(m[3])
      return { series, tone: { name }, note: 'Series label · ' + name }
    }
    if (
      (m = q.match(
        /^(?:(?:make|use|change|set|recolou?r|colou?r|paint) )?(?:the )?(?:(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth) )?(series|line|curve|points?|bars?)(?: (?:#|number )?(\d+))?(?: colou?r)? (?:to |in |as )?([a-z]+(?: [a-z]+)?|#[\da-f]{3}(?:[\da-f]{3})?)$/,
      )) ||
      ((m = q.match(
        /^(?:use |apply )?([a-z]+(?: [a-z]+)?|#[\da-f]{3}(?:[\da-f]{3})?) (?:on|for) (?:the )?(?:(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth) )?(series|line|curve|bars?|points?)(?: (?:#|number )?(\d+))?$/,
      )) &&
        (m = [m[0], m[2], m[3], m[4], m[1]]))
    ) {
      const color = StudioAssistant.plotColor(m[4])
      if (color && !(m[1] && m[3]))
        return { series: m[1] || m[3] || 'first', tone: { color }, note: 'Series color · ' + m[4] + '.' }
    }
    return null
  }
  function intent(prompt) {
    const s = String(prompt || '')
      .trim()
      .slice(0, 1600)
      .replace(/[.!?]+$/, '')
      .trim()
    if (
      !s ||
      /^(?:(?:please|now) )?(?:don't|don’t|do not|never|avoid|should|how|why|show me how|what|can i|is|which)\b/i.test(
        s,
      )
    )
      return null
    const safe = s.replace(/"[^"]*"|“[^”]*”|‘[^’]*’/g, (match) => '_'.repeat(match.length))
    const actions = []
    let cursor = 0
    // Keep literal labels, numeric ranges and “lines and points” intact.
    for (const m of safe.matchAll(
      /\s*(?:;|\n+|(?:, ?|\. +|,? (?:and |then |and then ))(?=(?:set|move|make|use|switch|change|show|add|remove|hide|put|label|rename|swap|display|invert|reset|reverse|(?:re)?colou?r|cent(?:er|re)|normali[sz]e|call|title)\s))\s*/gi,
    )) {
      const before = s.slice(cursor, m.index).trim().replace(/,$/, '')
      if (!before || /^(?:please|then|also|now|can you|could you|would you)(?: please)?$/i.test(before))
        continue
      const step = clause(before)
      if (!step || actions.length >= 5) return null
      actions.push(step)
      cursor = m.index + m[0].length
    }
    const last = clause(s.slice(cursor))
    return last ? [...actions, last] : null
  }
  function swapLabels(s) {
    check(
      !s.annotations?.length &&
        (!s.secondAxis || s.secondAxis === 'none') &&
        !s.tones?.some((t) => t.axis === 'right' || t.name),
      'This graph has custom annotations, series names or a second axis. Check these in Data Lab before swapping axes.',
    )
    const swap = (x, y) => {
      const first = s[x],
        second = s[y]
      delete s[x]
      delete s[y]
      if (second !== undefined) s[x] = second
      if (first !== undefined) s[y] = first
    }
    for (const k of [
      '',
      'Digits',
      'Format',
      'Prefix',
      'Suffix',
      'OnlyTicks',
      'Min',
      'Max',
      'Zero',
      'Step',
      'Ticks',
      'Scale',
    ])
      swap('x' + k, 'y' + k)
    swap('invertX', 'invertY')
    for (const k of ['axisBreaks', 'references', 'extraTicks'])
      if (s[k])
        s[k] = s[k].map((a) => ({ ...a, axis: a.axis === 'x' ? 'y' : a.axis === 'y' ? 'x' : a.axis }))
    return ScienceData.style(s)
  }
  function plan(chart, steps, sheet, catalog) {
    check(chart?.type === 'scientific' && chart.plot, 'Choose a scientific graph or preview one in chat.')
    const link = chart.link,
      linked = sheet && link?.sheet === sheet.id
    const method = link?.method
    const procedure = catalog?.methods.find((m) => m.id === method)
    const changing = steps.some((a) => a.swap || a.settings)
    let options = linked ? { ...Worksheets.linkedOptions(sheet, link) } : {}
    if (changing) {
      check(
        linked,
        'This change needs a graph linked to its source worksheet. The original graph is unchanged.',
      )
      check(procedure, 'Open Data Lab to choose a supported method for this graph.')
      check(
        link.revision === sheet.revision,
        'Refresh the graph from the current worksheet before revising it.',
      )
    }
    let s = { ...chart.style }
    const notes = []
    for (const a of steps) {
      if (a.angular) {
        const d = chart.plot.direction
        check(d, 'Select a circular statistics graph.')
        if (a.values.directionMean) check(d.mean != null, 'A zero resultant has no mean direction.')
        if (a.values.directionArc)
          check(d.offsets, 'Calculate a stable mean interval before displaying its arc.')
        if (a.values.directionMarks) check(d.readings, 'Individual marks need up to 2,000 readings.')
      }
      if (a.vector)
        check(
          chart.plot.series.some((v) => v.shape === 'vectors'),
          'Choose a vector field to edit the arrows.',
        )
      let note = a.note
      if (a.swap) {
        check(
          method === 'xy' && !options.facet,
          'Swap axes on a two-column XY graph. Other analyses need their input roles checked in Data Lab.',
        )
        const cols = options.columns || sheet.headers.map((_, i) => i)
        check(cols.length === 2, 'Choose one X and one Y column before swapping axes.')
        options.columns = [cols[1], cols[0]]
        s = swapLabels(s)
      } else if (a.settings) {
        const patch = { ...a.settings }
        if (a.targetUnit && (options.angleUnit || 'deg') !== a.targetUnit)
          patch.angleTarget *= a.targetUnit === 'rad' ? 180 / Math.PI : Math.PI / 180
        check(
          !a.method || a.method === method,
          'That setting belongs to ' +
            ({
              hist: 'a histogram',
              direction_stats: 'a circular statistics graph',
              xy: 'an XY graph',
              pie: 'a pie or donut chart',
              bars: 'a grouped bar chart',
            }[a.method] || 'another graph') +
            '. Choose a matching graph or plot one from the worksheet.',
        )
        if (patch.confidence != null && procedure.controls?.includes('error')) patch.error = 'ci'
        for (const [key, value] of Object.entries(patch)) {
          const def = catalog.controls?.[key]
          check(
            procedure.controls?.includes(key) && def,
            procedure.title + ' does not offer that setting. Check the calculation in Data Lab.',
          )
          if (def.type === 'number')
            check(
              Number.isFinite(value) &&
                value >= def.min &&
                value <= def.max &&
                (def.step !== 1 || Number.isInteger(value)),
              key === 'bins'
                ? 'Use 1 to 500 bins, or ask for automatic bins.'
                : 'Choose a confidence level between 50% and 99.999%.',
            )
          else if (def.type === 'select')
            check(
              def.choices.some(([v]) => v === value),
              'Choose a valid ' + def.label + ' setting.',
            )
          else
            check(
              def.type === 'check' && typeof value === 'boolean',
              'Choose a valid ' + def.label + ' setting.',
            )
        }
        options = { ...options, ...patch }
        if (patch.binMode && s.y != null) {
          // A manual frequency label could misrepresent the new normalization.
          delete s.y
          note += ' Restored the calculated Y label.'
        }
      } else if (a.tone) {
        const paints = [...new Set(chart.plot.series.filter((g) => g.shape !== 'link').map((g) => g.paint))]
        const i = /^\d+$/.test(a.series) ? Number(a.series) - 1 : ordinals.indexOf(a.series)
        const paint = paints[i]
        check(
          Number.isSafeInteger(paint) && paint >= 0 && paint < 384,
          'Choose a series number from 1 to ' + paints.length + '.',
        )
        const name =
          s.tones?.[paint]?.name ||
          chart.plot.series.find((v) => v.paint === paint)?.name ||
          'Series ' + (i + 1)
        const tones = Array.from({ length: Math.max(s.tones?.length || 0, paint + 1) }, (_, k) => ({
          ...s.tones?.[k],
        }))
        tones[paint] = { ...tones[paint], ...a.tone }
        s = ScienceData.styleChange(s, { values: { tones } })
        note = 'Series ' + (i + 1) + ' · ' + name + ' → ' + (a.tone.color || a.tone.name)
      } else if (a.invert) s = ScienceData.styleChange(s, { values: { [a.invert]: !s[a.invert] } })
      else {
        check(
          !Object.keys(a.values).some((k) => typeof a.values[k] === 'string' && a.values[k].length > 120),
          'Keep graph labels to 120 characters or fewer.',
        )
        s = ScienceData.styleChange(s, a)
      }
      notes.push(note)
    }
    const columns = (options.columns || sheet?.headers.map((_, i) => i) || []).map((k) =>
      typeof k === 'number' ? sheet.headers[k] : k,
    )
    return { notes, style: s, changing, method, options, columns, index: link?.index || 0 }
  }
  function command(id, layer, board, change) {
    const base = { id, board, dryRun: true }
    const style = change.style
    return change.changing
      ? {
          name: 'analyze_figure',
          arguments: {
            ...base,
            sheet: layer.chart.link.sheet,
            method: change.method,
            options: change.options,
            outputs: [{ target: layer.id, kind: 'plot', index: change.index, style, replaceStyle: true }],
          },
        }
      : {
          name: 'edit_figure',
          arguments: {
            ...base,
            commands: [{ op: 'chartStyle', ids: [layer.id], options: { replace: true, values: style } }],
          },
        }
  }
  async function apply(chart, change, sheet, analyze) {
    let output
    if (change.changing) {
      const { method, options, index, style } = change
      const result = await analyze({ method, options, table: Worksheets.contents(sheet) })
      output = ScienceData.linked(sheet, result, index, 'plot', options, style)
    } else output = ScienceData.chart({ ...chart, style: change.style })
    ScientificDrawing.render(output)
    return output
  }
  // An update preserves the layer identity, width and any free scaling when
  // the aspect ratio did not change. It never writes to the source sheet.
  function replace(layer, chart) {
    const [w, h] = ScienceData.sizes(chart),
      [ow, oh] = ScienceData.sizes(layer.chart)
    return { ...layer, chart, ...(ow * h === oh * w ? {} : { h: (layer.w * h) / w }) }
  }
  return Object.freeze({ intent, plan, command, apply, replace })
})()
