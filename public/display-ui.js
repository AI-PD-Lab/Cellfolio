// Sidebar controls for non-Cartesian graphs. Keep each graph's controls specific
// to its display, without exposing irrelevant axis or line options.
const DisplayUI = (() => {
  function spectrum(tools, key = 'diverge', legend = true) {
    const { both, check, num, picker, select } = tools
    return (
      select(
        'heat',
        'Color palette',
        [
          ['diverge', 'Blue · white · red'],
          ['sequential', 'Blues'],
          ['viridis', 'Viridis'],
          ['fire', 'Fire'],
          ['gray', 'Grayscale'],
          ['icefire', 'Ice and fire'],
          ['magma', 'Magma'],
          ['cividis', 'Cividis'],
          ['night', 'Night'],
          ['ember', 'Ember'],
          ['mono', 'Dark to white'],
          ['negative', 'White to dark'],
        ],
        key,
      ) +
      both(num('heatMin', 'Low value', ''), num('heatMax', 'High value', '')) +
      both(
        picker('low', 'Low', MatrixPlots.palettes[key][0]),
        picker('high', 'High', MatrixPlots.palettes[key].at(-1)),
      ) +
      check('reverseRamp', 'Reverse colors') +
      (legend ? check('colorKey', 'Show color scale', true) : '')
    )
  }
  function matrix(c, tools) {
    const {
      section,
      both,
      help,
      num,
      picker,
      select,
      check,
      theme,
      legend,
      labels,
      ratio,
      appearance,
      numbers,
      lines,
      reset,
      labelsMode,
    } = tools
    const p = c.plot,
      s = c.style || {},
      t = p.series[0].shape
    const tree = t === 'treeGrid',
      distance = t === 'distanceGrid',
      dot = t === 'dotGrid',
      corr = t === 'corrGrid'
    const pairs = t === 'pairHist',
      profile = t === 'profileLimits'
    const solo = t === 'rowTree' || t === 'colTree'
    const end =
      section('Titles and text', labels) + section('Numbers', numbers) + section('Page', appearance) + reset
    const marker =
      both(
        select('symbol', 'Symbol', ScienceData.markers, 'circle'),
        num('dot', 'Point radius', 4.1, 0.25, 18, 0.1),
      ) + check('hollow', 'Open symbols')
    const entry = (tool) => p.series.some((k) => k.shape === tool)
    const grid = select(
      'grid',
      'Grid',
      [
        ['major', 'Major'],
        ['none', 'Hidden'],
      ],
      'major',
    )
    const strength = both(
      num('treeSize', 'Tree size', 1, 0.25, 2.4, 0.05),
      num('treeWeight', 'Line', 1.4, 0.1, 8, 0.1),
    )
    const branchColors = check('clusterBands', 'Show clusters', true)
    const significance =
      check('filterTests', 'Hide nonsignificant pairs') +
      num('testAlpha', 'Significance threshold', 0.05, 0.000001, 1, 0.005)
    if (solo)
      return (
        section(
          'Dendrogram',
          theme +
            ratio +
            num('treeWeight', 'Line width', 1.4, 0.1, 8, 0.1) +
            check('horizontal', 'Horizontal orientation', true) +
            check('labels', 'Leaf labels', true) +
            check('scaleLabels', 'Linkage distances', true) +
            branchColors +
            grid,
          true,
        ) + end
      )
    if (pairs)
      return (
        section(
          'Panels',
          theme +
            legend +
            ratio +
            num('tileGap', 'Spacing', 3, 0, 16, 0.5) +
            marker +
            check('showPairP', 'Show adjusted p values', true) +
            significance,
          true,
        ) +
        section('Correlations', spectrum(tools, s.heat || 'diverge', false)) +
        section('Groups', lines) +
        end
      )
    if (profile)
      return (
        section(
          'Profiles',
          theme +
            legend +
            ratio +
            num('weight', 'Line width', 2.3, 0.1, 10, 0.1) +
            check('profilePoints', 'Show points') +
            marker +
            grid +
            num('gridLevels', 'Divisions', 4, 2, 16, 1) +
            check('labels', 'Column names', true) +
            check('scaleLabels', 'Axis limits', true),
          true,
        ) +
        section('Groups', lines) +
        end
      )
    return (
      section(
        'Matrix',
        theme +
          ratio +
          (tree
            ? (entry('rowTree') ? check('rowTree', 'Row dendrogram', true) : '') +
              (entry('colTree') ? check('colTree', 'Column dendrogram', true) : '') +
              strength +
              branchColors +
              help('Choose the number of clusters in Setup to color branches and groups.')
            : '') +
          (corr || distance
            ? select(
                'triangle',
                'Show',
                [
                  ['full', 'Entire matrix'],
                  ['upper', 'Upper triangle'],
                  ['lower', 'Lower triangle'],
                ],
                'full',
              ) +
              select(
                'matrixView',
                'Display',
                [
                  ...(corr ? [['mixed', 'Numbers and dots']] : []),
                  ['tiles', 'Tiles'],
                  ['dots', 'Dots'],
                  ['text', 'Numbers'],
                ],
                corr ? 'mixed' : 'tiles',
              ) +
              check('noDiagonal', 'Hide diagonal')
            : '') +
          check('squareCells', 'Square cells', distance || corr) +
          num('tileGap', 'Cell spacing', 0.9, 0, 16, 0.1) +
          (dot || corr || distance
            ? both(
                select('symbol', 'Dot shape', ScienceData.markers.slice(0, -1), 'circle'),
                num('dotScale', 'Relative size', 1, 0.1, 1.2, 0.05),
              ) +
              check('hollow', 'Open symbols') +
              grid
            : '') +
          check('heatValues', 'Show values') +
          (corr
            ? check('matrixStars', 'Significance stars') +
              significance +
              help(
                'One to four stars mark p below 0.05, 0.01, 0.001 and 0.0001. Values use the correction in Setup.',
              )
            : '') +
          labelsMode +
          both(check('hideX', 'Hide columns'), check('hideY', 'Hide rows')),
        true,
      ) +
      section('Color scale', spectrum(tools, s.heat || (distance ? 'viridis' : 'diverge')), true) +
      end
    )
  }
  function flow(c, tools) {
    const {
      section,
      both,
      help,
      num,
      picker,
      select,
      check,
      theme,
      legend,
      labels,
      ratio,
      appearance,
      numbers,
      lines,
      reset,
    } = tools
    const s = c.style || {},
      p = c.plot
    const type = p.series[0].shape
    const river = type === 'riverNode',
      arc = type === 'nodeArc',
      net = type === 'nodeMap',
      chord = type === 'nodeChord'
    const venn = type === 'setVenn',
      upset = type === 'setColumns',
      raw = type === 'mosaicRaw',
      mosaic = type === 'mosaicResid' || raw
    let controls = theme + ratio
    if (!venn)
      controls += check(
        'values',
        net || arc ? 'Show edge weights' : upset ? 'Intersection counts' : 'Show counts',
        upset,
      )
    if (!raw)
      controls += check(
        'labels',
        upset ? 'Show size title' : mosaic ? 'Show categories' : 'Show names',
        true,
      )
    let extra = ''
    if (raw) controls += legend
    if (venn || river || chord) {
      controls += select(
        'fill',
        'Fill',
        [
          ['', 'Automatic'],
          ['solid', 'Solid'],
          ['tint', 'Tint'],
          ['outline', 'Outline'],
        ],
        '',
      )
    }
    if (!mosaic && !upset)
      controls += num(
        'flowTint',
        venn ? 'Color strength' : 'Link color strength',
        venn ? 0.28 : chord ? 0.56 : river ? 0.46 : 0.69,
        0.02,
        1,
        0.02,
      )
    if (venn || upset) {
      controls += check('setTotals', 'Set totals', upset)
      if (upset)
        controls +=
          num('barWidth', 'Bar width', 0.7, 0.1, 1, 0.02) + check('colorByPoint', 'Color by intersection')
      else
        controls +=
          num('weight', 'Outline width', 1.8, 0.1, 10, 0.1) +
          help('Numbers are exclusive counts. Circle areas do not represent set sizes.')
    } else if (mosaic) {
      controls += num('tileGap', 'Spacing', 3, 0, 16, 0.5)
      extra = raw
        ? section('Series', lines)
        : section('Residuals', spectrum(tools, s.heat || 'diverge'), true)
    } else {
      const orient = select(
        'flowColor',
        'Link color',
        [
          ['source', 'Source'],
          ['target', 'Target'],
          ['neutral', 'Neutral'],
          ['mix', 'Both endpoints'],
        ],
        'source',
      )
      let edges =
        orient + num('curvature', 'Curvature', chord ? 0.88 : river ? 0.52 : arc ? 0.91 : 0, 0, 1, 0.01)
      if (river)
        edges += both(num('nodeWidth', 'Node width', 15, 1, 60), num('nodeGap', 'Spacing', 17, 0, 80))
      if (chord)
        edges +=
          num('nodeWidth', 'Outer band', 13, 1, 60) +
          num('padAngle', 'Gap (°)', 2, 0, 12, 0.1) +
          num('startAngle', 'Rotation (°)', 0, -360, 360, 1) +
          check('clockwise', 'Clockwise', true)
      if (arc || net) {
        edges +=
          both(
            num('weight', 'Line width', 3, 0.1, 10, 0.1),
            num('nodeRadius', 'Radius', arc ? 10 : 17, 1, 55, 0.5),
          ) +
          select('pattern', 'Line', ['solid', 'dash', 'dot'], 'solid') +
          check('hollow', 'Open nodes') +
          (net ? check('equal', 'Preserve layout proportions', !!p.equal) : '')
        if (p.series[1].points.some((v) => v[3])) edges += check('arrows', 'Show arrowheads', true)
      }
      extra = section('Connections', edges, true)
    }
    const names = new Map()
    const first = p.series[0]
    if (river)
      for (const v of first.labels) {
        if (v && !names.has(v)) names.set(v, names.size)
      }
    else if (arc || net || chord)
      for (const [i, v] of first.points.entries()) {
        const title = 'Group ' + (v[3] + 1)
        if (!names.has(title)) names.set(title, v[3])
      }
    else if (venn || upset) p.categories.forEach((v, i) => names.set(v, i))
    if (names.size) {
      const palette = ScienceData.paints[s.palette || 'orchard']
      extra += section(
        'Colors',
        Array.from(names, ([name, i]) =>
          LabUI.field(
            'tone.' + i + '.color',
            name,
            s.tones?.[i]?.color || palette[i % palette.length],
            'color',
          ),
        ).join(''),
      )
    }
    return (
      section('Graph', controls, true) +
      extra +
      section('Titles and text', labels) +
      section('Numbers', numbers) +
      section('Page', appearance) +
      reset
    )
  }
  function spatial(c, tools) {
    const {
      section,
      both,
      help,
      num,
      picker,
      select,
      check,
      theme,
      legend,
      labels,
      ratio,
      appearance,
      numbers,
      lines,
      reset,
      txt,
    } = tools
    const p = c.plot,
      s = c.style || {},
      t = p.series[0].shape
    const field = SpecialPlots.kind(t) === 'field',
      contour = t === 'contourBands',
      mesh = t === 'meshXYZ',
      bars = t === 'columnXYZ'
    const ridges = t === 'ridgeXYZ',
      arrow = t === 'arrowXYZ',
      path = t === 'trackXYZ',
      mapped = t === 'colorXYZ',
      scatter = t === 'pointXYZ' || mapped,
      track = path || scatter
    const valueColor =
      mapped || field || s.spaceColor === 'value' || (!s.spaceColor && (mesh || bars || arrow))
    let setup = theme + ratio,
      extra = ''
    const point = (size) =>
      both(
        select('symbol', 'Symbol', ScienceData.markers, 'circle'),
        num('dot', 'Radius', size, 0.25, 18, 0.25),
      ) + check('hollow', 'Open markers')
    const line = both(
      num('weight', 'Width', 2.3, 0.1, 10, 0.1),
      select('pattern', 'Line', ['solid', 'dash', 'dot'], 'solid'),
    )
    if (!field) {
      setup =
        both(
          num('azimuth', 'Azimuth (°)', 34, -360, 360, 1),
          num('elevation', 'Elevation (°)', 28, 5, 85, 1),
        ) +
        num('height3d', 'Relative height', 0.76, 0.15, 3, 0.01) +
        check('spaceWalls', 'Back planes', true) +
        help('Drag the graph to rotate it. Double-click to reset the view.') +
        setup +
        (mapped
          ? ''
          : select(
              'spaceColor',
              'Color by',
              [
                ['value', arrow ? 'Magnitude' : ridges ? 'Trace maximum' : 'Height'],
                ['series', bars ? 'X category' : mesh || arrow ? 'Single color' : 'Series'],
              ],
              mesh || bars || arrow ? 'value' : 'series',
            ))
      if (track && !valueColor) setup += legend
      if (mesh || bars || ridges) {
        extra += select(
          'fill',
          'Fill',
          [
            ['solid', 'Solid'],
            ...(ridges ? [['tint', 'Pastel']] : []),
            ['outline', ridges ? 'Line only' : 'Wireframe'],
          ],
          ridges ? 'tint' : 'solid',
        )
        if (mesh) extra += check('meshEdges', 'Show mesh edges', true)
        if (mesh || bars) extra += num('meshWeight', 'Edge width', mesh ? 0.55 : 0.62, 0.1, 6, 0.05)
        if (bars)
          extra += num('barWidth', 'Column width', 0.72, 0.1, 1, 0.01) + check('values', 'Label heights')
        if (ridges) extra += line
      }
      if (arrow)
        extra += both(
          num('weight', 'Line width', 2.3, 0.1, 10, 0.1),
          num('dot', 'Head size', 4.1, 0.25, 18, 0.25),
        )
      if (path) extra += line + check('profilePoints', 'Show points')
      if (track) {
        if (!path || s.profilePoints) extra += point(4.1)
        if (p.series.some((a) => a.labels?.length)) extra += check('labels', 'Point names')
        extra += check('dropLines', 'Project to floor')
      }
    } else if (contour) {
      extra =
        select(
          'fill',
          'Bands',
          [
            ['solid', 'Solid'],
            ['outline', 'Lines only'],
          ],
          'solid',
        ) +
        check('meshEdges', 'Show isolines', true) +
        both(
          num('weight', 'Width', 1.1, 0.1, 10, 0.1),
          select('pattern', 'Line', ['solid', 'dash', 'dot'], 'solid'),
        )
      if (p.series.some((a) => a.shape === 'fieldSites'))
        extra +=
          check('fieldPoints', 'Show sampled locations') +
          (s.fieldPoints ? point(2) + picker('accent', 'Points', '#202d46') : '')
    } else extra = num('binGap', 'Gap between bins', 0.45, 0, 8, 0.05) + check('values', 'Show values')
    const controls =
      select(
        'grid',
        'Grid',
        [
          ['none', 'Off'],
          ['major', 'Major'],
          ['dotted', 'Dotted'],
        ],
        field ? 'none' : 'major',
      ) +
      select(
        'frame',
        'Axes',
        field
          ? [
              ['left', 'Bottom and left'],
              ['box', 'Box'],
              ['none', 'No lines'],
            ]
          : [
              ['left', 'Show lines'],
              ['none', 'No lines'],
            ],
        'left',
      ) +
      (field
        ? check('equal', 'Equal axis units') +
          both(check('invertX', 'Reverse X'), check('invertY', 'Reverse Y'))
        : '') +
      both(check('hideX', 'Hide X'), check('hideY', 'Hide Y')) +
      (!field ? check('hideZ', 'Hide Z') : '') +
      num('axisWidth', 'Axis width', 1.55, 0.1, 7, 0.05) +
      picker('lineColor', 'Axis color', '#202d46')
    return (
      section(field ? 'Graph' : '3D view', setup, true) +
      section(field ? (contour ? 'Contours' : 'Bins') : 'Marks', extra, true) +
      (valueColor
        ? section(
            'Color scale',
            (mapped ? txt('rampTitle', 'Scale title', p.series[0].name) : '') +
              spectrum(tools, s.heat || 'viridis'),
            mapped,
          )
        : '') +
      (!field && !bars && !valueColor ? section('Series', lines) : '') +
      section('Axes', controls) +
      section(
        'Titles and text',
        labels +
          txt(
            'z',
            field ? 'Scale title' : 'Z title',
            field || mesh || bars ? p.series[0].name : p.rowLabels?.[0] || 'Z',
          ),
      ) +
      section('Numbers', numbers) +
      section('Page', appearance) +
      reset
    )
  }
  function rotation(el, get, commit) {
    let drag = null,
      request = 0,
      next = null
    const active = () => el.classList.contains('dl-3d') && get()
    const preview = () => {
      request = 0
      const value = active()
      if (!value || !next) return
      try {
        el.innerHTML = ScientificDrawing.svg({ ...value, style: { ...value.style, ...next } })
      } catch {}
    }
    const turn = (a, b) => ({
      azimuth: Math.round(((((a + 5400 + 180) % 360) + 360) % 360) - 180),
      elevation: Math.max(5, Math.min(85, Math.round(b))),
    })
    const clear = () => {
      if (request) cancelAnimationFrame(request)
      request = 0
      drag = null
      next = null
      el.classList.remove('dl-turn')
    }
    el.addEventListener('pointerdown', (e) => {
      const v = active()
      if (!v || e.button !== 0 || drag || !e.isPrimary) return
      e.preventDefault()
      el.focus({ preventScroll: true })
      drag = {
        x: e.clientX,
        y: e.clientY,
        a: v.style.azimuth ?? 34,
        b: v.style.elevation ?? 28,
        id: e.pointerId,
      }
      el.setPointerCapture(e.pointerId)
      el.classList.add('dl-turn')
    })
    el.addEventListener('pointermove', (e) => {
      if (!drag || drag.id !== e.pointerId) return
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y
      if (!next && Math.hypot(dx, dy) < 3) return
      next = turn(drag.a + dx * 0.5, drag.b - dy * 0.3)
      if (!request) request = requestAnimationFrame(preview)
    })
    el.addEventListener('pointerup', (e) => {
      if (!drag || drag.id !== e.pointerId) return
      const change = next
      clear()
      if (change && active()) commit(change)
    })
    el.addEventListener('lostpointercapture', () => {
      if (!drag) return
      clear()
      if (active()) el.innerHTML = ScientificDrawing.svg(get())
    })
    el.addEventListener('dblclick', () => {
      if (active()) commit(turn(34, 28))
    })
    el.addEventListener('keydown', (e) => {
      const v = active()
      if (!v || e.metaKey || e.ctrlKey || e.altKey || drag) return
      const delta = e.shiftKey ? 15 : 3
      const step = {
        ArrowUp: [0, delta],
        ArrowDown: [0, -delta],
        ArrowLeft: [-delta, 0],
        ArrowRight: [delta, 0],
        Home: [0, 0],
      }[e.key]
      if (step) {
        e.stopPropagation()
        e.preventDefault()
        commit(
          e.key === 'Home'
            ? turn(34, 28)
            : turn((v.style.azimuth ?? 34) + step[0], (v.style.elevation ?? 28) + step[1]),
        )
      }
    })
  }
  function forest(c, tools) {
    const {
      section,
      both,
      theme,
      ratio,
      appearance,
      numbers,
      labels,
      num,
      picker,
      txt,
      select,
      check,
      reset,
    } = tools
    const first = c.plot.series[0]
    const reference = first.points[0][5] ? 1 : 0
    return (
      section(
        'Forest plot',
        theme +
          ratio +
          check('forestValues', 'Show interval column', true) +
          (c.style?.forestValues === false
            ? ''
            : txt('forestHeading', 'Interval heading', c.plot.rowLabels?.[0] || 'Estimate [interval]')) +
          (c.plot.hideWeights ? '' : check('forestWeights', 'Show weights', true)) +
          check('forestBands', 'Shade alternate rows', true),
        true,
      ) +
      section(
        'Estimates',
        both(
          select('symbol', 'Symbol', ScienceData.markers, 'square'),
          num('dot', 'Radius', 7.4, 0.25, 18, 0.25),
        ) +
          both(picker('accent', 'Estimates', '#2469b5'), picker('high', 'Summary', '#138669')) +
          num('weight', 'Line width', 1.55, 0.1, 10, 0.05) +
          (c.plot.hideWeights ? '' : check('forestArea', 'Scale area by weight', true)) +
          check('forestCaps', 'End caps', true) +
          check('hollow', 'Open markers'),
        true,
      ) +
      section(
        'Axis',
        check('forestNull', 'Reference line', true) +
          (c.style?.forestNull === false ? '' : num('forestReference', 'Reference', reference)) +
          both(num('xMin', 'Minimum', ''), num('xMax', 'Maximum', '')) +
          select(
            'grid',
            'Grid',
            [
              ['none', 'None'],
              ['major', 'Major ticks'],
            ],
            'none',
          ) +
          check('invertX', 'Reverse direction') +
          txt('x', 'Axis title', c.plot.x) +
          txt('y', 'Row heading', c.plot.y),
      ) +
      section('Titles and text', labels) +
      section('Numbers', numbers) +
      section('Page', appearance) +
      reset
    )
  }
  function controls(c, tools) {
    if (c.plot.direction) return DirectionPlots.controls(c, tools)
    if (c.plot.series[0].shape === 'forestRows') return forest(c, tools)
    if (['orthographic', 'field'].includes(SpecialPlots.kind(c.plot.series[0].shape)))
      return spatial(c, tools)
    if (['flows', 'sets', 'mosaic'].includes(SpecialPlots.kind(c.plot.series[0].shape)))
      return flow(c, tools)
    if (['matrix', 'pairs', 'profiles'].includes(SpecialPlots.kind(c.plot.series[0].shape)))
      return matrix(c, tools)
    const {
      section,
      both,
      help,
      num,
      picker,
      select,
      check,
      theme,
      legend,
      labels,
      ratio,
      appearance,
      numbers,
      lines,
      reset,
    } = tools
    const s = c.style || {},
      p = c.plot
    const shape = p.series[0].shape
    const radial = SpecialPlots.kind(shape) === 'radial'
    const radar = shape === 'radar',
      triangle = shape === 'ternary',
      rose = shape.startsWith('rose'),
      ring = shape === 'rings' || shape === 'sunburst'
    const dial = shape === 'radialBar',
      waffle = shape === 'waffle',
      funnel = shape === 'stageFunnel'
    const points = radial && !rose,
      paths = points && !triangle && shape !== 'polarDots'
    const layout = (radial && !triangle) || ring
    const chooseFill = radar || rose || !radial
    let content = section(
      'Graph',
      theme +
        legend +
        ratio +
        (chooseFill
          ? select(
              'fill',
              'Fill',
              [
                ['', 'Automatic'],
                ['solid', 'Solid'],
                ['tint', 'Tint'],
                ['outline', 'Outline'],
              ],
              '',
            )
          : '') +
        (points
          ? both(
              select('symbol', 'Symbol', ScienceData.markers, 'circle'),
              num('dot', 'Radius', 4.1, 0.25, 18, 0.1),
            ) + check('hollow', 'Open symbols')
          : '') +
        (paths || rose ? num('weight', 'Line width', 2.3, 0.1, 10, 0.1) : '') +
        (triangle
          ? ''
          : check(
              'values',
              waffle ? 'Show percentages in key' : ring ? 'Show values on arcs' : 'Show values',
              waffle || dial || funnel,
            )) +
        (!waffle && !dial && !funnel
          ? check(
              'labels',
              triangle ? 'Show component names' : radial ? 'Show direction labels' : 'Show labels',
              true,
            )
          : ''),
      true,
    )
    const geometry =
      (layout
        ? num('startAngle', 'Rotation (°)', 0, -360, 360, 1) + check('clockwise', 'Clockwise', true)
        : '') +
      (radar
        ? select(
            'spokeGrid',
            'Grid shape',
            [
              ['polygon', 'Polygon'],
              ['round', 'Circle'],
            ],
            'polygon',
          )
        : '') +
      (radial
        ? both(
            select(
              'grid',
              'Grid',
              [
                ['major', 'Major'],
                ['dotted', 'Dotted'],
                ['none', 'Hidden'],
              ],
              'major',
            ),
            num('gridLevels', 'Divisions', 5, 2, 16, 1),
          )
        : '') +
      ((radial && !triangle) || dial ? num('yMax', 'Maximum', '', 0, 1e100) : '') +
      (radial || dial ? check('scaleLabels', 'Show scale', true) : '') +
      (ring || dial
        ? num('innerRadius', 'Inner radius', dial ? 0.26 : shape === 'sunburst' ? 0.23 : 0.3, 0, 0.9, 0.01)
        : '') +
      (ring || rose ? num('padAngle', 'Angular gap (°)', rose ? 1 : 0, 0, 12, 0.1) : '') +
      (waffle
        ? select(
            'tileShape',
            'Tile shape',
            [
              ['square', 'Square'],
              ['soft', 'Rounded square'],
              ['circle', 'Circle'],
            ],
            'square',
          )
        : '') +
      (!radial && !ring ? num('tileGap', 'Spacing', funnel || dial ? 4 : 2, 0, 16, 0.5) : '') +
      (triangle
        ? help('Each corner represents 100% of one component. The opposite side represents zero.')
        : ring && shape === 'rings'
          ? help('Columns run from the center to the outside. Hiding a category renormalizes each ring.')
          : '')
    if (geometry) content += section(radial ? 'Scale and orientation' : 'Layout', geometry, true)
    return (
      content +
      section('Series', lines) +
      section('Titles and text', labels) +
      section('Numbers', numbers) +
      section('Page', appearance) +
      reset
    )
  }
  function thumbnail(key, { path, dot, a, r, z, k }) {
    const id = key.id
    if (id === 'forest' || id.startsWith('meta'))
      return (
        path('M19 3V24', '#b2b6cb') +
        [
          [11, 5],
          [21, 10],
          [14, 15],
        ]
          .map(([x, y]) => path('M' + (x - 7) + ' ' + y + 'h14', a) + dot(x, y, a, 2.4))
          .join('') +
        path('M10 21L17 18L24 21L17 24Z', z, z)
      )
    if (['color_scatter', 'color_bubble', 'color_3d'].includes(id)) {
      const air = id === 'color_bubble'
      return (
        path('M4 3V24H30', '#adb8cf') +
        [
          [9, 18],
          [13, 13],
          [15, 19],
          [19, 10],
          [24, 13],
          [26, 6],
        ]
          .map(([x, y], j) =>
            dot(x, y, MatrixPlots.palettes.viridis[Math.min(4, j)], air ? 2 + (j % 3) * 0.65 : 2.1),
          )
          .join('') +
        MatrixPlots.palettes.viridis
          .map((v, i) => path('M35 ' + (23 - i * 4) + 'v-4', v, 'none', 3))
          .join('')
      )
    }
    if (['scatter3d', 'trajectory3d', 'ridges3d', 'surface3d', 'bars3d', 'vectors3d'].includes(id)) {
      const plane = path('M6 4V18L23 24L35 16M6 18L18 10L35 16V4M18 10V2', k, 'none', 1)
      if (id === 'scatter3d')
        return (
          plane +
          [
            [12, 14],
            [18, 10],
            [22, 13],
            [25, 8],
            [28, 11],
            [30, 5],
          ]
            .map(([x, y], i) => dot(x, y, i < 3 ? a : z))
            .join('')
        )
      if (id === 'trajectory3d')
        return plane + path('M9 16Q21 23 30 14C31 7 11 8 11 12C13 15 31 12 30 6Q24 1 11 6', r)
      if (id === 'vectors3d')
        return (
          plane + [9, 17, 25].map((x) => path('M' + x + ' 16l6-9m-4 1l4-1l1 4', a, 'none', 1.6)).join('')
        )
      if (id === 'bars3d') return plane + path('M14 15V7M21 19V9M29 15V4', z, 'none', 5)
      if (id === 'ridges3d')
        return (
          plane +
          [0, 1, 2]
            .map((j) =>
              path('M' + (16 - 4 * j) + ' ' + (10 + 3 * j) + 'q3 0 6-7t10 12', [a, z, r][j], 'none', 1.6),
            )
            .join('')
        )
      return (
        plane +
        path('M7 16Q14 15 20 5T34 15L23 22Z', a, '#9AD4DE', 1) +
        path('M12 17Q18 14 22 7T31 17M16 19Q20 11 24 11L27 19', a, 'none', 1)
      )
    }
    if (['hexbin', 'bins2d'].includes(id))
      return [
        [10, 18],
        [15, 11],
        [20, 18],
        [20, 5],
        [25, 11],
        [30, 5],
      ]
        .map(([x, y], i) =>
          id === 'bins2d'
            ? path('M' + (x - 3) + ' ' + (y - 3) + 'h6v6h-6Z', 'none', [a, z, k][i % 3], 0)
            : path('M' + x + ' ' + (y - 4) + 'l4 2v4l-4 2l-4-2v-4Z', 'none', [a, z, k][i % 3], 0),
        )
        .join('')
    if (['contours', 'density_contours'].includes(id))
      return (
        path('M7 13C9 4 25 0 31 5C42 17 4 35 7 13Z', z, '#9AD4DE', 1) +
        path('M12 16Q14 5 26 6Q34 10 20 18Q10 22 12 16Z', a, '#FFFFFF', 1) +
        dot(20, 12, r, 3)
      )
    if (id === 'dual_axis' || id === 'combo')
      return (
        path('M4 3V23H36V3', k, 'none', 1) +
        (id === 'combo'
          ? path('M9 22V15M16 22V11M23 22V9M30 22V6', a, 'none', 5)
          : path('M7 20L16 10L24 8L33 4', a)) +
        path('M7 5L16 12L24 15L33 18', r) +
        dot(7, 5, r) +
        dot(24, 15, r) +
        dot(16, 12, r) +
        dot(33, 18, r)
      )
    if (id === 'venn')
      return (
        dot(15, 9, '#abc8f1', 7) +
        dot(24, 9, '#efa68c', 7) +
        dot(20, 17, '#90d6bc', 7) +
        path('M15 2a7 7 0 1 1-.01 0M24 2a7 7 0 1 1-.01 0M20 10a7 7 0 1 1-.01 0', k, 'none', 1)
      )
    if (id === 'upset')
      return (
        path('M7 16h26', k, 'none', 0.9) +
        path('M10 15V4M17 15V6M24 15V8M31 15V12', a, 'none', 4.6) +
        [10, 17, 24, 31].map((x, i) => dot(x, i % 2 ? 19 : 23, z)).join('') +
        dot(17, 23, z) +
        dot(24, 19, z)
      )
    if (id === 'chord')
      return (
        path('M20 3A10 10 0 1 1 10 13', a, 'none', 3.3) +
        path('M10 13Q10 3 19 3', r, 'none', 3.2) +
        path('M12 11Q19 11 22 21M16 5Q17 12 28 13', z, 'none', 2.1)
      )
    if (id === 'network_map')
      return (
        path('M6 17L15 5L31 8L24 21L6 17M15 5L24 21', k, undefined, 1) +
        dot(6, 17, a, 3) +
        dot(15, 5, a, 3.8) +
        dot(31, 8, r, 3) +
        dot(24, 21, r, 3.6)
      )
    if (id === 'arc_graph')
      return (
        path('M5 22Q14-8 26 22M15 22Q23 3 34 22', z) +
        [5, 15, 26, 34].map((x) => dot(x, 22, a, 2.4)).join('')
      )
    if (id === 'mosaic')
      return (
        path('M6 8H23M6 18H23', a, 'none', 8) +
        path('M26 6H34M26 13H34', r, 'none', 5) +
        path('M26 20H34', z, 'none', 5)
      )
    if (id === 'sankey' || id === 'alluvial')
      return (
        path('M5 6C20 6 18 21 34 21M5 21C20 21 18 7 34 7', '#a6c8ec', 'none', 4) +
        path('M6 8C18 8 21 6 34 6', '#70bdb5', 'none', 5) +
        path('M5 2V12M5 17V25M34 1V12M34 16V25', k, 'none', 2.8)
      )

    if (id === 'cluster_map' || id === 'dot_matrix' || id === 'distance_map' || id === 'correlogram') {
      const tree = id === 'cluster_map'
      const sw = [a, r, z, '#abc8df', '#f3ac9d']
      const part = Array.from({ length: 16 }, (_, i) => {
        const x = 9 + (i % 4) * 6.4,
          y = 5 + Math.floor(i / 4) * 5.5
        if (id === 'dot_matrix' || id === 'correlogram')
          return dot(x, y, sw[(i * 3 + (i % 3)) % 5], ((i % 4) + (i % 3)) * 0.33 + 0.84)
        const col = sw[(i * i + Math.floor(i / 4)) % 5]
        return path('M' + (x - 2) + ' ' + (y - 0.5) + 'h5', col, 'none', 4.3)
      }).join('')
      return (tree ? path('M7 3H4V9H7M7 15H4V20H7M4 6H2V18H4', k, 'none', 1) : '') + part
    }
    if (id === 'scatter_matrix')
      return (
        path('M9 5H17V12H9ZM21 15H29V22H21Z', a, '#C5D7F2') +
        dot(12, 21, z) +
        dot(14, 18, z) +
        dot(16, 16, z) +
        path('M21 5H29V12H21Z', r, '#EE8362')
      )
    if (id === 'parallel_plot')
      return (
        path('M5 3V24M15 3V24M25 3V24M35 3V24', k, 'none', 1) +
        path('M5 6L15 17L25 20L35 11', r) +
        path('M5 13L15 10L25 18L35 4', a) +
        path('M5 20L15 12L25 6L35 16', z)
      )
    if (id === 'biplot')
      return (
        path('M3 13H37M20 2V25', '#adb5d1', 'none', 1) +
        path('M20 13L9 5M20 13L32 7M20 13L26 23', r) +
        [
          [9, 20],
          [13, 13],
          [25, 8],
          [12, 17],
          [16, 8],
          [21, 16],
          [29, 12],
        ]
          .map((v) => dot(v[0], v[1], a, 1.2))
          .join('')
      )

    if (['polar', 'radar', 'rose', 'polar_area', 'direction_stats'].includes(id)) {
      const grid =
        id === 'radar'
          ? path('M20 2L32 10L27 23H13L8 10ZM20 7L27 12L24 19H16L13 12Z', '#bbc4db', 'none', 1)
          : dot(20, 13.5, '#dde4f3', 12) + dot(20, 13.5, 'white', 10.7)
      if (id === 'polar')
        return grid + path('M20 14C8 12 4 25 15 21Q20 19 20 14C34 13 32 1 24 6Q20 8 20 14Z', a)
      if (id === 'radar')
        return grid + path('M20 5L30 11L24 19L14 21L13 12Z', a) + path('M20 9L25 12L26 21L15 17L10 11Z', r)
      return (
        grid +
        path('M20 13L20 2Q25 2 28 6ZM20 13L12 20Q9 17 10 12Z', a, a) +
        path('M20 13L26 9L28 14ZM20 13L16 6L20 5Z', z, z) +
        path('M20 13L24 22L17 23Z', r, r)
      )
    }
    if (id === 'ternary')
      return (
        path('M7 23L20 3L33 23Z', k, 'none', 1.25) +
        dot(21, 9, a) +
        dot(19, 12, a) +
        dot(15, 18, z) +
        dot(17, 19, z) +
        dot(24, 16, r) +
        dot(26, 20, r)
      )
    if (id === 'sunburst' || id === 'rings' || id === 'radial_bars') {
      return (
        path('M20 3A10 10 0 1 1 10 13', a, 'none', 3.3) +
        path('M20 7.7A5.4 5.4 0 1 1 14.6 13', z, 'none', 3.3) +
        (id === 'radial_bars' ? '' : path('M10 13Q10 3 20 3M14.6 13Q14.6 7.7 20 7.7', r, 'none', 3.2))
      )
    }
    if (id === 'waffle')
      return Array.from({ length: 25 }, (_, i) =>
        dot(11 + (i % 5) * 4.5, 4.5 + Math.floor(i / 5) * 4.5, i < 7 ? r : i < 13 ? z : a, 1.9),
      ).join('')
    if (id === 'treemap')
      return (
        path('M6 4H18V22H6Z', a, a) +
        path('M21 4H34V11H21Z', r, r) +
        path('M21 14H29V22H21Z', z, z) +
        path('M32 14H34V22H32Z', k, k)
      )
    if (id === 'stage_funnel')
      return (
        path('M6 6H34', a, 'none', 4.6) +
        path('M10 13H30', z, 'none', 4.6) +
        path('M15 20H25', r, 'none', 4.6)
      )
    return ''
  }
  return { rotation, controls, thumbnail, spectrum }
})()
