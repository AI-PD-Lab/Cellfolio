// Splitting rows is a calculation setting. Grid layout and axis sharing are
// chart formatting, so they can be changed without recalculating the worksheet.
const FacetUI = (() => {
  function normalize(t, facet) {
    if (!facet) return null
    if (facet.series) return { ...facet }
    const by = (facet.by || []).map((v) => (typeof v === 'string' ? t.headers.indexOf(v) : v))
    return { ...facet, by }
  }
  function setup(m, settings, cols, t, output) {
    if (!m.facets) return ''
    const { section, field, help, button } = LabUI
    const f = normalize(t, settings.facet)
    const by = f?.by || []
    const choices = t.headers.map((v, i) => [String(i), v])
    if (by.some((i) => i < 0 || i >= t.headers.length))
      choices.unshift(['-1', 'Missing field · choose again'])
    const select = (k, l, value, values) =>
      field('facet.' + k, l, String(value), 'select', { choices: values })
    const first = select('first', 'Make one panel for', f?.series ? 'series' : (by[0] ?? ''), [
      ['', 'Off'],
      ...(m.facets.wide ? [['series', 'Each selected series']] : []),
      ...choices,
    ])
    const order = select('order', 'Panel order', f?.order || 'input', [
      ['input', 'First occurrence'],
      ['ascending', 'Ascending'],
      ['descending', 'Descending'],
    ])
    const extra = f?.series
      ? help(
          ['xy', 'linear', 'robust', 'polynomial', 'deming', 'spline', 'qq'].includes(m.id)
            ? 'Use the first selected column as a common X or reference, then one panel per measurement.'
            : 'One panel per selected measurement column.',
        )
      : select('second', 'Second field', by[1] ?? '', [
          ['', 'Wrap into rows'],
          ...choices.filter(([v]) => +v !== by[0]),
        ]) +
        select('missing', 'Missing panel labels', f?.missing || 'omit', [
          ['omit', 'Omit those rows'],
          ['panel', 'Separate level'],
          ['error', 'Stop with an error'],
        ]) +
        help(
          by.length === 2
            ? 'First field sets the rows. Second field sets the columns.'
            : 'One plot per level, up to 36 panels.',
        ) +
        (Object.keys(m.facets.adjust).length > 1
          ? select(
              'adjust',
              'Adjust comparisons across panels',
              f?.adjust || 'none',
              Object.entries(m.facets.adjust),
            ) + help('Applies to linked pairwise tests only. Source tables keep the original P values.')
          : '')
    const summary = f && output?.panels && output.method === m.id ? ' · ' + output.panels.count : ''
    return section(
      'Small multiples' + summary,
      first +
        (f
          ? extra + order + help('Choose numeric axis sharing, panel headers and spacing in Style.')
          : help('Split a graph or calculation by grouping columns.')) +
        (m.id === 'xy'
          ? button(
              'facetExample',
              'layout-grid',
              'Try a 2 × 3 grid',
              'Open a synthetic worksheet with two grouping columns',
              'border',
            )
          : ''),
      !!f,
      'facet',
    )
  }
  function update(key, value, t, settings, cols, m) {
    const f = normalize(t, settings.facet) || { by: [] }
    if (key === 'first') {
      if (value === '') {
        delete settings.facet
        return cols
      }
      if (value === 'series') {
        settings.facet = { series: true, order: f.order || 'input' }
        return cols
      }
      f.by = [+value, ...(f.by || []).slice(1).filter((n) => n !== +value)]
      delete f.series
    } else if (key === 'second') {
      f.by = [f.by[0], ...(value === '' ? [] : [+value])]
    } else f[key] = value
    settings.facet = f
    let next = cols.filter((v) => !f.by?.includes(v))
    // Preserve explicit choices. If a grouping field had displaced a required
    // input, take the next unused column with the same preference for numbers.
    if (!f.series && next.length < m.min) {
      const other = t.headers.map((_, i) => i).filter((i) => !next.includes(i) && !f.by.includes(i))
      const numeric = other.filter((i) =>
        t.rows.some((row) => row[i] != null && String(row[i]).trim() && Number.isFinite(+row[i])),
      )
      next = Array.from(new Set([...next, ...numeric, ...other])).slice(0, m.min)
    }
    return next
  }
  function appearance(c, { select, check, num, picker }) {
    const { section, help, both } = LabUI
    const f = c.plot?.facets
    if (!f) return ''
    const grid = f.by.length === 2,
      s = c.style
    const choices = [
      ['fixed', 'Shared X and Y'],
      ['freeX', 'Independent X'],
      ['freeY', 'Independent Y'],
      ['free', 'Independent X and Y'],
      ['grid', 'X per column, Y per row'],
    ]
    const dimensions = FacetPlots.layout(c)
    const header = select(
      'facetHeader',
      'Headings',
      [
        ['plain', 'Plain'],
        ['rule', 'Underline'],
        ['band', 'Solid band'],
      ],
      'plain',
    )
    return section(
      'Small multiples · ' + dimensions.rows + ' × ' + dimensions.cols,
      select('facetScales', 'Numeric axes', choices, 'fixed') +
        (grid
          ? check('facetTranspose', 'Swap rows and columns')
          : num('facetColumns', 'Columns', '', 1, 12, 1)) +
        num('facetZoom', 'Content scale (%)', '', 65, 180) +
        check('facetOuter', 'Keep matching axis labels on outer edges') +
        both(num('facetGap', 'Spacing', 14, 0, 120), num('facetSize', 'Heading size', '', 7, 52)) +
        both(
          header,
          select(
            'facetIndex',
            'Index',
            [
              ['none', 'None'],
              ['letters', 'a, b, c'],
              ['numbers', '1, 2, 3'],
            ],
            'none',
          ),
        ) +
        select(
          'facetLabels',
          'Panel labels',
          [
            ['values', 'Values'],
            ['fields', 'Field = value'],
            ['none', 'None'],
          ],
          'values',
        ) +
        check('facetCount', 'Show input row counts') +
        both(
          picker('facetInk', 'Heading text', s.ink || '#202D46'),
          picker('facetFill', 'Band or line', '#E6E9F0'),
        ) +
        select(
          'facetLegend',
          'Legend layout',
          [
            ['shared', 'One legend'],
            ['each', 'One per panel'],
          ],
          'shared',
        ) +
        help(
          'Panel calculations are separate. Numeric limits and reference lines you enter apply to every panel.',
        ),
      true,
      'facet-style',
    )
  }
  return { normalize, setup, update, appearance }
})()
