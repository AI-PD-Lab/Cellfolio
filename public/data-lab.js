// Paged worksheet editor. All computations use the full sheet, independently
// of the visible window. Selection and clipboard addresses use original indices.
function labWorksheet(ui, source, dirty) {
  const { query, all } = ui,
    { button: b } = LabUI
  const pageSize = 100,
    colLimit = 24
  let row = 0,
    col = 0,
    anchor = [0, 0],
    extent = [0, 0],
    moving = false,
    range = null
  const key = (r, c) => '[data-rc="' + r + ',' + c + '"]'
  const pos = (input) => input.dataset.rc.split(',').map(Number)
  const normalize = () => [
    Math.min(anchor[0], extent[0]),
    Math.max(anchor[0], extent[0]),
    Math.min(anchor[1], extent[1]),
    Math.max(anchor[1], extent[1]),
  ]
  function mark() {
    const t = source()
    const [r0, r1, c0, c1] = normalize()
    for (const input of all('[data-rc]')) {
      const [r, c] = pos(input)
      input.parentElement.classList.toggle('picked', r >= r0 && r <= r1 && c >= c0 && c <= c1)
    }
    const coords = (r, c) => Worksheets.column(c) + (r + 1)
    const sheetRange = query('#dlRange')
    if (!sheetRange) return
    sheetRange.textContent = coords(r0, c0) + (r1 !== r0 || c1 !== c0 ? '–' + coords(r1, c1) : '')
    sheetRange.title = t.headers[c0] || ''
    const summary = query('#dlSelection')
    if (summary) {
      const size = (r1 + 1 - r0) * (c1 + 1 - c0)
      let n = 0,
        sum = 0
      if (size > 1 && size < 200000) {
        for (let i = r0; i <= r1; i++)
          for (let j = c0; j <= c1; j++) {
            const v = t.rows[i]?.[j]
            if (v != null && String(v).trim() && Number.isFinite(+v)) {
              sum += +v
              n++
            }
          }
      }
      summary.textContent = n
        ? 'N ' + n + '  ·  Mean ' + String(+(sum / n).toPrecision(5))
        : t.rows.length + ' rows  ×  ' + t.headers.length + ' columns'
    }
  }
  const showNumber = (v) => (typeof v === 'number' ? String(+v.toPrecision(10)) : (v ?? ''))
  function show(reset = false) {
    const t = source()
    if (reset) {
      row = col = 0
      anchor = extent = [0, 0]
    }
    const height = Math.max(10, t.rows.length),
      width = t.headers.length
    if (row >= height) row = Math.floor((height - 1) / pageSize) * pageSize
    if (col >= width) col = Math.floor((width - 1) / colLimit) * colLimit
    const wrap = query('#dlGridWrap')
    if (!wrap) return
    const scroller = query('#dlGridBody'),
      [oldX, oldY] = [scroller?.scrollLeft || 0, scroller?.scrollTop || 0]
    const inputs = (i, title = false) =>
      t.headers
        .slice(col, col + colLimit)
        .map((name, k) => {
          const j = k + col
          const value = title ? name : t.rows[i]?.[j]
          const computed = j >= Worksheets.inputWidth(t)
          return (
            '<' +
            (title ? 'th' : 'td') +
            (computed ? ' class="dl-derived" title="Double-click to edit worksheet formulas"' : '') +
            '>' +
            (title
              ? '<span draggable="true" data-assign="' +
                j +
                '" title="Drag to a variable in Setup">' +
                Worksheets.column(j) +
                '</span>'
              : '') +
            '<input ' +
            (computed || ui.root.classList.contains('wf-edit') || t.imageResult || t.source
              ? 'readonly '
              : '') +
            'autocomplete="off" spellcheck="false" aria-label="' +
            (title ? 'Heading ' + Worksheets.column(j) : Worksheets.column(j) + (i + 1)) +
            '" ' +
            (title
              ? 'data-heading="' + j + '" maxlength="120"'
              : 'data-rc="' + i + ',' + j + '" maxlength="4096"') +
            ' value="' +
            esc(showNumber(value)) +
            '"></' +
            (title ? 'th' : 'td') +
            '>'
          )
        })
        .join('')
    const rows = []
    for (let i = row; i < Math.min(height, row + pageSize); i++)
      rows.push(
        '<tr><th scope="row"><button title="Select row" data-cmd="pickRow:' +
          i +
          '">' +
          (i + 1) +
          '</button></th>' +
          inputs(i) +
          '</tr>',
      )
    wrap.innerHTML =
      '<div id="dlGridBody" class="lab-scroll"><table id="dlGrid"><thead><tr><th><button data-cmd="pickAll" title="Select all data">' +
      ico('grid-2x2') +
      '</button></th>' +
      inputs(-1, true) +
      '</tr></thead><tbody>' +
      rows.join('') +
      '</tbody></table></div><div class="lab-row dl-grid-foot"><span id="dlRange" class="lab-tag"></span><span id="dlSelection" class="lab-quiet"></span>' +
      '<div class="spacer"></div>' +
      (height > pageSize
        ? b('prevRows', 'chevron-up', '', 'Previous rows', '', '' + (!row ? 'disabled' : '')) +
          '<span class="lab-quiet">' +
          (row + 1) +
          '–' +
          Math.min(height, row + pageSize) +
          '</span>' +
          b('nextRows', 'chevron-down', '', 'Next rows', '', row + pageSize >= height ? 'disabled' : '')
        : '') +
      (width > colLimit
        ? b('prevCols', 'chevron-left', '', 'Previous columns', '', !col ? 'disabled' : '') +
          b('nextCols', 'chevron-right', '', 'Next columns', '', col + colLimit >= width ? 'disabled' : '')
        : '') +
      b('addRow', 'list-plus', 'Row', 'Add a row') +
      b('addCol', 'columns-3', 'Column', 'Add a column') +
      b('sheetTools', 'ellipsis', '', 'Row and column tools') +
      '</div>'
    const body = query('#dlGridBody')
    if (!reset) {
      body.scrollLeft = oldX
      body.scrollTop = oldY
    }
    body.onpointerdown = (e) => {
      const input = e.target.closest('[data-rc]')
      if (!input || e.button !== 0) return
      const at = pos(input)
      if (!e.shiftKey) anchor = at
      extent = at
      moving = true
      mark()
    }
    body.onpointerover = (e) => {
      const el = e.target.closest('[data-rc]')
      if (!moving || !el || !e.buttons) return
      extent = pos(el)
      mark()
    }
    body.onfocusin = (e) => {
      const input = e.target
      if (input.dataset.rc) {
        const [i, j] = pos(input)
        const value = source().rows[i]?.[j]
        if (typeof value === 'number') input.value = String(value)
        if (!moving) {
          anchor = extent = pos(input)
          mark()
        }
        requestAnimationFrame(() => {
          if (input === document.activeElement) input.select()
        })
      }
      if (input.dataset.rc || input.dataset.heading) input.dataset.old = input.value
    }
    body.onfocusout = (e) => {
      if (!e.target.dataset.rc) return
      const [i, j] = pos(e.target)
      const value = source().rows[i]?.[j]
      if (typeof value === 'number' && String(value) === e.target.value) e.target.value = showNumber(value)
    }
    body.onchange = (e) => {
      const input = e.target
      if (!input.dataset.rc && input.dataset.heading == null) return
      if (input.value === input.dataset.old) return
      const t = source()
      try {
        if (input.dataset.heading != null) {
          const j = +input.dataset.heading
          const v = input.value.trim()
          if (!v || t.headers.some((h, i) => j !== i && h === v))
            throw Error('Use a unique, nonempty heading.')
          dirty(
            (sheet) => {
              sheet.headers[j] = v
            },
            true,
            false,
          )
          input.value = v
        } else {
          const [i, j] = pos(input)
          dirty(
            (sheet) => {
              while (sheet.rows.length <= i) sheet.rows.push(sheet.headers.map(() => null))
              sheet.rows[i][j] = input.value.trim() ? input.value : null
            },
            false,
            false,
          )
        }
        input.dataset.old = input.value
      } catch (err) {
        input.value = input.dataset.old || ''
        ui.check(err)
      }
    }
    body.ondblclick = (e) => {
      if (e.target.closest('.dl-derived')) ui.event(ui.action, 'columns')
    }
    body.onkeydown = (e) => {
      const inp = e.target
      if (
        e.key === '=' &&
        inp.dataset.rc &&
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !inp.value &&
        !inp.readOnly
      ) {
        e.preventDefault()
        ui.event(ui.action, 'columns:begin')
        return
      }
      if (!inp.dataset.rc) return
      const [i, j] = pos(inp)
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
        if (inp.selectionStart === 0 && inp.selectionEnd === inp.value.length) {
          e.preventDefault()
          action('pickAll')
        }
        return
      }
      if ((e.key === 'Backspace' || e.key === 'Delete') && anchor.join() !== extent.join()) {
        e.preventDefault()
        action('clearCells')
        return
      }
      let dest
      if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp')
        dest = [Math.max(0, i + (e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey) ? -1 : 1)), j]
      if (
        e.key === 'Tab' ||
        ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
          inp.selectionStart === 0 &&
          inp.selectionEnd === inp.value.length)
      ) {
        const dir = e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey) ? -1 : 1
        const n = Math.max(0, i * t.headers.length + j + dir)
        dest = [Math.floor(n / t.headers.length), n % t.headers.length]
      }
      if (dest) {
        e.preventDefault()
        inp.blur()
        if (dest[0] >= Math.max(10, t.rows.length) && dest[0] < 100000)
          dirty((s) => s.rows.push(s.headers.map(() => null)), false, false)
        focus(...dest)
      }
    }
    body.onscroll = () => {
      range = null
    }
    mark()
    icons()
  }
  ui.on('pointerup', () => (moving = false))
  ui.on('pointercancel', () => (moving = false))
  function focus(r, c) {
    r = Math.min(Math.max(0, r), Math.max(9, source().rows.length - 1))
    c = Math.min(Math.max(0, c), source().headers.length - 1)
    if (!query(key(r, c))) {
      row = Math.floor(r / pageSize) * pageSize
      col = Math.floor(c / colLimit) * colLimit
      show()
    }
    anchor = extent = [r, c]
    mark()
    const el = query(key(r, c))
    el?.focus()
    el?.select()
  }
  function paste(grid, replace = false, headers = false) {
    const t = source()
    const [i, , j] = normalize()
    if (replace) {
      const fragment = Worksheets.fromGrid(grid, headers)
      if (t.formulas) {
        const n = Worksheets.inputWidth(t)
        if (fragment.headers.length !== n)
          throw Error('Replace just the input columns, or add this table as a new worksheet.')
        fragment.headers = [...(headers ? fragment.headers : t.headers.slice(0, n)), ...t.headers.slice(n)]
        fragment.rows = fragment.rows.map((r) => r.concat(Array(t.formulas.count).fill(null)))
      }
      dirty((s) => Object.assign(s, fragment), true)
      show(true)
      return
    }
    if (t.formulas && grid.some((row) => j + row.length > Worksheets.inputWidth(t)))
      throw Error('Paste values into the input columns. Calculated columns are read only.')
    const width = Math.max(t.headers.length, j + grid.reduce((a, r) => Math.max(a, r.length), 0))
    const height = Math.max(t.rows.length, i + grid.length)
    if (width > 256 || height > 100000 || width * height > 1000000)
      throw Error('Paste a smaller block of cells.')
    dirty((s) => {
      while (s.headers.length < width) s.headers.push('')
      s.headers = Worksheets.unique(s.headers)
      while (s.rows.length < height) s.rows.push([])
      for (const row of s.rows) while (row.length < width) row.push(null)
      grid.forEach((vals, k) =>
        vals.forEach((v, n) => {
          s.rows[i + k][j + n] = v
        }),
      )
    }, width !== t.headers.length)
    extent = [i + grid.length - 1, j + grid[0].length - 1]
    mark()
  }
  function copy(e) {
    if (!e.target.dataset.rc || anchor.join() === extent.join()) return
    const t = source(),
      [r0, r1, c0, c1] = normalize()
    e.preventDefault()
    e.clipboardData.setData(
      'text/plain',
      Worksheets.delimited(t.rows.slice(r0, r1 + 1).map((r) => r.slice(c0, c1 + 1))),
    )
  }
  function action(cmd) {
    const t = source(),
      [r0, r1, c0, c1] = normalize()
    if (cmd === 'addRow') {
      const at = t.rows.length
      dirty((s) => {
        s.rows.push(s.headers.map(() => null))
      })
      focus(at, 0)
    } else if (cmd === 'addCol') {
      dirty((s) => {
        const index = Worksheets.inputWidth(s)
        const name = Worksheets.unique([...s.headers, '']).at(-1)
        s.headers.splice(index, 0, name)
        s.rows.forEach((r) => r.splice(index, 0, null))
      }, true)
      focus(0, Worksheets.inputWidth(source()) - 1)
    } else if (cmd === 'prevRows' || cmd === 'nextRows') {
      row += cmd === 'nextRows' ? pageSize : -pageSize
      show()
      focus(row, col)
    } else if (cmd === 'prevCols' || cmd === 'nextCols') {
      col += cmd === 'nextCols' ? colLimit : -colLimit
      show()
      focus(row, col)
    } else if (cmd === 'pickAll' || cmd.startsWith('pickRow:')) {
      const i = cmd === 'pickAll' ? 0 : +cmd.split(':')[1]
      query(key(i, 0))?.focus()
      anchor = [i, 0]
      extent = [cmd === 'pickAll' ? Math.max(0, t.rows.length - 1) : i, t.headers.length - 1]
      mark()
    } else if (cmd === 'sheetTools') {
      const tools = [
        ['insertRow', 'rows-3', 'Insert a row above'],
        ['insertCol', 'columns-3', 'Insert a column before'],
        ['sortUp', 'arrow-up-narrow-wide', 'Sort by ' + Worksheets.column(c0) + ' ascending'],
        ['sortDown', 'arrow-down-wide-narrow', 'Sort by ' + Worksheets.column(c0) + ' descending'],
        ['clearCells', 'eraser', 'Clear selected cells'],
        ['deleteRows', 'list-minus', 'Delete selected rows'],
        ['deleteCols', 'columns-2', 'Delete selected columns'],
      ]
      ui.overlay(
        'Rows and columns',
        LabUI.help('Selection · ' + query('#dlRange').textContent) +
          '<div class="lab-list">' +
          tools.map(([k, a, v]) => b(k, a, v)).join('') +
          '</div>',
        'Back',
        () => {},
      )
    } else if (
      ['insertRow', 'insertCol', 'sortUp', 'sortDown', 'clearCells', 'deleteRows', 'deleteCols'].includes(
        cmd,
      )
    ) {
      ui.dismiss()
      dirty((s) => {
        if (cmd === 'insertRow')
          s.rows.splice(
            r0,
            0,
            s.headers.map(() => null),
          )
        if (cmd === 'insertCol') {
          const index = Math.min(c0, Worksheets.inputWidth(s))
          const name = Worksheets.unique([...s.headers, '']).at(-1)
          s.headers.splice(index, 0, name)
          s.rows.forEach((r) => r.splice(index, 0, null))
        }
        if (cmd === 'deleteRows') s.rows.splice(r0, r1 - r0 + 1)
        if (cmd === 'deleteCols') {
          if (c1 >= Worksheets.inputWidth(s)) throw Error('Remove calculated columns in Formulas.')
          if (c0 === 0 && c1 >= s.headers.length - 1) throw Error('Keep at least one column.')
          s.headers.splice(c0, c1 - c0 + 1)
          s.rows.forEach((r) => r.splice(c0, c1 - c0 + 1))
        }
        if (cmd === 'clearCells')
          for (let r = r0; r <= r1 && r < s.rows.length; r++)
            for (let j = c0; j <= c1 && j < Worksheets.inputWidth(s); j++) s.rows[r][j] = null
        if (cmd.startsWith('sort')) {
          const order = cmd === 'sortUp' ? 1 : -1
          s.rows.sort((a, b) => {
            const x = a[c0],
              y = b[c0]
            if (!String(x ?? '').trim() || !String(y ?? '').trim())
              return Number(!String(x ?? '').trim()) - Number(!String(y ?? '').trim())
            return (
              order *
              (Number.isFinite(+x) && Number.isFinite(+y)
                ? +x - +y
                : String(x).localeCompare(String(y), undefined, { numeric: true }))
            )
          })
        }
      }, cmd.includes('Col'))
      focus(r0, c0)
    } else return false
    return true
  }
  function showCalculated(t) {
    for (const input of all('#dlGrid .dl-derived input[data-rc]')) {
      const [i, j] = pos(input)
      input.value = showNumber(t.rows[i]?.[j])
    }
  }
  return { show, action, copy, paste, focus, showCalculated, selection: normalize }
}

function plotAppearance(c) {
  const { field, section, both, button: b, help, options } = LabUI
  const s = c.style || {},
    t = c.table,
    p = c.plot
  const ctl = (k, label, type, val, cfg = {}) => field('style.' + k, label, s[k] ?? val, type, cfg)
  const txt = (k, label, val) => ctl(k, label, 'text', val, { maxlength: 120 })
  const select = (k, label, choices, val) => ctl(k, label, 'select', val, { choices })
  const check = (k, label, val = false) => ctl(k, label, 'check', val)
  const num = (k, label, val, min, max, step = 'any') =>
    ctl(k, label, 'number', val, { min, max, step, placeholder: val === '' ? 'Auto' : '' })
  const picker = (k, label, val) => ctl(k, label, 'color', val)
  const colors = ScienceData.paints
  const palette = s.palette || 'orchard',
    swatches = colors[palette]
  const theme =
    both(
      select(
        'theme',
        'Appearance',
        [
          ['paper', 'Paper'],
          ['classic', 'Classic'],
          ['clean', 'Minimal'],
          ['mono', 'Monochrome'],
          ['dark', 'Dark'],
        ],
        'paper',
      ),
      select(
        'palette',
        'Palette',
        Object.keys(colors).map((k) => [k, k[0].toUpperCase() + k.slice(1)]),
        palette,
      ),
    ) +
    '<div class="dl-strip">' +
    swatches.map((color) => '<i style="background:' + color + '"></i>').join('') +
    '</div>'
  const special = !t && SpecialPlots.kind(p.series[0].shape)
  const labels =
    check('showTitle', 'Show title', true) +
    txt('title', 'Title', c.title) +
    txt('subtitle', 'Subtitle', p?.subtitle || '') +
    (!t &&
    (!special || ['orthographic', 'field'].includes(special) || p.series[0].shape === 'dotGrid') &&
    !['pie', 'donut'].includes(p.series[0].shape)
      ? both(txt('x', 'X title', p.x), txt('y', 'Y title', p.y))
      : '') +
    ctl('footnote', 'Footnote', 'text', '', { maxlength: 240 }) +
    both(select('font', 'Font', ScienceData.fonts, 'Arial'), num('size', 'Type size', 14, 7, 32)) +
    num('titleSize', 'Title size', t ? 19 : 22, 9, 46)
  const numbers =
    both(
      select(
        'format',
        'Format',
        [
          ['auto', 'Automatic'],
          ['fixed', 'Decimal'],
          ['scientific', 'Scientific'],
          ['percent', 'Percent'],
        ],
        'auto',
      ),
      num(
        'digits',
        s.format === 'auto' || !s.format ? 'Significant digits' : 'Decimal places',
        '',
        0,
        12,
        1,
      ),
    ) + both(txt('prefix', 'Prefix', ''), txt('suffix', ''))
  const appearance =
    both(
      picker('ink', 'Text', s.theme === 'dark' ? '#f0f3fe' : '#202d46'),
      picker('background', 'Page', s.theme === 'dark' ? '#19203a' : '#ffffff'),
    ) + check('transparent', 'Transparent background')
  const reset = b('styleReset', 'rotate-ccw', 'Reset style', '', 'lab-link')
  if (t)
    return (
      section(
        'Table',
        theme +
          both(
            num('startRow', 'Start row · index', 0, 0, t.rows.length - 1, 1),
            num('rowCount', 'Rows', Math.min(10, t.rows.length) || 1, 1, 60, 1),
          ) +
          both(
            num('startCol', 'Start column · index', 0, 0, t.headers.length - 1, 1),
            num('colCount', 'Columns', Math.min(6, t.headers.length), 1, 24, 1),
          ) +
          help('Row and column indices start at zero. The CSV keeps all values.') +
          both(
            select(
              'stripes',
              'Dividers',
              [
                ['rows', 'Banded rows'],
                ['columns', 'Banded columns'],
                ['rules', 'Horizontal rules'],
                ['none', 'None'],
              ],
              'rows',
            ),
            select(
              'heading',
              'Header',
              [
                ['dark', 'Solid'],
                ['light', 'Pale'],
                ['plain', 'Rule'],
              ],
              'dark',
            ),
          ) +
          picker('accent', 'Accent', swatches[0]) +
          both(
            num('rowHeight', 'Row height', 30, 12, 80),
            select(
              'align',
              'Alignment',
              [
                ['', 'Automatic'],
                ['left', 'Left'],
                ['center', 'Center'],
                ['right', 'Right'],
              ],
              '',
            ),
          ) +
          check('showHeader', 'Show column headings', true) +
          check('firstBold', 'Bold first column') +
          check('showRowNumbers', 'Show row numbers'),
        true,
      ) +
      section('Titles and text', labels) +
      section('Numbers', numbers) +
      section('Page', appearance) +
      reset
    )
  const heat = p.series[0].shape === 'heat',
    pie = ['pie', 'donut'].includes(p.series[0].shape)
  const series = new Map()
  if (pie) p.series[0].points.forEach((v, i) => series.set(i, p.categories?.[i] || 'Slice ' + (i + 1)))
  else
    p.series.forEach((a) => {
      if (
        !['link', 'censor', 'pairR', 'pairHist', 'profileLimits', 'raster'].includes(a.shape) &&
        !series.has(a.paint)
      )
        series.set(a.paint, a.name)
    })
  const errorSides = [
    ['both', 'Both'],
    ['plus', 'Above only'],
    ['minus', 'Below only'],
  ]
  const xErrorSides = [
    ['both', 'Both'],
    ['plus', 'Higher only'],
    ['minus', 'Lower only'],
  ]
  const errorTypes = ['error', 'cap', 'barerror', 'lineerror', 'xyerror']
  const bandShapes = ['band', 'fan']
  const bandModes = [
    ['ribbon', 'Ribbon and limits'],
    ['fill', 'Fill only'],
    ['lines', 'Limit lines'],
    ['bars', 'Error bars'],
    ['none', 'Hide interval'],
  ]
  const bandDefault =
    s.bandMode || (s.errors === 'none' ? 'none' : s.fill === 'outline' ? 'lines' : 'ribbon')
  const errorLines = [
    ['solid', 'Solid'],
    ['dash', 'Dashed'],
    ['dot', 'Dotted'],
  ]
  function lineStyle(i, name) {
    const t = s.tones?.[i] || {}
    const band = p.series.some((v) => v.paint === i && bandShapes.includes(v.shape))
    const bandMode = t.bandMode || bandDefault
    const prop = (k, label, type, v, opt = {}) => field('tone.' + i + '.' + k, label, t[k] ?? v, type, opt)
    const detail =
      pie || special === 'parts' || special === 'directionStats' || p.series[0].shape.startsWith('rose')
        ? ''
        : both(
            prop('marker', 'Symbol', 'select', s.symbol || 'circle', { choices: ScienceData.markers }),
            prop('pattern', 'Line', 'select', 'solid', { choices: ['solid', 'dash', 'dot'] }),
          ) +
          both(
            prop('weight', 'Width', 'number', s.weight ?? 2.3, { min: 0.1, max: 10 }),
            prop(
              'dot',
              'Radius',
              'number',
              s.dot ?? p.series.find((v) => v.paint === i && v.pointRadius)?.pointRadius ?? 4.1,
              { min: 0.25, max: 18 },
            ),
          )
    return (
      '<details class="dl-tone" data-fold="tone' +
      i +
      '"><summary><i style="background:' +
      (t.color || swatches[i % swatches.length]) +
      '"></i><span>' +
      esc(t.name || name) +
      '</span>' +
      ico('chevron-down') +
      '</summary><div>' +
      prop('name', 'Label', 'text', name, { maxlength: 100 }) +
      prop('color', 'Color', 'color', swatches[i % swatches.length]) +
      detail +
      (band || p.series.some((v) => v.paint === i && [...errorTypes, 'box'].includes(v.shape))
        ? (band
            ? '<h4>Interval band</h4>' +
              prop('bandMode', 'Display', 'select', '', { choices: [['', 'Chart'], ...bandModes] }) +
              (bandMode === 'bars'
                ? prop('bandEvery', 'Bar every N values', 'number', s.bandEvery ?? 1, {
                    min: 1,
                    max: 1000,
                    step: 1,
                  })
                : '') +
              (['fill', 'ribbon'].includes(bandMode)
                ? prop('band', 'Color strength', 'number', s.band ?? 0.18, { min: 0, max: 1, step: 0.01 })
                : '')
            : '<h4>Error bars</h4>') +
          both(
            prop('errorPattern', 'Stroke', 'select', '', { choices: [['', 'Chart'], ...errorLines] }),
            prop('errorWeight', 'Width', 'number', '', {
              min: 0.1,
              max: 10,
              step: 'any',
              placeholder: 'Auto',
            }),
          ) +
          prop('errorColor', 'Color', 'color', s.errorColor || t.color || swatches[i % swatches.length]) +
          (band || p.series.some((v) => v.paint === i && errorTypes.includes(v.shape))
            ? prop('errorSide', 'Y interval', 'select', '', { choices: [['', 'Chart'], ...errorSides] })
            : '') +
          (p.series.some((v) => v.paint === i && v.shape === 'xyerror')
            ? prop('xErrorSide', 'X interval', 'select', '', { choices: [['', 'Chart'], ...xErrorSides] })
            : '') +
          b('resetError:' + i, 'rotate-ccw', 'Use chart settings', '', 'lab-link')
        : '') +
      prop('hidden', 'Hide this series', 'check', false) +
      '</div></details>'
    )
  }
  const lines = Array.from(series, ([i, name]) => lineStyle(i, name)).join('')
  const ratio = select(
    'ratio',
    'Shape',
    [
      ['landscape', 'Landscape'],
      ['classic', '4 ∶ 3'],
      ['square', 'Square'],
      ['portrait', 'Portrait'],
      ['wide', 'Wide'],
      ['strip', 'Strip'],
    ],
    'landscape',
  )
  const legend = select(
    'legend',
    'Legend',
    pie
      ? [
          ['right', 'Right'],
          ['none', 'None'],
        ]
      : [
          ['auto', 'Automatic'],
          ['none', 'None'],
          ['bottom', 'Below'],
          ['right', 'Right'],
          ['top', 'Above'],
          ['inside', 'Inside'],
        ],
    pie ? 'right' : 'auto',
  )
  const axes = ['x', 'y']
    .map((k) => {
      const f = k.toUpperCase(),
        cats = k === 'x' && p.categories?.length > 0
      return (
        '<h4>' +
        f +
        ' axis</h4>' +
        (cats
          ? ''
          : (p.raster ? '' : select(k + 'Scale', 'Scale', AxisUI.scales, 'linear')) +
            both(num(k + 'Min', 'Minimum', ''), num(k + 'Max', 'Maximum', '')) +
            both(
              num(k + 'Ticks', 'Target ticks', k === 'x' ? 6 : 5, 2, 30, 1),
              num(k + 'Step', 'Tick interval', '', 1e-100, 1e100),
            ) +
            check(k + 'Zero', 'Include zero')) +
        both(check('invert' + f, 'Reverse', k === 'y' && !!p.invertY), check('hide' + f, 'Hide axis'))
      )
    })
    .join('')
  const labelsMode = select(
    'angle',
    'Label angle',
    [
      ['auto', 'Automatic'],
      ['flat', 'Horizontal'],
      ['diagonal', 'Angled'],
      ['vertical', 'Vertical'],
    ],
    'auto',
  )
  const frame = both(
    select(
      'grid',
      'Grid',
      [
        ['none', 'None'],
        ['major', 'Major'],
        ['both', 'Both'],
        ['vertical', 'Vertical'],
        ['dotted', 'Dotted'],
      ],
      s.theme === 'clean' || s.theme === 'classic' ? 'none' : 'major',
    ),
    select(
      'frame',
      'Axes',
      [
        ['left', 'Left & bottom'],
        ['box', 'Box'],
        ['origin', 'At zero'],
        ['none', 'None'],
      ],
      'left',
    ),
  )
  const geometry =
    ratio +
    both(
      select(
        'fill',
        'Fill',
        [
          ['', 'Automatic'],
          ['solid', 'Solid'],
          ['tint', 'Tint'],
          ['outline', 'Outline'],
        ],
        '',
      ),
      select('symbol', 'Symbol', ScienceData.markers, 'circle'),
    ) +
    both(num('weight', 'Line width', 2.3, 0.1, 10), num('dot', 'Point radius', 4.1, 0.25, 18)) +
    check('hollow', 'Open symbols') +
    check('horizontal', 'Horizontal orientation', !!p.horizontal)
  const shapes = new Set(p.series.map((v) => v.shape))
  const has = (...keys) => keys.some((k) => shapes.has(k))
  const distribution =
    (has('swarm', 'rainLeft', 'rainRight')
      ? both(
          num('swarmWidth', 'Swarm width', 0.88, 0.1, 1, 0.02),
          num('swarmGap', 'Dot gap', 0.6, 0, 5, 0.1),
        )
      : '') +
    (has('cloudLeft', 'cloudRight', 'violin', 'ridge')
      ? num('densityWidth', 'Density width', 0.76, 0.1, 1, 0.01)
      : '') +
    (has('box')
      ? num(
          'whiskerWidth',
          'Box width',
          p.series.find((v) => v.shape === 'box')?.narrow ? 0.235 : 0.84,
          0.04,
          1,
          0.02,
        )
      : '') +
    (has('nested') ? num('groupPoint', 'Replicate dot size', 0.6, 0.08, 1.5, 0.04) : '') +
    (has('link')
      ? '<h4>Paired lines</h4>' +
        both(
          select('pairPaint', 'Color', [['series', 'By series'], ['neutral', 'Neutral']], p.slotWidth ? 'series' : 'neutral'),
          select('pairPattern', 'Stroke', errorLines, 'solid'),
        ) +
        both(
          num('pairWeight', 'Line width', '', 0.1, 10),
          num('pairStrength', 'Strength', p.slotWidth ? 0.32 : 0.49, 0, 1, 0.01),
        )
      : '')
  const hasBands = has(...bandShapes)
  const hasWhiskers = has(...errorTypes, 'box')
  const bandBars = hasBands && (bandDefault === 'bars' || s.tones?.some((t) => t.bandMode === 'bars'))
  const decorations =
    (hasBands
      ? select('bandMode', 'Interval band', bandModes, bandDefault) +
        (['fill', 'ribbon'].includes(bandDefault) ? num('band', 'Color strength', 0.18, 0, 1, 0.01) : '') +
        (bandDefault === 'bars'
          ? num('bandEvery', 'Bar every N values', 1, 1, 1000, 1) +
            help('At a step, draw the interval after the change.')
          : '')
      : '') +
    (hasWhiskers
      ? both(
          select(
            'errors',
            'Error bars',
            [
              ['caps', 'With caps'],
              ['lines', 'Lines'],
              ['none', 'None'],
            ],
            'caps',
          ),
          num('caps', 'Cap size', 6, 0, 24),
        )
      : bandBars
        ? num('caps', 'Cap size', 6, 0, 24)
        : '') +
    (hasWhiskers || hasBands
      ? both(
          select('errorPattern', 'Stroke', errorLines, 'solid'),
          num('errorWeight', 'Width', '', 0.1, 10),
        ) +
        picker('errorColor', 'Interval color', s.ink || '#202d46') +
        (hasBands || has(...errorTypes) ? select('errorSide', 'Y interval', errorSides, 'both') : '') +
        (has('xyerror') ? select('xErrorSide', 'X interval', xErrorSides, 'both') : '') +
        b('resetError:chart', 'rotate-ccw', 'Default intervals', '', 'lab-link')
      : '') +
    both(num('barWidth', 'Bar width', 0.66, 0.1, 1, 0.05), num('jitter', 'Jitter', 0.42, 0, 0.9, 0.03)) +
    check('zeroLine', 'Reference line at zero')
  const liveTests = () => {
    const p = c.plot?.facets
      ? c.plot.facets.cells.find((v) => v.plot.tests?.length)?.plot || c.plot
      : c.plot
    if (!p.tests?.length && s.testMode !== 'letters') return ''
    const mode = s.testMode || 'off',
      fmt = s.testFormat || 'p'
    const { shown, chosen } = ScienceData.testsFor(p, s)
    const letters = mode === 'letters' ? ScienceData.lettersFor(p, s) : null
    const choices = (p.tests || []).map((t) => [
      t.a + '-' + t.b,
      p.categories[t.a] + ' / ' + p.categories[t.b] + ' · ' + ScienceData.testLabel(t),
    ])
    return section(
      'Linked comparisons',
      (c.plot?.facets
        ? help('Each panel uses its own tests. The settings below show the first panel with comparisons.')
        : '') +
        select(
          'testMode',
          'Show',
          [
            ['off', 'None'],
            ['letters', 'Compact letters'],
            ['all', 'All comparisons'],
            ['control', 'Against first group'],
            ['significant', 'Below a threshold'],
            ['chosen', 'Choose comparisons'],
          ],
          'off',
        ) +
        (letters
          ? letters.message
            ? help(letters.message)
            : num('testAlpha', 'Threshold', 0.05, 0.000001, 1) +
              both(
                select(
                  'testAlphabet',
                  'Letters',
                  [
                    ['lower', 'a, b, c'],
                    ['upper', 'A, B, C'],
                  ],
                  'lower',
                ),
                select(
                  'testOrder',
                  'Start at',
                  [
                    ['forward', 'First group'],
                    ['reverse', 'Last group'],
                  ],
                  'forward',
                ),
              ) +
              both(
                num('testSize', 'Size', s.size || 14, 6, 32),
                picker('testColor', 'Color', s.ink || '#20273c'),
              ) +
              help(
                letters.pairs +
                  ' comparisons · ' +
                  (letters.adjusted ? 'adjusted p values' : 'reported p values'),
              ) +
              help(letters.meaning) +
              help(letters.letters.map((v) => v.group + ' (' + v.label + ')').join(' · '))
          : mode === 'off' || !p.tests?.length
            ? help('Linked comparisons update when the worksheet changes.')
            : select(
                'testFormat',
                'Display',
                [
                  ['p', 'p value'],
                  ['stars', 'Significance symbols'],
                  ['both', 'Symbols and p value'],
                ],
                'p',
              ) +
              (mode === 'significant' ? num('testAlpha', 'Threshold', 0.05, 0.000001, 1) : '') +
              (mode === 'chosen'
                ? field('livePairs', 'Choose up to ten', s.testPairs || [], 'chips', { choices })
                : num('testLimit', 'Maximum brackets', 6, 1, 10, 1)) +
              help(
                p.tests[0].test +
                  ' · ' +
                  shown.length +
                  ' of ' +
                  chosen.length +
                  ' selected comparisons shown in test order. Manual brackets take precedence.',
              ) +
              (fmt === 'p'
                ? ''
                : help(
                    'Stars mark p ≤ 0.05, 0.01, 0.001 and 0.0001. The test’s adjusted value is used when available.',
                  ))),
      true,
      'liveTests',
    )
  }
  const brackets =
    (s.comparisons || [])
      .map((v, i) => {
        const choose = (k) =>
          field(
            'compare.' + i + '.' + k,
            k === 'a' ? 'First' : 'Second',
            v[k],
            p.categories?.length ? 'select' : 'number',
            { choices: p.categories?.map((q, n) => [n, q]) },
          )
        return (
          '<div class="dl-annotation">' +
          both(choose('a'), choose('b')) +
          '<div class="lab-row">' +
          field('compare.' + i + '.label', 'Label', v.label, 'text') +
          b('removeCompare:' + i, 'trash-2', '', 'Remove bracket') +
          '</div></div>'
        )
      })
      .join('') + b('addCompare', 'plus', 'Comparison bracket', '', 'lab-link')
  if (special)
    return DisplayUI.controls(c, {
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
      frame,
      geometry,
      txt,
    })
  if (heat)
    return positionMapStyle(c, {
      section,both,picker,check,txt,num,select,field,help,appearance,ratio,labels,labelsMode,numbers,reset,
    })
  return (
    FacetUI.appearance(c, { select, check, num, picker }) +
    section(
      'Graph',
      theme +
        legend +
        (pie ? ratio : geometry) +
        check('values', pie ? 'Show percentages' : 'Show values') +
        (!pie ? check('labels', 'Show point labels', true) : ''),
      true,
    ) +
    (has('vectors')
      ? section('Vectors', VectorField.controls(s, { select, both, num, check, help, field }), true)
      : '') +
    (p.risk?.length
      ? section(
          'Risk table',
          select(
            'riskMode',
            'Display',
            [
              ['none', 'Hidden'],
              ['risk', 'Number at risk'],
              ['events', 'Cumulative events'],
              ['censored', 'Cumulative censorings'],
              ['full', 'Risk / events / censored'],
              ['probability', 'Survival percentage'],
              ['riskPercent', 'Risk / survival percentage'],
            ],
            p.risk.length <= 6 ? 'risk' : 'none',
          ) +
            (p.riskTimes?.length ? select('riskSchedule','Times',[
              ['axis','Time-axis ticks'],['readings','Selected readings'],
            ],'axis') : '') +
            num('riskSize', 'Table font size', 12.6, 7, 24, 0.1) +
            (p.medians ? select('medianGuides','Median guides',[
              ['none','None'],['horizontal','50% line'],['both','50% and median times'],
            ],'none') : '') +
            help(
              s.horizontal
                ? 'Switch to a horizontal time axis to show the table.'
                : 'Risk is measured just before each time. Events, censorings and survival include that time. A dash means follow-up has ended.',
            ),
          true,
        )
      : '') +
    liveTests() +
    (p.series.some((v) => ['bubble', 'heatBubble'].includes(v.shape))
      ? section(
          'Bubble area',
          check('areaKey', 'Show size key', true) +
            txt(
              'areaTitle',
              'Area title',
              p.rowLabels?.[0] || p.series.find((v) => v.shape === 'bubble')?.name || 'Area',
            ) +
            help(
              'Area is proportional to the measured value. Adjust Radius under Series to scale all symbols.',
            ),
          true,
        )
      : '') +
    (p.raster
      ? section(
          'Intensity map',
          txt('rampTitle', 'Scale title', p.series[0].name) +
            DisplayUI.spectrum({ both, check, num, picker, select }, s.heat || p.raster.ramp) +
            check('scanPixels', 'Show individual pixels') +
            (p.series.length > 1 ? check('scanOutline', 'Outline traces', true) : '') +
            help(
              p.raster.width + ' distances × ' + p.raster.height +
              ' planes. Adjust the visible range without changing the trace measurements.',
            ),
          true,
        )
      : '') +
    (p.series.some((k) => ['heatPoints', 'heatBubble'].includes(k.shape))
      ? section(
          'Color scale',
          txt(
            'rampTitle',
            'Scale title',
            p.series.find((k) => k.shape === 'heatPoints' || k.shape === 'heatBubble').name,
          ) + DisplayUI.spectrum({ both, check, num, picker, select }, s.heat || 'viridis'),
          true,
        )
      : '') +
    (distribution ? section('Distribution', distribution, true) : '') +
    (lines ? section('Series', lines) : '') +
    section('Titles and text', labels) +
    (pie
      ? ''
      : section(
          'Axes and grid',
          frame +
            labelsMode +
            check('minor', 'Minor ticks') +
            num('axisWidth', 'Axis width', 1.55, 0.1, 7) +
            axes +
            (!p.categories?.length ? check('equal', 'Equal lengths per unit', !!p.equal) : ''),
        ) +
        AxisUI.settings(c, {
          section,
          both,
          field,
          b,
          help,
          txt,
          select,
          num,
          check,
          picker,
          series,
          swatches,
        }) +
        (p.raster ? '' : section('Bars and intervals', decorations)) +
        LabelUI.controls(c, { section, both, field, b, help, txt, select, num, check, picker }) +
        (p.raster ? '' : section('Comparison brackets', brackets))) +
    section('Numbers', numbers) +
    section('Page', appearance) +
    reset
  )
}

// Planning tools describe a prospective design. A worksheet can stay open
// while the power curves and the allocation are recomputed from settings.
const DesignUI = (() => {
  function units(k, s) {
    if (k === 'plan_survival') return 'Events'
    if (k === 'plan_anova') return 'N per group'
    if (k === 'plan_cluster') return 'Clusters per arm'
    if (k === 'plan_proportion' && s.planProportions === 'two') return 'N in A'
    if (s.planDesign === 'paired' || s.precisionModel === 'correlation' || k === 'plan_correlation')
      return 'Complete pairs'
    if (s.planDesign === 'two') return k === 'plan_equivalence' ? 'N per group' : 'N in A'
    if (s.precisionModel === 'difference') return 'N per group'
    return 'Total N'
  }
  function label(k, s, name, base) {
    if (name === 'availableN') return units(k, s)
    if (name === 'attrition' && k === 'plan_cluster') return 'Lost clusters (%)'
    if (name === 'planP0' && k === 'plan_precision') return 'Expected proportion'
    if (name === 'planSD' && s.planDesign === 'paired') return 'SD of paired differences'
    if (name === 'planChange' && s.planDesign === 'one') return 'Distance from null mean'
    if (name === 'planChange' && s.planDesign === 'paired') return 'Absolute paired difference'
    return base
  }
  function rules(s) {
    const given = () => s.planGoal !== 'effect'
    return {
      availableN: () => (s.precisionGoal ? s.precisionGoal === 'width' : s.planGoal !== 'sample'),
      targetPower: () => s.planGoal !== 'power',
      planTests: () => s.planFamily !== 'single',
      planRatio: () => s.planDesign === 'two' || s.planProportions === 'two',
      planChange: given,
      planAnovaEffect: given,
      planRegressionEffect: given,
      planChi: given,
      planEquiv: given,
      planHR: given,
      planP1: given,
      planPDirection: () => !given(),
      precisionWidth: () => s.precisionGoal === 'sample',
      planR: () => (s.precisionModel ? s.precisionModel === 'correlation' : given()),
      planP0: () => !s.precisionModel || s.precisionModel === 'proportion',
      planSD: () => !s.precisionModel || ['mean', 'difference'].includes(s.precisionModel),
    }
  }
  function overview(k, s, r) {
    if (r.highlights?.length)
      return r.highlights
        .map(({ name, value, unit }) => {
          const n = typeof value === 'number' && Number.isFinite(value)
          const fmt = n
            ? Math.abs(value) < 0.0001 && value !== 0
              ? value.toExponential(3)
              : Number.isInteger(value)
                ? value.toLocaleString('en-US')
                : String(Number(value.toPrecision(4)))
            : String(value ?? '–')
          return (
            '<div title="' +
            esc(name + ' · ' + String(value) + (unit || '')) +
            '"><span>' +
            esc(name) +
            '</span><strong>' +
            esc(fmt + (unit || '')) +
            '</strong></div>'
          )
        })
        .join('')

    const summary = r.tables[0]
    if (!summary) return ''
    const precision = k === 'plan_precision'
    const effect = s.planGoal === 'effect'
    const values = summary.rows[0]
    const loss = +s.attrition > 0
    const indices = precision ? [0, loss ? 2 : 1, 3, 4] : [0, loss ? 2 : 1, effect || loss ? 3 : 5, 4]
    if (!loss && values[0] === values[1]) indices.splice(1, 1)
    const form = (v, h) =>
      ['Power', 'Per-test α'].includes(h)
        ? Number((v * 100).toPrecision(4)) + '%'
        : Number(v.toPrecision(5)).toLocaleString('en-US', { maximumSignificantDigits: 6 })
    return indices
      .map((i) => {
        let text = summary.headers[i],
          value = values[i]
        if (i === 1) text = k === 'plan_cluster' ? 'Total clusters' : 'Total N'
        if (i === 2) text = k === 'plan_cluster' ? 'Recruit clusters' : 'Allowing for loss'
        if (text === 'Standardized difference') text = s.planDesign === 'paired' ? 'Cohen dz' : 'Cohen d'
        const metric = Number.isFinite(value) ? form(value, text) : '–'
        return (
          '<div title="' +
          esc(text + ' · ' + String(value)) +
          '"><span>' +
          esc(text) +
          '</span><strong>' +
          esc(metric) +
          '</strong></div>'
        )
      })
      .join('')
  }
  return { label, rules, overview }
})()

function methodThumb(key) {
  // Tiny drawings make the gallery scannable without calculation or a network request.
  const path = (d, c = '#5870c2', fill = 'none', w = 1.6) =>
    '<path d="' + d + '" stroke="' + c + '" stroke-width="' + w + '" fill="' + fill + '"/>'
  const dot = (x, y, c, r = 1.7) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + c + '"/>'
  const a = '#4969bd',
    z = '#1d9985',
    r = '#e66d48',
    k = '#4f5970'
  if (key.settingsOnly)
    return (
      '<svg class="mini" viewBox="0 0 40 27" aria-hidden="true">' +
      path('M4 3V24H36', '#b6bed0') +
      (key.id === 'plan_precision'
        ? path('M5 4Q10 19 35 21', a) + dot(17, 16, r, 2.4)
        : path('M5 22C20 22 15 5 35 4', a) + path('M4 8H23V24', z, 'none', 1) + dot(23, 8, r, 2.4)) +
      '</svg>'
    )
  const special = DisplayUI.thumbnail(key, { path, dot, a, r, z, k })
  if (special) return '<svg class="mini" viewBox="0 0 40 27" aria-hidden="true">' + special + '</svg>'
  const lines = path('M4 3V24H36', '#b6bed0')
  const bars = Array.from(
    { length: 3 },
    (_, i) =>
      '<rect x="' +
      (8 + i * 9) +
      '" y="' +
      [12, 6, 9][i] +
      '" width="6" height="' +
      [11, 17, 14][i] +
      '" rx="1" fill="' +
      [a, r, z][i] +
      '"/>',
  ).join('')
  const dots = [
    [10, 16],
    [13, 13],
    [11, 9],
    [18, 10],
    [21, 6],
    [20, 12],
    [30, 14],
    [28, 19],
    [29, 10],
  ]
    .map(([x, y], i) => dot(x, y, [a, r, z][Math.floor(i / 3)]))
    .join('')
  const types = {
    xy: path('M6 17L15 10L24 15L33 5', a) + dot(6, 17, a) + dot(15, 10, a) + dot(24, 15, a) + dot(33, 5, a),
    replicates: path('M6 17L15 10L24 15L33 6M6 12V21M15 5V15M24 10V20M33 2V11'),
    intervals:
      path('M6 16L15 7L24 10L33 3V11L24 19L15 15L6 22Z', '#a7c7ed', '#c2d7f0') +
      path('M6 19L15 11L24 14L33 7'),
    before_after:
      path('M10 19L29 10M10 8L29 5M10 12L29 18', '#8a99b6') +
      dot(10, 19, a) +
      dot(29, 10, z) +
      dot(10, 8, a) +
      dot(29, 5, z) +
      dot(10, 12, a) +
      dot(29, 18, z),
    meanbar: bars + path('M11 8V16M9 8H13M20 3V9M18 3H22M29 5V12M27 5H31', k, undefined, 1.3),
    bars,
    dotplot: dots,
    qq: dots + path('M6 21L34 4', k, undefined, 1),
    bubble: dot(12, 18, a, 3) + dot(20, 8, z, 4) + dot(29, 16, r, 5),
    boxplot:
      path('M12 5V20M26 3V20', k) +
      path('M8 9H16V16H8ZM8 12H16', a, '#bed2f8') +
      path('M22 6H30V14H22ZM22 10H30', z, '#ace4d4'),
    violin:
      path('M12 4Q13 7 16 11C23 20 2 23 8 12Q11 8 12 4Z', a, '#c7d7f9') +
      path('M27 21Q26 16 23 11C16 1 36 2 31 12Q28 15 27 21Z', r, '#f3c1b6'),
    heatmap: Array.from(
      { length: 12 },
      (_, i) =>
        '<rect x="' +
        (4 + 8 * (i % 4)) +
        '" y="' +
        (3 + 7 * Math.floor(i / 4)) +
        '" width="7" height="6" fill="' +
        [a, '#94cbd9', z, r, '#bfd0ef'][(i * 7) % 5] +
        '"/>',
    ).join(''),
    pie:
      '<circle cx="20" cy="13" r="8" fill="none" stroke="' +
      a +
      '" stroke-width="6"/>' +
      path('M20 5A8 8 0 0 1 28 13', z, 'none', 6),
    volcano:
      path('M7 4L20 21L33 4', '#abb4c9', 'none', 1) +
      [
        [8, 5],
        [11, 7],
        [12, 13],
        [17, 16],
        [23, 16],
        [28, 11],
        [29, 6],
        [34, 5],
      ]
        .map(([x, y], i) => dot(x, y, i < 3 ? a : i < 5 ? k : r))
        .join(''),
  }
  const diagonal = path('M6 22L33 4', '#b9becf', 'none', 1)
  Object.assign(types, {
    roc: diagonal + path('M6 22V14H9V9H13V7H21V5H33', a),
    precision_recall: path('M6 4H13V7H18V6H23V11H28V17H32V21', z),
    calibration:
      diagonal +
      path('M8 19L16 17L22 11L31 5', a) +
      dot(8, 19, a) +
      dot(16, 17, a) +
      dot(22, 11, a) +
      dot(31, 5, a),
    confusion: types.heatmap,
    function: path('M5 18C17 16 15 3 19 3S26 19 35 20', z),
    survival: path('M6 4H14V9H21V12H30V16H35') + path('M6 5H11V12H17V16H25V21H34', r),
    competing: path('M6 22H14V16H21V12H30V5H35') + path('M6 21H11V19H17V16H25V13H34', r),
    distribution: path('M7 23V19H13V13H18V4H23V8H28V18H34V23Z', a, '#acc4ed'),
    correlation: types.heatmap,
    bland_altman: dots + path('M6 13H34M6 4H34M6 21H34', k, 'none', 1),
    linear:
      diagonal +
      dot(9, 18, a) +
      dot(13, 20, a) +
      dot(18, 13, a) +
      dot(25, 11, a) +
      dot(27, 5, a) +
      dot(31, 7, a),
    nonlinear:
      path('M5 21C24 22 17 4 35 4') +
      dot(10, 18, a) +
      dot(15, 21, a) +
      dot(21, 14, a) +
      dot(27, 8, a) +
      dot(30, 4, a),
    global_fit: path('M5 21C21 22 10 5 35 4') + path('M5 21C23 21 24 11 35 12', z),
    prediction: diagonal + dots,
  })
  for (const name of ['constrained', 'formula_fit', 'fit_standard']) types[name] = types.nonlinear
  types.curve_compare = types.global_fit
  Object.assign(types, {
    error_xy: dots + path('M7 16H13 M10 12V20 M18 6H24 M21 2V10 M26 19H32 M29 15V23', k, 'none', 1),
    ridge: [0, 1, 2]
      .map((j) =>
        path(
          'M6 ' + (8 + j * 7) + ' q3 0 6 -3 t8 1 t14 2Z',
          [a, r, z][j],
          ['#8baaea', '#faae98', '#a6dbc7'][j],
          1,
        ),
      )
      .join(''),
    beeswarm:
      dots +
      dot(9, 12, a) +
      dot(15, 9, a) +
      dot(17, 10, r) +
      dot(20, 15, r) +
      dot(24, 18, z) +
      dot(33, 14, z),
    raincloud:
      path('M13 5Q2 9 10 18L13 19Z', a, '#a4c4e7') +
      path('M28 6Q15 16 28 20Z', r, '#efaa89') +
      dot(16, 12, a) +
      dot(16, 8, a) +
      dot(16, 16, a) +
      dot(31, 13, r) +
      dot(31, 17, r),
    waterfall: path('M9 22V10 M17 10V6 M33 22V12', a, 'none', 6) + path('M25 6V12', r, 'none', 6),
    gantt: path('M6 6H21M12 12H30M20 18H35', z, 'none', 4),
    candles:
      path('M11 3V20M21 7V22M30 7V17', k, 'none', 1) +
      path('M11 7V16M30 10V14', a, 'none', 5) +
      path('M21 10V17', r, 'none', 5),
    density_plot:
      path('M5 22C13 22 9 4 17 4S21 21 34 22', a) + path('M5 22C18 22 15 9 25 9S31 21 34 22', r),
    cumulative: path('M5 22H10V19H16V12H23V7H28V5H35') + path('M5 22H14V20H21V16H24V9H30V5H34', r),
    stack_area:
      path('M6 22V11L16 16L25 13L35 11V22Z', a, a) + path('M6 11V6L16 11L25 5L35 3V11L25 13L16 16Z', z, z),
    rank:
      path('M6 5H14L24 17L34 11', a) + path('M6 17L14 10L24 5H34', r) + path('M6 10L14 17L24 11L34 17', z),
    tornado:
      path('M6 6H19M11 12H19M15 18H19', a, 'none', 4) + path('M20 6H35M20 12H32M20 18H25', r, 'none', 4),
    vector_field: path(
      'M6 8L10 3L11 7M15 8L21 5L20 9M24 7L31 8L29 11M6 14L11 12L11 16M14 14L19 17L15 18M25 12L28 19L25 18',
      z,
    ),
    dumbbell: [0, 1, 2]
      .map(
        (i) =>
          path('M' + (7 + i * 3) + ' ' + (5 + i * 7) + 'H' + (34 - i * 2), k) +
          dot(7 + i * 3, 5 + i * 7, a) +
          dot(34 - i * 2, 5 + i * 7, z),
      )
      .join(''),
  })
  for (const [name, like] of Object.entries({
    summary_columns: 'meanbar',
    replicates_long: 'replicates',
    paired_change: 'before_after',
    nested_scatter: 'beeswarm',
    long_groups: 'dotplot',
    grouped_values: 'meanbar',
    paired_values: 'before_after',
    color_strip: 'beeswarm',
    sequence_plot: 'xy',
    floating: 'candles',
    butterfly: 'tornado',
    quantile_band: 'intervals',
    hist: 'bars',
    residuals_plot: 'dotplot',
  }))
    types[name] = types[like]
  types.qq = types.linear
  types.rmst = types.survival
  types.sparse_map = types.factor_map = types.heatmap
  types.plate_map = types.plate_grid =
    '<rect x="3" y="2" width="34" height="23" rx="3" stroke="#adbad0" fill="#ffffff"/>' +
    Array.from({ length: 15 }, (_, i) =>
      dot(8 + (i % 5) * 6.1, 7 + Math.floor(i / 5) * 6.5, [a, '#94cbd9', z, r, '#bfd0ef'][(i + Math.floor(i / 5) * 2) % 5], 2.45),
    ).join('')
  const category = {
    groups: 'chart-column',
    paired: 'git-compare',
    binary: 'binary',
    xy: 'chart-spline',
    curve: 'chart-spline',
    survival: 'chart-no-axes-combined',
    replicates: 'table-2',
    multivariate: 'scatter-chart',
    roc: 'chart-line',
  }
  if (!types[key.id]) return ico(category[key.design] || 'calculator')
  return (
    '<svg class="mini" viewBox="0 0 40 27" aria-hidden="true">' +
    (['pie', 'heatmap', 'plate_map', 'plate_grid', 'sparse_map', 'factor_map', 'correlation', 'confusion'].includes(key.id) ? '' : lines) +
    types[key.id] +
    '</svg>'
  )
}

async function openDataLab({
  target = null,
  view = 'split',
  method,
  panels = false,
  table: initial,
  initialOptions = {},
  initialExample = false,
  file: initialFile,
  origin = '',
  sheetId = null,
  pairImage = null,
  arrange = null,
} = {}) {
  if (target?.locked) return toast('Unlock this graph before editing.')
  const {
    show,
    button: b,
    options,
    field: f,
    both,
    section,
    help,
    toggle,
    unfold,
    request,
    catalog,
  } = LabUI
  const chart = target?.chart,
    link = chart?.link
  const ui = show({
    name: 'Data & graphs',
    icon: 'chart-spline',
    cls: 'dl',
    toolbar:
      b('workbook', 'folder-tree', 'Workbook', 'Inspect worksheets and edit calculations') +
      b('file', 'folder-open', 'Import', 'Import CSV, TSV, Excel or Prism') +
      b('paste', 'clipboard-paste', 'Paste', 'Paste a table') +
      b('example', 'flask-conical', 'Example', 'Try this method on an example') +
      '<span class="lab-divider"></span>' +
      b('undo', 'undo-2', '', 'Undo worksheet edit') +
      b('redo', 'redo-2', '', 'Redo worksheet edit'),
    left:
      '<div class="lab-side-head"><div id="dlModes"></div><label class="lab-search">' +
      ico('search') +
      '<input id="dlSearch" type="search" placeholder="Search all tools…" aria-label="Search graphs and analyses" aria-controls="dlMethods"></label><select id="dlCategory" data-bind="category" aria-label="Graph and analysis categories"></select>' +
      b('guide', 'compass', 'Help me choose', 'Choose a method by question and study design', 'ag-open') +
      '</div><div class="lab-list lab-scroll" id="dlMethods"></div>',
    center:
      '<div class="dl-nav"><div id="dlViews"></div><div class="spacer"></div><div id="dlSource" class="lab-row"></div></div>' +
      '<div id="dlSpace"><div id="dlChart" class="lab-card"><div class="lab-card-head" id="dlPlotBar"></div><div id="dlDesign" hidden aria-live="polite"></div><div class="dl-visual" id="dlPreview"></div></div>' +
      '<div id="dlResult" class="lab-card" hidden></div>' +
      '<div id="dlWorksheet" class="lab-card"><div class="lab-card-head" id="dlSheetBar"></div><div id="dlGridWrap"></div></div></div>',
    right: '<div class="lab-side-head" id="dlTabs"></div><div class="lab-scroll" id="dlInspector"></div>',
    bottom:
      (pairImage
        ? '<label class="lab-check il-embed"><input type="checkbox" data-bind="pairImage" checked>Pair with image</label>'
        : '') +
      b(
        'exportData',
        'download',
        'Export data',
        'Export worksheets and results as Excel, Prism, CSV or TSV',
      ) +
      b('saveOnly', 'save', 'Save data', 'Save worksheets without adding another object', 'border'),
    accept: target ? 'Update graph' : 'Add graph',
    extras:
      '<input id="dlFile" type="file" accept=".csv,.tsv,.txt,.xlsx,.xls,.pzfx,.prism,.prismt" hidden>',
  })
  const { query: q, all } = ui
  let sheets = clone(doc.sheets || []),
    currentId = link?.sheet || sheetId || sheets[0]?.id
  let key = method || link?.method || 'meanbar',
    settings = clone(link?.options || initialOptions),
    style = clone(chart?.style || {})
  let colIndices = [],
    meta = null,
    details = [],
    side = chart ? 'style' : 'setup',
    mode = 'plot',
    category = 'all',
    search = ''
  let inspectorSource = null
  let value = null,
    result = null,
    kind = chart?.table ? 'table' : 'plot',
    ordinal = link?.index || 0,
    previousOutput = link?.outputName || '',
    tableIndex = 0,
    tablePage = 0
  let runNumber = 0,
    task = null,
    timer,
    changed = false,
    frozen = false,
    loadId = 0,
    publishing = false
  let workflow = null
  const undo = [],
    redo = [],
    scratch = new Set(),
    cache = new Map()
  const source = () => sheets.find((t) => t.id === currentId)
  const shelf = LabUI.shelf('data', ui, q('#dlSearch'), q('#dlMethods'), 'method')
  const lookup = (id = key) => details.find((m) => m.id === id)
  const area = (m) =>
    m.section === 'Make a graph'
      ? 'plot'
      : ['Transform data', 'Simulate & plan'].includes(m.section)
        ? 'prepare'
        : 'stats'
  const controlsFor = () => Object.fromEntries(lookup().controls.map((k) => [k, meta.controls[k].default]))
  const grid = labWorksheet(ui, source, edit)
  ui.dirty = () => changed
  const initialId = doc
  const valid = () => ui.alive() && initialId === doc
  const noData = () => !source()?.rows?.some((r) => r.some((v) => String(v ?? '').trim()))
  ui.events.signal.addEventListener('abort', () => {
    clearTimeout(timer)
    runNumber++
    loadId++
  })
  ui.message('Opening the scientific workspace…', false, true)
  ui.wait(true)
  function actionDisabled(cmd, on) {
    const node = q('[data-cmd="' + cmd + '"]')
    if (node) node.disabled = on
  }
  function historyButtons() {
    actionDisabled('undo', !undo.length)
    actionDisabled('redo', !redo.length)
  }
  function remember(t = source(), step = false) {
    if (t)
      undo.push({
        sheet: clone(t),
        columns: colIndices.slice(),
        facet: settings.facet ? clone(settings.facet) : null,
        step,
      })
    redo.length = 0
    const limit = t && t.headers.length * t.rows.length > 150000 ? 5 : 40
    if (undo.length > limit) undo.splice(0, undo.length - limit)
    historyButtons()
  }
  function edit(fn, headers = false, draw = true) {
    if (workflow) throw Error('Finish editing the calculation before changing input data.')
    const t = source()
    if (!t) return
    if (t.source || t.imageResult)
      throw Error('This worksheet is linked. Unlink it or duplicate it to edit values independently.')
    const next = clone(t)
    fn(next)
    if (headers) Worksheets.rebind(t, next)
    const clean = ScienceData.sheets([next])[0]
    remember()
    clean.revision = t.revision + 1
    sheets[sheets.indexOf(t)] = clean
    scratch.delete(t.id)
    changed = true
    if (headers) {
      if (settings.facet?.by)
        settings.facet.by = settings.facet.by.map((k) => {
          const mapped = clean.headers.indexOf(t.headers[k])
          if (mapped >= 0) return mapped
          if (t.headers.length === clean.headers.length && !t.headers.includes(clean.headers[k])) return k
          return -1
        })
      const ids = colIndices
        .map((j) => t.headers[j])
        .map((v, i) => (clean.headers.includes(v) ? clean.headers.indexOf(v) : colIndices[i]))
        .filter((n, i, arr) => n < clean.headers.length && arr.indexOf(n) === i)
      colIndices = settings.facet?.series
        ? ids
        : Worksheets.selectColumns(
            clean.headers,
            lookup(),
            colIndices.length === t.headers.length && lookup().max >= clean.headers.length ? null : ids,
          ).filter((i) => !settings.facet?.by?.includes(i))
      drawInspector()
    }
    if (draw) {
      drawSheetBar()
      grid.show()
    }
    schedule()
  }
  function undoEdit(to, from) {
    if (!from.length) return
    const entry = from.pop(),
      old = sheets.find((t) => t.id === entry.sheet.id)
    if (!old) return
    to.push({
      sheet: clone(old),
      columns: colIndices.slice(),
      facet: settings.facet ? clone(settings.facet) : null,
      step: entry.step,
    })
    if (!entry.step) currentId = old.id
    sheets[sheets.indexOf(old)] = { ...entry.sheet, revision: old.revision + 1 }
    if (!entry.step) {
      colIndices = entry.columns
      if (lookup().facets) {
        if (entry.facet) settings.facet = entry.facet
        else delete settings.facet
      }
    }
    changed = true
    historyButtons()
    drawSheetBar()
    grid.show(true)
    drawInspector()
    schedule()
  }
  function newName(name) {
    name =
      String(name || 'Worksheet')
        .trim()
        .slice(0, 120) || 'Worksheet'
    let label = name,
      n = 1
    while (sheets.some((t) => t.name === label)) {
      const suffix = ' ' + ++n
      label = name.slice(0, 120 - suffix.length) + suffix
    }
    return label
  }
  function singleColumnDefaults() {
    if (colIndices.length !== 1) return
    if (key === 'calculate' && settings.worksheetMath === meta.controls.worksheetMath.default)
      settings.worksheetMath = 'Centered = A - mean(A)'
    if (key === 'select_rows' && settings.worksheetWhen === meta.controls.worksheetWhen.default)
      settings.worksheetWhen = 'A >= mean(A)'
  }
  function useSheet(t, { example = false, add = true, edit = true, columns } = {}) {
    if (colIndices.length && t.id !== currentId && !workflow) delete settings.levelOrder
    if (add) {
      const current = source()
      if (current && scratch.has(current.id) && current.id !== t.id) {
        sheets = sheets.filter((d) => d !== current)
        scratch.delete(current.id)
      }
      t.name = newName(t.name)
      sheets.push(t)
      if (example) scratch.add(t.id)
    }
    currentId = t.id
    if (edit && !example) changed = true
    if (!lookup()) return
    const linked = !add && t.id === link?.sheet && !workflow ? Worksheets.linkedOptions(t, link) : null
    if (linked) settings.facet = FacetUI.normalize(t, linked.facet)
    else if (arrange && initialOptions.facet) settings.facet = FacetUI.normalize(t, initialOptions.facet)
    else if (!workflow) delete settings.facet
    const preferred = linked?.columns ?? columns
    colIndices =
      settings.facet?.series && preferred
        ? preferred.map((i) => (typeof i === 'string' ? t.headers.indexOf(i) : i))
        : Worksheets.selectColumns(t.headers, lookup(), preferred, t.rows)
    if (settings.facet?.by) colIndices = colIndices.filter((i) => !settings.facet.by.includes(i))
    if (!preferred) {
      colIndices = VariableUI.fit(lookup(), settings, colIndices)
      singleColumnDefaults()
    }
    if (key === 'multi_t' && !(arrange && initialOptions.split)) settings.split = Math.max(2, Math.floor(colIndices.length / 2))
    drawSheetBar()
    grid.show(true)
    drawInspector()
    schedule(0)
  }
  async function example(custom = false) {
    const m = lookup(),
      pending = ++loadId
    ui.message('Loading example data…', false, true)
    ui.wait(true)
    if (!cache.has(key)) cache.set(key, await request('sample', { method: key }, ui.events.signal))
    if (!ui.alive() || pending !== loadId || m !== lookup()) return
    const t = Worksheets.asSheet(cache.get(key), m.title, id(), {
      example: true,
      origin: m.settingsOnly ? 'Design settings' : 'Synthetic example',
    })
    if (custom) {
      settings = controlsFor()
      kind = 'plot'
      ordinal = 0
      style = {}
    }
    useSheet(t, { example: true })
  }
  function inputOptions() {
    const m = lookup()
    const out = Object.fromEntries(m.controls.map((k) => [k, settings[k] ?? meta.controls[k].default]))
    if (
      m.controls.includes('curveWeights') &&
      colIndices.length === 3 &&
      !['global_fit', 'fit_series', 'fit_standard', 'fit_groups', 'formula_groups'].includes(m.id)
    )
      out.curveWeights = 'equal'
    if (
      m.controls.includes('contrastFactor') &&
      ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'].indexOf(out.contrastFactor) >=
        colIndices.length - (m.id === 'factorial' ? 1 : 2)
    )
      out.contrastFactor = 'first'
    if (out.estimateMethod === 'ml' && m.controls.includes('dfMethod')) out.dfMethod = 'wald'
    if (out.fitSD) out.curveWeights = 'equal'
    if (out.levelOrder && !Object.keys(out.levelOrder).length) delete out.levelOrder
    if (!ContrastPlan.selected(out)) {
      delete out.contrastPlan
      if (m.comparisonInput) {
        delete out.family
        delete out.contrastInference
        delete out.contrastDraws
        if (out.posthoc !== 'dunnett') delete out.seed
      }
    }
    if (out.contrastInference && out.contrastInference !== 'pointwise') delete out.adjust
    if (out.contrastInference && out.contrastInference !== 'maxT') {
      delete out.seed
      delete out.contrastDraws
    }
    if (m.controls.includes('curveOmit') && (out.curveOmit === 'none' || (out.curveLoss && out.curveLoss !== 'linear'))) {
      for (const k of CurveOmission.keys) delete out[k]
    }
    if (m.controls.includes('curveBootstrap')) {
      if (colIndices.length !== 3 && m.controls.includes('absolute')) out.absolute = false
      if (out.curveLoss && out.curveLoss !== 'linear') out.curveBootstrap = 'none'
      if (out.curveBootstrap === 'none') {
        for (const k of CurveRefits.keys) delete out[k]
        if (m.id !== 'curve_set') delete out.seed
      }
    }
    if (m.facets && settings.facet) out.facet = clone(settings.facet)
    out.columns = colIndices.slice()
    return out
  }
  function methods() {
    const list = q('#dlMethods'),
      subset = q('#dlCategory')
    const modes = [
      ['plot', 'Graphs'],
      ['stats', 'Analyze'],
      ['prepare', 'Prepare'],
    ]
    const browseAll = ['favorites', 'recent'].includes(category) || search
    q('#dlModes').innerHTML = toggle('mode:', modes, browseAll ? '' : mode)
    const family = (m) => m.category || m.section
    const families = [...new Set(details.map(family))]
    const optionsFor = (zone, title) => {
      const entries = families
        .filter((name) => details.some((m) => area(m) === zone && family(m) === name))
        .map((name) => [name, name + ' (' + details.filter((m) => family(m) === name).length + ')'])
      return entries.length
        ? '<optgroup label="' +
            title +
            '">' +
            options(entries, search ? 'search' : category) +
            '</optgroup>'
        : ''
    }
    const results = ScienceData.findTools(details, search)
    const filtered = search
      ? results
      : shelf
          .items(results, category)
          .filter((m) => browseAll || (area(m) === mode && (category === 'all' || category === family(m))))
    const count = details.filter((m) => area(m) === mode).length
    const base = mode === 'stats' ? 'analyses' : mode === 'prepare' ? 'data tools' : 'graphs'
    const choices = [['all', 'All ' + count + ' ' + base], ...shelf.presets]
    subset.innerHTML =
      (search
        ? options(
            [
              [
                'search',
                results.length + ' result' + (results.length === 1 ? '' : 's') + ' across all tools',
              ],
            ],
            'search',
          )
        : '') +
      options(choices, search ? 'search' : category) +
      optionsFor('plot', 'Graphs') +
      optionsFor('stats', 'Analyses') +
      optionsFor('prepare', 'Prepare')
    const grouped = category !== 'recent' && !search
    const cats = [...new Set(filtered.map(family))]
    if (grouped) filtered.sort((a, b) => cats.indexOf(family(a)) - cats.indexOf(family(b)))
    let prior = ''
    list.innerHTML =
      filtered
        .map((m) => {
          const head =
            grouped && cats.length > 1 && family(m) !== prior
              ? '<div class="lab-group">' + esc(family(m)) + '</div>'
              : ''
          prior = family(m)
          return (
            head +
            shelf.row(
              m.id,
              m.title,
              '<button data-cmd="method:' +
                esc(m.id) +
                '" class="' +
                (key === m.id ? 'is-on' : '') +
                '" title="' +
                esc(m.help) +
                '">' +
                methodThumb(m) +
                '<span>' +
                esc(m.title) +
                '</span></button>',
            )
          )
        })
        .join('') ||
      shelf.empty(search ? '' : category, 'No matches. Try “paired”, “curve” or “distribution”.')
    icons()
  }
  async function choose(next, tryExample = false) {
    const m = lookup(next)
    if (!m) return
    key = next
    shelf.note(key)
    settings = controlsFor()
    mode = area(m)
    ordinal = 0
    kind = 'plot'
    tableIndex = tablePage = 0
    side = 'setup'
    const keep = [
      'palette',
      'theme',
      'font',
      'ratio',
      'ink',
      'background',
      'size',
      'transparent',
      'fill',
      'weight',
      'dot',
    ]
    style = Object.fromEntries(Object.entries(style).filter(([k]) => keep.includes(k)))
    if (m.settingsOnly && !workflow) view = 'graph'
    else if (view === 'results' || view === 'data') view = 'split'
    if (innerWidth < 890) ui.root.classList.remove('show-left')
    methods()
    if (!workflow && (tryExample || !source() || scratch.has(currentId))) return example()
    colIndices = VariableUI.fit(
      m,
      settings,
      Worksheets.selectColumns(source().headers, m, null, source().rows),
    )
    singleColumnDefaults()
    if (key === 'multi_t') settings.split = Math.max(2, Math.floor(colIndices.length / 2))
    drawInspector()
    drawViews()
    schedule(0)
  }
  function drawSheetBar() {
    const t = source()
    if (!t) return
    if (workflow) {
      q('#dlSheetBar').innerHTML =
        ico('database') + '<span class="lab-tag">Input · ' + esc(t.name) + '</span>' + help('Read only')
      q('#dlSource').innerHTML =
        '<select data-bind="sheetSelect" aria-label="Source worksheet">' +
        options(workflow.choices, t.id) +
        '</select>'
      icons()
      return
    }
    q('#dlSheetBar').innerHTML =
      ico('sheet') +
      '<input type="text" data-bind="sheetName" value="' +
      esc(t.name) +
      '" maxlength="120" aria-label="Worksheet name">' +
      (t.example
        ? '<span class="lab-tag" title="This worksheet contains illustrative values.">Example data</span>'
        : '') +
      (t.source || t.imageResult
        ? b(
            'unlink',
            'link',
            t.imageResult ? 'Image Lab' : 'Calculated',
            'Review the link or edit independently',
            'lab-link',
          )
        : '') +
      '<div class="spacer"></div>' +
      (!t.imageResult && !t.source
        ? b(
            'columns',
            'sigma',
            t.formulas ? 'Formulas · ' + t.formulas.count : 'Formula',
            'Calculate columns in this sheet',
            t.formulas ? 'lab-link' : '',
          )
        : '') +
      (t.source ? b('editStep', 'sliders-horizontal', '', 'Edit calculation') : '') +
      b('gridTable', 'table-2', '', 'Place a worksheet range as a figure table') +
      b('duplicateSheet', 'copy', '', 'Duplicate worksheet') +
      b('copyData', 'clipboard-copy', '', 'Copy full worksheet') +
      b('deleteSheet', 'trash-2', '', 'Delete worksheet')
    if (pairImage) q('[data-bind=pairImage]').parentElement.hidden = t.id !== sheetId
    q('#dlSource').innerHTML =
      '<select data-bind="sheetSelect" aria-label="Current worksheet">' +
      options(
        sheets.map((s) => [s.id, s.name]),
        t.id,
      ) +
      '</select>' +
      b('blank', 'plus', '', 'New worksheet', 'border')
    historyButtons()
    icons()
  }
  function drawViews() {
    q('#dlViews').innerHTML = toggle(
      'view:',
      [
        ['split', 'Split', 'columns-2'],
        ['data', 'Data', 'table-2'],
        ['graph', kind === 'table' ? 'Table' : 'Graph', 'chart-no-axes-combined'],
        ['results', 'Results', 'list-checks'],
      ],
      view,
    )
    q('#dlSpace').dataset.view = view
    q('#dlChart').hidden = !['graph', 'split'].includes(view)
    q('#dlWorksheet').hidden = !['data', 'split'].includes(view)
    q('#dlResult').hidden = view !== 'results'
    if (view === 'results') drawResults()
    icons()
  }
  function drawResults() {
    if (!result?.tables?.length) {
      q('#dlResult').innerHTML =
        '<div class="lab-placeholder">' +
        ico('table') +
        '<h3>No numerical tables</h3>' +
        help('Choose an analysis to view result tables, or return to the data and graph.') +
        b('view:split', 'arrow-left', 'Back to workspace') +
        '</div>'
      return
    }
    const idx = (tableIndex = Math.min(result.tables.length - 1, tableIndex))
    const t = result.tables[idx]
    const start = tablePage * 200
    q('#dlResult').innerHTML =
      '<div class="lab-card-head">' +
      ico('table-2') +
      '<select data-bind="result" aria-label="Result table">' +
      options(
        result.tables.map((v, i) => [i, v.name]),
        idx,
      ) +
      '</select><div class="spacer"></div>' +
      b('copyResult', 'clipboard-copy', '', 'Copy result') +
      b(
        'useResult',
        'table-properties',
        workflow ? 'Preview table' : 'Use as data',
        workflow ? 'Inspect this calculation' : 'Create a linked worksheet from all result rows',
        'border',
      ) +
      b('placeResult', 'plus', 'Format table', 'Format this table to add to your figure', 'lab-link') +
      '</div>' +
      '<div class="lab-scroll">' +
      LabUI.resultTable(t, start, 200) +
      '</div>' +
      '<div class="lab-row dl-pages"><span class="lab-quiet">' +
      (start + 1) +
      '–' +
      Math.min(start + 200, t.rows.length) +
      ' of ' +
      t.rows.length +
      ' rows</span><div class="spacer"></div>' +
      b('prevResult', 'chevron-left', '', 'Previous results', '', tablePage === 0 ? 'disabled' : '') +
      b(
        'nextResult',
        'chevron-right',
        '',
        'Next results',
        '',
        t.rows.length <= start + 200 ? 'disabled' : '',
      ) +
      '</div>' +
      (result.notes.length
        ? '<div class="dl-notes"><h4>Method notes</h4>' + result.notes.map(help).join('') + '</div>'
        : '')
    icons()
  }
  function mathExample(name, a) {
    const second = colIndices.length > 1 ? 'B' : '1'
    const pair = ['min', 'max', 'hypot', 'atan2', 'rowmean', 'rowmin', 'rowmax', 'rowsum']
    if (name.endsWith('if')) return name + '(' + a + ', ' + second + ' > 0)'
    const args = pair.includes(name)
      ? [a, second]
      : {
          where: [a + ' > 0', a, 'blank'],
          clip: [a, '0', '100'],
          pow: [a, '2'],
          round: [a, '2'],
          mod: [a, '2'],
          rolling: [a, '3'],
          coalesce: [a, '0'],
          percentile: [a, '95'],
          matches: [a, '"Test"'],
          contains: [a, '"Test"'],
        }[name] || [a]
    return name + '(' + args.join(', ') + ')'
  }
  function mathInsert(make) {
    const input = q('#dlMath')
    if (!input) return
    const code = make(input.value.slice(input.selectionStart, input.selectionEnd))
    if (input.value.length + code.length - (input.selectionEnd - input.selectionStart) > input.maxLength)
      throw Error('Shorten the formula before inserting more text.')
    input.setRangeText(code, input.selectionStart, input.selectionEnd, 'end')
    input.focus()
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }
  function workspace() {
    return { ...doc, sheets }
  }
  const calculateStep = (input) => request('analyze', input, ui.events.signal)
  function columnDialog(sheetId = currentId, begin = false) {
    if (workflow) return
    const t = sheets.find((v) => v.id === sheetId)
    if (!t) return
    const stamp = runNumber
    WorkflowUI.columns(
      ui,
      t,
      meta,
      calculateStep,
      async (next, active) => {
        if (stamp !== runNumber || !valid())
          throw Error('Reopen the formula editor to use the latest data.')
        const edited = { ...doc, sheets: sheets.map((sheet) => (sheet.id === t.id ? next : sheet)) }
        const checked = await Worksheets.refresh(edited, calculateStep)
        if (!active() || !valid()) return
        if (stamp !== runNumber) throw Error('The worksheet changed. Check the preview and try again.')
        remember(t, sheetId !== currentId)
        changed = true
        scratch.delete(t.id)
        sheets = checked.doc.sheets
        if (t.id === currentId) {
          const ids = colIndices
            .map((j) => t.headers[j])
            .map((h) => next.headers.indexOf(h))
            .filter((i) => i >= 0)
          colIndices = Worksheets.selectColumns(next.headers, lookup(), ids, next.rows)
        }
        drawSheetBar()
        grid.show(true)
        drawInspector()
        schedule(0)
      },
      begin,
    )
  }
  function workbook() {
    if (!source() || !meta) return
    WorkflowUI.open(ui, workspace(), currentId, meta, {
      open(sheetId) {
        const t = sheets.find((t) => t.id === sheetId)
        if (!t) throw Error('Choose a worksheet.')
        view = 'data'
        drawViews()
        if (currentId !== t.id) useSheet(t, { add: false, edit: false })
        else if (t.source) schedule(0)
      },
      revise: startRevision,
      formulas: columnDialog,
      async repeat(sheetId, other, positional, form) {
        const stamp = runNumber
        const batch = await Worksheets.repeat(workspace(), sheetId, other, calculateStep, id, positional)
        if (!valid() || !ui.root.contains(form)) return
        if (stamp !== runNumber) throw Error('The worksheet changed. Try again.')
        scratch.delete(other)
        sheets = batch.doc.sheets
        changed = true
        view = 'data'
        drawViews()
        const output = sheets.find((t) => t.id === batch.created.at(-1))
        useSheet(output, { add: false })
      },
    })
  }
  function startRevision(sheetId) {
    const targetSheet = sheets.find((t) => t.id === sheetId)
    const upstream = targetSheet?.source
    if (!upstream || !lookup(upstream.method))
      throw Error('The calculation is unavailable in this version.')
    const parent = sheets.find((t) => t.id === upstream.sheet)
    if (!parent) throw Error('The source sheet is unavailable.')
    const node = Worksheets.lineage(workspace()).find((t) => t.id === sheetId)
    const choices = sheets
      .filter((t) => t.id !== sheetId && !node.descendants.includes(t.id) && !scratch.has(t.id))
      .map((t) => [t.id, t.name])
    if (!choices.some((o) => o[0] === parent.id)) choices.push([parent.id, parent.name])
    const original = {
      currentId,
      key,
      settings,
      colIndices,
      style,
      kind,
      ordinal,
      tableIndex,
      tablePage,
      view,
      side,
      mode,
      category,
      search,
      changed,
    }
    workflow = { original, sheetId, choices }
    currentId = parent.id
    key = upstream.method
    settings = { ...controlsFor(), ...clone(upstream.options || {}) }
    if (settings.facet) settings.facet = FacetUI.normalize(parent, settings.facet)
    colIndices =
      settings.facet?.series && settings.columns
        ? settings.columns.map((v) => (typeof v === 'string' ? parent.headers.indexOf(v) : v))
        : Worksheets.selectColumns(parent.headers, lookup(), settings.columns, parent.rows).filter(
            (i) => !settings.facet?.by?.includes(i),
          )
    style = {}
    kind = 'table'
    tableIndex = ordinal = upstream.index
    tablePage = 0
    side = 'setup'
    view = 'split'
    mode = area(lookup())
    category = 'all'
    search = ''
    ui.beforeClose = () => finishRevision(false)
    ui.root.classList.add('wf-edit')
    ui.root.classList.remove('hide-right')
    q('#labTitle').textContent = 'Edit calculation'
    q('#labToolbar').insertAdjacentHTML(
      'beforeend',
      '<div class="wf-editing"><strong>' +
        esc(targetSheet.name) +
        '</strong>' +
        b('wfCancel', 'arrow-left', 'Back', 'Return without applying changes') +
        '</div>',
    )
    ui.acceptEl.querySelector('span').textContent = 'Apply calculation'
    resetWorkflowViews()
  }
  function resetWorkflowViews() {
    loadId++
    result = null
    value = null
    q('#dlSearch').value = search
    q('#dlInspector').innerHTML = ''
    q('#dlPreview').innerHTML = ''
    q('#dlPlotBar').innerHTML = ''
    drawViews()
    drawSheetBar()
    grid.show(true)
    methods()
    q('#dlMethods .is-on')?.scrollIntoView({ block: 'nearest' })
    drawInspector()
    schedule(0)
  }
  function finishRevision(applied) {
    if (!workflow) return
    const saved = workflow.original
    workflow = null
    ;({
      currentId,
      key,
      settings,
      colIndices,
      style,
      kind,
      ordinal,
      tableIndex,
      tablePage,
      view,
      side,
      mode,
      category,
      search,
      changed,
    } = saved)
    if (applied) changed = true
    ui.beforeClose = null
    ui.root.classList.remove('wf-edit')
    q('#labTitle').textContent = 'Data & graphs'
    q('.wf-editing')?.remove()
    ui.acceptEl.querySelector('span').textContent = target ? 'Update graph' : 'Add graph'
    resetWorkflowViews()
  }
  async function applyRevision() {
    if (!workflow || workflow.busy) return
    if (!result || !value || kind !== 'table' || q('#dlPreview').classList.contains('is-pending'))
      throw Error('Wait for a valid result table first.')
    const prior = workflow
    const stamp = runNumber
    const before = sheets.find((t) => t.id === prior.sheetId)
    prior.busy = true
    ui.wait(true)
    ui.message('Checking dependent worksheets and graphs…', false, true)
    try {
      const updated = await Worksheets.revise(
        workspace(),
        prior.sheetId,
        { sheet: currentId, method: key, options: inputOptions(), index: ordinal },
        calculateStep,
      )
      if (!valid() || workflow !== prior) return
      if (stamp !== runNumber) throw Error('The calculation changed. Review the result and try again.')
      remember(before, true)
      sheets = updated.doc.sheets
      scratch.delete(currentId)
      finishRevision(true)
    } finally {
      prior.busy = false
      if (valid() && workflow === prior && stamp === runNumber) ui.wait(!value)
    }
  }
  function controls() {
    const m = lookup(),
      t = source()
    if (!m || !t) return ''
    const controlsFromColumns = settings.normAcross === 'controls'
    const massUnit = (v) => ['mgL', 'ugml', 'ngml'].includes(v)
    const models = [
      settings.regressor,
      settings.classifier,
      settings.compareCls,
      settings.thirdCls,
      settings.compareReg,
      settings.thirdReg,
    ].filter(Boolean)
    const hasModel = (...ids) => models.some((m) => ids.includes(m))
    const penalized = () =>
      hasModel('ridge', 'lasso', 'elastic', 'logistic', 'l1_logistic', 'elastic_logistic')
    const trees = () => hasModel('tree', 'forest', 'extra', 'boost')
    const labels = new Set()
    if (m.controls.includes('classFocus')) {
      for (const row of t.rows) {
        const name = String(row[colIndices[0]] ?? '').trim()
        if (name && name.length <= 100) labels.add(name)
        if (labels.size > 12) break
      }
    }
    const planned = ContrastPlan.selected(settings)
    const hasContrasts = planned || (settings.contrastSet && settings.contrastSet !== 'none')
    const joint = hasContrasts && settings.contrastInference === 'maxT'
    const rules = {
      plateRows: () => settings.plateSize === 'custom',
      plateColumns: () => settings.plateSize === 'custom',
      mapScale: () => settings.mapValues !== 'category' || settings.mapSummary === 'count',
      ...DesignUI.rules(settings),
      baseline: () =>
        (!settings.peakBase || settings.peakBase === 'constant') &&
        (!settings.peakOffset || settings.peakOffset === 'fixed'),
      lawAt: () => !['quantile', 'central'].includes(settings.lawTail),
      lawTo: () => ['between', 'outside'].includes(settings.lawTail),
      lawProbability: () => ['quantile', 'central'].includes(settings.lawTail),
      changePenalty: () => settings.changeCriterion === 'penalty',
      changeK: () => settings.changeCriterion === 'fixed',
      seasonOther: () => settings.seriesSeason === 'mstl',
      seasonRobust: () => ['stl', 'mstl'].includes(settings.seriesSeason),
      seasonalWindow: () => ['stl', 'mstl'].includes(settings.seriesSeason),
      seasonLength: () =>
        settings.holtSeason ? settings.holtSeason !== 'none' : settings.arSeason !== false,
      seasonAR: () => settings.arSeason,
      seasonDiff: () => settings.arSeason,
      seasonMA: () => settings.arSeason,
      seriesHorizon: () => !settings.seriesReserve,
      holtDamped: () => settings.holtTrend !== 'none',
      signalSegment: () => !settings.signalMode || settings.signalMode === 'welch',
      signalOverlap: () => !settings.signalMode || settings.signalMode === 'welch',
      filterHigh: () => ['bandpass', 'bandstop'].includes(settings.filterPass),
      filterRipple: () => ['cheby1', 'ellip'].includes(settings.filterFamily),
      filterAtten: () => ['cheby2', 'ellip'].includes(settings.filterFamily),
      peakFirst: () => settings.peakBase === 'edgeMean',
      peakLast: () => settings.peakBase === 'edgeMean',
      peakReference: () => settings.peakRelative,
      peakOverlay: () => colIndices.length > (settings.peakBase === 'column' ? 3 : 2),
      peakFrom: () => settings.peakClip,
      peakTo: () => settings.peakClip,
      poolTest: () => settings.poolKind !== 'common',
      poolPrediction: () => settings.poolKind !== 'common',
      foldCount: () => !['set', 'assigned'].includes(settings.modelValidate),
      forecastGap: () => settings.modelValidate === 'forecast',
      permutationTimes: () => settings.modelInspect,
      modelPenalty: penalized,
      modelTune: penalized,
      penaltyMix: () => hasModel('elastic', 'elastic_logistic'),
      classCutoff: () => labels.size === 2,
      treeCount: () => hasModel('forest', 'extra', 'boost'),
      treeDepth: trees,
      leafSize: trees,
      boostRate: () => hasModel('boost'),
      neighborCount: () => hasModel('neighbors'),
      neuralWidth: () => hasModel('neural'),
      plsCount: () => hasModel('pls'),
      modelKernel: () => hasModel('svm'),
      modelCost: () => hasModel('svm'),
      svmEpsilon: () => hasModel('svm'),
      modelSteps: () =>
        hasModel(
          'neural',
          'elastic',
          'lasso',
          'robust',
          'pls',
          'logistic',
          'l1_logistic',
          'elastic_logistic',
        ),
      clusterK: () => !settings.chooseK || ['fixed', 'compare'].includes(settings.chooseK),
      minK: () => settings.chooseK !== 'fixed',
      maxK: () => settings.chooseK !== 'fixed',
      densityRadius: () => settings.densityRule === 'dbscan',
      densityXi: () => settings.densityRule === 'optics',
      distanceKind: () => settings.distanceData !== 'matrix',
      mantelFirst: () => settings.distanceData !== 'matrix',
      mantelOther: () => settings.distanceData !== 'matrix',
      matrixScale: () => settings.distanceInput !== 'matrix' && settings.distanceData !== 'matrix',
      colorFeature: () => settings.distanceInput !== 'matrix',
      distanceMetric: () => settings.distanceInput !== 'matrix',
      kernelGamma: () => ['rbf', 'poly'].includes(settings.kernelType),
      kernelDegree: () => settings.kernelType === 'poly',
      densitySize: () => settings.densityRule !== 'dbscan',
      normLow: () => !controlsFromColumns,
      normHigh: () => !controlsFromColumns,
      lowLevel: () => !controlsFromColumns && settings.normLow === 'given',
      highLevel: () => !controlsFromColumns && settings.normHigh === 'given',
      lowRows: () => !controlsFromColumns && ['start', 'end', 'row'].includes(settings.normLow),
      highRows: () => !controlsFromColumns && ['start', 'end', 'row'].includes(settings.normHigh),
      baselineN: () => ['range', 'row'].includes(settings.baselineFrom),
      baselineValue: () => settings.baselineFrom === 'fixed',
      molecularMass: () => massUnit(settings.inputUnit) !== massUnit(settings.outputUnit),
      zeroDose: () => settings.doseInput === 'raw' && settings.doseTransform !== 'raw',
      fillConstant: () => settings.fillMode === 'fixed',
      extendEdges: () => ['linear', 'previous', 'next', 'nearest'].includes(settings.fillMode),
      keyCount: () => settings.duplicates !== 'none',
      gridStart: () => settings.gridRange === 'custom',
      gridEnd: () => settings.gridRange === 'custom',
      showOutside: () => settings.memberType !== 'lists',
      cutRows: () => settings.clusterAxis !== 'columns',
      cutCols: () => settings.clusterAxis !== 'rows',
      sampleDesign: () => colIndices.length > 1,
      withinCorr: () => settings.summaryT === 'paired',
      marginLo: () => settings.marginScale === 'difference' && settings.marginType !== 'upper',
      marginHi: () => settings.marginScale === 'difference' && settings.marginType !== 'lower',
      ratioLo: () => settings.marginScale === 'ratio' && settings.marginType !== 'upper',
      ratioHi: () => settings.marginScale === 'ratio' && settings.marginType !== 'lower',
      ratioNull: () =>
        key !== 'equivalence' || (settings.marginScale === 'ratio' && colIndices.length === 1),
      fractionTest: () => settings.fractionLabels !== 'none',
      rateTest: () => settings.fractionLabels !== 'none',
      scorePooled: () => ['barnard', 'both'].includes(settings.unconditional),
      ratingWeights: () => settings.ratingScale === 'ordinal',
      loaBands: () => settings.agreementBoot !== 0,
      dfMethod: () => settings.estimateMethod !== 'ml',
      grayPower: () => settings.grayTest !== 'none',
      grayStrata: () => settings.grayTest !== 'none' || settings.grayStrata,
      cifCompare: () => colIndices.length >= 3 || settings.cifCompare !== 'none',
      fhEarly: () => settings.weighting === 'fh' || settings.scoreWeights === 'all',
      fhLate: () => settings.weighting === 'fh' || settings.scoreWeights === 'all',
      survivalScores: () => settings.scoreTrend,
      clusterSE: () => settings.intervalMode !== 'recurrent',
      residualAxis: () => settings.schoenfeld || settings.scaledResiduals,
      ties: () => !m.controls.includes('hazardRatio') || settings.hazardRatio === 'cox',
      weighting: () => key !== 'survival' || colIndices.length >= 3,
      scoreWeights: () => colIndices.length >= 3,
      scorePath: () => colIndices.length >= 3,
      pairSurvival: () => colIndices.length >= 3,
      scoreTrend: () => colIndices.length >= 3,
      hazardRatio: () => colIndices.length >= 3,
      eventBands: () => false,
      profileCompare: () => false,
      profileTimes: () => false,
      contrastPlan: () => planned,
      contrastInference: () => hasContrasts,
      contrastDraws: () => joint,
      adjust: () =>
        !m.controls.includes('eventProfiles') &&
        (!hasContrasts || settings.contrastInference === 'pointwise') &&
        (key !== 'roc' || colIndices.length > 2) &&
        (key !== 'competing' || settings.cifCompare !== 'none' || settings.grayTest !== 'none') &&
        settings.distancePairs !== false &&
        settings.summaryFollow !== 'none' &&
        settings.longFollow !== 'none' &&
        settings.fractionLabels !== 'none' &&
        (!m.controls.includes('pairSurvival') || settings.pairSurvival) &&
        settings.contrastSet !== 'none' &&
        (!m.controls.includes('posthoc') || ['control', 'pairwise', 'dunn', 'planned'].includes(settings.posthoc)),
      family: () =>
        planned ||
        (settings.contrastSet !== 'none' && settings.compareAt && settings.compareAt !== 'cells'),
      contrastFactor: () =>
        !['none', 'planned'].includes(settings.contrastSet) && settings.compareAt !== 'cells',
      compareAt: () => !['none', 'planned'].includes(settings.contrastSet),
      reference: () =>
        (key !== 'summary_t' || settings.summaryT === 'one') &&
        (key !== 'equivalence' || (settings.marginScale === 'difference' && colIndices.length === 1)) &&
        (!m.controls.includes('anchorX') || settings.anchorX === 'custom'),
      precision: () => settings.transform === 'round',
      factor: () => ['linear', 'power', 'reciprocalX'].includes(settings.transform),
      offset: () => ['linear', 'reciprocalX'].includes(settings.transform),
      span: () => settings.smoother === 'lowess',
      iterations: () => key !== 'goodness' || settings.gofSimulation,
      curveFolds: () => settings.curveSplit !== 'none',
      reviewCurve: () => (settings.curveOmit ?? 'none') !== 'none' || (settings.fitChecks ?? 'basic') !== 'basic' || ((settings.curveBootstrap ?? 'none') !== 'none' && (settings.curveRefitScope !== 'stability' || !['pairs', 'replicates'].includes(settings.curveBootstrap))),
      curveAverage: () => !['mae', 'rmse'].includes(settings.curveScore),
      angleUnit: () =>
        !['components', 'positions'].includes(settings.angleInput) || settings.angleTest === 'v',
      angleTarget: () => settings.angleTest === 'v',
      angleDraws: () => settings.angleTest !== 'none',
      seed: () =>
        key === 'direction_stats'
          ? settings.angleBoot !== 0 || settings.angleTest !== 'none'
          : joint ||
            settings.posthoc === 'dunnett' ||
            (!m.controls.includes('contrastPlan') &&
              (key !== 'curve_set' || ['randomX', 'rows'].includes(settings.curveSplit)) &&
              settings.rankPermute !== 0 &&
              settings.agreementBoot !== 0 &&
              (key === 'goodness' ? settings.gofSimulation : !m.controls.includes('posthoc'))),
      window: () => ['mean', 'median', 'savgol'].includes(settings.operation),
      order: () => settings.operation === 'savgol',
      seriesReview: () => (settings.curveOmit ?? 'none') !== 'none' || (settings.fitChecks ?? 'basic') !== 'basic',
      eventCode: () => settings.reshape === 'events',
      censorCode: () => settings.reshape === 'events',
      seriesWidth: () => key === 'reshape' ? settings.reshape === 'blocks' : (settings.seriesData ?? 'raw') === 'raw',
      seriesPoints: () => (settings.seriesData ?? 'raw') === 'raw',
      confidence: () =>
        key === 'direction_stats'
          ? settings.angleBoot !== 0
          : key !== 'replicates' ||
            ((settings.seriesData ?? 'raw') === 'raw' && (settings.error ?? 'ci') === 'ci'),
      start: () => settings.reshape === 'prune',
      stop: () => settings.reshape === 'prune',
      every: () => settings.reshape === 'prune',
      groups: () => key !== 'power' || settings.powerTest === 'anova',
      absolute: () => colIndices.length === 3 && (!settings.curveLoss || settings.curveLoss === 'linear'),
      curveWeights: () =>
        m.design === 'fit_groups'
          ? !settings.fitSD
          : key === 'global_fit' || key === 'fit_series' || key === 'fit_standard' || colIndices.length === 2,
      showData: () =>
        !m.controls.includes('groupGraph') ||
        ['meanbar', 'boxplot', 'violin', 'raincloud'].includes(settings.groupGraph),
      clusterGap: () => colIndices.length === m.max,
      bandwidth: () =>
        m.design === 'category_layers' ? ['violin','rain'].includes(settings.categoryLayer) :
        !m.controls.includes('groupGraph') || ['violin', 'raincloud'].includes(settings.groupGraph),
      error: () =>
        key === 'fit_series' ? ['both', 'summary'].includes(settings.curveDisplay) :
        key === 'replicates' ? (settings.seriesData ?? 'raw') === 'raw' :
        !m.controls.includes('groupGraph') ||
        ['dotplot', 'meanbar', 'beeswarm'].includes(settings.groupGraph),
      lossScale: () => settings.curveLoss !== 'linear',
      fitChecks: () => !settings.curveLoss || settings.curveLoss === 'linear',
      linearLags: () => settings.linearErrors === 'HAC',
      predictionWeight: () => settings.linearErrors === 'standard' && settings.band === 'prediction',
      curveCompare: () => settings.curveLoss === 'linear' && settings.fitShare !== false,
      profile: () => settings.curveLoss === 'linear',
      band: () => !settings.curveLoss || settings.curveLoss === 'linear',
    }
    const inputRows = t.headers
      .map((v, j) => [j, v])
      .sort(
        ([i], [j]) =>
          (colIndices.includes(i) ? colIndices.indexOf(i) : 1000 + i) -
          (colIndices.includes(j) ? colIndices.indexOf(j) : 1000 + j),
      )
    const inputs =
      '<div class="dl-columns">' +
      inputRows
        .map(([i, h]) => {
          const idx = colIndices.indexOf(i)
          return (
            '<div class="lab-row"><label class="lab-check"><input type="checkbox" data-bind="col.' +
            i +
            '" ' +
            (idx >= 0 ? 'checked' : '') +
            '><span draggable="true" data-assign="' +
            i +
            '" title="' +
            esc(h) +
            '">' +
            esc(h) +
            '</span></label>' +
            (idx >= 0
              ? '<span class="lab-quiet">' +
                (idx + 1) +
                '</span>' +
                b('upCol:' + i, 'chevron-up', '', 'Move ' + h + ' earlier', '', idx ? '' : 'disabled') +
                b(
                  'downCol:' + i,
                  'chevron-down',
                  '',
                  'Move ' + h + ' later',
                  '',
                  idx === colIndices.length - 1 ? 'disabled' : '',
                )
              : '') +
            '</div>'
          )
        })
        .join('') +
      '</div><div class="lab-row">' +
      b('resetColumns', 'rotate-ccw', 'Default') +
      b('clearColumns', 'x', 'Clear') +
      '</div>'
    const fields = (m.id === 'peak_area' ? PeakAreasUI.summary() : '') + m.controls
      .map((k) => {
        if (CurveOmission.keys.includes(k)) return k === 'curveOmit' && (!settings.curveLoss || settings.curveLoss === 'linear') ? CurveOmission.summary(settings) : ''
        if (CurveRefits.keys.includes(k)) return k === 'curveBootstrap' && (!settings.curveLoss || settings.curveLoss === 'linear') ? CurveRefits.summary(settings) : ''
        if (k === 'seed' && m.controls.includes('curveBootstrap') && m.id !== 'curve_set') return ''
        if (rules[k] && !rules[k]()) return ''
        if (
          m.lawControls &&
          !['law', 'lawTail', 'lawAt', 'lawTo', 'lawProbability'].includes(k) &&
          !m.lawControls[settings.law]?.includes(k)
        )
          return ''
        const ctl = meta.controls[k],
          v = settings[k] ?? ctl.default
        if (ctl.type === 'levelOrder') return ''
        if (ctl.type === 'eventProfiles') return EventProfiles.entry(settings)
        if (ctl.type === 'contrastPlan') return ContrastPlan.entry(settings)
        if (k === 'categoryLayer') {
          const shapes = { bars: 'meanbar', plain: 'dotplot', box: 'boxplot', violin: 'violin', rain: 'raincloud' }
          const tiles = ctl.choices.map(([id, name]) =>
            '<button type="button" data-cmd="categoryShape:' + id + '" title="' + esc(name) +
            '" aria-label="' + esc(name) + '" aria-pressed="' + (v === id) + '">' +
            methodThumb({ id: shapes[id] }) + '</button>'
          )
          return f('option.' + k, ctl.label, v, 'select', { choices: ctl.choices }) +
            '<div class="dl-category-gallery">' + tiles.join('') + '</div>'
        }
        if (k === 'categoryDots' && settings.categoryLayer === 'rain')
          return f('option.' + k, ctl.label, v, 'select', { choices: ctl.choices.filter(([id]) => !['aligned','strip'].includes(id)) })
        if (k === 'mapSummary') {
          const choices = ctl.choices.filter(([id]) => settings.mapValues === 'category'
            ? ['error','count','mode'].includes(id)
            : id !== 'mode')
          return f('option.' + k, ctl.label, v, 'select', { choices })
        }
        if (k === 'curveReadings') return CurveReadingsUI.summary(v)
        if (k === 'curveModels') return EquationGallery.entry(k, v, meta)
        if (k === 'curveWidth' && key === 'fit_series') {
          const n = Math.max(0, colIndices.length - 1)
          const choices = Array.from({ length: n }, (_, j) => j + 1)
            .filter((w) => n % w === 0 && n / w <= 16 && w <= 255)
            .map((w) => [String(w), w + ' per curve · ' + (n / w) + (w === n ? ' curve' : ' curves')])
          if (choices.length) {
            if (!choices.some(([w]) => Number(w) === v)) choices.unshift([String(v), 'Check grouping (' + v + ')'])
            return f('option.' + k, ctl.label, String(v), 'select', { choices }) +
              help('Select X first. Adjacent columns form a curve. Check that the first and last column of each group belong together.')
          }
        }
        if (k === 'seriesReview') {
          const width = Number(settings.curveWidth) || 1
          const choices = colIndices.slice(1).flatMap((column, j) =>
            j % width === 0 ? [[String(1 + j / width), (1 + j / width) + ' · ' + t.headers[column]]] : [])
          if (choices.length && Number(v) <= choices.length)
            return f('option.' + k, ctl.label, String(v), 'select', { choices })
        }
        if (k === 'reviewCurve') {
          const choices = CurveRefits.candidates(settings, meta)
          return f('option.' + k, ctl.label, String(v), 'select', { choices })
        }
        if (ctl.type === 'study') return SimulationUI.title(m, meta, settings)
        const model = RegressionUI.field(m, k, ctl, settings, colIndices, t)
        if (model !== null) return model
        const vectors = CurveUI.control(m, inputOptions(), meta, k)
        if (vectors !== null) return vectors
        if (ctl.type === 'classLabel') {
          const ordered = [...labels].sort()
          const choices = [
            ['', 'Automatic' + (ordered.length && ordered.length <= 12 ? ' · ' + ordered.at(-1) : '')],
            ...ordered.map((t) => [t, t]),
          ]
          if (v && !labels.has(v)) choices.push([v, 'Unavailable · ' + v])
          return f('option.' + k, ctl.label, v, 'select', { choices })
        }
        if (k === 'modelValidate') {
          const description = {
            folds: 'Use only for independent rows. Classes are stratified for classification.',
            groups:
              'Drag the subject ID onto Subject. All rows from each subject stay together in validation.',
            assigned: 'Assign a fold in the second column. Each distinct label is held out once.',
            set: 'In the second column mark training rows as train or 0, test rows as test or 1. Test rows never enter the final fit.',
            forecast:
              'Order rows by time before fitting. Each split uses past data to predict a later block.',
          }
          return f('option.' + k, ctl.label, v, 'select', { choices: ctl.choices }) + help(description[v])
        }
        if (k === 'modelFactors') {
          const gap = ['groups', 'assigned', 'set'].includes(settings.modelValidate) ? 2 : 1
          const terms = colIndices.slice(gap).map((i) => t.headers[i])
          const choices = Array.from({ length: Math.min(terms.length, 24) + 1 }, (_, i) => [
            String(i),
            i === 0
              ? 'All predictors are numeric'
              : i === 1
                ? terms[0]
                : 'First ' + i + ' · through ' + terms[i - 1],
          ])
          if (v >= choices.length) choices.push([String(v), 'Choose categories…'])
          return (
            f('option.' + k, ctl.label, String(v), 'select', { choices }) +
            (+v ? help('As categories · ' + terms.slice(0, +v).join(', ')) : '')
          )
        }
        if (ctl.type === 'sheetExpression') {
          return (
            f('option.' + k, ctl.label, v, 'textarea', {
              maxlength: ctl.maximum,
              id: 'dlMath',
              className: 'dl-formula dl-math',
            }) +
            '<div class="dl-insert">' +
            colIndices
              .map((j, i) =>
                b(
                  'insertHeading:' + j,
                  '',
                  Worksheets.column(i) + ' · ' + t.headers[j],
                  'Insert ' + t.headers[j],
                ),
              )
              .join('') +
            '</div>' +
            '<select aria-label="Insert a function" data-bind="insertFunc">' +
            options(
              [
                ['', 'Insert a function…'],
                ...meta.sheetFunctions
                  .filter((x) => x !== 'col' && x !== 'window')
                  .map((name) => [name, mathExample(name, 'A')]),
              ],
              '',
            ) +
            '</select>' +
            help('Click a heading to insert it. Select part of a formula to wrap it in a function.') +
            (k === 'worksheetMath'
              ? WindowFormulas.builder(
                  colIndices.map((i) => t.headers[i]),
                  'dlMath',
                )
              : '') +
            section(
              'Formula reference',
              help(meta.sheetGuide) +
                help(
                  'Use one named calculation per line. E.g. Change = B - A, then Scaled = col("Change") * 100 on a new line.',
                ),
              false,
              'reference',
            )
          )
        }
        if (ctl.type === 'formula') {
          const labels = CurveUI.names(inputOptions(), meta)
          return (
            f('option.' + k, ctl.label, v, 'textarea', { maxlength: 320, className: 'dl-formula' }) +
            help(
              labels.length ? 'Parameters · ' + labels.join(', ') : 'Use x for the independent variable.',
            ) +
            section(
              'Formula reference',
              help(meta.expressionGuide) + help(meta.functions.join(', ')),
              false,
              'reference',
            )
          )
        }
        if (key === 'proportions_trend' && k === 'alternative')
          return f('option.' + k, 'Trend', v, 'select', {
            choices: [
              ['two-sided', 'Either direction'],
              ['less', 'Decreasing'],
              ['greater', 'Increasing'],
            ],
          })
        if (ctl.type === 'check')
          return (
            f('option.' + k, ctl.label, v, 'check') +
            (k === 'modelTune' && v
              ? help(
                  'Training splits test α × 0.01, 0.1, 1, 10 and 100. Validation outcomes stay separate.',
                )
              : '')
          )
        if (k === 'cifCause' || k === 'targetCause') {
          const codes = new Set(t.rows.map((r) => Number(r[colIndices[1]])).filter((d) => Number.isInteger(d) && d > 0 && d <= 12))
          if (v) codes.add(Number(v))
          const choices = Array.from(codes).sort((a,b) => a-b).map((d) => [String(d), 'Event ' + d])
          if (k === 'cifCause') choices.unshift(['0', 'All events'])
          return f('option.' + k, 'Event of interest', v, 'select', { choices })
        }
        if (ctl.type === 'number') {
          if (k === 'colorFeature') {
            const skip = { name: 1, group: 1, both: 2 }[settings.projectionKeys] || 0
            const choices = [
              ['0', 'No extra color map'],
              ...colIndices.slice(skip).map((i, j) => [String(j + 1), t.headers[i]]),
            ]
            if (v >= choices.length) choices.push([String(v), 'Choose a feature…'])
            return f('option.' + k, ctl.label, String(v), 'select', { choices })
          }
          if (k === 'mapX' || k === 'mapY') {
            const names = colIndices.slice(+!!settings.firstAsName).map((i) => t.headers[i])
            const choices = names.map((h, i) => [
              String(i + 1),
              settings.mapBasis === 'pca' ? 'PC ' + (i + 1) : h,
            ])
            if (v > choices.length) choices.push([String(v), 'Choose a feature…'])
            return f('option.' + k, ctl.label, String(v), 'select', { choices })
          }
          if (k === 'confidence' || k === 'loaCoverage')
            return f('option.' + k, ctl.label, +(100 * v).toPrecision(8), 'number', {
              min: 50,
              max: 99.999,
              unit: '%',
            })
          return f('option.' + k, DesignUI.label(key, settings, k, ctl.label), v, 'number', ctl)
        }
        if (ctl.type === 'vector')
          return f('option.' + k, ctl.label, Array.isArray(v) ? v.join(', ') : v, 'text', {
            placeholder: ({
              survivalScores: '1, 2, 3, …',
              survivalTimes: 'e.g. 3, 6, 12',
              incidenceTimes: 'e.g. 3, 6, 12',
              timePercentiles: '25, 50, 75',
            })[k] || (k.startsWith('histogram') ? 'Automatic' : 'Automatic · comma-separated'),
          })
        if (k === 'contrastFactor') {
          const names = colIndices.slice(m.id === 'factorial' ? 0 : 1, -1).map((j) => t.headers[j])
          const choices = ctl.choices.flatMap(([value, label], i) =>
            value === 'all' ? [[value, label]] : names[i] ? [[value, names[i]]] : [],
          )
          return f('option.' + k, ctl.label, v, 'select', { choices })
        }
        let choices = m.choices?.[k] ? ctl.choices.filter(([c]) => m.choices[k].includes(c)) : ctl.choices
        if (['contrastInference', 'family', 'longFollow'].includes(k))
          choices = ContrastPlan.options(settings, k, choices)
        if (k === 'band' && m.controls.includes('linearErrors') && settings.linearErrors !== 'standard')
          choices = choices.filter(([id]) => id !== 'prediction')
        if (k === 'inverseBand' && settings.curveWeights !== 'equal')
          choices = choices.filter(([id]) => id !== 'prediction')
        const extra = ['equation', 'secondModel'].includes(k)
          ? '<div class="lab-hint">' +
            esc(meta.equations[v]) +
            '<br>' +
            esc(meta.parameterOrder[v]) +
            '</div>' +
            EquationGallery.entry(k, v, meta)
          : ''
        return f('option.' + k, ctl.label, v, 'select', { choices }) + extra
      })
      .join('')
    const roleFields = settings.facet?.series ? '' : VariableUI.fields(m, settings, colIndices, t)
    const assignment = roleFields + VariablePicker.entry(m, settings, colIndices, t)
    const variables = assignment ? section('Variables', assignment, true, 'roles') : ''
    const columns = section(
      'Input columns · ' + colIndices.length,
      inputs,
      !roleFields && t.headers.length !== colIndices.length,
      'columns',
    )
    const notes = result?.notes?.length ? section('Method notes', result.notes.map(help).join('')) : ''
    return (
      '<div class="lab-calculation"><h3>' +
      esc(m.title) +
      '</h3>' +
      help(m.help) +
      '</div>' +
      FacetUI.setup(m, settings, colIndices, t, result) +
      (key === 'function' || m.settingsOnly ? '' : variables + columns) +
      (fields ? section('Settings', fields, true, 'controls') : '') +
      '<div class="lab-pad"><div class="lab-row">' +
      b('run', 'play', 'Run again', '', 'border') +
      b('defaults', 'rotate-ccw', 'Reset') +
      '</div>' +
      (m.studyAllowed && !workflow && !settings.facet
        ? b('studyFrom', 'dices', 'Repeat as a simulation', '', 'border sim-from')
        : '') +
      '</div>' +
      notes
    )
  }
  function drawInspector() {
    q('#dlTabs').innerHTML = toggle(
      'side:',
      [
        ['setup', 'Setup', 'sliders-horizontal'],
        ['style', 'Style', 'palette'],
      ],
      side,
    )
    const body =
      side === 'style'
        ? value || inspectorSource
          ? '<div class="lab-pad">' +
            b(
              'chartLooks',
              'panels-top-left',
              'Graph styles',
              'Preview, save or copy the appearance of another graph',
              'border',
            ) +
            '</div>' +
            plotAppearance(value || { ...inspectorSource, style })
          : '<div class="lab-pad">' + help('Choose a valid dataset to style the graph.') + '</div>'
        : controls()
    unfold(q('#dlInspector'), body)
    if (frozen) actionDisabled('side:setup', true)
    icons()
  }
  function drawOutputBar() {
    if (!result) return
    const choices = [
      ...(workflow ? [] : result.plots.map((v, i) => ['plot:' + i, v.title || 'Graph ' + (i + 1)])),
      ...result.tables.map((v, i) => ['table:' + i, 'Table · ' + v.name]),
    ]
    q('#dlPlotBar').innerHTML =
      ico(kind === 'table' ? 'table-2' : 'chart-no-axes-combined') +
      '<select aria-label="Preview output" data-bind="output">' +
      (ordinal < 0 ? '<option disabled selected>Choose a replacement</option>' : '') +
      options(choices, kind + ':' + ordinal) +
      '</select><div class="spacer"></div>' +
      (kind === 'table'
        ? b('makeSheet', 'sheet', 'Use as data', 'Create a linked worksheet from this table')
        : '') +
      (!workflow && !frozen && result.tables.length + result.plots.length > 1
        ? b('resultPage', 'layout-grid', 'Arrange results', 'Place several linked graphs and tables on one page')
        : '') +
      b('style', 'palette', 'Style', 'Change appearance', side === 'style' ? 'is-on' : '') +
      b('svg', 'download', '', 'Download graph or table as SVG') +
      b(
        view === 'graph' ? 'view:split' : 'view:graph',
        view === 'graph' ? 'minimize-2' : 'maximize-2',
        '',
        'Toggle full preview',
      )
    icons()
  }
  let lastAudit = {}
  const focusLabel = (i) => {
    side = 'style'
    ui.root.classList.remove('hide-right')
    if (innerWidth < 890) ui.root.classList.add('show-right')
    drawOutputBar()
    drawInspector()
    const section = q('[data-fold="callouts"]')
    if (!section) return
    section.open = true
    const box = section.querySelector('[data-callout="' + i + '"]')
    if (box) box.scrollIntoView({ block: 'nearest' })
  }
  const labelTool = LabelUI.bind(q('#dlPreview'), () => value, {
    focus: focusLabel,
    restore: () => preview(),
    move(i, delta, final) {
      if (!value || !style.annotations?.[i]) return
      if (final) {
        Object.assign(style.annotations[i], delta)
        changed = true
        preview()
        for (const [k, v] of Object.entries(delta)) {
          const input = q('[data-bind="label.' + i + '.' + k + '"]')
          if (input) input.value = String(v)
        }
      } else {
        const annotations = style.annotations.map((q, j) => (j === i ? { ...q, ...delta } : q))
        q('#dlPreview').innerHTML = ScientificDrawing.svg({
          ...value,
          style: { ...value.style, annotations },
        })
      }
    },
    pin(target) {
      const labels = (style.annotations ??= [])
      const { x, y, series, point, shape, paint, note, tint } = target
      const existing = labels.findIndex(
        (v) =>
          v.point === point &&
          (v.panel
            ? v.panel === target.panel && v.localSeries === target.localSeries
            : v.series === series),
      )
      if (existing >= 0) return focusLabel(existing)
      if (labels.length >= 80) return ui.check(new Error('Use up to 80 data labels.'))
      const dy = target.cy - (target.frameTop ?? lastAudit.axes.frame[1]) < 42 ? 34 : -34
      labels.push({
        x,
        y,
        series,
        point,
        ...(target.panel ? { panel: target.panel, localSeries: target.localSeries } : {}),
        paint,
        shape,
        content: note ? 'detail' : target.mapped ? 'mapped' : target.area ? 'area' : 'value',
        label: (note || target.value).slice(0, 100),
        dx: 0,
        dy,
        arrow: true,
        box: true,
        leaderColor: tint,
      })
      changed = true
      preview()
      focusLabel(labels.length - 1)
    },
  })
  DisplayUI.rotation(
    q('#dlPreview'),
    () => value,
    (v) => {
      Object.assign(style, v)
      changed = true
      preview()
      for (const [key, n] of Object.entries(v)) {
        const field = q('[data-bind="style.' + key + '"]')
        if (field) field.value = String(n)
      }
    },
  )
  function preview(focusStyle = false) {
    if (!ui.alive()) return
    try {
      if (frozen) value = ScienceData.chart({ ...chart, style })
      else {
        if (!result) return
        value = ScienceData.linked(source(), result, ordinal, kind, inputOptions(), style)
        previousOutput = value.link?.outputName || ''
      }
      if (value.plot?.dual && style.secondAxis == null) style.secondAxis = 'series'
      if (style.secondAxis === 'series' && value.plot) AxisUI.assign(style, value.plot)
      if (target?.plotGroup && value.plot) {
        const items = doc.things
          .filter((o) => o.plotGroup?.id === target.plotGroup.id)
          .map((o) => (o.id === target.id ? { ...o, chart: value } : { ...o }))
        const current = items.find((o) => o.id === target.id)
        if (current) {
          PlotGroups.refresh({ things: items })
          value = current.chart
        }
      }
      inspectorSource = value
      const box = q('#dlPreview')
      const metrics = q('#dlDesign')
      metrics.hidden =
        frozen || (!lookup()?.settingsOnly && !result?.highlights?.length) || !result || kind !== 'plot'
      metrics.innerHTML = metrics.hidden ? '' : DesignUI.overview(key, settings, result)
      const audit = { collect: true }
      box.innerHTML = ScientificDrawing.svg(value, audit)
      lastAudit = audit
      labelTool.update(audit)
      if (value.plot?.raster) ScanCanvas.monitor(box, value)
      const note = q('#dlInspector .dl-gap-note')
      if (note && audit.axes) note.innerHTML = help(AxisUI.gapNote(audit.axes.inBreaks))
      const rotate = SpecialPlots.kind(value.plot?.series[0]?.shape) === 'orthographic'
      box.classList.toggle('dl-3d', rotate)
      if (rotate) {
        box.tabIndex = 0
        box.title = 'Drag or use the arrow keys to rotate. Double-click or press Home to reset.'
        box.setAttribute('aria-label', '3D graph. ' + box.title)
      } else for (const attr of ['title', 'tabindex', 'aria-label']) box.removeAttribute(attr)

      ui.acceptEl.querySelector('span').textContent = workflow
        ? 'Apply calculation'
        : (target ? 'Update ' : 'Add ') + (kind === 'table' ? 'table' : 'graph')
      const linked = Artboards.items(doc).filter(
        (o) =>
          o.chart?.link?.sheet === currentId ||
          o.table?.link?.sheet === currentId ||
          SeriesGraph.uses(o, currentId) ||
          o.field?.sheet === currentId,
      ).length
      let info = frozen
        ? 'Saved result · Style only'
        : lookup()?.settingsOnly
          ? 'Design settings · Worksheet values are ignored'
          : result.rows +
            ' rows · ' +
            result.columns.length +
            (result.columns.length === 1 ? ' column' : ' columns') +
            (linked ? ' · ' + linked + ' linked object' + (linked === 1 ? '' : 's') : '')
      if (kind === 'table') {
        const t = value.table
        if (t.rows.length > (style.rowCount || 10) || t.headers.length > (style.colCount || 6))
          info = 'Table preview shows a subset. Choose rows and columns in Style.'
      }
      if (audit.map) {
        const {present,missing,labelsOmitted,clipped} = audit.map
        info = present + ' values · ' + missing + ' missing' +
          (clipped ? ' · ' + clipped + ' outside scale' : '') +
          (labelsOmitted ? ' · ' + labelsOmitted + ' labels too small' : '')
      }
      if (value.groupView) {
        const { warning, narrowed, limits } = value.groupView
        const axes = ['x', 'y'].filter((k) => limits?.[k + 'Min'] != null).map((k) => k.toUpperCase()).join(' and ')
        info += warning
          ? ' · Graph matching paused. ' + warning
          : narrowed
            ? ' · Reference narrows the ' + narrowed.join(' and ') + ' range'
            : axes ? ' · Shared ' + axes + (axes.length > 1 ? ' ranges' : ' range') : ' · Matched graphs'
      }
      if (value.plot?.facets) info += ' · ' + value.plot.facets.cells.length + ' panels'
      if (rotate) info += ' · Drag to rotate'
      if (audit.axes?.hiddenCallouts?.length)
        info += ' · ' + audit.axes.hiddenCallouts.length + ' labels outside the view'
      else if (audit.samples?.size && !style.annotations?.length)
        info += ' · Double-click a point to label it'
      ui.message(info)
      ui.wait(false)
    } catch (error) {
      value = null
      labelTool.update(null)
      ui.wait(true)
      q('#dlPreview').classList.remove('dl-3d')
      q('#dlPreview').innerHTML =
        '<div class="lab-placeholder">' +
        ico('triangle-alert') +
        '<h3>Check the graph settings</h3>' +
        help(error.message) +
        b('styleReset', 'rotate-ccw', 'Reset style') +
        '</div>'
      ui.check(error)
    }
    if (focusStyle) drawInspector()
  }

  function schedule(delay = 320, prepared) {
    const stamp = ++runNumber
    clearTimeout(timer)
    if (frozen) return
    ui.wait(true)
    value = null
    inspectorSource = null
    ui.message('Updating results…', false, true)
    q('#dlDesign').hidden = true
    q('#dlPreview').classList.add('is-pending')
    function compute() {
      task = calculate(stamp, prepared).finally(() => {
        if (stamp === runNumber) task = null
      })
      return task
    }
    if (!delay) return compute()
    timer = setTimeout(compute, delay)
  }
  async function calculate(stamp, prepared) {
    if (!ui.alive() || stamp !== runNumber) return
    let t = source()
    try {
      if ((t.source || t.formulas) && Worksheets.lineage(workspace()).find((v) => v.id === t.id)?.stale) {
        const refreshed = await Worksheets.refresh(workspace(), calculateStep, { only: [t.id] })
        if (!valid() || stamp !== runNumber) return
        sheets = refreshed.doc.sheets
        t = source()
        if (t.formulas) grid.showCalculated(t)
        else {
          grid.show(true)
          drawInspector()
        }
      }
      const data = Worksheets.contents(t)
      const independent = lookup()?.settingsOnly || ['simulate', 'power', 'simulate_counts'].includes(key)
      if (!data.rows.length && independent) data.rows = [data.headers.map(() => null)]
      if (!data.rows.length) throw Error('Enter observations below, paste a table or try the example.')
      const options = inputOptions()
      const reuse = prepared && prepared.method === key &&
        Object.keys(prepared.options).length === Object.keys(options).length &&
        Object.keys(options).every(k => Object.hasOwn(prepared.options, k) && JSON.stringify(prepared.options[k]) === JSON.stringify(options[k])) &&
        JSON.stringify(prepared.table) === JSON.stringify(data)
      const answer = reuse ? prepared.result : await request(
        'analyze',
        { method: key, table: data, options },
        ui.events.signal,
      )
      if (!valid() || stamp !== runNumber) return
      const sameResult = result?.method === key || (!result && link?.method === key)
      result = answer
      if (prepared && !workflow) {
        const plot = answer.plots.findIndex(p => p.title === prepared.output)
        const table = answer.tables.findIndex(t => t.name === prepared.output)
        if (plot >= 0 || table >= 0) {
          kind = plot >= 0 ? 'plot' : 'table'
          ordinal = plot >= 0 ? plot : table
          if (table >= 0) tableIndex = table
          if (previousOutput !== prepared.output) style = Object.fromEntries(Object.entries(style).filter(([k]) =>
            ['ink', 'background', 'palette', 'theme', 'font', 'transparent', 'ratio', 'size'].includes(k)))
        }
      }
      if (sameResult && !prepared && !workflow && (
        (options.curveBootstrap && CurveRefits.conditional(previousOutput)) ||
        (options.curveOmit && CurveOmission.conditional(previousOutput)))) {
        const names = result[kind + 's'].map(v => kind === 'table' ? v.name : v.title)
        ordinal = names.indexOf(previousOutput)
        if (ordinal < 0 || names.lastIndexOf(previousOutput) !== ordinal) {
          ordinal = -1
          ui.wait(true)
          q('#dlPreview').innerHTML = '<div class="lab-placeholder"><h3>Choose another result</h3>' +
            help('“' + previousOutput + '” is unavailable. Check your refit settings or choose another output above.') + '</div>'
          drawOutputBar()
          drawViews()
          drawInspector()
          return
        }
      }
      if (workflow && !result.tables.length) throw Error('Choose a method that produces a table.')
      if (workflow || !result.plots.length) kind = 'table'
      if (!result.tables.length) kind = 'plot'
      if ((kind === 'table' && !result.tables[ordinal]) || (kind === 'plot' && !result.plots[ordinal]))
        ordinal = 0
      tableIndex = workflow ? ordinal : Math.max(0, Math.min(tableIndex, result.tables.length - 1))
      tablePage = 0
      preview()
      drawOutputBar()
      drawViews()
      if (!q('#dlInspector').contains(document.activeElement) || side === 'style') drawInspector()
      const warning = result.notes.find((t) =>
        /incomplete|omitted|missing observations|unstable|small samples|may be unreliable|failed|did not converge|invalid|singular|ignored/i.test(
          t,
        ),
      )
      if (warning && value) ui.message(warning)
      if (arrange && value && !workflow && !frozen) {
        const plan = arrange
        arrange = null
        if (plan.current) {
          kind = plan.current.kind
          ordinal = plan.current.index
          preview()
          drawOutputBar()
        }
        openResults(plan)
      }
    } catch (error) {
      if (!ui.alive() || stamp !== runNumber) return
      value = null
      result = null
      q('#dlPlotBar').innerHTML = '<h4>' + esc(lookup()?.title || 'Data') + '</h4>'
      q('#dlPreview').innerHTML =
        '<div class="lab-placeholder">' +
        ico('table-properties') +
        '<h3>' +
        (lookup()?.settingsOnly ? 'Check the design' : noData() ? 'Start with data' : 'Check the input') +
        '</h3>' +
        help(error.message) +
        '<div class="lab-row lab-wrap">' +
        b('paste', 'clipboard-paste', 'Paste') +
        b('side:setup', 'sliders-horizontal', 'Setup') +
        b('example', 'flask-conical', 'Try example', '', 'border') +
        '</div></div>'
      ui.wait(true)
      drawViews()
      ui.check(error)
    } finally {
      if (ui.alive() && stamp === runNumber) q('#dlPreview').classList.remove('is-pending')
    }
  }
  function showOutput(k, i) {
    kind = k
    ordinal = i
    if (workflow) tableIndex = i
    style = Object.fromEntries(
      Object.entries(style).filter(([k]) =>
        ['ink', 'background', 'palette', 'theme', 'font', 'transparent', 'ratio', 'size'].includes(k),
      ),
    )
    preview(true)
    drawOutputBar()
    drawViews()
  }
  function importText(text) {
    const grid = Worksheets.parse(text)
    ui.overlay(
      'Paste data',
      help('Paste a table from a spreadsheet, or use comma, semicolon or tab separators.') +
        '<textarea id="dlPaste" spellcheck="false" aria-label="Pasted table">' +
        esc(text) +
        '</textarea>' +
        f('hasHeader', 'First row contains headings', Worksheets.hasLabels(grid), 'check') +
        f('pasteTarget', 'Destination', 'new', 'select', {
          choices: [
            ['new', 'New worksheet'],
            ['replace', 'Replace current data'],
            ['at', 'At selected cell'],
          ],
        }),
      'Use data',
      (layer) => pasteBlock(layer.querySelector('#dlPaste').value, layer),
      'clipboard-paste',
    )
  }
  function pasteBlock(text, layer) {
    const gridData = Worksheets.parse(text)
    const header = layer.querySelector('[data-bind=hasHeader]').checked
    const destination = layer.querySelector('[data-bind=pasteTarget]').value
    if (destination === 'new')
      useSheet(Worksheets.asSheet(Worksheets.fromGrid(gridData, header), 'Pasted data', id()))
    else if (destination === 'replace') grid.paste(gridData, true, header)
    else grid.paste(gridData.slice(header ? 1 : 0))
    if (view === 'results' || view === 'graph') view = 'split'
    drawViews()
  }
  function pasteDialog() {
    ui.overlay(
      'Paste data',
      help('Copy cells from Excel or another spreadsheet. Blanks stay empty.') +
        '<textarea id="dlPaste" spellcheck="false" aria-label="Pasted table" placeholder="Control&#9;Group B&#10;5.1&#9;6.4&#10;4.8&#9;7.2"></textarea>' +
        f('hasHeader', 'First row contains headings', true, 'check') +
        f('pasteTarget', 'Destination', 'new', 'select', {
          choices: [
            ['new', 'New worksheet'],
            ['replace', 'Replace current data'],
            ['at', 'At selected cell'],
          ],
        }),
      'Use data',
      (layer) => pasteBlock(layer.querySelector('#dlPaste').value, layer),
      'clipboard-paste',
    )
    q('#dlPaste').oninput = (e) => {
      try {
        q('[data-bind=hasHeader]').checked = Worksheets.hasLabels(Worksheets.parse(e.target.value))
      } catch {}
    }
  }
  async function readData(file) {
    if (!file) return
    if (file.size > 36 * 1024 * 1024) throw Error('Choose a workbook up to 36 MiB.')
    const name = file.name.replace(/\.[^.]+$/, '')
    ui.message('Reading ' + file.name + '…', false, true)
    if (WorkbookUI.formats.test(file.name)) {
      return WorkbookUI.open(
        ui,
        file,
        (items) => {
          const remaining = sheets.filter((t) => !(t.id === currentId && scratch.has(t.id)))
          ScienceData.sheets([...remaining, ...items])
          loadId++
          useSheet(items[0])
          for (const extra of items.slice(1)) {
            extra.name = newName(extra.name)
            sheets.push(extra)
          }
          if (view === 'results') view = 'split'
          drawSheetBar()
          drawViews()
        },
        target || workflow
          ? null
          : {
              original: { ...doc, sheets: sheets.filter((t) => !scratch.has(t.id)) },
              calculate: calculateStep,
              async place(prepared, visible) {
                if (!valid()) throw Error('The active figure changed. Reopen this project.')
                const { doc: base } = await Worksheets.refresh(this.original, calculateStep)
                if (!visible()) return false
                if (!valid()) throw Error('Check the current figure before importing.')
                const result = WorkbookProjects.place(engine, base, prepared)
                LabUI.accept(result.doc, result.selection)
                if (result.destination === 'board' || prepared.arrange.destination === 'fit') fit()
                const count = (n, term) => n + ' ' + term + (n === 1 ? '' : 's')
                toast(
                  'Added ' +
                    count(prepared.sheets.length, 'worksheet') +
                    (prepared.outputs.length ? ' and ' + count(prepared.outputs.length, 'panel') : '') +
                    '.',
                )
                return true
              },
            },
      )
    } else {
      const text = await file.text()
      const grid = Worksheets.parse(text, /\.tsv$/i.test(file.name) ? '\t' : null)
      if (!ui.alive()) return
      if (!Worksheets.hasLabels(grid)) return importText(text)
      useSheet(Worksheets.asSheet(Worksheets.fromGrid(grid), name, id(), { origin: file.name }))
    }
    if (view === 'results') view = 'split'
    drawViews()
  }
  function openResults(plan) {
    if (!value || !result || publishing) throw Error('Wait for a valid result before arranging panels.')
    const shown = result, revision = source().revision
    return ResultPageUI.open(ui, {
      original: workspace(), sheet: source(), result, settings: inputOptions(), kind, index: ordinal, style, plan,
    }, (outputs, layout) => commit(false, { result: shown, revision, outputs, layout }))
  }
  async function commit(only = false, page = null) {
    if (publishing) return
    if (!valid()) throw Error('This project has changed. Close this window and reopen the graph.')
    if (!only && !value) throw Error('Wait for a valid result before placing it.')
    publishing = true
    const revision = runNumber
    ui.wait(true)
    actionDisabled('saveOnly', true)
    ui.message('Checking linked results…', false, true)
    try {
      let next = { ...doc, sheets }
      const selected = []
      if (!frozen) {
        const refreshed = await Worksheets.refresh(
          next,
          (payload) => request('analyze', payload, ui.events.signal),
          { skip: target && !only && !page ? [target.id] : [] },
        )
        if (!valid() || revision !== runNumber)
          throw Error('The worksheet changed. Check the preview and try again.')
        next = refreshed.doc
      }
      if (page) {
        const input = next.sheets.find((t) => t.id === currentId)
        if (!input || input.revision !== page.revision || result !== page.result)
          throw Error('The worksheet changed. Check the preview and try again.')
        const out = ResultPages.build(engine, next, input, result, inputOptions(), page.outputs, page.layout)
        if (!valid() || revision !== runNumber) throw Error('Check the current preview and try again.')
        LabUI.accept(out.doc, out.selection)
        if (out.destination === 'board') fit()
        return true
      }
      if (!only) {
        let final = value
        if (!frozen) {
          const upstream = next.sheets.find((t) => t.id === currentId)
          if (upstream.revision !== value.link.revision) {
            const r = await request(
              'analyze',
              { method: key, table: Worksheets.contents(upstream), options: inputOptions() },
              ui.events.signal,
            )
            final = ScienceData.linked(upstream, r, ordinal, kind, inputOptions(), style)
          }
        }
        if (link?.outputName && !frozen && final.link) ResultPages.pin(final, result, kind, ordinal)
        const [cw, ch] = ScienceData.sizes(final)
        if (target) {
          const [oldW, oldH] = ScienceData.sizes(target.chart)
          const resize = oldW * ch !== oldH * cw
          next.things = next.things.map((o) =>
            o.id === target.id ? { ...o, chart: final, ...(resize ? { h: (o.w * ch) / cw } : {}) } : o,
          )
          selected.push(target.id)
        } else {
          const obj = item('chart', ...LabUI.fitItem(cw, ch), { chart: final })
          next.things = [...next.things, obj]
          selected.push(obj.id)
          if (pairImage && currentId === sheetId && q('[data-bind=pairImage]')?.checked)
            next = ScienceData.pairedPanels(next, pairImage, obj.id)
        }
      }
      if (!valid() || revision !== runNumber) throw Error('Check the current preview and try again.')
      LabUI.accept(next, only ? sel : selected)
      if (only) toast('Worksheets saved with the figure.')
      return true
    } finally {
      publishing = false
      if (ui.alive()) {
        ui.wait(!value)
        actionDisabled('saveOnly', false)
      }
    }
  }
  function setStyle(bind, el) {
    const [where, a, k] = bind.split('.')
    let v =
      el.type === 'checkbox'
        ? el.checked
        : el.type === 'number'
          ? el.value === ''
            ? undefined
            : +el.value
          : el.value
    if (where === 'style') {
      if (v == null || (v === '' && el.type !== 'text')) delete style[a]
      else style[a] = v
      if (a === 'secondAxis') AxisUI.assign(style, (value || inspectorSource)?.plot)
      if (a === 'theme' && v === 'mono') style.palette = 'slate'
      else if (a === 'theme' && style.palette === 'slate') delete style.palette
      if (a === 'palette') {
        delete style.accent
      }
    } else {
      const slot = {
        tone: 'tones',
        compare: 'comparisons',
        ref: 'references',
        gap: 'axisBreaks',
        tick: 'extraTicks',
        label: 'annotations',
      }[where]
      const entries = (style[slot] ??= [])
      while (entries.length <= +a) entries.push({})
      entries[a] ??= {}
      if (v == null || (where === 'tone' && v === '')) delete entries[a][k]
      else entries[a][k] = k === 'a' || k === 'b' ? Number(v) : v
    }
    changed = true
    preview()
  }
  function assignColumns(next) {
    if (settings.levelOrder)
      settings.levelOrder = VariablePicker.reassign(lookup(), settings, colIndices, next)
    colIndices = next
  }
  function editComparisons() {
    ContrastPlan.open(ui, lookup(), settings, source(), colIndices, (updates) => {
      Object.assign(settings, updates)
      ContrastPlan.sync(settings, 'contrastSet')
      changed = true
      ordinal = tablePage = tableIndex = 0
      drawInspector()
      schedule(0)
    })
  }
  function setRole(index, value) {
    const t = source()
    const rows = VariableUI.slots(lookup(), settings, colIndices, t.headers.length)
    assignColumns(VariableUI.assign(rows[index], value, colIndices))
    changed = true
    drawInspector()
    schedule()
  }
  VariableUI.drag(ui, setRole)
  ui.field = (bind, el, event) => {
    const v = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value
    if (/^(style|tone|label|compare|tick|ref|gap)\./.test(bind)) {
      if (el.type === 'number' && !el.validity.valid) return
      if (event === 'input') setStyle(bind, el)
      if (event === 'change') {
        setStyle(bind, el)
        if (
          (value || inspectorSource) &&
          (el.tagName === 'SELECT' ||
            el.type === 'checkbox' ||
            el.type === 'color' ||
            bind.endsWith('.end'))
        )
          drawInspector()
      }
      return
    }
    if (event !== 'change') return
    if (bind.startsWith('facet.')) {
      assignColumns(FacetUI.update(bind.slice(6), v, source(), settings, colIndices.slice(), lookup()))
      ordinal = 0
      tableIndex = tablePage = 0
      changed = true
      drawInspector()
      return schedule(0)
    }
    if (bind.startsWith('slot.')) return setRole(Number(bind.slice(5)), v)
    if (bind === 'insertFunc' && v) {
      el.value = ''
      return mathInsert((selected) => mathExample(v, selected || 'A'))
    }
    if (bind === 'category') {
      if (v === 'search') return
      category = v
      const pick = details.find((m) => (m.category || m.section) === v)
      if (pick) mode = area(pick)
      q('#dlSearch').value = search = ''
      methods()
      q('#dlMethods').scrollTop = 0
      return
    }
    if (bind === 'livePairs') {
      const pairs = all('[data-bind=livePairs]:checked').map((node) => node.value)
      if (pairs.length > 10) {
        el.checked = false
        throw Error('Choose up to ten linked comparisons.')
      }
      style.testPairs = pairs
      changed = true
      preview(true)
      return
    }
    if (bind === 'sheetName') {
      source().name = v.trim().slice(0, 120) || 'Worksheet'
      drawSheetBar()
      changed = true
    } else if (bind === 'sheetSelect') {
      const t = sheets.find((t) => t.id === v)
      if (t) useSheet(t, { add: false, edit: false })
    } else if (bind === 'result') {
      tableIndex = +v
      if (workflow) {
        ordinal = tableIndex
        preview()
        drawOutputBar()
      }
      tablePage = 0
      drawResults()
    } else if (bind === 'output') {
      const [k, i] = v.split(':')
      showOutput(k, +i)
    } else if (bind.startsWith('option.')) {
      const k = bind.slice(7)
      if (k === lookup().contrastSelector && v === 'planned') {
        el.value = settings[k]
        return editComparisons()
      }
      if (el.type === 'number' && (!el.value || !el.validity.valid)) {
        el.reportValidity()
        el.value = k === 'confidence' || k === 'loaCoverage' ? settings[k] * 100 : settings[k]
        return
      }
      if (k === 'mapX' || k === 'mapY') {
        const other = k === 'mapX' ? 'mapY' : 'mapX'
        if (+settings[other] === +v) settings[other] = +settings[k]
      }
      settings[k] =
        k === 'confidence' || k === 'loaCoverage'
          ? v / 100
          : meta.controls[k]?.type === 'number'
            ? Number(v)
            : v
      if (k === 'intervalMode' && v === 'recurrent') settings.clusterSE = true
      if (settings.contrastPlan) ContrastPlan.sync(settings, k)
      if (k === 'categoryLayer' && v === 'rain' && ['aligned','strip'].includes(settings.categoryDots)) settings.categoryDots='auto'
      if (k === 'mapOrder' && v !== 'input') delete settings.levelOrder
      if (k === 'mapValues') {
        if (v === 'category' && !['error','count','mode'].includes(settings.mapSummary)) settings.mapSummary = 'error'
        if (v === 'number' && settings.mapSummary === 'mode') settings.mapSummary = 'error'
      }
      if (['mapValues','mapSummary'].includes(k) && settings.mapValues === 'category' && settings.mapSummary !== 'count') settings.mapScale = 'none'
      if (lookup().roleControl === k) {
        assignColumns(VariableUI.fit(lookup(), settings, colIndices))
        const required = VariableUI.slots(lookup(), settings, colIndices, source().headers.length).filter(
          (r) => !r.optional,
        ).length
        for (let i = 0; i < source().headers.length && colIndices.length < required; i++)
          if (!colIndices.includes(i)) colIndices.push(i)
      }
      if (['equation', 'formula', 'plotFormula'].includes(k)) {
        for (const x of CurveUI.fields) delete settings[x]
        delete settings.curveReadings
        drawInspector()
      }
      if (k === 'curveScore' && ['mae', 'rmse'].includes(v)) {
        if (settings.curveSplit === 'none') settings.curveSplit = 'randomX'
        settings.curveAverage = false
      }
      if (k === 'curveSplit' && v === 'none' && ['mae', 'rmse'].includes(settings.curveScore)) {
        settings.curveScore = 'aicc'
      }
      if (k === 'absolute' && v && settings.curveBootstrap && settings.curveBootstrap !== 'none')
        settings.curveBootstrap = 'normal'
      if (['equation', 'formula', 'reviewCurve', 'fitShare', 'shared', 'fixed'].includes(k) && lookup()?.controls.includes('curveCoefficient')) Object.assign(settings, { curveCoefficient: 1, curveJoint: 0 })
      if (['equation', 'formula', 'reviewCurve', 'seriesReview', 'curveObservations', 'curveWidth', 'fitShare', 'shared', 'fixed'].includes(k) && lookup()?.controls.includes('curveOmit')) Object.assign(settings, { omitCase: 0, omitParameter: 0 })
      if (k === 'curveLoss' && v !== 'linear') {
        if (settings.curveOmit) settings.curveOmit = 'none'
        if (settings.curveBootstrap) settings.curveBootstrap = 'none'
        settings.profile = false
        settings.absolute = false
      }
      if (k === 'linearErrors' && v !== 'standard' && settings.band === 'prediction')
        settings.band = 'confidence'
      if (k === 'curveWeights' && v !== 'equal') {
        settings.absolute = false
        if (settings.inverseBand === 'prediction') settings.inverseBand = 'mean'
      }
      if (
        ['distanceKind', 'mantelOther'].includes(k) &&
        ['braycurtis', 'jaccard', 'hellinger'].includes(v) &&
        ['column', 'row'].includes(settings.matrixScale)
      )
        settings.matrixScale = 'raw'
      changed = true
      if (
        el.tagName === 'SELECT' ||
        el.type === 'checkbox' ||
        ['seriesReserve', 'rankPermute', 'agreementBoot'].includes(k)
      )
        drawInspector()
      schedule()
    } else if (bind.startsWith('col.')) {
      const i = +bind.slice(4)
      if (v && settings.facet?.by?.includes(i)) {
        el.checked = false
        throw Error('This column already labels the panels.')
      }
      const limit = settings.facet?.series ? 37 : VariableUI.limit(lookup(), settings)
      if (v && colIndices.length >= limit) {
        if (limit === 1) colIndices = []
        else {
          el.checked = false
          throw Error('Deselect a column first. Use up to ' + limit + ' inputs.')
        }
      }
      assignColumns(v ? [...colIndices, i] : colIndices.filter((j) => j !== i))
      drawInspector()
      schedule()
    }
  }
  ui.keys = (e) => {
    if (!frozen && shelf.keys(e)) return
    if (workflow) return
    if (
      (e.metaKey || e.ctrlKey) &&
      e.key.toLowerCase() === 'z' &&
      (!e.target.matches('input,textarea') ||
        (e.target.dataset.rc && e.target.value === e.target.dataset.old))
    ) {
      e.preventDefault()
      ui.action(e.shiftKey ? 'redo' : 'undo')
    }
  }
  ui.copy = grid.copy
  ui.paste = (e) => {
    if (workflow) return
    const text = e.clipboardData?.getData('text/plain')
    if (!text) return
    if (e.target.dataset.rc && !/[\n\t]/.test(text)) return
    if (e.target.matches('input,textarea') && !e.target.dataset.rc) return
    e.preventDefault()
    ui.event(() => {
      const fragment = Worksheets.parse(text)
      if (e.target.dataset.rc && !Worksheets.hasLabels(fragment)) grid.paste(fragment)
      else importText(text)
    })
  }
  ui.files = (files) => !workflow && readData(files[0])
  q('#dlFile').onchange = (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    ui.event(readData, file)
  }
  q('#dlSearch').oninput = (e) => {
    search = e.target.value.trim()
    category = 'all'
    methods()
    q('#dlMethods').scrollTop = 0
  }
  ui.action = async (cmd) => {
    const [action, arg] = cmd.split(':')
    if (workflow) {
      if (action === 'wfCancel') return finishRevision(false)
      if (action === 'accept') return applyRevision()
      if (action === 'useResult') return showOutput('table', tableIndex)
      if (
        [
          'undo',
          'redo',
          'paste',
          'saveOnly',
          'file',
          'blank',
          'example',
          'style',
          'workbook',
          'unlink',
          'editStep',
          'editData',
          'prism',
          'sheetTools',
          'gridTable',
          'makeSheet',
          'addRow',
          'addCol',
          'duplicateSheet',
          'deleteSheet',
        ].includes(action)
      )
        return
    }
    if (action === 'columns') return columnDialog(currentId, arg === 'begin')
    if (action === 'workbook') return workbook()
    if (action === 'editStep') return startRevision(currentId)
    if (action === 'accept' || action === 'saveOnly') return commit(action === 'saveOnly')
    if (action === 'gridTable') {
      const t = source()
      const [r, bottom, c, right] = grid.selection()
      const chosen = r !== bottom || c !== right
      const first = chosen ? c : 0
      const end = chosen ? right : Math.min(t.headers.length - 1, 5)
      const suggested = FigureTables.label([
        chosen && r > 0 ? r + 1 : 0,
        first,
        Math.min(t.rows.length, chosen ? bottom + 1 : 9),
        end,
      ])
      return ui.overlay(
        'Place a worksheet table',
        help(
          'Save the worksheets and open the table editor. The figure stays unchanged until you insert your table.',
        ) +
          f('gridTableSpan', 'Worksheet range', suggested, 'text', { id: 'dlTableSpan' }) +
          help(
            'Row 1 is the header. The first data row in this worksheet starts at A2 in the figure table. Use up to 2,400 cells, 120 rows and 40 columns.',
          ) +
          '<label class="lab-check"><input id="dlTableLinked" type="checkbox" checked>Update values when the worksheet changes</label>',
        'Save data and continue',
        async (layer) => {
          const range = layer.querySelector('#dlTableSpan').value.trim()
          const args = { sheet: t.id, range, linked: layer.querySelector('#dlTableLinked').checked }
          FigureTables.create({ sheets }, args, byId)
          if (await commit(true)) TableUI.open(null, args)
        },
        'table-2',
      )
    }
    if (action === 'resetError') {
      const row = arg === 'chart' ? style : style.tones?.[+arg]
      if (!row) return
      for (const k of ['errorPattern', 'errorColor', 'errorWeight', 'errorSide', 'xErrorSide','bandMode','band','bandEvery'])
        delete row[k]
      if (arg === 'chart') {
        delete row.errors
        delete row.caps
      }
      changed = true
      preview()
      drawInspector()
      return
    }
    if (action === 'categoryShape') {
      const field = q('[data-bind="option.categoryLayer"]')
      field.value = arg
      return ui.field(field.dataset.bind, field, 'change')
    }
    if (action === 'eventProfiles')
      return EventProfiles.open(ui, lookup(), settings, meta, source(), colIndices, (updates) => {
        Object.assign(settings, updates)
        changed = true
        tablePage = tableIndex = 0
        drawInspector()
        const stamp = runNumber + 1
        schedule(0)?.then(() => {
          if (!ui.alive() || stamp !== runNumber || !result || workflow) return
          const i = result.plots.findIndex((p) => / by profile( · |$)/.test(p.title))
          if (i !== -1 && (kind !== 'plot' || ordinal !== i)) showOutput('plot', i)
        })
      })
    if (action === 'comparisonPlan') return editComparisons()
    if (action === 'pickVariables' || action === 'orderLevels')
      return VariablePicker.open(ui, lookup(), settings, source(), colIndices, action === 'orderLevels', (cols, order) => {
        colIndices = cols
        if (lookup().categorySlots) {
          settings.levelOrder = order
          if (Object.keys(order).length && settings.mapOrder) settings.mapOrder = 'input'
        }
        changed = true
        ordinal = tablePage = tableIndex = 0
        drawInspector()
        schedule(0)
      })
    if (action === 'termBuilder')
      return RegressionUI.open(ui, lookup(), source(), colIndices, inputOptions(), (updates) => {
        settings = { ...settings, ...updates }
        changed = true
        ordinal = tablePage = tableIndex = 0
        drawInspector()
        schedule(0)
      })
    if (action === 'chartLooks' && value) {
      const sources = Artboards.items(doc)
        .filter((o) => o.id !== target?.id && o.kind === 'chart' && o.chart.type === 'scientific')
        .map((o, i) => ({ name: o.layerName || o.chart.title || 'Graph ' + (i + 1), style: o.chart.style }))
      return GraphLooks.open(ui, value, sources, (v) => {
        style = clone(v)
        changed = true
        preview(true)
      })
    }
    if (action === 'styleReset') {
      changed = true
      style = {}
      preview(true)
      return
    }
    if (action === 'resultPage' && !workflow && !frozen) return openResults()
    if (action === 'svg')
      return download(ScientificDrawing.svg(value), 'image/svg+xml', 'svg', value.title || doc.name)
    if (action === 'style' || action === 'side') {
      side = arg || 'style'
      drawInspector()
      drawOutputBar()
      if (innerWidth < 890) ui.root.classList.add('show-right')
      return
    }
    if (frozen) return
    if (action === 'view') {
      view = arg
      drawViews()
      drawOutputBar()
      return
    }
    if (action === 'star') return shelf.flip(arg, methods)
    if (action === 'mode') {
      category = 'all'
      search = q('#dlSearch').value = ''
      mode = arg
      methods()
      q('#dlMethods').scrollTop = 0
      return
    }
    if (action === 'studyEdit' || action === 'studyFrom') {
      if (!source()) throw Error('Choose a worksheet first.')
      const repeat = action === 'studyFrom' || key === 'study'
      const config =
        action === 'studyFrom'
          ? {
              columns: colIndices.slice(),
              studyConfig: SimulationUI.fromAnalysis(lookup(), inputOptions()),
            }
          : inputOptions()
      return SimulationUI.edit(ui, meta, Worksheets.contents(source()), config, repeat, (design) => {
        if (action === 'studyFrom') {
          key = 'study'
          settings = controlsFor()
          mode = area(lookup())
          search = q('#dlSearch').value = ''
          category = 'all'
          shelf.note(key)
          style = {}
          methods()
        }
        ordinal = tableIndex = tablePage = 0
        kind = 'plot'
        settings.studyConfig = design
        if (repeat) settings.studyPilot = false
        changed = true
        drawInspector()
        drawViews()
        schedule(0)
      })
    }
    if ((action === 'curveRefits' && lookup()?.controls.includes('curveBootstrap')) ||
        (action === 'curveOmission' && lookup()?.controls.includes('curveOmit'))) {
      const editor = action === 'curveOmission' ? CurveOmission : CurveRefits
      const current = value && result?.method === key ? result : null
      return editor.open(ui, lookup(), inputOptions(), meta, source(), current, value?.plot?.title || value?.table?.name, (options, prepared) => {
        Object.assign(settings, options)
        if (!prepared && editor.conditional(value?.plot?.title || value?.table?.name || '')) {
          kind = workflow ? 'table' : 'plot'
          ordinal = 0
          style = {}
        }
        changed = true
        drawInspector()
        schedule(0, prepared)
      })
    }
    if (action === 'peakEditor' && lookup()?.id === 'peak_area') {
      return PeakAreasUI.open(ui, inputOptions(), meta, source(), value?.plot?.title || value?.table?.name, (options, prepared) => {
        const {columns, ...changes} = options
        Object.assign(settings, changes)
        changed = true
        drawInspector()
        schedule(0, prepared)
      })
    }
    if (action === 'curveSummary') {
      return CurveReadingsUI.open(ui, lookup(), inputOptions(), meta, source(), (values) => {
        settings.curveReadings = values
        changed = true
        drawInspector()
        schedule(0)
      })
    }
    if (action === 'equations') {
      const field = arg
      return EquationGallery.open(ui, field, inputOptions(), meta, (value) => {
        if (lookup()?.controls.includes('curveCoefficient')) Object.assign(settings, { curveCoefficient: 1, curveJoint: 0 })
        if (lookup()?.controls.includes('curveOmit')) Object.assign(settings, { omitCase: 0, omitParameter: 0 })
        if (field === 'equation' && value !== settings.equation) {
          for (const k of CurveUI.fields) delete settings[k]
          delete settings.curveReadings
        }
        if (field === 'curveModels' && settings.reviewCurve) {
          const previous = settings.curveModels?.[settings.reviewCurve - 1]
          const identity = (entry) => JSON.stringify(typeof entry === 'string' ? { equation: entry } : entry)
          const match = value.findIndex((entry) => identity(entry) === identity(previous))
          const label = typeof previous === 'object' && previous?.name
          const named = label ? value.findIndex((entry) => entry?.name === label) : -1
          settings.reviewCurve = (match >= 0 ? match : named) + 1
        }
        settings[field] = value
        changed = true
        drawInspector()
        schedule(0)
      })
    }
    if (action === 'fitEdit')
      return CurveUI.edit(ui, lookup(), inputOptions(), meta, (next) => {
        if (lookup()?.controls.includes('curveCoefficient') && ['fixed','shared'].some(k =>
          Object.hasOwn(next, k) && JSON.stringify(next[k]) !== JSON.stringify(settings[k])))
          Object.assign(settings, { curveCoefficient: 1, curveJoint: 0 })
        Object.assign(settings, next)
        changed = true
        drawInspector()
        schedule(0)
      })
    if (action === 'guide') {
      return AnalysisGuideUI.open(
        ui,
        details,
        key,
        source(),
        !workflow && (!source() || scratch.has(currentId)),
        !!workflow,
        async (next, tryExample) => {
          category = 'all'
          search = q('#dlSearch').value = ''
          await choose(next, tryExample)
          q('#dlMethods .is-on')?.scrollIntoView({ block: 'nearest' })
        },
      )
    }
    if (action === 'method') return choose(arg)
    if (action === 'undo') return undoEdit(redo, undo)
    if (action === 'redo') return undoEdit(undo, redo)
    if (action === 'facetExample') {
      ++loadId
      const t = Worksheets.asSheet(meta.panelExample, 'Growth by site', id(), {
        example: true,
        origin: 'Synthetic panel example',
      })
      settings = controlsFor()
      kind = 'plot'
      ordinal = 0
      style = {
        facetHeader: 'rule',
        facetIndex: 'letters',
        facetOuter: true,
        title: 'Growth by site',
        y: 'Growth (mm)',
      }
      useSheet(t, { example: true })
      settings.facet = { by: [0, 1] }
      colIndices = [2, 3, 4]
      drawInspector()
      const box = q('[data-fold="facet"]')
      if (box) box.open = true
      drawSheetBar()
      schedule(0)
      return
    }
    if (action === 'example') return example(true)
    if (action === 'file') {
      q('#dlFile').click()
      return
    }
    if (action === 'paste') return pasteDialog()
    if (action === 'blank') {
      view = 'split'
      drawViews()
      return useSheet(Worksheets.asSheet(Worksheets.empty(), 'Worksheet', id()))
    }
    if (action === 'unlink') {
      const t = source(),
        ref = t.imageResult
      const linked = ref
        ? Artboards.items(doc).find((o) => o.id === ref.image && o.imageLab)
        : sheets.find((v) => v.id === t.source?.sheet)
      const name = ref ? linked?.iconName : linked?.name
      return ui.overlay(
        'Worksheet source',
        help(
          (ref ? 'Image Lab' : 'Worksheet') +
            ' · ' +
            (name || 'Source unavailable') +
            (ref?.unit ? ' · ' + ref.unit : ''),
        ) +
          help(
            'Unlink to edit these values independently. Graphs using this worksheet will stay linked to it.',
          ),
        'Unlink',
        () => {
          remember()
          delete t.source
          delete t.imageResult
          changed = true
          drawSheetBar()
          grid.show()
          historyButtons()
        },
        'unlink',
      )
    }
    if (action === 'duplicateSheet')
      return useSheet(
        Worksheets.asSheet(source(), source().name + ' copy', id(), { origin: 'Copy of ' + source().name }),
      )
    if (action === 'deleteSheet') {
      const t = source()
      if (
        Artboards.items(doc).some(
          (o) =>
            o.chart?.link?.sheet === t.id ||
            o.field?.sheet === t.id ||
            o.table?.link?.sheet === t.id ||
            SeriesGraph.uses(o, t.id),
        ) ||
        sheets.some((v) => v.source?.sheet === t.id)
      )
        throw Error(
          'This worksheet is used by a field, graph, table or calculation. Remove the dependent results first.',
        )
      return ui.overlay(
        'Delete worksheet?',
        help('Remove “' + t.name + '” from this workbook. The figure stays unchanged until you save.'),
        'Remove',
        () => {
          sheets = sheets.filter((d) => d !== t)
          if (sheets.length) useSheet(sheets[0], { add: false })
          else useSheet(Worksheets.asSheet(Worksheets.empty(), 'Worksheet', id()))
        },
        'trash-2',
      )
    }
    if (action === 'insertHeading' && colIndices.includes(+arg))
      return mathInsert(() => 'col(' + JSON.stringify(source().headers[+arg]) + ')')
    if (action === 'run') return schedule(0)
    if (action === 'defaults') {
      settings = controlsFor()
      singleColumnDefaults()
      drawInspector()
      schedule(0)
      return
    }
    if (action === 'upCol' || action === 'downCol') {
      const at = colIndices.indexOf(+arg)
      const reordered = colIndices.slice()
      reordered.splice(at, 1)
      reordered.splice(at + (action === 'upCol' ? -1 : 1), 0, +arg)
      assignColumns(reordered)
      drawInspector()
      schedule()
      return
    }
    if (action === 'resetColumns' || action === 'clearColumns') {
      delete settings.levelOrder
      colIndices =
        action === 'resetColumns'
          ? Worksheets.selectColumns(source().headers, lookup(), null, source().rows)
          : []
      colIndices = VariableUI.fit(lookup(), settings, colIndices).filter(
        (v) => !settings.facet?.by?.includes(v),
      )
      drawInspector()
      schedule()
      return
    }
    if (action === 'prevResult' || action === 'nextResult') {
      tablePage += action === 'nextResult' ? 1 : -1
      drawResults()
      return
    }
    if (action === 'placeResult') {
      view = 'graph'
      side = 'style'
      return showOutput('table', tableIndex)
    }
    if (action === 'useResult' || action === 'makeSheet') {
      if (!result || q('#dlPreview').classList.contains('is-pending'))
        throw Error('Wait for the result to finish updating.')
      const parent = source()
      const sheet = Worksheets.fromResult(
        result,
        action === 'makeSheet' ? ordinal : tableIndex,
        parent,
        inputOptions(),
        id(),
      )
      scratch.delete(parent.id)
      view = 'data'
      drawViews()
      key = 'describe'
      category = 'all'
      search = q('#dlSearch').value = ''
      mode = 'stats'
      settings = controlsFor()
      style = {}
      side = 'setup'
      methods()
      useSheet(sheet)
      return
    }
    if (action === 'copyData' || action === 'copyResult') {
      const t = action === 'copyResult' ? result.tables[tableIndex] : source()
      await navigator.clipboard.writeText(Worksheets.delimited([t.headers, ...t.rows], '\t', true))
      ui.message('Table copied.')
      return
    }
    if (action === 'exportData' || action === 'prism') {
      const t =
        (view === 'results' && result?.tables[tableIndex]) ||
        (value?.table && view === 'graph' && value.table)
      const send = () =>
        WorkbookUI.save(ui, sheets, source(), result?.tables || [], t, action === 'prism', !workflow)
      if (action === 'prism') return DesktopExchange.sheet(ui, readData, send)
      send()
      return
    }
    if (AxisUI.action((value || inspectorSource)?.plot, style, action, arg)) {
      changed = true
      preview(true)
      return
    }
    if (action === 'detachLabel') {
      const v = style.annotations[+arg]
      const item = lastAudit.axes?.callouts.find((q) => q.index === +arg)
      if (item) {
        v.x = item.x
        v.y = item.y
        v.label = item.text.slice(0, 100)
      }
      if (lastAudit.axes?.rightSeries?.includes(v.paint)) v.axis = 'right'
      for (const key of ['series', 'localSeries', 'point', 'paint', 'shape']) delete v[key]
      v.content = 'text'
      changed = true
      preview(true)
      return
    }
    if (action === 'addAnnotation' || action === 'addCompare') {
      const list = value?.plot?.series.flatMap((a) => a.points) || []
      if (action === 'addCompare') {
        const groups = [...new Set(list.map((v) => v[0]))]
        if (groups.length < 2) throw Error('Select a graph with at least two X positions.')
        ;(style.comparisons ??= []).push({ a: groups[0], b: groups[1], label: 'Comparison' })
      } else {
        const p = list[Math.floor(list.length / 2)] || [0, 0]
        if ((style.annotations?.length || 0) >= 80) throw Error('Use up to 80 data labels.')
        ;(style.annotations ??= []).push({ x: p[0], y: p[1], label: 'Label', arrow: true })
      }
      changed = true
      preview(true)
      return
    }
    if (action === 'removeCompare' || action === 'removeAnnotation') {
      style[action === 'removeCompare' ? 'comparisons' : 'annotations'].splice(+arg, 1)
      changed = true
      preview(true)
      return
    }
    grid.action(cmd)
  }
  try {
    if (chart && !link)
      throw Error(
        chart.imageResult
          ? 'Live Image Lab result · Edit the image to update values.'
          : chart.composition
            ? 'Linked series · Edit appearance here. Use Series to change the data.'
            : 'Saved result · Style only',
      )
    meta = await catalog('catalog')
    if (!valid()) return
    details = meta.methods
    if (!lookup()) throw Error('The saved analysis is unavailable in this version.')
    if (link && !source()) throw Error('The source sheet was not included with this result.')
    mode = area(lookup())
    if (lookup().settingsOnly && view === 'split') view = 'graph'
    settings = { ...controlsFor(), ...settings }
    methods()
    q('#dlMethods .is-on')?.scrollIntoView({ block: 'nearest' })
    drawViews()
    if (panels) await ui.action('facetExample')
    else if (initial)
      useSheet(Worksheets.asSheet(initial, initial.name || 'Measurements', id(), {
        origin,
        ...(initialExample ? { example: true } : {}),
      }), {
        example: initialExample,
        columns: initialOptions.columns,
      })
    else if (source()) useSheet(source(), { add: false, edit: false, columns: initialOptions.columns })
    else await example()
    if (valid() && view === 'graph') drawViews()
    if (valid() && initialFile) await ui.event(readData, initialFile)
  } catch (error) {
    if (!ui.alive()) return
    if (chart) {
      frozen = true
      side = 'style'
      view = 'graph'
      ui.root.classList.add('hide-left')
      q('#labToolbar').innerHTML = '<span class="lab-quiet">Saved result</span>'
      q('#dlSource').innerHTML = ''
      drawViews()
      q('#dlViews').innerHTML = help(error.message)
      q('#dlPlotBar').innerHTML = b('svg', 'download', 'Save SVG')
      q('#labBottom').innerHTML = ''
      preview(true)
    } else {
      ui.check(error)
      q('#labCenter').innerHTML =
        '<div class="lab-placeholder">' +
        ico('monitor') +
        '<h3>Data & graphs</h3>' +
        help(error.message) +
        b('close', 'arrow-left', 'Back to figure', '', 'border') +
        '</div>'
      q('#labToolbar').innerHTML = ''
      q('#labBottom').innerHTML = ''
      q('#labLeft').innerHTML = ''
      q('#labRight').innerHTML = ''
    }
  }
}
