// Sidebar controls for non-Cartesian graphs. Keep each graph's controls specific
// to its display, without exposing irrelevant axis or line options.
const DisplayUI = (() => {
  function controls(c, tools) {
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
    if (id === 'polar' || id === 'radar' || id === 'rose' || id === 'polar_area') {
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
  return { controls, thumbnail }
})()
