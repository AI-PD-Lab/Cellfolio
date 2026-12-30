// Matrix and well displays reuse ordinary graph typography, axes and palettes.
function positionMapStyle(c, controls) {
  const {
    section,
    both,
    picker,
    check,
    txt,
    num,
    select,
    field,
    help,
    appearance,
    ratio,
    labels,
    labelsMode,
    numbers,
    reset,
  } = controls
  const p = c.plot,
    s = c.style || {},
    m = p.gridMeta || {},
    levels = m.levels || []
  const view = s.mapView || (m.plate ? 'plate' : 'tiles')
  const plate = view === 'plate'
  const key = s.colorKey !== false
  const heat = p.continuousGrid ? 'magma' : p.domain?.[0] === 0 ? 'sequential' : 'diverge'
  const colors = MatrixPlots.palettes[s.heat || heat]
  const ramp = s.mapRamp || 'linear'
  const size = (k, t, defaultValue = '') =>
    num(k, t, defaultValue, ...PositionMaps.ranges[k].slice(0, 2), PositionMaps.ranges[k][2] ? 1 : 0.1)
  const layout =
    select(
      'mapView',
      'Cell shape',
      [
        ['tiles', 'Rectangles'],
        ['circles', 'Circles'],
        ['plate', 'Well plate'],
        ['hexagons', 'Hexagons'],
      ],
      view,
    ) +
    (view === 'tiles' ? both(size('mapCorner', 'Corners (%)', 0), check('mapEqual', 'Square cells')) : '') +
    both(num('heatGap', 'Cell gap', '', 0, 12, 0.1), size('mapEdgeWidth', 'Rim width', plate ? 0.85 : 0)) +
    picker('mapEdge', 'Rim color', '#647187') +
    check('mapFrame', 'Outer border', plate) +
    ((s.mapFrame ?? plate)
      ? both(size('mapRadius', 'Radius', 12), size('mapOutlineWidth', 'Width', 1.8)) +
        both(picker('mapBase', 'Base', '#ffffff'), picker('mapOutline', 'Border', '#bec7d7'))
      : '') +
    both(size('mapPadding', 'Padding', plate ? 11 : 0), size('mapMargin', 'Label gap', 9)) +
    ratio
  const names =
    select(
      'mapLabels',
      'Column labels',
      [
        ['top', 'Above'],
        ['bottom', 'Below'],
      ],
      plate ? 'top' : 'bottom',
    ) +
    both(num('heatStepX', 'Every column', 0, 0, 2000, 1), num('heatStepY', 'Every row', 0, 0, 2000, 1)) +
    help('Zero chooses a label interval to fit the available space.') +
    both(check('mapFlipX', 'Flip columns'), check('mapFlipY', 'Flip rows')) +
    check('mapTranspose', 'Transpose rows and columns') +
    labelsMode
  const values =
    check('heatValues', 'Show cell labels') +
    (s.heatValues
      ? select(
          'mapMarks',
          'Cell label',
          [
            ['value', levels.length ? 'Category' : 'Displayed value'],
            ['count', 'Observation count'],
            ['address', m.plate ? 'Well address' : 'Row and column'],
            ['row', 'Row name'],
            ['column', 'Column name'],
          ],
          'value',
        ) + size('mapMarkSize', 'Maximum label size', s.size ?? 14)
      : '') +
    select(
      'mapMissing',
      'Empty positions',
      [
        ['cross', 'Cross'],
        ['solid', 'Solid'],
        ['open', 'Outline'],
        ['empty', 'Blank'],
      ],
      'cross',
    ) +
    picker('mapEmpty', 'Missing color', '#f2f4f8') +
    check('mapMissingKey', 'Missing entry in key', true)
  const numeric =
    select(
      'heat',
      'Palette',
      [
        ['diverge', 'Blue · white · red'],
        ['sequential', 'Blues'],
        ['viridis', 'Viridis'],
        ['fire', 'Fire'],
        ['gray', 'Grayscale'],
        ['icefire', 'Ice and fire'],
        ['magma', 'Magma'],
        ['cividis', 'Cividis'],
      ],
      heat,
    ) +
    both(picker('low', 'Low', colors[0]), picker('high', 'High', colors.at(-1))) +
    picker('middle', 'Middle', colors[Math.floor(colors.length / 2)]) +
    check('reverseRamp', 'Reverse colors') +
    select(
      'mapRamp',
      'Color mapping',
      [
        ['linear', 'Linear'],
        ['log', 'Logarithmic'],
        ['quantile', 'Quantiles'],
        ['power', 'Power'],
      ],
      'linear',
    ) +
    both(num('heatMin', 'Low value', ''), num('heatMax', 'High value', '')) +
    (ramp === 'linear'
      ? num('mapMid', 'Middle value', '')
      : ramp === 'power'
        ? size('mapPower', 'Exponent', 0.6)
        : '') +
    size('mapBins', 'Color bands', 0) +
    help('Use 0 for a continuous ramp or 2–32 bands. Color mapping does not change the worksheet values.')
  const classes = levels.length
    ? select(
        'palette',
        'Palette',
        Object.keys(ScienceData.paints).map((k) => [k, k[0].toUpperCase() + k.slice(1)]),
        'orchard',
      ) +
      levels
        .map((v, i) =>
          field(
            'tone.' + i + '.color',
            v,
            s.tones?.[i]?.color ||
              ScienceData.paints[s.palette || 'orchard'][i] ||
              ColorBook.fromLch(0.64 + 0.12 * (i % 2), 0.17, (i * 137.508) % 360),
            'color',
          ),
        )
        .join('')
    : ''
  const legend =
    check('colorKey', 'Show color key', true) +
    (key
      ? select(
          'mapKey',
          'Position',
          [
            ['right', 'Right'],
            ['left', 'Left'],
            ['top', 'Above'],
            ['bottom', 'Below'],
          ],
          'right',
        ) +
        txt('rampTitle', 'Key title', m.unit || '') +
        both(size('mapKeySize', 'Text size', 12), picker('mapKeyInk', 'Text color', '#616b80')) +
        (!levels.length ? size('mapKeyTicks', 'Labels on scale', 3) : '')
      : '')
  return (
    section(plate ? 'Well plate' : 'Heatmap layout', layout, true, 'mapLayout') +
    section(levels.length ? 'Categories' : 'Color scale', classes || numeric, true, 'mapColors') +
    section('Values and missing data', values) +
    section('Color key', legend) +
    section('Rows and columns', names) +
    section('Titles and text', labels) +
    section('Numbers', numbers) +
    section('Page', appearance) +
    reset
  )
}
