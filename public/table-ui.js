// Edit an isolated draft. The preview is the same vector layout as the
// printed figure. Applying a draft adds one entry to the figure history.
const TableUI = (() => {
  const T = FigureTables
  const row = (...body) => '<div class="tb-row">' + body.join('') + '</div>'
  const btn = (k, icon, text = '', tip = text, disabled = false, active = false) =>
    '<button data-tb="' +
    esc(k) +
    '" type="button" title="' +
    esc(tip) +
    '" aria-label="' +
    esc(tip) +
    '"' +
    (disabled ? ' disabled' : '') +
    (active ? ' class="tb-on"' : '') +
    '>' +
    (icon ? ico(icon) : '') +
    (text ? '<span>' + esc(text) + '</span>' : '') +
    '</button>'
  const options = (set, v) =>
    Object.entries(set)
      .map(
        ([k, s]) =>
          '<option value="' +
          esc(k) +
          '"' +
          (k === String(v) ? ' selected' : '') +
          '>' +
          esc(s) +
          '</option>',
      )
      .join('')
  const pretty = (k) => k[0].toUpperCase() + k.slice(1)
  const items = (v) => Object.fromEntries(v.map((k) => [k, pretty(k)]))
  const select = (k, text, v, set) =>
    '<label>' + esc(text) + '<select data-tv="' + k + '">' + options(set, v) + '</select></label>'
  const field = (k, text, v, type = 'text', extra = '') =>
    '<label>' +
    esc(text) +
    '<input data-tv="' +
    k +
    '" type="' +
    type +
    '" value="' +
    esc(v) +
    '" ' +
    extra +
    '></label>'
  const number = (k, t, v, lo = 0, hi = 5000, step = 'any') =>
    field(k, t, v, 'number', 'min="' + lo + '" max="' + hi + '" step="' + step + '"')
  const color = (k, t, v) => field(k, t, v === 'none' ? '#ffffff' : v, 'color')
  const toggle = (k, text, v) =>
    '<label class="tb-check"><input type="checkbox" data-tv="' +
    k +
    '"' +
    (v ? ' checked' : '') +
    '>' +
    text +
    '</label>'
  const note = (text) => '<p class="sub">' + esc(text) + '</p>'
  const themes = Object.fromEntries(Object.entries(T.themes).map(([k, v]) => [k, v[0]]))
  const formats = {
    auto: 'As entered',
    number: 'Decimal',
    integer: 'Integer',
    percent: 'Percentage',
    scientific: 'Scientific',
    significant: 'Significant figures',
    pvalue: 'P value',
    thousands: 'Thousands',
    plus: 'Signed',
    text: 'Text',
  }
  const modes = {
    heat: 'Color scale',
    bar: 'Data bars',
    above: 'Greater than',
    below: 'Less than',
    between: 'In range',
    equal: 'Equal to',
    missing: 'Empty cells',
    text: 'Contains text',
    duplicate: 'Repeated values',
  }
  const tabs = { cell: 'Cell', grid: 'Layout', rules: 'Rules', data: 'Data' }
  const fit = (n) => Math.min(16, Math.max(0.002, n))
  const sheetRange = (t) => T.label([0, 0, Math.min(t.rows.length, 9), Math.min(5, t.headers.length - 1)])
  function open(source = null, from = null) {
    if (source && (!source.table || source.locked)) return toast('Select an unlocked table first.')
    const starter = from?.sheet
      ? from
      : from
        ? {
            rows: [from.headers, ...from.rows],
            values: { title: String(from.name || 'Table').slice(0, 100) },
          }
        : { preset: 'blank' }
    const origin = doc
    let s
    try {
      s = source ? structuredClone(source.table) : T.create(doc, starter, byId)
    } catch (e) {
      return toast(e.message)
    }
    let area = [0, 0, 0, 0],
      cursor = [0, 0],
      anchor = [0, 0],
      tab = 'cell'
    let scale = 0,
      scene,
      drag = null,
      inline = null,
      history = [],
      future = [],
      working = false
    let glance = false,
      fitFrame = true,
      fixed = null,
      focusKey = '',
      warning = source?.tableError || '',
      preset = source || from ? '' : 'blank'
    let ruleMode = 'heat',
      stroke = { color: s.line, width: 1, dash: 'solid' },
      query = 'cell',
      searchTick = 0
    let ws = doc.sheets?.find((v) => v.id === s.link?.sheet) || doc.sheets?.[0]
    let wsRange = s.link ? T.label(s.link.range) : ws ? sheetRange(ws) : ''
    const v = (k) => root.querySelector('[data-tv="' + k + '"]')
    const action = (k) => root.querySelector('[data-tb="' + k + '"]')
    const saveSet = () => ({ s, area, cursor, anchor, preset, warning })
    function push(key = '') {
      if (!key || key !== focusKey) {
        history.push(saveSet())
        if (history.length > 50) history.shift()
      }
      future.length = 0
      focusKey = key
    }
    function restore(from, to) {
      if (!from.length) return
      endRule()
      to.push(saveSet())
      ;({ s, area, cursor, anchor, preset, warning } = from.pop())
      focusKey = ''
      render()
    }
    const hint = (msg) => {
      status.textContent = msg
      status.classList.remove('tb-error')
    }
    const fail = (e) => {
      status.textContent = String(e.message || e).replace(/^Command \d+ · \w+ · /, '')
      status.classList.add('tb-error')
    }
    const raw = () => s.rows[cursor[0]][cursor[1]]
    const active = () => T.address(...cursor)
    const span = (r, c) => {
      const key = T.address(r, c)
      return scene.data[scene.cover[key] || key].area
    }
    const fitCursor = ([r, c]) => [
      Math.max(0, Math.min(s.rows.length - 1, r)),
      Math.max(0, Math.min(s.widths.length - 1, c)),
    ]
    const norm = (a, b) => [
      Math.min(a[0], b[0]),
      Math.min(a[1], b[1]),
      Math.max(a[0], b[0]),
      Math.max(a[1], b[1]),
    ]
    function expanded(next) {
      let grew
      do {
        grew = false
        for (const m of s.merges) {
          if (!T.intersects(m, next)) continue
          const both = [
            Math.min(next[0], m[0]),
            Math.min(next[1], m[1]),
            Math.max(next[2], m[2]),
            Math.max(next[3], m[3]),
          ]
          if (both.some((v, i) => v !== next[i])) {
            next = both
            grew = true
          }
        }
      } while (grew)
      return next
    }
    const change = (action, values = {}, next = null, key = '', redraw = true) => {
      try {
        const edited = T.edit(doc, s, { action, range: area, ...values }, byId)
        push(key)
        s = edited
        if (['link', 'unlink'].includes(action)) warning = ''
        if (next) {
          cursor = anchor = fitCursor(next)
          area = norm(cursor, cursor)
        } else {
          cursor = fitCursor(cursor)
          anchor = fitCursor(anchor)
          area = norm(fitCursor(area), fitCursor(area.slice(2)))
        }
        area = expanded(area)
        if (redraw) render()
        else {
          canvas()
          tools()
          bar()
        }
        return true
      } catch (e) {
        fail(e)
        return false
      }
    }
    const replace = (args, nextPreset = '') => {
      const t = T.create(doc, args, byId)
      push()
      preset = nextPreset
      warning = ''
      endRule()
      s = t
      cursor = anchor = [0, 0]
      area = expanded([0, 0, 0, 0])
      scale = 0
      render()
    }
    modal(
      source ? 'Edit table' : 'Insert table',
      '<div class="tb-editor"><section class="tb-main">' +
        '<div id="tb-tools" class="tb-line"></div>' +
        '<div class="tb-entry"><input id="tb-address" aria-label="Cell or range" spellcheck="false"><textarea rows="1" id="tb-value" placeholder="Enter text or a value" aria-label="Cell value" maxlength="4000"></textarea></div>' +
        '<div id="tb-scroll" tabindex="0" role="grid" aria-label="Table cells"><div id="tb-canvas"></div></div>' +
        '<div id="tb-foot"><span id="tb-status" role="status"></span><div id="tb-zoom">' +
        btn('less', 'minus', '', 'Zoom out') +
        btn('fit', '', 'Fit') +
        btn('more', 'plus', '', 'Zoom in') +
        btn('glance', 'eye', '', 'Preview without guides') +
        '</div></div></section>' +
        '<div class="tb-sidebar"><div id="tb-tabs">' +
        Object.entries(tabs)
          .map(([k, t]) => btn('tab:' + k, null, t))
          .join('') +
        '</div>' +
        '<div id="tb-panel"></div></div></div><div class="tb-actions">' +
        btn('csv', 'download', 'CSV', 'Export the current table values') +
        btn('copy', 'copy', 'Copy range') +
        toggle('frame', 'Resize frame with table', true) +
        '<span id="tb-dimensions"></span></div>',
      source ? 'Apply table' : 'Insert table',
    )
    const root = dialog.querySelector('form'),
      submit = root.querySelector('button.primary')
    const toolsEl = $('#tb-tools'),
      side = $('#tb-panel'),
      scroll = $('#tb-scroll'),
      host = $('#tb-canvas')
    const status = $('#tb-status'),
      value = $('#tb-value'),
      address = $('#tb-address')
    const ids = source ? [source.id] : []
    const resetSize = () => T.dimensions(s)
    const dims = () => {
      const [w, h] = resetSize()
      if (!fitFrame) return fixed
      if (!source) {
        const [, , W, H] = ScienceData.placement(doc, w, h)
        return [W, H]
      }

      const [x, y] = T.dimensions(source.table)
      return [(source.w * w) / x, (source.h * h) / y]
    }
    function tools() {
      const lock = !!s.link
      toolsEl.innerHTML =
        '<select id="tb-start" aria-label="Starting table">' +
        options(
          {
            '': 'Examples & blank',
            ...Object.fromEntries(
              T.catalog().map((v) => [v.id, v.id === 'blank' ? 'Blank 4 × 4' : v.title]),
            ),
          },
          preset,
        ) +
        '</select>' +
        btn('undo', 'undo-2', '', 'Undo table edit', !history.length) +
        btn('redo', 'redo-2', '', 'Redo table edit', !future.length) +
        '<i></i>' +
        btn('insertRow', 'panel-bottom-open', 'Row', 'Add row below', lock || s.rows.length >= T.max.rows) +
        btn(
          'insertColumn',
          'panel-right-open',
          'Column',
          'Add column to the right',
          lock || s.widths.length >= T.max.columns,
        ) +
        btn(
          'merge',
          'table-cells-merge',
          'Merge',
          'Merge selection',
          area[0] === area[2] && area[1] === area[3],
        ) +
        btn(
          'unmerge',
          'table-cells-split',
          'Split',
          'Restore merged cells',
          !s.merges.some((v) => T.intersects(v, area)),
        ) +
        btn('clear', 'eraser', '', 'Clear selected values', lock)
      for (const k of Object.keys(tabs)) action('tab:' + k).classList.toggle('tb-on', tab === k)
      const [w, h] = dims()
      $('#tb-dimensions').textContent = Math.round(w) + ' × ' + Math.round(h) + ' px'
      icons()
    }
    function bar() {
      address.value = T.label(area)
      if (document.activeElement !== value) value.value = String(raw() ?? '')
      value.readOnly = !!s.link
      value.title = s.link
        ? 'Values come from a linked worksheet. Edit in Data or detach.'
        : 'Edit the active cell. Shift + Enter starts a new line.'
      const box = $('#tb-box')
      if (!box) {
        hint('Preview · Select the eye to return to editing.')
        return
      }
      const { xs, ys } = scene
      const [r, c, b, d] = area
      for (const [k, v] of Object.entries({
        x: xs[c],
        y: ys[r],
        width: xs[d + 1] - xs[c],
        height: ys[b + 1] - ys[r],
      }))
        box.setAttribute(k, v)
      const note = s.link ? 'Linked · ' + T.label(s.link.range) + ' · ' : ''
      hint(
        warning ||
          note +
            (scene.warnings[0] ||
              s.rows.length +
                ' rows × ' +
                s.widths.length +
                ' columns · Drag to select. Double-click to type.'),
      )
    }
    const svgHdr = (text, x, y, w, h, axis, i) =>
      '<g data-tb-' +
      axis +
      '="' +
      i +
      '"><rect x="' +
      x +
      '" y="' +
      y +
      '" width="' +
      w +
      '" height="' +
      h +
      '"/><text x="' +
      (x + w / 2) +
      '" y="' +
      (y + h / 2) +
      '" dy=".35em">' +
      text +
      '</text></g>'
    const grip = (dir, i, x, y, w, h) =>
      '<rect data-tb-resize="' +
      dir +
      ':' +
      i +
      '" x="' +
      x +
      '" y="' +
      y +
      '" width="' +
      w +
      '" height="' +
      h +
      '"/>'
    function canvas(scrollTo = false) {
      const [w, h] = dims()
      const native = Math.min(resetSize()[0] / w, resetSize()[1] / h)
      const base = fit(
        Math.min(1.45 * native, (scroll.clientWidth - 81) / w, (scroll.clientHeight - 76) / h),
      )
      const z = fit(scale || Math.max(base, Math.min(0.58 * native, 4096 / Math.max(w, h))))
      const l = glance ? 0 : 38 / z,
        t = glance ? 0 : 28 / z,
        pad = 10 / z
      scene = T.layout({ w, h, table: s }, byId)
      cursor = owner(cursor)
      const { xs, ys, regions, things } = scene
      let svg =
        '<svg xmlns="http://www.w3.org/2000/svg" width="' +
        (w + l + pad) * z +
        '" height="' +
        (h + t + pad) * z +
        '" viewBox="' +
        [-l, -t, w + l + pad, h + t + pad].join(' ') +
        '"><rect width="' +
        w +
        '" height="' +
        h +
        '" fill="white"/>' +
        things.map((o) => svgThing(o, false)).join('')
      if (!glance) {
        svg +=
          '<g class="tb-guides" style="font-size:' +
          11 / z +
          'px;stroke-width:' +
          1 / z +
          'px">' +
          svgHdr('•', -l, -t, l, t, 'all', 0) +
          s.widths
            .map((width, i) => svgHdr(Worksheets.column(i), xs[i], -t, xs[i + 1] - xs[i], t, 'column', i))
            .join('') +
          s.heights.map((height, i) => svgHdr(i + 1, -l, ys[i], l, ys[i + 1] - ys[i], 'row', i)).join('') +
          '</g><g class="tb-areas" fill="transparent" stroke-width="' +
          0.8 / z +
          '">' +
          regions
            .map(
              (a) =>
                '<rect role="gridcell" data-tb-cell="' +
                a.key +
                '" aria-label="' +
                a.key +
                ' ' +
                esc(a.text.slice(0, 140)) +
                '" x="' +
                a.x +
                '" y="' +
                a.y +
                '" width="' +
                a.w +
                '" height="' +
                a.h +
                '"/>',
            )
            .join('') +
          '</g><rect id="tb-box" fill="#7955e1" fill-opacity="0.07" stroke="#6747d3" stroke-width="' +
          2 / z +
          '" pointer-events="none"/>' +
          s.widths.map((width, i) => grip('width', i, xs[i + 1] - 4 / z, -t, 8 / z, t)).join('') +
          s.heights.map((height, i) => grip('height', i, -l, ys[i + 1] - 4 / z, l, 8 / z)).join('')
      }
      host.innerHTML = svg + '</svg>'
      host.dataset.scale = z
      action('fit').querySelector('span').textContent = Math.round(z * 100) + '%'
      action('glance').classList.toggle('tb-on', glance)
      bar()
      if (scrollTo)
        host
          .querySelector('[data-tb-cell="' + active() + '"]')
          ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      const artNeeded = [...new Set(things.filter((o) => o.key && !art[o.key]).map((o) => o.key))]
      const stamp = scene
      if (artNeeded.length)
        Promise.all(artNeeded.map(loadIcon))
          .then(() => {
            if (root.isConnected && scene === stamp && !inline) canvas()
          })
          .catch(fail)
    }

    const details = (title, body, show = false) =>
      '<details data-tb-group="' +
      title +
      '"' +
      (show ? ' open' : '') +
      '><summary>' +
      title +
      '</summary>' +
      body +
      '</details>'
    const fonts = { inter: 'Inter', sans: 'Sans serif', serif: 'Serif', mono: 'Mono' }
    const selected = () => scene.data[scene.cover[active()] || active()].style
    function iconRows() {
      const target = $('#tb-icons')
      if (!target) return
      const token = ++searchTick
      const matches = query.trim() ? engine.search(query.trim(), 20) : []
      target.innerHTML = matches.length
        ? matches
            .map(
              ({ id, name }) =>
                '<button type="button" title="' +
                esc(name) +
                '" aria-label="' +
                esc(name) +
                '" data-tb-icon="' +
                esc(id) +
                '"><img alt=""></button>',
            )
            .join('')
        : note('Search by name, category or icon ID.')
      for (const b of target.querySelectorAll('button')) {
        const k = b.dataset.tbIcon
        loadIcon(k)
          .then((uri) => {
            if (token === searchTick && b.isConnected) b.firstChild.src = uri
          })
          .catch(() => b.remove())
      }
    }
    function cellPanel() {
      const a = selected(),
        t = s.styles[active()] || {}
      const colors = row(
        color('cell:fill', 'Cell fill', a.fill),
        color('cell:ink', 'Text', a.ink),
        btn('none', 'blend', '', 'No fill', false, a.fill === 'none'),
      )
      const faces = ['bold', 'italic', 'underline'].map((k) =>
        btn('toggle:' + k, k, '', pretty(k), false, !!a[k]),
      )
      const styles =
        row(select('cell:font', 'Typeface', a.font, fonts), number('cell:fs', 'Size', a.fs, 3, 200)) +
        row(...faces, btn('reset', 'remove-formatting', 'Reset', 'Reset cell formatting')) +
        row(
          select('cell:align', 'Horizontal', t.align || 'auto', {
            auto: 'Automatic',
            start: 'Left',
            middle: 'Center',
            end: 'Right',
          }),
          select('cell:vertical', 'Vertical', a.vertical, items(['top', 'middle', 'bottom'])),
        ) +
        row(number('cell:pad', 'Inset', a.pad, 0, 200), toggle('cell:fit', 'Shrink to fit', a.fit))
      const format =
        row(
          select('cell:format', 'Display', a.format, formats),
          number('cell:digits', 'Digits', a.digits ?? 2, 0, 12, 1),
        ) +
        row(field('cell:prefix', 'Prefix', a.prefix ?? ''), field('cell:suffix', 'Suffix', a.suffix ?? ''))
      const border =
        row(
          color('stroke:color', 'Color', stroke.color),
          number('stroke:width', 'Width', stroke.width, 0, 20),
          select('stroke:dash', 'Line', stroke.dash, items(['solid', 'dash', 'dot'])),
        ) +
        '<div class="tb-edges">' +
        Object.entries({
          outline: 'Outline',
          inside: 'Inside',
          all: 'All',
          top: 'Top',
          left: 'Left',
          right: 'Right',
          bottom: 'Bottom',
          horizontal: 'Rows',
          vertical: 'Columns',
          none: 'Clear',
        })
          .map(([k, t]) => btn('edge:' + k, '', t))
          .join('') +
        '</div>'
      const icons =
        (a.icon
          ? row(btn('noIcon', 'x', 'Remove icon'), toggle('cell:iconsOnly', 'Hide text', a.iconsOnly)) +
            row(
              select('cell:iconAlign', 'Icon position', a.iconAlign || 'start', {
                start: 'Left',
                end: 'Right',
              }),
              number('cell:iconSize', 'Size', a.iconSize ?? 24, 8, 400),
            )
          : '') +
        field('query', 'Bio & ML icons', query, 'search') +
        '<div id="tb-icons"></div>'
      return (
        '<h3>Format ' +
        esc(T.label(area)) +
        '</h3>' +
        colors +
        styles +
        details('Number format', format, true) +
        details('Borders', border) +
        details('Icon in cell', icons, !!a.icon)
      )
    }
    function gridPanel() {
      const [r, c, b, d] = area,
        lock = !!s.link
      const title = row(
        select('theme', 'Table style', s.theme, themes),
        select('grid:lines', 'Grid lines', s.lines, items(T.lineTypes)),
      )
      const groups = row(
        number('grid:head', 'Headers', s.head, 0, s.rows.length - s.foot, 1),
        number('grid:stub', 'Labels', s.stub, 0, s.widths.length, 1),
        number('grid:foot', 'Footers', s.foot, 0, s.rows.length - s.head, 1),
      )
      const appearance =
        row(
          color('grid:paper', 'Base', s.paper),
          color('grid:ink', 'Text', s.ink),
          color('grid:stripe', 'Stripe', s.stripe),
        ) +
        row(
          color('grid:heading', 'Header', s.heading),
          color('grid:headingInk', 'Header ink', s.headingInk),
          color('grid:line', 'Lines', s.line),
        ) +
        row(
          number('grid:weight', 'Line width', s.weight, 0, 20),
          number('grid:frame', 'Outer border', s.frame, 0, 20),
        ) +
        toggle('grid:band', 'Alternate row colors', s.band)
      const defaults =
        row(select('grid:font', 'Default font', s.font, fonts), number('grid:fs', 'Size', s.fs, 3, 200)) +
        row(number('grid:pad', 'Inset', s.pad, 0, 200), toggle('grid:fit', 'Shrink to fit', s.fit))
      const resize = row(
        number('size:width', 'Column width', +s.widths[c].toFixed(2), 4, 5000),
        number('size:height', 'Row height', +s.heights[r].toFixed(2), 4, 5000),
      )
      const move =
        row(
          btn('move:up', 'arrow-up', '', 'Move rows up', lock || !r),
          btn('move:down', 'arrow-down', '', 'Move rows down', lock || b >= s.rows.length - 1),
          btn(
            'removeRow',
            'trash-2',
            'Delete rows',
            'Delete selected rows',
            lock || b - r + 1 === s.rows.length,
          ),
        ) +
        row(
          btn('move:left', 'arrow-left', '', 'Move columns left', lock || !c),
          btn('move:right', 'arrow-right', '', 'Move columns right', lock || d >= s.widths.length - 1),
          btn(
            'removeColumn',
            'trash-2',
            'Delete columns',
            'Delete selected columns',
            lock || d - c + 1 === s.widths.length,
          ),
        ) +
        row(
          btn(
            'sort',
            'arrow-up-narrow-wide',
            'Sort ' + Worksheets.column(c),
            'Sort body rows ascending',
            lock,
          ),
          btn('reverse', 'arrow-down-wide-narrow', 'Descending', 'Sort body rows descending', lock),
        ) +
        row(btn('transpose', 'rotate-ccw', 'Swap rows and columns', 'Transpose table', lock))
      return (
        '<h3>Table layout</h3>' +
        title +
        groups +
        details('Rows and columns', resize + move, true) +
        details('Table colors and lines', appearance, true) +
        details('Default text', defaults)
      )
    }
    let editing = -1,
      ruleDraft = {}
    function rulesPanel() {
      const a = ruleDraft
      const scale = ['heat', 'bar'].includes(ruleMode)
      const bounds = scale || ruleMode === 'between'
      const target = ['text', 'equal', 'above', 'below'].includes(ruleMode)
      const swatches = scale
        ? row(
            color(
              'rule:low',
              ruleMode === 'bar' ? 'Negative' : 'Low',
              a.low || (ruleMode === 'bar' ? '#f1b6a2' : '#4075aa'),
            ),
            ruleMode === 'heat' ? color('rule:mid', 'Middle', a.mid || '#ffffff') : '',
            color(
              'rule:high',
              ruleMode === 'bar' ? 'Positive' : 'High',
              a.high || (ruleMode === 'bar' ? '#afd8ee' : '#c24a34'),
            ),
          )
        : row(
            color('rule:color', 'Fill', a.color || '#fff0c9'),
            color('rule:ink', 'Text', a.ink || '#62400b'),
            toggle('rule:bold', 'Bold', a.bold ?? true),
          )
      return (
        '<h3>' +
        (editing >= 0 ? 'Edit rule on ' : 'Style ') +
        T.label(area) +
        '</h3>' +
        select('mode', 'When the value is', ruleMode, modes) +
        (target
          ? field(
              'rule:target',
              ruleMode === 'text' ? 'Contains' : 'Value',
              a.target ?? '',
              ['above', 'below'].includes(ruleMode) ? 'number' : 'text',
              'step="any"',
            )
          : '') +
        (bounds
          ? row(
              ...['min', 'max'].map((k) =>
                field(
                  'rule:' + k,
                  pretty(k),
                  a[k] ?? '',
                  'number',
                  'step="any" placeholder="' + (scale ? 'Auto' : 'Required') + '"',
                ),
              ),
            )
          : '') +
        swatches +
        (ruleMode === 'bar' ? toggle('rule:barsOnly', 'Hide numbers', a.barsOnly ?? false) : '') +
        row(
          btn('addRule', 'check', editing >= 0 ? 'Save changes' : 'Apply to selection'),
          editing >= 0 ? btn('endRule', 'x', 'Cancel') : '',
        ) +
        '<h3>Table rules</h3>' +
        (s.rules.length
          ? s.rules
              .map((a, i) =>
                row(
                  btn(
                    'rule:' + i,
                    '',
                    modes[a.mode] + ' · ' + T.label(a.range),
                    'Edit rule ' + (i + 1),
                    false,
                    i === editing,
                  ),
                  btn('removeRule:' + i, 'x', '', 'Remove rule ' + (i + 1)),
                ),
              )
              .join('') +
            btn('clearRules', 'eraser', 'Clear all rules') +
            note('Later rules take priority. Select a rule to change its values or range.')
          : note('Drag across several cells to highlight values. Rules update whenever the data changes.'))
      )
    }
    function dataPanel() {
      const live = s.link && doc.sheets?.find((v) => v.id === s.link.sheet)
      return (
        '<h3>Table source</h3>' +
        field('grid:title', 'Name', s.title, 'text', 'maxlength="100"') +
        (s.link
          ? row(btn('detach', 'unlink', 'Detach data')) +
            note(
              (live ? 'Linked to ' + live.name : 'Missing worksheet') +
                ' · ' +
                T.label(s.link.range) +
                '. Detach to edit the saved values.',
            )
          : '') +
        details(
          'From a worksheet',
          ws
            ? select(
                'sheet',
                'Worksheet',
                ws.id,
                Object.fromEntries(doc.sheets.map((q) => [q.id, q.name])),
              ) +
                field('wsRange', 'Range · row 1 is the header', wsRange) +
                toggle('live', 'Keep values linked', true) +
                row(
                  btn('useSheet', 'table-2', 'Replace'),
                  btn('relink', 'link', 'Relink', 'Link with the current row and column counts'),
                ) +
                note(
                  'Replace starts a fresh table. Relink keeps your formatting and needs the same number of rows and columns.',
                )
            : note('Use Data to add a worksheet first. You can also paste values into the table.'),
          !!ws,
        ) +
        details(
          'Paste or import',
          '<label>Delimited values<textarea rows="4" id="tb-paste" aria-label="Delimited values" placeholder="Paste from a spreadsheet"></textarea></label>' +
            row(
              btn(
                'paste',
                'clipboard-paste',
                'At ' + T.label(area.slice(0, 2)),
                'Paste into the selection',
                !!s.link,
              ),
              btn('pasteNew', 'table-2', 'Replace'),
            ) +
            '<input hidden id="tb-file" type="file" accept=".csv,.txt,.tsv">' +
            btn('upload', 'upload', 'Load CSV or TSV') +
            note('Load a file or paste text above. Choose where to put it before applying.'),
          !ws,
        ) +
        details(
          'New blank table',
          row(number('nr', 'Rows', 4, 1, T.max.rows, 1), number('nc', 'Columns', 4, 1, T.max.columns, 1)) +
            btn('blank', 'table-2', 'Replace with blank grid') +
            note('Up to 120 rows, 40 columns and 2,400 cells.'),
        )
      )
    }
    const expandedSections = new Map()
    let pasted = '',
      keepLink = true
    function inspector() {
      const old = side.dataset.tab,
        top = side.scrollTop
      for (const el of side.querySelectorAll('details')) expandedSections.set(el.dataset.tbGroup, el.open)
      side.dataset.tab = tab
      side.innerHTML = { cell: cellPanel, grid: gridPanel, rules: rulesPanel, data: dataPanel }[tab]()
      for (const el of side.querySelectorAll('details'))
        if (expandedSections.has(el.dataset.tbGroup)) el.open = expandedSections.get(el.dataset.tbGroup)
      if ($('#tb-icons')) {
        const group = $('#tb-icons').closest('details')
        group.ontoggle = () => {
          if (group.open) iconRows()
        }
        if (group.open) iconRows()
      }
      if ($('#tb-paste')) $('#tb-paste').value = pasted
      if (v('live')) v('live').checked = keepLink
      side.scrollTop = old === tab ? top : 0
      icons()
    }
    function render(scrollTo = false) {
      if (!root.isConnected) return
      tools()
      canvas(scrollTo)
      inspector()
    }

    const focusGrid = () => scroll.focus({ preventScroll: true })
    const owner = ([r, c]) => span(r, c).slice(0, 2)
    function choose(next, extend = false, refresh = true) {
      if (!extend) anchor = next.slice(0, 2)
      cursor = owner(fitCursor(next.slice(-2)))
      area = expanded(norm(anchor, next.slice(-2)))
      if (!extend && next.length === 4) cursor = owner(next)
      focusKey = ''
      bar()
      if (refresh) {
        tools()
        inspector()
      }
    }
    function selectRange(next) {
      if (glance) {
        glance = false
        canvas()
      }
      choose(next)
      focusGrid()
      host
        .querySelector('[data-tb-cell="' + active() + '"]')
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
    function step(key, extend = false, back = false) {
      let [r, c, b, d] = span(...cursor)
      switch (key) {
        case 'ArrowLeft':
          c--
          break
        case 'ArrowRight':
          c = d + 1
          break
        case 'ArrowUp':
          r--
          break
        case 'ArrowDown':
          r = b + 1
          break
        case 'Home':
          c = 0
          break
        case 'End':
          c = s.widths.length - 1
          break
        case 'Enter':
          r = back ? r - 1 : b + 1
          break
        case 'Tab':
          c = back ? c - 1 : d + 1
          if (c < 0 && r) {
            r--
            c = s.widths.length - 1
          }
          if (c >= s.widths.length && r < s.rows.length - 1) {
            r++
            c = 0
          }
          break
      }
      choose(fitCursor([r, c]), extend)
      focusGrid()
      host
        .querySelector('[data-tb-cell="' + active() + '"]')
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
    function gridData() {
      const [r, c, b, d] = area
      return Worksheets.delimited(
        s.rows.slice(r, b + 1).map((a) => a.slice(c, d + 1)),
        '\t',
        true,
      )
    }
    function editInline(initial) {
      if (s.link) return fail(Error('Edit values in the linked worksheet, or detach in Data.'))
      if (inline || glance) return
      const rect = host.querySelector('[data-tb-cell="' + active() + '"]')?.getBoundingClientRect()
      if (!rect) return
      const base = host.getBoundingClientRect(),
        editor = document.createElement('textarea')
      inline = editor
      editor.maxLength = 4000
      editor.id = 'tb-inline'
      editor.setAttribute('aria-label', 'Edit ' + active())
      editor.value = initial ?? String(raw() ?? '')
      editor.style.cssText =
        'left:' +
        (rect.left - base.left) +
        'px;top:' +
        (rect.top - base.top) +
        'px;width:' +
        Math.max(66, rect.width) +
        'px;height:' +
        Math.max(rect.height, 35) +
        'px'
      host.append(editor)
      const end = (accept) => {
        if (inline !== editor) return true
        const text = editor.value
        inline = null
        editor.onblur = null
        editor.remove()
        if (!accept || text === String(raw() ?? '')) {
          bar()
          return true
        }
        return change('cell', { range: cursor, value: text })
      }
      editor.oninput = () => (value.value = editor.value)
      editor.onblur = () => end(true)
      editor.onkeydown = (e) => {
        e.stopPropagation()
        if (e.isComposing) return
        if (e.key === 'Escape') {
          e.preventDefault()
          end(false)
          focusGrid()
        }
        if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
          e.preventDefault()
          if (end(true)) step(e.key, false, e.shiftKey)
        }
      }
      editor.focus()
      if (initial == null) editor.select()
      else editor.setSelectionRange(initial.length, initial.length)
    }
    function hit(e) {
      const m = host.querySelector('svg')?.getScreenCTM()
      if (!m) return cursor
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
      const find = (a, v) =>
        Math.max(
          0,
          Math.min(
            a.length - 2,
            a.findLastIndex((t) => t <= v),
          ),
        )
      return [find(scene.ys, p.y), find(scene.xs, p.x)]
    }
    scroll.onpointerdown = (e) => {
      if (glance || e.button !== 0 || e.target === inline) return
      const node = e.target.closest(
        '[data-tb-cell],[data-tb-resize],[data-tb-row],[data-tb-column],[data-tb-all]',
      )
      if (!node) return
      e.preventDefault()
      const data = node.dataset
      focusGrid()
      if (data.tbAll != null) return selectRange(T.all(s))
      scroll.setPointerCapture(e.pointerId)
      if (data.tbResize) {
        const [k, i] = data.tbResize.split(':'),
          col = k === 'width'
        const i0 = +i,
          size = col ? s.widths[i0] : s.heights[i0]
        const positions = col ? scene.xs : scene.ys
        const z = +host.dataset.scale
        drag = {
          k,
          i: i0,
          col,
          size,
          start: col ? e.clientX : e.clientY,
          ratio: (z * (positions[i0 + 1] - positions[i0])) / size,
        }
        scale = z
        focusKey = ''
        return
      }
      const [r, c] = hit(e)
      const row = data.tbRow != null,
        col = data.tbColumn != null
      drag = {
        row,
        col,
        first: e.shiftKey ? anchor : [col ? 0 : r, row ? 0 : c],
        x: e.clientX,
        y: e.clientY,
        key: data.tbCell,
      }
      anchor = drag.first
      choose([col ? s.rows.length - 1 : r, row ? s.widths.length - 1 : c], true, false)
      if (col || row) cursor = owner(drag.first)
      bar()
    }
    scroll.onpointermove = (e) => {
      if (!drag) return
      if (drag.k) {
        const { k, i, col, size, start, ratio } = drag
        const amount = Math.max(
          4,
          Math.min(5000, Math.round(size + ((col ? e.clientX : e.clientY) - start) / ratio)),
        )
        if (amount === s[k + 's'][i]) return
        change('size', { range: col ? [0, i] : [i, 0], [k]: amount }, null, 'resize', false)
        return
      }
      const [r, c] = hit(e),
        { row, col, first } = drag
      const next = expanded(norm(first, [col ? s.rows.length - 1 : r, row ? s.widths.length - 1 : c]))
      if (next.some((v, i) => v !== area[i])) {
        area = next
        cursor = owner([col ? 0 : r, row ? 0 : c])
        bar()
      }
      const rect = scroll.getBoundingClientRect()
      if (e.clientX > rect.right - 8) scroll.scrollLeft += 18
      if (e.clientX < rect.left + 8) scroll.scrollLeft -= 18
      if (e.clientY > rect.bottom - 8) scroll.scrollTop += 18
      if (e.clientY < rect.top + 8) scroll.scrollTop -= 18
    }
    let previous = null
    scroll.onlostpointercapture =
      scroll.onpointercancel =
      scroll.onpointerup =
        (e) => {
          if (!drag) return
          const { key, x, y } = drag
          drag = null
          focusKey = ''
          tools()
          inspector()
          const t = performance.now()
          if (key && Math.hypot(e.clientX - x, e.clientY - y) < 4 && e.type === 'pointerup') {
            if (previous?.key === key && t - previous.t < 430) {
              previous = null
              editInline()
            } else previous = { key, t }
          } else previous = null
        }
    scroll.oncopy = scroll.oncut = (e) => {
      if (e.target !== scroll) return
      e.preventDefault()
      e.clipboardData.setData('text/plain', gridData())
      if (e.type === 'cut' && !s.link) change('clear')
    }
    scroll.onpaste = (e) => {
      if (e.target !== scroll) return
      e.preventDefault()
      const text = e.clipboardData.getData('text/plain')
      if (text) change('paste', { text })
    }
    value.oninput = () =>
      change('cell', { range: cursor, value: value.value }, null, 'value:' + active(), false)
    value.onblur = () => {
      value.value = String(raw() ?? '')
      focusKey = ''
    }
    address.onchange = () => {
      try {
        selectRange(T.rect(s, address.value.trim()))
      } catch (e) {
        fail(e)
        address.value = T.label(area)
      }
    }
    root.onkeydown = (e) => {
      if (e.isComposing) return
      const k = e.key,
        ctrl = e.ctrlKey || e.metaKey,
        grid = e.target === scroll
      if (e.target === address && k === 'Enter') {
        e.preventDefault()
        address.blur()
        focusGrid()
        return
      }
      if (e.target === value && (k === 'Tab' || (k === 'Enter' && !e.shiftKey))) {
        e.preventDefault()
        step(k, false, e.shiftKey)
        return
      }
      if (!grid && e.target.matches('input,textarea,select')) {
        if (k === 'Enter' && !e.target.matches('textarea,select')) {
          e.preventDefault()
          e.target.blur()
        }
        return
      }
      if (ctrl && ['z', 'y'].includes(k.toLowerCase())) {
        e.preventDefault()
        if (k.toLowerCase() === 'y' || e.shiftKey) restore(future, history)
        else restore(history, future)
        return
      }
      if (!grid || glance) return
      if (ctrl) {
        const cmd = k.toLowerCase()
        if (cmd === 'a') {
          e.preventDefault()
          selectRange(T.all(s))
        }
        const style = { b: 'bold', i: 'italic', u: 'underline' }[cmd]
        if (style) {
          e.preventDefault()
          change('format', { style: { [style]: !selected()[style] } })
        }
        return
      }
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Enter', 'Tab'].includes(k)) {
        e.preventDefault()
        step(k, e.shiftKey && k !== 'Tab' && k !== 'Enter', e.shiftKey)
      } else if (['Backspace', 'Delete'].includes(k)) {
        e.preventDefault()
        change('clear')
      } else if (k === 'F2' || k.length === 1) {
        e.preventDefault()
        editInline(k === 'F2' ? undefined : k)
      }
    }

    const input = (el) =>
      el.type === 'checkbox' ? el.checked : el.type === 'number' ? el.valueAsNumber : el.value
    function endRule() {
      editing = -1
      ruleDraft = {}
    }
    function ruleValues() {
      const values = { mode: ruleMode }
      for (const el of side.querySelectorAll('[data-tv^="rule:"]')) {
        if (el.type === 'number' && !el.value) continue
        values[el.dataset.tv.split(':')[1]] = input(el)
      }
      return values
    }
    root.addEventListener('input', (e) => {
      const el = e.target,
        k = el.dataset.tv || ''
      if (k === 'query') {
        query = el.value
        iconRows()
      }
      if (el.id === 'tb-paste') pasted = el.value
      if (k === 'wsRange') wsRange = el.value.trim()
      if (k.startsWith('rule:')) ruleDraft = ruleValues()
    })
    root.addEventListener('change', async (e) => {
      const el = e.target,
        [group, key] = (el.dataset.tv || '').split(':'),
        a = input(el)
      try {
        if (el.id === 'tb-start') {
          if (a) replace({ preset: a }, a)
          return
        }
        if (el.id === 'tb-file') {
          const file = el.files?.[0]
          if (!file) return
          if (file.size > 2e6) throw Error('Use a smaller table or import the file as a worksheet in Data.')
          const data = await file.text()
          if (!root.isConnected) return
          pasted = data.replace(/^\uFEFF/, '')
          $('#tb-paste').value = pasted
          el.value = ''
          hint('Loaded ' + file.name + '. Choose where to place the values.')
          return
        }
        if (!group) return
        if (group === 'frame') {
          if (!a) fixed = dims()
          fitFrame = a
          render()
        }
        if (group === 'stroke') stroke[key] = a
        if (group === 'cell') change('format', { style: { [key]: a } }, null, '', false)
        if (group === 'size') change('size', { [key]: a }, null, '', false)
        if (group === 'theme') change('theme', { value: a })
        if (group === 'grid') change('update', { values: { [key]: a } }, null, '', false)
        if (group === 'mode') {
          ruleMode = a
          ruleDraft = {}
          inspector()
        }
        if (group === 'live') keepLink = a
        if (group === 'sheet') {
          ws = doc.sheets.find((q) => q.id === a)
          wsRange = sheetRange(ws)
          inspector()
        }
      } catch (e) {
        fail(e)
      }
    })
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-tb],button[data-tb-icon]')
      if (!b || b.disabled) return
      const [k, x] = (b.dataset.tb || '').split(':')
      const [r, c, bottom, right] = area
      try {
        if (b.dataset.tbIcon) {
          change('format', { style: { icon: b.dataset.tbIcon } })
          return
        }
        if (k === 'tab') {
          tab = x
          tools()
          inspector()
          return
        }
        if (k === 'undo' || k === 'redo') {
          endRule()
          return k === 'undo' ? restore(history, future) : restore(future, history)
        }
        if (k === 'glance') {
          glance = !glance
          canvas()
          return
        }
        if (['less', 'more', 'fit'].includes(k)) {
          scale =
            k === 'fit'
              ? fit(Math.min((scroll.clientWidth - 81) / dims()[0], (scroll.clientHeight - 76) / dims()[1]))
              : fit(+host.dataset.scale * (k === 'less' ? 0.8 : 1.25))
          canvas(true)
          return
        }
        if (k === 'csv')
          return download(
            Worksheets.delimited(s.rows, ',', true),
            'text/csv;charset=utf-8',
            'csv',
            s.title || 'Table',
          )
        if (k === 'copy') {
          const range = T.label(area)
          await navigator.clipboard.writeText(gridData())
          hint('Copied ' + range)
          return
        }
        if (k === 'noIcon')
          return change('format', {
            style: { icon: null, iconsOnly: null, iconAlign: null, iconSize: null },
          })
        if (k === 'none') return change('format', { style: { fill: 'none' } })
        if (k === 'toggle') return change('format', { style: { [x]: !selected()[x] } })
        if (k === 'edge') return change('border', { edges: x, style: stroke })
        if (k === 'reset') return change('format', { clear: true })
        if (k === 'merge') return change(k, {}, [r, c])
        if (k === 'unmerge' || k === 'clear') return change(k)
        if (k === 'sort' || k === 'reverse') return change('sort', { sort: c, reverse: k === 'reverse' })
        if (k === 'transpose') return change(k, {}, [c, r])
        if (k === 'insertRow' || k === 'insertColumn') {
          const isRow = k === 'insertRow'
          if (change(k, { at: isRow ? bottom + 1 : right + 1 }, isRow ? [bottom + 1, c] : [r, right + 1]))
            selectRange(cursor)
          return
        }
        if (k === 'removeRow' || k === 'removeColumn')
          return change(k, { count: k === 'removeRow' ? bottom - r + 1 : right - c + 1 }, [r, c])
        if (k === 'move') {
          const isRow = x === 'up' || x === 'down'
          const d = x === 'up' || x === 'left' ? -1 : 1,
            dy = isRow ? d : 0,
            dx = isRow ? 0 : d
          if (
            change(isRow ? 'moveRow' : 'moveColumn', {
              count: isRow ? bottom - r + 1 : right - c + 1,
              to: (isRow ? r : c) + d,
            })
          )
            selectRange([r + dy, c + dx, bottom + dy, right + dx])
          return
        }
        if (k === 'rule') {
          const a = s.rules[+x]
          ruleMode = a.mode
          ruleDraft = { ...a }
          editing = +x
          selectRange(a.range)
          side.scrollTop = 0
          return
        }
        if (k === 'endRule') {
          endRule()
          inspector()
          return
        }
        if (k === 'addRule') {
          if (change('rule', { rule: ruleValues(), ...(editing >= 0 ? { at: editing } : {}) })) {
            endRule()
            inspector()
          }
          return
        }
        if (k === 'removeRule' || k === 'clearRules') {
          endRule()
          return change(k, k === 'clearRules' ? {} : { at: +x })
        }
        if (k === 'blank') return replace({ rows: input(v('nr')), columns: input(v('nc')) })
        if (k === 'upload') return $('#tb-file').click()
        if (k === 'paste' || k === 'pasteNew') {
          if (!pasted) throw Error('Paste values or load a file first.')
          if (k === 'paste') change('paste', { text: pasted })
          else replace({ text: pasted })
          return
        }
        if (k === 'detach') return change('unlink')
        if (k === 'useSheet') return replace({ sheet: ws.id, range: wsRange, linked: keepLink })
        if (k === 'relink') return change('link', { sheet: ws.id, range: wsRange })
      } catch (e) {
        fail(e)
      }
    })
    root.onsubmit = async (e) => {
      e.preventDefault()
      if (working) return
      working = submit.disabled = true
      try {
        const [w, h] = dims()
        const options = {
          action: source ? 'replace' : 'insert',
          values: s,
          ...(source
            ? { w, h, x: source.x + (source.w - w) / 2, y: source.y + (source.h - h) / 2 }
            : fitFrame
              ? {}
              : { w, h }),
        }
        if (!source && !fitFrame) {
          const [x, y, W, H] = ScienceData.placement(doc, w, h)
          Object.assign(options, { x: x + (W - w) / 2, y: y + (H - h) / 2 })
        }
        const r = engine.author.edit(doc, [{ op: 'table', ids, options }])
        await loadDoc(r.doc)
        if (!root.isConnected || !dialog.open) return
        if (doc !== origin) throw Error('The active page changed. Reopen this table.')
        dialog.close()
        snapshot()
        doc = r.doc
        sel = r.selection
        mode = 'select'
        toolbar()
        finish()
        if (panel === 'layers' || panel === 'arrange') panelUI()
      } catch (e) {
        fail(e)
      } finally {
        working = submit.disabled = false
      }
    }
    area = expanded(area)
    render()
    focusGrid()
  }
  return { open }
})()
acts.figureTable = () => TableUI.open()
acts.editTable = () => TableUI.open(one())
acts.tableFromChart = () => {
  const chart = one()?.chart,
    t = chart?.table
  if (!t) return toast('Select a results table first.')
  const { startRow: r = 0, startCol: c = 0, rowCount: n = 10, colCount: m = 6 } = chart.style || {}
  const visible = (a) => a.slice(c, c + (m || 6))
  TableUI.open(null, {
    name: chart.style?.title || t.name,
    headers: visible(t.headers),
    rows: t.rows.slice(r, r + (n || 10)).map(visible),
  })
}
acts.releaseTable = () => {
  try {
    const r = engine.author.edit(doc, [{ op: 'table', ids: sel, options: { action: 'release' } }])
    snapshot()
    doc = r.doc
    sel = r.selection
    finish()
    if (panel === 'layers' || panel === 'arrange') panelUI()
    toast('Separated into ' + sel.length + ' editable layers')
  } catch (e) {
    toast(e.message)
  }
}
