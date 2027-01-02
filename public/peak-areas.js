// Keep the full signal visible when inspecting a clipped range. Only the
// native analysis supplies area totals, crossing positions and peak choices.
const PeakAreasUI = (() => {
  const fmt = (v) => (v == null || !Number.isFinite(v) ? '—' : String(+v.toPrecision(5)))
  const box = (v, min, max) => Math.max(min, Math.min(max, v))
  const val = (x) => (x == null || typeof x === 'boolean' || String(x).trim() === '' ? NaN : Number(x))
  const button = (k, name) =>
    '<button type="button" class="border" data-pa="' + k + '">' + esc(name) + '</button>'
  const summary = () =>
    '<div class="eqStart">' +
    LabUI.button(
      'peakEditor',
      'scan-line',
      'Measure on graph',
      'Drag the baseline and the interval edges to review peak areas',
      'border',
    ) +
    '</div>'
  const id = (k) => '[data-pa-input="' + k + '"]'
  const ink = '#29425b',
    above = '#087c76',
    below = '#bc4d37',
    violet = '#6550ce'
  function downsample(x, y) {
    if (x.length <= 1800) return x.map((t, i) => [t, y[i]])
    const points = []
    for (let i = 0; i < x.length;) {
      const end = Math.min(x.length, i + Math.ceil(x.length / 620))
      let max = i,
        min = i
      for (let j = i + 1; j < end; j++) {
        if (y[j] < y[min]) min = j
        if (y[j] > y[max]) max = j
      }
      for (const j of new Set([i, Math.min(min, max), Math.max(min, max), end - 1]))
        points.push([x[j], y[j]])
      i = end
    }
    return points
  }
  function open(ui, settings, meta, source, current, save) {
    if (!source) {
      ui.message('Choose a worksheet with an X column and at least one signal.', true)
      return
    }
    const table = Worksheets.contents(source)
    const columns = settings.columns ?? table.headers.map((v, i) => i)
    const x = table.rows.map((row) => val(row[columns[0]]))
    if (
      columns.length < 2 ||
      x.length < 2 ||
      x.some((v, i) => !Number.isFinite(v) || (i && v <= x[i - 1]))
    ) {
      ui.message(
        'Choose an increasing numeric X column and at least one signal. Fill in missing rows first.',
        true,
      )
      return
    }
    const first = x[0],
      last = x.at(-1),
      cfg = { ...settings }
    if (!cfg.peakClip) {
      cfg.peakFrom = first
      cfg.peakTo = last
    }
    let idx = 0,
      result = null,
      answerOptions,
      job,
      timer,
      point = -1,
      pageStart = 0,
      stage = null,
      gesture = null
    let revision = 0
    const responses = () => columns.slice(cfg.peakBase === 'column' ? 2 : 1)
    idx = Math.max(
      0,
      responses().findIndex((n) => current === 'Peak regions · ' + table.headers[n]),
    )
    const select = (k, label, options = meta.controls[k].choices, v = cfg[k]) =>
      `<label>${esc(label)}<select data-pa-input="${k}">${LabUI.options(options, v)}</select></label>`
    const num = (k, label, min = '', max = '', step = 'any') =>
      `<label>${esc(label)}<input data-pa-input="${k}" type="number" step="${step}" min="${min}" max="${max}" value="${esc(String(cfg[k]))}"></label>`
    const tick = (k, label) =>
      `<label class="pa-check"><input type="checkbox" data-pa-input="${k}" ${cfg[k] ? 'checked' : ''}>${esc(label)}</label>`
    const heightChoice = () => (cfg.peakRelative ? cfg.peakReference : 'unit')
    const html = `<section id="paStudio"><div class="pa-options lab-scroll">
    <h4>Baseline</h4>
    ${select(
      'peakBase',
      'Calculate from',
      meta.controls.peakBase.choices.filter(([k]) => k !== 'column' || columns.length >= 3),
    )}
    <div id="paConstant">${num('baseline', 'Level')}</div>
    <div id="paEdge" class="pa-pair">${num('peakFirst', 'First readings', 0, x.length, 1)}${num('peakLast', 'Last readings', 0, x.length, 1)}</div>
    <p id="paHint"></p>
    <div class="pa-head"><h4>X interval</h4>${button('full', 'Full range')}</div>
    <div class="pa-pair">${num('peakFrom', 'From', first, last)}${num('peakTo', 'To', first, last)}</div>
    <h4>Regions to include</h4>
    ${select('peakSide', 'Direction')}
    ${select(
      'heightMode',
      'Height in',
      [
        ['unit', 'Signal units'],
        ['range', '% of signal range'],
        ['excursion', '% of largest distance from baseline'],
      ],
      heightChoice(),
    )}
    <div class="pa-pair">${num('peakMinimum', 'Min. height', 0)}${num('peakWidth', 'Min. width in X', 0)}</div>
    ${num('peakPoints', 'Minimum nonbaseline readings', 1, 100000, 1)}
    ${tick('peakInclude', 'Keep partial peaks at the edges')}
    <div id="paTogether">${tick('peakOverlay', 'Show all signals together first')}</div>
    </div><div class="pa-review lab-scroll">
    <div class="pa-head"><label>Inspect signal<select aria-label="Inspect signal" id="paSignal"></select></label><span>${esc(source.name)}</span></div>
    <div id="paGraph"></div><p id="paGuide">Drag the purple handles to choose an interval. Drag the dashed baseline to change its level.</p>
    <div id="paMeasures" role="status" aria-live="polite"></div>
    <div id="paHead" class="pa-head"><h4>Regions</h4><div>${button('region', 'Use this interval')}</div></div>
    <div id="paRows" class="lab-scroll"></div>
    <p id="paDetail"></p></div></section>`
    ui.overlay('Measure peak areas', html, 'Apply settings', () => {
      if (!result || !answerOptions || gesture) return false
      const tableView = result.tables.some((t) => t.name === current)
      const previouslySingle = current?.startsWith('Peak regions · ')
      const showCombined =
        cfg.peakOverlay && responses().length > 1 && (!previouslySingle || !settings.peakOverlay)
      const output = tableView
        ? current
        : showCombined
          ? result.plots[0]?.title
          : result.plots.find((t) => t.title === 'Peak regions · ' + table.headers[responses()[idx]])
              ?.title || result.plots[0]?.title
      save(answerOptions, { method: 'peak_area', table, options: answerOptions, result, output })
    })
    const root = ui.query('#paStudio'),
      q = (s) => root.querySelector(s),
      field = (k) => q(id(k)),
      graph = q('#paGraph')
    const pop = root.closest('.lab-pop'),
      submit = pop.querySelector('[type=submit]'),
      err = pop.querySelector('.lab-error')
    pop.classList.add('pa-pop')
    const dataRows = (name) => result?.tables.find((t) => t.name === name)?.rows || []
    const areas = () => dataRows('Areas')[idx]
    const regions = () => dataRows('Regions').filter((row) => row[0] === areas()?.[0])
    const profile = () =>
      result?.plots.find((t) => t.title === 'Peak regions · ' + areas()?.[0]) ||
      result?.plots.find((t) => t.y === areas()?.[0] && t.series.some((s) => s.name === 'Signal'))
    function controls() {
      const choices = responses().map((n, i) => [i, table.headers[n]])
      if (idx >= choices.length) idx = 0
      q('#paSignal').innerHTML = LabUI.options(choices, idx)
      q('#paSignal').disabled = choices.length < 2
      q('#paConstant').hidden = cfg.peakBase !== 'constant'
      q('#paEdge').hidden = cfg.peakBase !== 'edgeMean'
      q('#paTogether').hidden = choices.length < 2
      q('#paHint').textContent =
        cfg.peakBase === 'edgeMean'
          ? 'The two windows share one mean. A clipped endpoint counts as one reading.'
          : cfg.peakBase === 'column'
            ? 'The column after X supplies the baseline for each signal.'
            : cfg.peakBase === 'constant'
              ? 'The same level applies to all signals.'
              : 'Calculated separately for each signal within the interval.'
      q('#paGuide').textContent =
        'Drag across the graph or move an edge. Hold Shift to snap to readings.' +
        (cfg.peakBase === 'constant'
          ? ' Drag the dashed line to set the baseline.'
          : ' Choose a constant baseline to drag its level.')
      const m = field('peakMinimum')
      for (const input of root.querySelectorAll('input,select:not(#paSignal)'))
        input.disabled = !!input.closest('[hidden]')
      m.max = cfg.peakRelative ? '100' : ''
      m.parentElement.firstChild.textContent = cfg.peakRelative ? 'Min. height (%)' : 'Min. height'
    }
    function draw() {
      const y = table.rows.map((row) => val(row[responses()[idx]]))
      const path = profile(),
        line = path?.series.find((s) => s.name === 'Baseline')?.points
      const base = cfg.peakBase === 'constant' ? cfg.baseline : null
      if (!y.every(Number.isFinite) || y.length !== x.length || !Number.isFinite(last - first)) {
        graph.textContent = 'Review missing or nonnumeric signal readings in the worksheet.'
        stage = null
        return
      }
      const w = 724,
        h = 312,
        L = 77,
        R = 696,
        T = 26,
        B = 260
      let low = Infinity,
        high = -Infinity
      for (const n of y) {
        low = Math.min(low, n)
        high = Math.max(high, n)
      }
      if (line)
        for (const p of line) {
          low = Math.min(low, p[1])
          high = Math.max(high, p[1])
        }
      if (base != null) {
        low = Math.min(low, base)
        high = Math.max(high, base)
      }
      const pad = (high - low || Math.abs(high) * 0.1 || 1) * 0.12
      low -= pad
      high += pad
      const X = (n) => L + ((R - L) * (n - first)) / (last - first),
        Y = (n) => B - ((B - T) * (n - low)) / (high - low)
      const xy = (p) => X(p[0]).toFixed(2) + ' ' + Y(p[1]).toFixed(2)
      const text = (x, y, t, align = 'middle', fill = ink) =>
        `<text x="${x}" y="${y}" fill="${fill}" text-anchor="${align}">${esc(String(t))}</text>`
      const pathOf = (points, c, width, dash = '') =>
        `<path fill="none" stroke="${c}" stroke-width="${width}" d="M${points.map(xy).join('L')}" ${dash ? 'stroke-dasharray="' + dash + '"' : ''}/>`
      const output = [
        `<svg role="img" aria-label="Signal and peak area preview" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><g font-size="13" stroke-linecap="round" stroke-linejoin="round">`,
      ]
      const step = (high - low) / 5,
        power = 10 ** Math.floor(Math.log10(step))
      const tickSize = power * ([1, 2, 2.5, 5, 10].find((v) => v * power >= step) || 10)
      const start = Math.ceil(low / tickSize)
      for (let i = 0; i <= 6; i++) {
        const n = tickSize * (start + i)
        if (n > high || Y(n) < T + 7 || !Number.isFinite(n)) continue
        output.push(
          `<path d="M${L} ${Y(n)}H${R}" stroke="#e1e6f0"/>`,
          text(L - 13, Y(n) + 4, fmt(n), 'end'),
        )
      }
      const xStep = (last - first) / 6,
        decade = 10 ** Math.floor(Math.log10(xStep))
      const dx = decade * ([1, 2, 2.5, 5, 10].find((v) => v * decade >= xStep) || 10)
      const ticks = Array.from({ length: 8 }, (_, i) => (Math.ceil(first / dx) + i) * dx).filter(
        (n) => Number.isFinite(n) && n >= first && n <= last,
      )
      const precise = new Set(ticks.map(fmt)).size !== ticks.length
      if (precise || ticks.length < 2) {
        output.push(text(L, B + 22, first, 'start'), text(R, B + 22, last, 'end'))
      } else for (const n of ticks) output.push(text(X(n), B + 22, fmt(n)))
      output.push(text((L + R) / 2, B + 46, String(table.headers[columns[0]]).slice(0, 55)))
      const samples = downsample(x, y)
      output.push(pathOf(samples, '#bbc7db', 2))
      if (path) {
        for (const row of path.series.filter((t) => t.shape === 'band')) {
          const pts = row.points
            .map((p) => [p[0], p[2]])
            .concat(
              row.points
                .slice()
                .reverse()
                .map((p) => [p[0], p[3]]),
            )
          output.push(
            `<path d="M${pts.map(xy).join('L')}Z" fill="${row.name === 'Above' ? '#caede8' : '#ffe0d2'}"/>`,
          )
        }
        const signal = path.series.find((t) => t.name === 'Signal')
        if (signal) output.push(pathOf(signal.points, ink, 2.4))
      }
      if (line && base == null) output.push(pathOf(line, violet, 1.8, '6 4'))
      const rows = regions()
      for (const [i, row] of rows.entries()) {
        if (rows.length > 150 && i !== point) continue
        const color = row[2] === 'Yes' ? (row[3] === 'Above' ? above : below) : '#778292'
        const px = X(row[8]),
          py = Y(row[9])
        const r = point === i ? 6.6 : 4.7
        output.push(
          `<circle cx="${px}" cy="${py}" r="${r}" fill="${row[2] === 'Yes' ? color : 'white'}" stroke="${row[2] === 'Yes' ? 'white' : color}" stroke-width="2"/><circle cx="${px}" cy="${py}" fill="transparent" r="10" data-peak="${i}"/>`,
        )
        if (i === point) {
          output.push(
            `<path d="M${X(row[4])} ${T + 2}V${B}H${X(row[5])}V${T + 2}" fill="none" stroke="${color}" stroke-dasharray="3 4"/>`,
          )
        }
      }
      output.push(`<g id="paDrags"></g></g></svg>`)
      graph.innerHTML = output.join('')
      stage = { L, R, B, T, X, Y, low, high, svg: graph.querySelector('svg') }
      guides()
    }
    function guides() {
      if (!stage) return
      const { L, R, B, T, X, Y, svg } = stage
      const marks = []
      const make = (key, x, y, line, arrow, cursor) =>
        `<g data-pa-guide="${key}" style="cursor:${cursor}"><path d="${line}" fill="none" stroke="${violet}" stroke-width="1.75" stroke-dasharray="5 5"/><path d="${line}" fill="none" stroke="transparent" stroke-width="14"/><g transform="translate(${x} ${y})"><circle r="10.5" stroke="white" stroke-width="2" fill="${violet}"/><path d="${arrow}" fill="none" stroke="white" stroke-width="1.6"/></g></g>`
      if (cfg.peakBase === 'constant') {
        const y = Y(cfg.baseline)
        marks.push(
          make(
            'baseline',
            R + 7,
            y,
            'M' + L + ' ' + y + 'H' + R,
            'M-3 -2L0 -5L3 -2M-3 2L0 5L3 2',
            'ns-resize',
          ),
        )
      }
      for (const k of ['peakFrom', 'peakTo']) {
        const x = X(box(cfg[k], first, last))
        marks.push(
          make(k, x, T - 7, 'M' + x + ' ' + T + 'V' + B, 'M-2 -3L-5 0L-2 3M2 -3L5 0L2 3', 'ew-resize'),
        )
      }
      svg.querySelector('#paDrags').innerHTML = marks.join('')
    }
    function review() {
      controls()
      draw()
      const totals = areas(),
        list = regions()
      if (point >= list.length) point = -1
      const stat = (label, value) => '<div><b>' + fmt(value) + '</b><span>' + label + '</span></div>'
      const control = q('[data-pa="region"]')
      control.disabled = point < 0
      q('#paMeasures').innerHTML = totals
        ? stat('Kept regions', totals[7]) +
          stat('Selected net area', totals[10]) +
          stat('Selected absolute', totals[11]) +
          stat('Total absolute', totals[6])
        : ''
      const info = q('#paDetail')
      const row = list[point]
      info.textContent = row
        ? 'Region ' +
          row[1] +
          ' · ' +
          row[13] +
          ' · width ' +
          fmt(row[6]) +
          ' · ' +
          row[7] +
          ' readings · width at half height ' +
          fmt(row[11])
        : list.length
          ? 'Select a dot or row to inspect one region. Hollow dots mark excluded regions.'
          : 'No departure from the baseline in this interval.'
      const rows = q('#paRows')
      const top = rows.scrollTop
      if (point >= 0) pageStart = Math.floor(point / 60) * 60
      if (pageStart >= list.length) pageStart = 0
      const pager =
        list.length > 60
          ? '<div class="pa-head">' +
            button('prev', 'Previous') +
            '<span>' +
            (pageStart + 1) +
            '–' +
            Math.min(pageStart + 60, list.length) +
            ' of ' +
            list.length +
            '</span>' +
            button('next', 'Next') +
            '</div>'
          : ''
      rows.innerHTML =
        (list.length
          ? '<table><thead><tr><th>Region</th><th>From</th><th>To</th><th>Peak X</th><th>Height</th><th>Area</th><th>Kept</th></tr></thead><tbody>' +
            list
              .slice(pageStart, pageStart + 60)
              .map((row, i) => {
                const index = i + pageStart
                return `<tr data-peak="${index}" aria-selected="${point === index}"><td><button type="button" data-peak="${index}">${row[1]} · ${row[3] === 'Above' ? 'Above' : 'Below'}</button></td>${[4, 5, 8, 10, 12].map((j) => '<td>' + fmt(row[j]) + '</td>').join('')}<td>${row[2] === 'Yes' ? 'Yes' : 'No'}</td></tr>`
              })
              .join('') +
            '</tbody></table>'
          : '') + pager
      rows.scrollTop = top
      if (pager) {
        q('[data-pa="prev"]').disabled = pageStart === 0
        q('[data-pa="next"]').disabled = pageStart + 60 >= list.length
      }
    }
    function stop() {
      ++revision
      clearTimeout(timer)
      job?.abort()
      job = null
    }
    function busy(message) {
      result = null
      err.textContent = ''
      submit.disabled = true
      q('#paMeasures').textContent = message
      q('#paRows').replaceChildren()
      q('#paDetail').textContent = ''
      q('[data-pa="region"]').disabled = true
      graph.classList.add('pa-pending')
    }
    function recalculate(wait = 130) {
      stop()
      point = -1
      pageStart = 0
      busy('Updating areas…')
      const seq = revision
      controls()
      timer = setTimeout(async () => {
        if (!root.isConnected || revision !== seq) return
        try {
          const invalid = [...root.querySelectorAll('input[type=number]')].find(
            (el) => !el.closest('[hidden]') && (el.value === '' || !el.checkValidity()),
          )
          if (invalid) throw Error('Check ' + invalid.parentElement.textContent.trim().toLowerCase() + '.')
          job = new AbortController()
          const options = { ...cfg }
          const next = await LabUI.request('analyze', { method: 'peak_area', table, options }, job.signal)
          if (revision !== seq || !root.isConnected) return
          answerOptions = options
          result = next
          review()
          submit.disabled = false
        } catch (e) {
          if (seq !== revision || !root.isConnected) return
          result = null
          draw()
          err.textContent = e.message
          q('#paMeasures').textContent = 'Check your settings to preview the areas.'
        } finally {
          if (seq === revision) {
            graph.classList.remove('pa-pending')
            job = null
          }
        }
      }, wait)
    }
    function selectPeak(index) {
      if (!result) return
      point = index
      review()
      q('#paRows tr[data-peak="' + index + '"]')?.scrollIntoView({ block: 'nearest' })
    }
    function interval(a, b) {
      cfg.peakFrom = a
      cfg.peakTo = b
      cfg.peakClip = a !== first || b !== last
      field('peakFrom').value = a
      field('peakTo').value = b
      recalculate(0)
    }
    root.oninput = (e) => {
      const el = e.target,
        k = el.dataset.paInput
      if (el.id === 'paSignal') {
        idx = +el.value
        point = -1
        if (result) review()
        else draw()
        return
      }
      if (!k) return
      if (k === 'heightMode') {
        cfg.peakRelative = el.value !== 'unit'
        if (cfg.peakRelative) cfg.peakReference = el.value
      } else {
        if (el.type !== 'number' || el.value !== '')
          cfg[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? +el.value : el.value
        if (k === 'peakFrom' || k === 'peakTo') cfg.peakClip = cfg.peakFrom !== first || cfg.peakTo !== last
      }
      recalculate()
    }
    root.onclick = (e) => {
      const el = e.target.closest('[data-peak],[data-pa]')
      if (!el) return
      if (el.dataset.peak != null) return selectPeak(+el.dataset.peak)
      const key = el.dataset.pa
      if (key === 'full') interval(first, last)
      if (key === 'region' && point >= 0) {
        const region = regions()[point]
        if (region) interval(region[4], region[5])
      }
      if (key === 'prev' || key === 'next') {
        point = -1
        pageStart += key === 'next' ? 60 : -60
        review()
        q('#paRows').scrollTop = 0
      }
    }
    function coordinate(e) {
      if (!stage) return
      const m = stage.svg.getScreenCTM()
      if (m) return new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    }
    function reading(px, snap) {
      const { L, R } = stage
      if (px <= L) return first
      if (px >= R) return last
      const t = first + ((last - first) * (px - L)) / (R - L)
      if (snap) {
        let lo = 0,
          hi = x.length - 1
        while (hi - lo > 1) {
          const i = (hi + lo) >>> 1
          if (x[i] < t) lo = i
          else hi = i
        }
        return Math.abs(x[lo] - t) <= Math.abs(x[hi] - t) ? x[lo] : x[hi]
      }
      const simple = +t.toPrecision(10)
      return box(Math.abs(simple - t) < (last - first) / 100000 ? simple : t, first, last)
    }
    graph.onpointerdown = (e) => {
      if (!stage || e.button !== 0 || gesture || e.target.closest('[data-peak]')) return
      const p = coordinate(e)
      if (!p) return
      const { L, R, B, T } = stage
      const k = e.target.closest('[data-pa-guide]')?.dataset.paGuide || 'sweep'
      if (k === 'sweep' && (!result || p.x < L || p.x > R || p.y < T || p.y > B)) return
      e.preventDefault()
      graph.setPointerCapture(e.pointerId)
      gesture = { id: e.pointerId, k, original: { ...cfg }, x: p.x, started: false }
    }
    graph.onpointermove = (e) => {
      if (!gesture || gesture.id !== e.pointerId || !stage) return
      const p = coordinate(e)
      if (!p) return
      const { B, T, low, high } = stage
      const { k } = gesture
      let label
      if (k === 'sweep') {
        if (!gesture.started && Math.abs(p.x - gesture.x) < 3) return
        const a = reading(gesture.x, e.shiftKey),
          b = reading(p.x, e.shiftKey)
        if (a === b) return
        cfg.peakFrom = Math.min(a, b)
        cfg.peakTo = Math.max(a, b)
        label = 'X from ' + fmt(cfg.peakFrom) + ' to ' + fmt(cfg.peakTo)
      } else if (k === 'baseline') {
        cfg.baseline = +(low + (high - low) * box((B - p.y) / (B - T), 0, 1)).toPrecision(10)
        label = 'Level ' + fmt(cfg.baseline)
        field(k).value = cfg[k]
      } else {
        const t = reading(p.x, e.shiftKey)
        if (k === 'peakFrom' ? t >= cfg.peakTo : t <= cfg.peakFrom) return
        cfg[k] = t
        label = (k === 'peakFrom' ? 'From ' : 'To ') + fmt(t)
      }
      if (!gesture.started) {
        stop()
        busy('Release to recalculate.')
        gesture.started = true
      }
      if (k !== 'baseline') {
        cfg.peakClip = cfg.peakFrom !== first || cfg.peakTo !== last
        for (const fieldName of ['peakFrom', 'peakTo']) field(fieldName).value = cfg[fieldName]
      }
      q('#paMeasures').textContent = label + ' · Release to recalculate'
      guides()
    }
    graph.onpointerup =
      graph.onlostpointercapture =
      graph.onpointercancel =
        (e) => {
          if (!gesture || e.pointerId !== gesture.id) return
          const previous = gesture
          gesture = null
          if (!previous.started) return
          if (e.type !== 'pointerup') {
            Object.assign(cfg, previous.original)
            for (const k of ['peakFrom', 'peakTo', 'baseline']) field(k).value = cfg[k]
          }
          recalculate(0)
        }
    const host = ui.query('#labOverlay')
    const cleanup = () => {
      stop()
      watcher.disconnect()
      ui.events.signal.removeEventListener('abort', cleanup)
    }
    const watcher = new MutationObserver(() => {
      if (!root.isConnected || host.hidden) cleanup()
    })
    watcher.observe(host, { childList: true, attributes: true, attributeFilter: ['hidden'] })
    ui.events.signal.addEventListener('abort', cleanup, { once: true })
    recalculate(0)
  }
  return { open, summary }
})()
