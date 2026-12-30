// Matrix rows are component signatures in Unmix and output weights in Mix.
// Recipe settings and references are stored as plain numbers, never file paths.
const SpectralUI = (() => {
  const ids = [
    ['spectra.unmix', 'Unmix'],
    ['spectra.discover', 'Discover'],
    ['spectra.profile', 'Measure'],
    ['spectra.mix', 'Mix'],
  ]
  const btn = (act, title, icon = '', cls = '') =>
    '<button type="button" class="' +
    cls +
    '" data-spe="' +
    act +
    '">' +
    (icon ? ico(icon) : '') +
    esc(title) +
    '</button>'
  const applies = (k) => ids.some(([id]) => id === k)
  function open(ui, { step, meta, image, example, areas, run, save }) {
    const n = image.shape.c
    if (n < 2) throw Error('Choose a multichannel image or the five-band example.')
    const shown = new Map(meta.map((op) => [op.id, op]))
    const guide = shown.get('spectra.unmix').spectralGuide
    const options = LabUI.options
    const defaults = (op) => Object.fromEntries(shown.get(op).params.map((p) => [p.name, p.default]))
    const params = new Map(ids.map(([id]) => [id, defaults(id)]))
    let op = step.op
    Object.assign(params.get(op), step.params)
    const colors = ['#098e9b', '#bf32c4', '#b49006', '#18863f', '#db3b30', '#3159cb']
    const color = (i) =>
      op === 'spectra.mix' && last?.images[last.image].shape.c === 3
        ? colors[[4, 3, 5][i]]
        : colors[i % colors.length]
    const unmix = () => op === 'spectra.unmix'
    const learn = () => op === 'spectra.discover'
    const measure = () => op === 'spectra.profile'
    const matrixOp = () => op === 'spectra.mix' || (unmix() && current().source === 'Matrix')
    const current = () => params.get(op)
    const identity = () =>
      Array.from(
        { length: Math.min(n, unmix() ? 12 : 24) },
        (_, i) => 'C' + (i + 1) + ': ' + Array.from({ length: n }, (_, j) => +(i === j)).join(', '),
      ).join('\n')
    const parsed = (text) => {
      const rows = text
        .split(/\r?\n/)
        .map((x) => x.trim())
        .filter(Boolean)
      return rows.map((row, i) => {
        const colon = row.indexOf(':')
        const values = row
          .slice(colon + 1)
          .trim()
          .split(/[\s,;]+/)
        const title = (colon < 0 ? '' : row.slice(0, colon).trim()) || 'Source ' + (i + 1)
        if (
          values.length !== n ||
          values.some((v) => !Number.isFinite(Number(v))) ||
          /[,;]\s*[,;]/.test(row)
        )
          throw Error('Each row needs ' + n + ' numbers. Check row ' + (i + 1) + '.')
        return { title, values }
      })
    }
    const serialize = (rows) =>
      rows.map((r) => r.title.replaceAll(':', ' · ') + ': ' + r.values.join(', ')).join('\n')
    let last = null,
      mode = 'result',
      channel = '',
      timer,
      revision = 0,
      running = false,
      queued = false,
      grid = true,
      saving = false
    const interactive = image.shape.x * image.shape.y * image.shape.z * image.shape.t * n < 7500000
    function initial() {
      const p = current()
      if (unmix() && !p.matrix && example) p.matrix = guide.presets[0].matrix
      if (op === 'spectra.mix' && !p.matrix && n <= 24) p.matrix = identity()
      if (unmix() && !p.matrix && areas.length && p.source === 'Matrix' && step.op !== op)
        p.source = 'Saved regions'
      grid = true
    }
    initial()
    ui.overlay(
      'Spectral channels',
      '<div id="speEditor"><div id="speTabs"></div><div class="spe-grid">' +
        '<div class="spe-controls"><div id="speOptions"></div></div>' +
        '<div class="spe-result"><div id="speViews"></div><div id="spePreview"></div><div id="speFigures"></div><div id="speStatus" role="status"></div></div></div>' +
        '<div class="spe-bottom">' +
        btn('preview', 'Update preview', 'refresh-cw', 'border') +
        '<label class="lab-check"><input id="speAuto" type="checkbox" ' +
        (interactive ? 'checked' : '') +
        '>Live preview</label><div class="spacer"></div><span>' +
        n +
        ' bands · ' +
        image.shape.z +
        (image.shape.z === 1 ? ' slice · ' : ' slices · ') +
        image.shape.t +
        (image.shape.t === 1 ? ' frame' : ' frames') +
        '</span></div></div>',
      'Apply step',
      async () => {
        if (!last || saving) return false
        saving = true
        try {
          const saved = await save(op, { ...current() })
          if (!saved)
            throw Error('Check the later recipe steps and the number of output channels before applying.')
          return true
        } finally {
          saving = false
        }
      },
      'check',
    )
    const root = ui.query('#speEditor'),
      q = (s) => root.querySelector(s),
      go = root.closest('form').querySelector('[type=submit]')
    const alive = () => ui.alive() && root.isConnected
    const area = (k, title, body) =>
      '<label class="spe-control"><span>' + esc(title) + '</span>' + body + '</label>'
    function field(k) {
      const p = shown.get(op).params.find((p) => p.name === k)
      const val = current()[k] ?? p.default
      const tag = ' data-sfield="' + k + '"'
      if (p.type === 'choice') {
        let choices = p.choices
        if (k === 'result' && (learn() ? current().method !== 'NMF' : current().solver === 'Least squares'))
          choices = choices.filter((s) => s !== 'Fractions')
        return area(k, p.label, '<select' + tag + '>' + options(choices, val) + '</select>')
      }
      if (p.type === 'bool')
        return (
          '<label class="lab-check"><input' +
          tag +
          ' type="checkbox" ' +
          (val ? 'checked' : '') +
          '>' +
          esc(p.label) +
          '</label>'
        )
      const attrs =
        p.type === 'int' || p.type === 'float'
          ? ' type="number" step="' +
            (p.type === 'int' ? 1 : 'any') +
            '" min="' +
            p.min +
            '" max="' +
            p.max +
            '"'
          : ' type="text"'
      return area(k, p.label, '<input' + attrs + tag + ' value="' + esc(String(val)) + '">')
    }
    const pair = (a, b) => '<div class="spe-pair">' + field(a) + field(b) + '</div>'
    function matrix() {
      let rows
      try {
        rows = parsed(current().matrix)
      } catch {
        grid = false
      }
      const headers = image.display.channels
        .map((v, i) => '<th title="' + esc(v.name) + '">C' + (i + 1) + '</th>')
        .join('')
      const name = unmix() ? 'Reference spectra' : 'Output weights'
      const body = grid
        ? '<div class="spe-scroll"><table><thead><tr><th>Label</th>' +
          headers +
          '<th></th></tr></thead><tbody>' +
          rows
            .map(
              (r, i) =>
                '<tr data-srow="' +
                i +
                '"><td><input data-skey="name" aria-label="Name ' +
                (i + 1) +
                '" maxlength="70" value="' +
                esc(r.title) +
                '"></td>' +
                r.values
                  .map(
                    (v, j) =>
                      '<td><input type="number" step="any" data-skey="' +
                      j +
                      '" aria-label="Row ' +
                      (i + 1) +
                      ', channel ' +
                      (j + 1) +
                      '" value="' +
                      esc(v) +
                      '"></td>',
                  )
                  .join('') +
                '<td><button type="button" data-spe="delete-' +
                i +
                '" aria-label="Remove row ' +
                (i + 1) +
                '">' +
                ico('minus') +
                '</button></td></tr>',
            )
            .join('') +
          '</tbody></table></div>'
        : '<textarea data-sfield="matrix" aria-label="Source matrix" spellcheck="false" rows="5">' +
          esc(current().matrix) +
          '</textarea>'
      const choices = guide.presets.filter((v) => v.channels === n)
      return (
        '<div class="spe-row"><b>' +
        name +
        '</b><div class="spacer"></div>' +
        btn('grid', grid ? 'Paste rows' : 'Edit grid', grid ? 'clipboard' : 'table-2', 'lab-link') +
        '</div>' +
        body +
        '<div class="spe-row">' +
        (grid ? btn('add', 'Row', 'plus', 'border') : '') +
        btn('identity', 'Identity') +
        (choices.length ? btn('preset', choices[0].title) : '') +
        '<div class="spacer"></div>' +
        btn('export', 'Save', 'download') +
        btn('read', 'Load', 'folder-open') +
        '<input type="file" id="speFile" accept=".txt,.csv,.tsv" hidden></div>' +
        (unmix() && current().matrix === guide.presets[0].matrix
          ? '<p class="spe-note">These example values describe the synthetic five-band image.</p>'
          : '') +
        (!grid ? '<p class="spe-note">' + esc(guide.format) + '</p>' : '')
      )
    }
    function regions() {
      return (
        field('indices') +
        (areas.length
          ? '<div class="spe-areas">' +
            areas.map((a, i) => btn('area-' + i, i + 1 + ' · ' + (a.name || 'Area'))).join('') +
            '</div>' +
            '<p class="spe-note">Choose area numbers in reference order. Leave blank for all saved areas.</p>'
          : '<p class="spe-note">' +
            (measure()
              ? 'Without a selection, the entire current plane is measured.'
              : 'Use the Regions tab in Image Lab to draw one reference area per component.') +
            '</p>')
      )
    }
    const descriptions = {
      'spectra.unmix':
        'One signature per source. Fit all channels at every pixel and inspect the residuals.',
      'spectra.discover': 'Estimate a basis from sampled pixels, then apply it to every slice and frame.',
      'spectra.profile': 'Measure the channel profile of each area on the active slice and frame.',
      'spectra.mix': 'Make one new channel per row. Each value weights an original band.',
    }
    function controls() {
      const p = current()
      if (p.result === 'Fractions' && (learn() ? p.method !== 'NMF' : p.solver === 'Least squares'))
        p.result = 'Components'
      q('#speTabs').innerHTML = ids
        .map(([k, label]) => btn('op-' + k, label, '', op === k ? 'is-on' : ''))
        .join('')
      const extra = q('#speOptions details')?.open
      q('#speOptions').innerHTML =
        '<p class="spe-intro">' +
        esc(descriptions[op]) +
        '</p>' +
        (learn() ? pair('method', 'components') : unmix() ? pair('source', 'solver') : '') +
        (matrixOp() ? matrix() : measure() || unmix() ? regions() : '') +
        (measure() || unmix() ? pair('space', 'normalization') : field('space')) +
        (p.space === 'Optical density'
          ? pair('white', 'offset') +
            '<p class="spe-note">White defaults to the integer maximum or 1 for floating-point data. The fit uses −ln of relative transmission.</p>'
          : '') +
        (op === 'spectra.mix' ? field('bias') + field('clip') : '') +
        (unmix() || learn()
          ? field('result') + (p.result === 'Residual magnitude' ? '' : field('include_error'))
          : '') +
        '<details ' +
        (extra ? 'open' : '') +
        '><summary>More settings</summary>' +
        field('background') +
        (learn() ? pair('samples', 'seed') + (p.method === 'NMF' ? field('iterations') : '') : '') +
        '</details>'
      icons()
    }

    function status(msg, warn = false) {
      const el = q('#speStatus')
      el.textContent = msg
      el.classList.toggle('spe-error', warn)
    }
    function tableIn(data, title) {
      return data.tables.find((t) => t.name === title)?.rows || []
    }
    function references(data) {
      return tableIn(
        data,
        measure() ? 'Area spectra' : op === 'spectra.mix' ? 'Channel mixer' : 'Source signatures',
      ).map((row) => ({
        title: String(row[0]),
        values: row.slice(-n).map((v) => String(+Number(v).toPrecision(11))),
      }))
    }
    function figures(data) {
      const rows = references(data)
      const stats = tableIn(data, 'Separation checks')[0]
      const metrics = stats
        ? [
            ['Components', stats[2]],
            ['Condition', +stats[3].toPrecision(4)],
            ['Residual RMS', +stats[4].toPrecision(4)],
            ['Relative error', stats[5] == null ? '—' : +(stats[5] * 100).toPrecision(3) + '%'],
          ]
        : [
            ['Profiles', rows.length],
            ['Channels', n],
          ]
      q('#speFigures').innerHTML =
        '<div class="spe-metrics">' +
        metrics
          .map(([label, value]) => '<span>' + esc(label) + '<b>' + esc(String(value)) + '</b></span>')
          .join('') +
        '</div>' +
        (rows.length
          ? '<div class="spe-row"><div class="spe-keys">' +
            rows
              .slice(0, 12)
              .map((v, i) => '<span style="--key:' + color(i) + '">' + esc(v.title) + '</span>')
              .join('') +
            '</div>' +
            ((measure() || (learn() && current().method === 'NMF')) && rows.length <= Math.min(n, 12)
              ? btn('reuse', 'Use references', 'arrow-right', 'border')
              : '') +
            '</div>'
          : '')
      icons()
    }
    function spectrum(rows) {
      if (!rows.length) return ''
      const levels = rows.flatMap((r) => r.values.map(Number))
      const low = Math.min(0, ...levels),
        high = Math.max(0, ...levels),
        base = high - low || 1
      const x = (i) => 58 + (421 * i) / (n - 1)
      const y = (v) => 226 - (202 * (v - low)) / base
      const line = (x1, y1, x2, y2) =>
        '<path d="M' + x1 + ' ' + y1 + 'L' + x2 + ' ' + y2 + '" stroke="#e2e7f1" stroke-width="1"/>'
      const text = (x, y, v, anchor = 'middle') =>
        '<text x="' +
        x +
        '" y="' +
        y +
        '" text-anchor="' +
        anchor +
        '" fill="#54627b" font-size="12">' +
        esc(String(v)) +
        '</text>'
      let svg = '<svg viewBox="0 0 510 262" role="img" aria-label="Reference values by channel">'
      for (let i = 0; i < 5; i++) {
        const value = low + (i * base) / 4
        svg += line(58, y(value), 479, y(value)) + text(50, y(value) + 4, +value.toPrecision(3), 'end')
      }
      for (let i = 0; i < n; i++) {
        if (i % Math.ceil(n / 10) !== 0 && i !== n - 1) continue
        svg += text(x(i), 249, 'C' + (i + 1))
      }
      rows.forEach(({ title, values }, i) => {
        const ink = color(i)
        svg +=
          '<polyline stroke="' +
          ink +
          '" stroke-width="2.2" fill="none" points="' +
          values.map((v, j) => x(j) + ',' + y(+v)).join(' ') +
          '"><title>' +
          esc(title) +
          '</title></polyline>'
        if (n <= 18)
          svg += values
            .map(
              (v, j) =>
                '<circle cx="' +
                x(j) +
                '" cy="' +
                y(+v) +
                '" r="3.3" fill="' +
                ink +
                '"><title>' +
                esc(title) +
                ' · ' +
                esc(v) +
                '</title></circle>',
            )
            .join('')
      })
      return svg + '</svg>'
    }
    function render(data) {
      const img = data.images[data.image]
      const choices = [
        ['', 'Composite'],
        ...img.display.channels.map((v, i) => [String(i), v.name || 'Channel ' + (i + 1)]),
      ]
      q('#speViews').innerHTML =
        '<div>' +
        btn('output', 'Image', 'image', mode === 'result' ? 'is-on' : '') +
        btn('curves', 'Spectra', 'chart-spline', mode === 'curves' ? 'is-on' : '') +
        btn('numbers', 'Values', 'table', '' + (mode === 'numbers' ? 'is-on' : '')) +
        '</div>' +
        (mode === 'result' && img.shape.c > 1
          ? '<select id="speChannel" aria-label="Preview channel">' +
            options(choices, channel) +
            '</select>'
          : '')
      const rows = references(data)
      if (mode === 'result')
        q('#spePreview').innerHTML = '<img alt="Channel preview" src="' + esc(data.preview) + '">'
      else if (mode === 'curves') q('#spePreview').innerHTML = spectrum(rows)
      else
        q('#spePreview').innerHTML =
          '<div class="spe-tables"><table><thead><tr><th>Label</th>' +
          image.display.channels.map((v, i) => '<th>' + esc(v.name || 'C' + (i + 1)) + '</th>').join('') +
          '</tr></thead><tbody>' +
          rows
            .map(
              (row) =>
                '<tr><td>' +
                esc(row.title) +
                '</td>' +
                row.values.map((v) => '<td>' + esc(String(+Number(v).toPrecision(5))) + '</td>').join('') +
                '</tr>',
            )
            .join('') +
          '</tbody></table></div>'
      figures(data)
    }
    function refresh(now = false, sameChannel = false) {
      if (!sameChannel) channel = ''
      revision++
      last = null
      go.disabled = true
      q('#spePreview').classList.add('spe-pending')
      q('#speFigures').innerHTML = ''
      if (!sameChannel) q('#speViews').innerHTML = ''
      clearTimeout(timer)
      queued = false
      if (!now && !q('#speAuto').checked) {
        status('Update the preview to see your changes.')
        return
      }
      status('Calculating…')
      timer = setTimeout(preview, now ? 0 : 340)
    }
    async function preview() {
      if (!alive()) return
      if (running) {
        queued = true
        return
      }
      const id = revision
      running = true
      try {
        const data = await run(op, { ...current() }, channel)
        if (!alive() || id !== revision) return
        last = data
        render(data)
        status(data.history.at(-1)?.message || 'Ready')
        q('#spePreview').classList.remove('spe-pending')
        go.disabled = false
      } catch (error) {
        if (alive() && id === revision) {
          status(error.message, true)
          q('#spePreview').innerHTML = '<span>Review the channel settings.</span>'
        }
      } finally {
        running = false
        if (queued) {
          queued = false
          preview()
        }
      }
    }
    function readGrid() {
      const rows = Array.from(root.querySelectorAll('[data-srow]'), (row) => ({
        title: row.querySelector('input').value,
        values: Array.from(row.querySelectorAll('input'))
          .slice(1)
          .map((el) => el.value || ''),
      }))
      current().matrix = serialize(rows)
    }
    function edit(node) {
      const key = node.dataset.sfield
      if (node.dataset.skey != null) {
        readGrid()
        refresh()
        return
      }
      if (!key) return
      current()[key] =
        node.type === 'checkbox'
          ? node.checked
          : node.type === 'number'
            ? node.value === ''
              ? null
              : Number(node.value)
            : node.value
      if (node.tagName === 'SELECT') controls()
      refresh()
    }
    root.oninput = (e) => {
      if (e.target.matches('textarea,input:not([type=checkbox]):not([type=file])')) edit(e.target)
    }
    root.onchange = async (e) => {
      const node = e.target
      try {
        if (node.id === 'speChannel') {
          channel = node.value
          refresh(true, true)
        } else if (node.id === 'speAuto') {
          if (node.checked) refresh(true)
        } else if (node.id === 'speFile') {
          if (!node.files.length) return
          const file = node.files[0]
          const field = current()
          if (file.size > 120000) throw Error('Use a matrix smaller than 120 KB.')
          const text = await file.text()
          if (!alive() || field !== current()) return
          field.matrix = serialize(parsed(text))
          grid = true
          controls()
          refresh()
        } else if (node.matches('select,input[type=checkbox]')) edit(node)
      } catch (err) {
        status(err.message, true)
      }
    }
    root.onclick = (e) => {
      const node = e.target.closest('button[data-spe]')
      if (!node || saving) return
      const action = node.dataset.spe
      const p = current()
      try {
        if (action === 'preview') return refresh(true)
        if (action === 'output' || action === 'curves' || action === 'numbers') {
          mode = action === 'output' ? 'result' : action
          if (last) render(last)
          return
        }
        if (action === 'read') return q('#speFile').click()
        if (action === 'export') {
          const text = serialize(parsed(p.matrix))
          if (!text) throw Error('Add a matrix row before saving.')
          const u = URL.createObjectURL(new Blob([text + '\n'], { type: 'text/plain' }))
          const a = document.createElement('a')
          a.href = u
          a.download = 'Spectral matrix.txt'
          a.click()
          setTimeout(() => URL.revokeObjectURL(u), 5000)
          return
        }
        if (action === 'grid') {
          if (!grid) parsed(p.matrix)
          grid = !grid
          controls()
          return
        }
        if (action.startsWith('op-')) {
          op = action.slice(3)
          initial()
          mode = measure() ? 'curves' : 'result'
        } else if (action === 'reuse' && last) {
          const rows = references(last)
          op = 'spectra.unmix'
          Object.assign(current(), {
            source: 'Matrix',
            matrix: serialize(rows),
            space: p.space,
            offset: p.offset,
            white: p.white,
            background: p.background,
            normalization: 'As entered',
          })
          grid = true
          mode = 'result'
        } else if (action === 'add' || action.startsWith('delete-')) {
          const values = parsed(p.matrix)
          if (action === 'add') {
            if (values.length >= Math.min(unmix() ? n : 24, unmix() ? 12 : 24))
              throw Error('This matrix has reached its row limit.')
            let i = 1
            while (values.some((r) => r.title === 'Source ' + i)) i++
            values.push({
              title: 'Source ' + i,
              values: Array.from({ length: n }, (_, i) => +(i === values.length % n)),
            })
          } else values.splice(Number(action.slice(7)), 1)
          p.matrix = serialize(values)
        } else if (action === 'identity' || action === 'preset') {
          p.matrix = action === 'identity' ? identity() : guide.presets.find((g) => g.channels === n).matrix
          grid = true
        } else if (action.startsWith('area-')) {
          const i = Number(action.slice(5)) + 1
          const ids = p.indices
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
          p.indices = (ids.includes(String(i)) ? ids.filter((x) => x !== String(i)) : [...ids, i]).join(
            ', ',
          )
        } else return
        controls()
        refresh()
      } catch (err) {
        status(err.message, true)
      }
    }
    mode = measure() ? 'curves' : 'result'
    controls()
    refresh(interactive)
  }
  return { open, applies }
})()
