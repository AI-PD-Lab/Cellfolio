// Proof views are transient. Proposed edits are staged until Apply, then
// committed in one undoable change. Preferences never modify a figure.
const ProofUI = (() => {
  const P = Preflight,
    B = Artboards
  const key = 'cfPublicationChecks3'
  const f = (x) => +x.toFixed(2)
  const checkNames = {
    reviewEdits: 'Image processing and retouching',
    reviewExamples: 'Sample data and images',
    colors: 'Similar graph colors',
    overlap: 'Overlapping text frames',
  }
  const labels = {
    widthMM: 'Print width · mm',
    dpi: 'Export dpi',
    minPpi: 'Minimum image ppi',
    minText: 'Minimum type · pt',
    minRule: 'Minimum line · pt',
    contrast: 'Text contrast ratio',
    marginMM: 'Safe area · mm',
    stretch: 'Image stretch · %',
  }
  const words = { error: 'Errors', warning: 'Warnings', review: 'Review' }
  let values = P.settings(),
    live = true,
    job
  try {
    const saved = JSON.parse(localStorage[key] || '{}')
    values = P.settings(saved.values)
    live = saved.live !== false
  } catch {}
  const store = () => {
    try {
      localStorage[key] = JSON.stringify({ values, live })
    } catch {}
  }
  function schedule() {
    clearTimeout(job)
    const b = $('#proofStatus')
    if (!b) return
    b.dataset.state = 'idle'
    b.title = 'Publication checks and color proof'
    if (!live) return
    job = setTimeout(() => {
      if (!doc || !home.hidden) return
      try {
        const r = P.analyze(doc, values)
        b.dataset.state = r.counts.error ? 'error' : r.counts.warning ? 'warning' : 'ok'
        b.title =
          'Publication checks · ' +
          r.counts.error +
          ' errors, ' +
          r.counts.warning +
          ' warnings, ' +
          r.counts.review +
          ' to review'
      } catch {
        b.dataset.state = 'idle'
      }
    }, 450)
  }
  const select = (k, options, v, label = '') =>
    '<select id="pf-' +
    k +
    '" aria-label="' +
    esc(label || k) +
    '">' +
    Object.entries(options)
      .map(
        ([id, t]) =>
          '<option value="' + esc(id) + '" ' + (id === v ? 'selected' : '') + '>' + esc(t) + '</option>',
      )
      .join('') +
    '</select>'
  const button = (k, title, icon = '', style = '') =>
    '<button type="button" class="' +
    style +
    '" data-pf="' +
    k +
    '">' +
    (icon ? ico(icon) : '') +
    esc(title) +
    '</button>'
  const checkbox = (k, label, on) =>
    '<label class="pfCheck"><input id="pf-' +
    k +
    '" type="checkbox" ' +
    (on ? 'checked' : '') +
    '>' +
    label +
    '</label>'
  const range = (k, title) =>
    '<label>' +
    title +
    '<input data-rule="' +
    k +
    '" id="pf-' +
    k +
    '" type="number" step="any" min="' +
    P.ranges[k][0] +
    '" max="' +
    P.ranges[k][1] +
    '" value="' +
    values[k] +
    '"></label>'
  const fmt = (o) =>
    f(o.widthMM) +
    ' × ' +
    f(o.heightMM) +
    ' mm  ·  ' +
    o.width +
    ' × ' +
    o.height +
    ' px  ·  ' +
    o.dpi +
    ' dpi'
  function open({ board = B.active(doc), view = 'normal', tab = 'checks', area = '' } = {}) {
    const modal = document.createElement('dialog')
    modal.id = 'proofBox'
    modal.setAttribute('aria-labelledby', 'pf-heading')
    const profiles = Object.fromEntries(Object.entries(P.profiles).map(([k, v]) => [k, v.name]))
    const boards = Object.fromEntries(B.list(doc).map((b) => [b.id, b.name]))
    const hasPrint = typeof PrintProof !== 'undefined' && PrintProof.available()
    const tabs = {
      checks: 'Checks',
      colors: 'Colors',
      rules: 'Targets',
      ...(hasPrint ? { print: 'Print' } : {}),
    }
    if (!tabs[tab]) tab = 'checks'
    modal.innerHTML =
      '<header><strong id="pf-heading">' +
      ico('scan-eye') +
      'Publication proof</strong>' +
      select('board', boards, board, 'Artboard') +
      '<div class="spacer"></div>' +
      button('close', 'Close', 'x', 'pfClose') +
      '</header>' +
      '<div class="pfBody"><section class="pfVisual"><div class="pfTop">' +
      select('mode', P.modes, view, 'Color proof') +
      '<select id="pf-area" aria-label="Print area" hidden></select>' +
      checkbox('compare', 'Compare', false) +
      '<div class="spacer"></div>' +
      button('out', '', 'minus') +
      button('fit', 'Fit') +
      button('in', '', 'plus') +
      '</div><div id="pf-frame"><div id="pf-page"><div id="pf-original"></div><div id="pf-proof"></div><div id="pf-selected" hidden></div><i id="pf-line" hidden></i></div></div>' +
      '<div id="pf-split" hidden>Original<input id="pf-divider" type="range" min="0" max="100" value="50" aria-label="Before and after divider"><span id="pf-after"></span></div>' +
      '<div id="pf-dim"></div><div id="pf-hint" class="pfNote" role="status"></div></section>' +
      '<div class="pfPanel"><div class="pfTabs">' +
      Object.entries(tabs)
        .map(([k, t]) => button('tab-' + k, t))
        .join('') +
      '</div>' +
      '<section id="pf-checks"><div id="pf-counts"></div><div id="pf-filters">' +
      select('level', { all: 'All findings', ...words }, 'all', 'Severity') +
      select('category', { all: 'All checks', ...P.category }, 'all', 'Category') +
      '</div><div id="pf-list"></div></section>' +
      '<section id="pf-colors" hidden><h3>Contrast</h3><div class="pfPair">' +
      [
        ['fg', 'Ink', '#343357'],
        ['bg', 'Paper', '#ffffff'],
      ]
        .map(
          ([k, label, c]) =>
            '<label>' + label + '<input id="pf-' + k + '" type="color" value="' + c + '"></label>',
        )
        .join('') +
      '</div><div id="pf-pairs"></div><h3>Figure palette</h3>' +
      select('pick', { fg: 'Pick ink', bg: 'Pick paper' }, 'fg', 'Sample color for') +
      '<p class="pfNote">Click the preview or choose a swatch to compare two colors. Ratios use relative luminance.</p><div id="pf-palette"></div>' +
      '<p class="pfNote">These views simulate color vision differences in linear RGB. They do not change the exported artwork.</p></section>' +
      '<section id="pf-rules" hidden><label>Starting point' +
      select('profile', { custom: 'Current settings', ...profiles }, 'custom', 'Preset') +
      '</label>' +
      '<div class="pfRules">' +
      Object.entries(labels)
        .map(([k, t]) => range(k, t))
        .join('') +
      '</div>' +
      '<p class="pfNote" id="pf-auto"></p>' +
      button('width', 'Use this width on the artboard', '', 'border') +
      '<div class="pfChecks">' +
      Object.entries(checkNames)
        .map(([k, t]) => checkbox(k, t, values[k]))
        .join('') +
      checkbox('live', 'Check while editing', live) +
      '</div>' +
      '<p class="pfNote">Targets are saved on this device. Choose sizes for your venue. Zero width uses the artboard value or 96 dpi. Zero stretch disables that check.</p></section>' +
      '<section id="pf-print" hidden></section></div></div>' +
      '<footer>' +
      button('report', 'Save report', 'download', 'border') +
      '<div id="pf-msg" role="status"></div><div class="spacer"></div>' +
      button('discard', 'Discard') +
      button('apply', 'Apply changes', '', 'primary') +
      button('publish', 'Export…', 'download', 'primary') +
      '<button class="primary" id="pp-export" type="button" hidden disabled>Save print file</button>' +
      '</footer>'
    document.body.appendChild(modal)
    const q = (k) => modal.querySelector('#pf-' + k),
      btn = (k) => modal.querySelector('[data-pf="' + k + '"]')
    let d = doc,
      dirty = false,
      report,
      found,
      focus = '',
      serial = 0,
      zoom = 1,
      original,
      after,
      press,
      working = false
    const sheet = () => B.page(d, board)
    let cached
    const page = () => {
      const current = sheet()
      if (tab !== 'print' || !area) return current
      if (!cached || cached.items !== current.things || cached.board !== board || cached.area !== area) {
        cached = {
          items: current.things,
          board,
          area,
          view: B.cropped(current, area.startsWith('slice-') ? area.slice(6) : null, area === 'bleed'),
        }
      }
      return cached.view
    }
    const areas = () => {
      const p = sheet()
      q('area').replaceChildren(new Option('Artboard', ''))
      if (p.bleed) q('area').add(new Option('Include bleed', 'bleed'))
      for (const row of p.slices || []) q('area').add(new Option('Slice · ' + row.name, 'slice-' + row.id))
      if (!Array.from(q('area').options).some((o) => o.value === area)) area = ''
      q('area').value = area
    }
    const printFormat = () => {
      if (!report) return
      const widthMM = (report.format.widthMM * page().w) / sheet().w
      return P.paper(page(), { widthMM, dpi: report.format.dpi })
    }
    const msg = (text = '', bad = false) => {
      q('msg').textContent = text
      q('msg').classList.toggle('bad', bad)
    }
    const toggle = () => {
      for (const k in tabs) {
        q(k).hidden = k !== tab
        btn('tab-' + k).classList.toggle('active', k === tab)
        btn('tab-' + k).setAttribute('aria-pressed', String(k === tab))
      }
      const print = tab === 'print'
      btn('publish').hidden = dirty || print
      modal.querySelector('#pp-export').hidden = !print
      q('mode').hidden = print
      q('area').hidden = !print
      if (report) q('dim').textContent = fmt(print ? printFormat() : report.format)
      if (print) q('selected').hidden = true
      else if (report) mark()
      q('page').classList.toggle('pfPicker', tab === 'colors')
      if (print) press?.refresh()
    }
    function split() {
      const active = !!after
      q('compare').disabled = !active
      const show = active && q('compare').checked
      q('line').hidden = q('split').hidden = !show
      q('proof').style.clipPath = show ? 'inset(0 0 0 ' + q('divider').value + '%)' : 'none'
      q('line').style.left = q('divider').value + '%'
      q('after').textContent = tab === 'print' ? 'Print proof' : P.modes[view]
      fit()
    }
    function fit() {
      const p = page(),
        frame = q('frame')
      const ratio = Math.min(
        Math.max(1, frame.clientWidth - 34) / p.w,
        Math.max(1, frame.clientHeight - 34) / p.h,
      )
      q('page').style.width = p.w * ratio * zoom + 'px'
      q('page').style.height = p.h * ratio * zoom + 'px'
      btn('fit').textContent = zoom === 1 ? 'Fit' : Math.round(zoom * 100) + '%'
    }
    const showAfter = (c) => {
      after = c
      const root = q('proof')
      root.replaceChildren()
      if (c) root.appendChild(c)
      split()
    }
    async function render() {
      const token = ++serial
      const p = page()
      try {
        const w = Math.max(32, Math.min(1860, Math.floor((1860 * p.w) / p.h)))
        q('hint').textContent = 'Rendering…'
        const first = await artBitmap(p, w, false)
        if (token !== serial || !modal.open) return
        original = first
        const thumb = document.createElement('canvas')
        thumb.width = Math.min(520, first.width)
        thumb.height = Math.max(1, Math.round((first.height * thumb.width) / first.width))
        const ctx = thumb.getContext('2d')
        ctx.drawImage(first, 0, 0, thumb.width, thumb.height)
        const { renderedColors } = P.sample(
          ctx.getImageData(0, 0, thumb.width, thumb.height).data,
          thumb.width,
          thumb.height,
          p,
        )
        report.renderedColors = renderedColors
        palette()
        q('original').replaceChildren(original)
        showAfter(null)
        if (tab === 'print') {
          q('hint').textContent = 'Color proof from the selected output profile'
          return press?.render()
        }
        if (view !== 'normal') {
          const result = await artBitmap(p, w, false, view)
          if (token !== serial || !modal.open) return
          showAfter(result)
        }
        q('hint').textContent =
          tab === 'colors'
            ? 'Select two colors from the original artwork or its palette.'
            : view === 'normal'
              ? report.checkedText +
                ' text contrast checks · ' +
                report.complexText +
                ' on complex backgrounds need visual review.'
              : 'Preview only · export keeps the figure’s original colors.'
      } catch (e) {
        if (token === serial) msg(e.message, true)
      }
    }
    const swatch = (c) => '<i style="background:' + c + '"></i>'
    function pairs() {
      const a = q('fg').value,
        b = q('bg').value
      q('pairs').innerHTML = P.pair(a, b)
        .map(
          (v) =>
            '<div class="pfPairRow">' +
            swatch(v.left) +
            swatch(v.right) +
            '<span>' +
            P.modes[v.view] +
            '</span><b class="' +
            (v.ratio < values.contrast ? 'miss' : 'ok') +
            '">' +
            v.ratio +
            ':1</b></div>',
        )
        .join('')
    }
    const pick = (c) => {
      const k = q('pick').value
      q(k).value = c
      q('pick').value = k === 'fg' ? 'bg' : 'fg'
      pairs()
    }
    function mark() {
      const o = page().things.find((o) => o.id === focus)
      const target = q('selected')
      target.hidden = !o
      if (o) {
        const b = geo.bounds(o)
        Object.assign(target.style, {
          left: (b.x / page().w) * 100 + '%',
          top: (b.y / page().h) * 100 + '%',
          width: (b.w / page().w) * 100 + '%',
          height: (b.h / page().h) * 100 + '%',
        })
      }
    }
    const severity = (k) => '<b class="pfLevel ' + k + '">' + report.counts[k] + '</b> ' + words[k]
    function list() {
      const level = q('level').value,
        group = q('category').value
      q('counts').innerHTML = Object.keys(words)
        .map((k) => '<span>' + severity(k) + '</span>')
        .join('')
      found = report.issues.filter(
        (o) => (level === 'all' || o.severity === level) && (group === 'all' || o.group === group),
      )
      const render = (r, i) => {
        const color = r.suggestion?.options.values.color
        const fix = r.suggestion
          ? '<button class="border" data-fix="' +
            i +
            '">' +
            (color ? swatch(color) + 'Try ' + color : 'Try ' + r.suggestion.options.values.weight + ' px') +
            '</button>'
          : ''
        return (
          '<article class="pfIssue ' +
          (r.id === focus ? 'active' : '') +
          '" data-index="' +
          i +
          '"><button data-see="' +
          i +
          '">' +
          '<i class="' +
          r.severity +
          '"></i><b>' +
          esc(r.title) +
          '</b><span>' +
          esc(r.layer) +
          '</span></button><p>' +
          esc(r.detail) +
          '</p><div>' +
          fix +
          '<button data-go="' +
          i +
          '">' +
          (dirty ? 'Apply & locate' : 'Locate layer') +
          '</button></div></article>'
        )
      }
      q('list').innerHTML = found.length
        ? found.map(render).join('')
        : '<div class="pfEmpty"><b>' +
          (report.total ? 'No matching checks' : 'No issues flagged') +
          '</b><p>Review the preview at its final size. A check cannot verify every label, data choice or image edit.</p></div>'
    }
    function refresh(redraw = true) {
      const currentColors = redraw ? [] : report?.renderedColors
      areas()
      report = P.analyze(sheet(), values)
      q('dim').textContent = fmt(tab === 'print' ? printFormat() : report.format)
      q('auto').textContent = 'Artboard width · ' + f(page().printWidth || (page().w * 25.4) / 96) + ' mm'
      btn('apply').hidden = btn('discard').hidden = !dirty
      btn('publish').hidden = dirty || tab === 'print'
      btn('width').disabled = !values.widthMM || values.widthMM === page().printWidth
      report.renderedColors = currentColors
      palette()
      list()
      pairs()
      mark()
      if (redraw) render()
      else if (tab === 'print') press?.render()
    }
    function palette() {
      const extra = (report.renderedColors || [])
        .filter((c) => !report.palette.some((v) => v.color === c))
        .map((color) => ({ color, uses: 'sampled' }))
      q('palette').innerHTML = report.palette
        .concat(extra)
        .slice(0, 120)
        .map(
          (v) =>
            '<button data-ink="' +
            v.color +
            '" title="' +
            v.color +
            ' · ' +
            v.uses +
            '">' +
            swatch(v.color) +
            '</button>',
        )
        .join('')
    }
    function rules() {
      if (q('profile').value !== 'custom') {
        const s = P.profiles[q('profile').value].values
        for (const [k, v] of Object.entries(s))
          if (typeof v === 'number') q(k).value = v
          else q(k).checked = v
      }
      const s = {}
      for (const k of Object.keys(labels)) s[k] = q(k).valueAsNumber
      for (const k of Object.keys(checkNames)) s[k] = q(k).checked
      try {
        values = P.settings(s)
        live = q('live').checked
        store()
        msg()
        refresh(false)
      } catch (e) {
        msg(e.message, true)
      }
    }
    function commit(id) {
      const next = B.choose(d, board)
      modal.close()
      const selection = id ? [id] : []
      if (dirty || board !== B.active(doc)) applyBoard(next, selection, dirty)
      else if (id) setSelection(selection)
      if (id) {
        const o = doc.things.find((o) => o.id === id)
        if (o?.locked) toast('This layer is locked.')
        const b = geo.bounds(o)
        if (b.x < 0 || b.y < 0 || b.x + b.w > doc.w || b.y + b.h > doc.h) {
          dx = (doc.w / 2 - b.x - b.w / 2) * scale
          dy = (doc.h / 2 - b.y - b.h / 2) * scale
          canvas()
        }
      }
    }
    const change = (commands) => {
      const edited = engine.author.edit(B.choose(d, board), commands)
      d = edited.doc
      dirty = true
      refresh()
      msg('Previewing changes. Apply to keep them.')
    }
    modal.onclick = (e) => {
      const b = e.target.closest('button')
      if (!b || working) return
      const { pf: k, see, fix, go, ink } = b.dataset
      try {
        if (ink) return pick(ink)
        if (go != null) return commit(found[go].id)
        if (see != null) {
          const r = found[see]
          focus = focus === r.id ? '' : r.id
          for (const el of q('list').querySelectorAll('article'))
            el.classList.toggle('active', found[el.dataset.index].id === focus)
          mark()
          if (focus && zoom > 1) q('selected').scrollIntoView({ block: 'center', inline: 'center' })
          return
        }
        if (fix != null) return change([found[fix].suggestion])
        if (!k) return
        if (k.startsWith('tab-')) {
          const print = tab === 'print'
          tab = k.slice(4)
          toggle()
          if (print !== (tab === 'print') || tab === 'colors' || tab === 'checks') render()
          return
        }
        if (k === 'discard') {
          d = doc
          dirty = false
          focus = ''
          msg()
          return refresh()
        }
        if (k === 'apply') return commit()
        if (k === 'close') return modal.close()
        if (k === 'publish') {
          modal.close()
          return exportBox()
        }
        if (k === 'report')
          return download(
            JSON.stringify(
              {
                name: d.name,
                board,
                ...report,
                criteria: P.criteria,
                ...(tab === 'print' ? { print: press?.report(), area } : {}),
              },
              null,
              2,
            ),
            'application/json',
            'json',
            d.name + ' · publication check',
          )
        if (k === 'width')
          return change([{ op: 'artboard', options: { action: 'setup', printWidth: values.widthMM } }])
        if (['in', 'out', 'fit'].includes(k)) {
          zoom = k === 'fit' ? 1 : Math.max(1, Math.min(8, zoom * (k === 'in' ? 1.5 : 1 / 1.5)))
          fit()
          if (focus) q('selected').scrollIntoView({ block: 'center', inline: 'center' })
        }
      } catch (err) {
        msg(err.message, true)
      }
    }
    q('page').onclick = (e) => {
      if (tab !== 'colors' || !original) return
      const b = q('page').getBoundingClientRect()
      const x = Math.floor(((e.clientX - b.left) * original.width) / b.width),
        y = Math.floor(((e.clientY - b.top) * original.height) / b.height)
      const rgb = original.getContext('2d').getImageData(x, y, 1, 1).data
      pick(
        '#' +
          [...rgb]
            .slice(0, 3)
            .map((v) => v.toString(16).padStart(2, '0'))
            .join(''),
      )
    }
    q('level').onchange = q('category').onchange = list
    q('mode').onchange = () => {
      view = q('mode').value
      render()
    }
    q('area').onchange = () => {
      area = q('area').value
      focus = ''
      zoom = 1
      refresh()
    }
    q('board').onchange = () => {
      area = ''
      board = q('board').value
      focus = ''
      zoom = 1
      refresh()
    }
    q('rules').oninput = (e) => {
      if (e.target !== q('profile')) q('profile').value = 'custom'
      rules()
    }
    q('fg').oninput = q('bg').oninput = pairs
    q('divider').oninput = q('compare').onchange = split
    btn('in').title = 'Zoom in'
    btn('out').title = 'Zoom out'
    btn('fit').title = 'Fit page'
    const observer = new ResizeObserver(fit)
    modal.onclose = () => {
      serial++
      observer.disconnect()
      press?.close()
      modal.remove()
      schedule()
    }
    if (hasPrint)
      press = PrintProof.attach(q('print'), {
        page,
        format: printFormat,
        describe: (format) => {
          if (tab === 'print') q('dim').textContent = fmt(format)
        },
        original: () => original,
        show: showAfter,
        msg,
        current: () => modal.open && tab === 'print',
        busy: (v) => {
          q('board').disabled = q('area').disabled = v
          working = v
        },
      })
    icons()
    modal.showModal()
    observer.observe(q('frame'))
    toggle()
    refresh()
    btn('tab-' + tab).focus()
  }
  return { open, schedule }
})()
acts.preflight = () => ProofUI.open()
acts.grayscale = () => ProofUI.open({ view: 'gray' })
