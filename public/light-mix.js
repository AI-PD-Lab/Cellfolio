// Mixed image lists use one-based indices in the editable recipe. The rest of
// the application addresses image windows from zero.
const LightMix = (() => {
  const applies = (id) => id === 'light.merge' || id === 'light.stack'
  const axis = (p, n, image) =>
    p.axis && p.axis !== 'Automatic'
      ? p.axis
      : n > 1
        ? 'Open images'
        : image.shape.z > 1
          ? 'Z slices'
          : 'Time frames'
  const ids = (text, n) => {
    if (!text?.trim()) return Array.from({ length: Math.min(512, n) }, (_, i) => i)
    const result = []
    for (const word of text.trim().split(/[,;\s]+/)) {
      if (!/^\d+(?:-\d+)?$/.test(word)) throw Error('Use numbers and ranges such as 1,3-6 for the inputs.')
      const [a, b = a] = word.split('-').map(Number)
      if (Math.min(a, b) < 1 || Math.max(a, b) > n)
        throw Error('Review the input numbers. This set has ' + n + ' images.')
      for (let i = a; ; i += a < b ? 1 : -1) {
        if (result.length >= 512) throw Error('Choose at most 512 inputs.')
        if (result.includes(i - 1)) throw Error('Use each input only once.')
        result.push(i - 1)
        if (i === b) break
      }
    }
    return result
  }
  function reindex(step, n, reindex) {
    if (!applies(step.op) || !step.params) return
    if (step.params.axis === 'Open images' || (step.params.axis === 'Automatic' && n > 1)) {
      const p = step.params
      p.axis = 'Open images'
      p.images = ids(p.images, n)
        .map((k) => reindex(k) + 1)
        .join(',')
    }
  }
  function controls(id) {
    if (!applies(id)) return ''
    return (
      '<div class="lm-open">' +
      LabUI.button(
        'lightEditor',
        'panels-top-left',
        'Review inputs',
        'Choose images, shifts and anchor',
        'border',
      ) +
      (id === 'light.merge'
        ? LabUI.button('lightExample', 'flask-conical', 'Try example', '', 'lab-link')
        : '') +
      '</div>'
    )
  }
  function editor(ui, { step, images, active, op, render, read, save }) {
    const merge = step.op === 'light.merge'
    const p = { ...Object.fromEntries(op.params.map((v) => [v.name, v.default])), ...step.params }
    const props = Object.fromEntries(op.params.map((v) => [v.name, v]))
    p.axis = axis(p, images.length, active)
    const axes = ['Open images', 'Z slices', 'Time frames']
    const count = (k) => (k === axes[0] ? images.length : active.shape[k === axes[1] ? 'z' : 't'])
    let rows,
      anchor,
      focus = null,
      drag = null,
      valid = false,
      table = [],
      generation = 0,
      rendering = false,
      queued = false,
      timer
    const limit = merge ? 12 : 512
    const number = (x, d = 3) => Number(Number(x).toFixed(d))
    const button = (k, title, icon = '') =>
      '<button type="button" class="border" data-lm="' +
      k +
      '">' +
      (icon ? ico(icon) : '') +
      esc(title) +
      '</button>'
    const select = (k, options = props[k].choices) =>
      '<label><span>' +
      esc(props[k].label) +
      '</span><select data-mix="' +
      k +
      '">' +
      options
        .map(
          (v) =>
            '<option value="' +
            esc(v) +
            '" ' +
            (p[k] === v ? 'selected' : '') +
            '>' +
            esc(v + (k === 'axis' ? ' · ' + count(v) : '')) +
            '</option>',
        )
        .join('') +
      '</select></label>'
    const field = (k, label) =>
      '<label><span>' +
      esc(label || props[k].label) +
      '</span><input type="number" step="any" min="' +
      props[k].min +
      '" max="' +
      props[k].max +
      '" data-mix="' +
      k +
      '" value="' +
      esc(String(p[k])) +
      '"></label>'
    const check = (k, l) =>
      '<label class="lm-check"><input type="checkbox" data-mix="' +
      k +
      '" ' +
      (p[k] ? 'checked' : '') +
      '>' +
      l +
      '</label>'
    function initialise(reset = false) {
      const size = count(p.axis)
      const list = ids(reset ? '' : p.images, size)
      if (!reset && size > 512 && !p.images?.trim()) throw Error('Enter a range of up to 512 inputs first.')
      const selected = new Set(list)
      const offsets = reset
        ? []
        : p.offsets
            ?.trim()
            .split(/[;\n]+/)
            .filter(Boolean)
            .map((s) =>
              s
                .trim()
                .split(/[,\s]+/)
                .map(Number),
            ) || []
      const ev = reset
        ? []
        : p.ev
            ?.trim()
            .replaceAll('−', '-')
            .split(/[\s,;]+/)
            .filter(Boolean)
            .map(Number) || []
      if (
        offsets.length &&
        (offsets.length !== list.length || offsets.some((r) => r.length !== 2 || !r.every(Number.isFinite)))
      )
        throw Error('Use one X,Y offset per input or clear offsets first.')
      if (ev.length && (ev.length !== list.length || !ev.every(Number.isFinite)))
        throw Error('Choose one EV per input or clear the exposure offsets.')
      const all = [
        ...new Set([...list, ...Array.from({ length: Math.min(512, size) }, (_, i) => i)]),
      ].slice(0, 512)
      rows = all.map((id, i) => {
        const image = p.axis === axes[0] ? images[id] : active
        const title =
          p.axis === axes[0] ? image.name : (p.axis === axes[1] ? 'Z slice ' : 'Time ') + (id + 1)
        return {
          id,
          title,
          image,
          on: selected.has(id) && i < limit,
          ev: ev[i] ?? '',
          x: offsets[i]?.[0] ?? 0,
          y: offsets[i]?.[1] ?? 0,
        }
      })
      const used = rows.filter((v) => v.on)
      anchor = used[(reset ? 0 : p.reference) ? p.reference - 1 : Math.floor(used.length / 2)] || used[0]
      focus = null
      table = []
    }
    initialise()
    const html =
      '<div id="lmEditor"><div class="lm-left"><div class="lm-toolbar">' +
      select('axis', axes) +
      select('method') +
      '</div>' +
      '<div id="lmView"><img id="lmOutput" alt="Result" hidden><div id="lmPair" hidden><img alt="Reference"><img alt="Shifted image" draggable="false"></div><div id="lmWelcome">Choose images to compare</div></div>' +
      '<div id="lmViewBar"><strong id="lmCaption">Preview</strong><div class="spacer"></div><input hidden type="range" min="0" max="100" value="55" id="lmMix" aria-label="Opacity of moving image">' +
      button('result', 'Result', 'image') +
      button('render', 'Preview', 'refresh-cw') +
      '</div>' +
      '<p id="lmStatus" aria-live="polite"></p>' +
      '<div class="lm-foot">' +
      (merge
        ? 'Use a reference frame with clear detail. EV offsets increase with exposure time. Motion rejection can leave artifacts. HDR radiance is relative to the anchor.'
        : 'The result is a separate 32-bit image. Processing uses each channel independently. Alpha is omitted. Your original images remain in the project.') +
      '</div></div>' +
      '<div class="lm-right"><div class="lm-bar"><h4 id="lmChosen">Inputs</h4><div class="spacer"></div>' +
      button('all', 'All') +
      button('none', 'None') +
      button('reset', 'Reset', 'rotate-ccw') +
      '</div>' +
      '<div id="lmList"></div><p class="lm-foot" id="lmHelp"></p>' +
      '<div id="lmAdjust">' +
      select('align') +
      check('crop', 'Crop to overlap') +
      field('max_shift', 'Max shift (px)') +
      (merge
        ? select('transfer') +
          select('source') +
          field('ghost', 'Motion limit (EV)') +
          field('contrast') +
          field('saturation') +
          field('well') +
          field('levels')
        : select('space') + field('percentile') + field('trim') + field('sigma')) +
      '</div>' +
      '<p class="lm-foot" id="lmDetail"></p></div></div>'
    ui.overlay(
      merge ? 'Merge exposures' : 'Combine a stack',
      html,
      'Apply',
      async () => {
        if (!valid) throw Error('Preview the current settings first.')
        if (!(await save(parameters())))
          throw Error('Could not apply this step. Check later steps or try a smaller input.')
      },
      merge ? 'sun-medium' : 'layers',
    )
    const root = document.querySelector('#lmEditor'),
      q = (s) => root.querySelector(s)
    const submit = root.closest('form').querySelector('[type=submit]')
    const alive = () => ui.alive() && root.isConnected
    const live =
      images.reduce((sum, v) => sum + v.shape.c * v.shape.x * v.shape.y * v.shape.z * v.shape.t, 0) <
      4500000
    const status = (s, error = false) => {
      q('#lmStatus').textContent = s
      q('#lmStatus').classList.toggle('lm-error', error)
    }
    const selected = () => rows.filter((r) => r.on)
    const value = (k) => q('[data-mix="' + k + '"]')
    function parameters() {
      const used = selected()
      if (used.length < 2 || used.length > limit) throw Error('Select between 2 and ' + limit + ' inputs.')
      if (!used.includes(anchor)) throw Error('Choose a reference from the included inputs.')
      const result = {
        ...p,
        images: used.map((r) => r.id + 1).join(','),
        reference: used.indexOf(anchor) + 1,
      }
      result.offsets = used.some((r) => r.x || r.y) ? used.map((r) => r.x + ', ' + r.y).join('\n') : ''
      if (merge) {
        const explicit = used.filter((r) => r.ev !== '')
        if (explicit.length && explicit.length < used.length)
          throw Error('Enter an EV for every selected frame or clear all offsets to use automatic values.')
        result.ev = explicit.map((r) => r.ev).join(',')
      }
      return result
    }
    function sync() {
      const n = selected().length
      q('#lmChosen').textContent = n + ' of ' + rows.length + ' included'
      const method = p.method
      const set = (k, show) => {
        const node = value(k)
        if (node) node.closest('label').hidden = !show
      }
      for (const k of ['contrast', 'saturation', 'well', 'levels']) set(k, method === 'Exposure fusion')
      set('percentile', method === 'Percentile')
      set('sigma', method === 'Sigma-clipped mean')
      set('trim', method === 'Trimmed mean')
      set('max_shift', p.align !== 'None')
      if (value('source')) value('source').disabled = rows.some((r) => r.on && r.ev !== '')
      const byStack = {
        Kurtosis: 'Pearson fourth standardized moment. A normal distribution has a value of 3.',
        Skewness: 'Third standardized moment. Constant samples return zero.',
        Entropy:
          'Shannon entropy counts distinct values in bits. Interpolation can increase the number of unique samples.',
        'Coefficient of variation': 'Population SD divided by absolute mean. Zero mean returns 0.',
        'Trimmed mean': 'Removes a fraction of samples from each end before averaging.',
        'Sigma-clipped mean': 'Up to five passes remove outliers relative to the mean and population SD.',
        'Maximum index': 'Input number of the largest sample. The first wins ties.',
        'Minimum index': 'Input number of the smallest sample. The first wins ties.',
      }
      q('#lmDetail').textContent = merge
        ? 'Leave EV empty for automatic estimates. Set motion limit above zero to reject discrepancies in stops. ' +
          (method === 'Exposure fusion'
            ? 'Fusion produces 16-bit sRGB.'
            : 'Use Tone mapping after applying to adjust the 32-bit result.')
        : byStack[method] ||
          'Values are combined at each pixel. Statistics use the entire selected population. Shifts outside the overlap are excluded.'
      q('#lmHelp').textContent =
        'Click an input to overlay it on the reference. Drag to adjust its shift. ' +
        (p.align === 'None' ? 'X and Y are shifts in pixels.' : 'X and Y add to automatic shifts. ') +
        (count(p.axis) > rows.length ? 'Use Inputs in the tool panel to choose other indices.' : '')
    }
    function list() {
      const top = q('#lmList').scrollTop
      const row = (r, i) => {
        const attr = ' data-row="' + i + '"'
        const field = (k, title, placeholder = '') =>
          '<input type="number" step="any" ' +
          (k === 'ev' ? 'min="-24" max="24"' : 'min="-4096" max="4096"') +
          ' aria-label="' +
          title +
          ' for input ' +
          (r.id + 1) +
          '" data-k="' +
          k +
          '" value="' +
          r[k] +
          '" placeholder="' +
          placeholder +
          '">'
        return (
          '<div class="lm-row' +
          (r.on ? '' : ' lm-off') +
          (focus === r ? ' lm-focus' : '') +
          '"' +
          attr +
          '>' +
          '<input type="checkbox" data-k="on" aria-label="Include input ' +
          (r.id + 1) +
          '" ' +
          (r.on ? 'checked' : '') +
          '>' +
          '<input type="radio" name="lmAnchor" data-k="anchor" aria-label="Anchor input ' +
          (r.id + 1) +
          '" ' +
          (r === anchor ? 'checked' : '') +
          '>' +
          '<button type="button" data-lm="compare" title="' +
          esc(r.title) +
          '" ' +
          '>' +
          (r.src ? '<img alt="" src="' + r.src + '">' : '') +
          '<span><b>' +
          (r.id + 1) +
          ' · ' +
          esc(r.title) +
          '</b><small>' +
          r.image.shape.x +
          ' × ' +
          r.image.shape.y +
          ' · ' +
          esc(r.image.dtype) +
          '</small></span></button>' +
          (merge ? field('ev', 'EV', 'auto') : '') +
          field('x', 'X') +
          field('y', 'Y') +
          '<small class="lm-readback"></small></div>'
        )
      }
      q('#lmList').classList.toggle('lm-bracket', merge)
      q('#lmList').innerHTML =
        '<div class="lm-row lm-head"><span>Use</span><span>Ref</span><span>Name</span>' +
        (merge ? '<span>EV</span>' : '') +
        '<span>X</span><span>Y</span></div>' +
        rows.map(row).join('')
      q('#lmList').scrollTop = top
      sync()
      details()
    }
    function details() {
      for (const r of rows) {
        const data = table.find((v) => v[0] === r.id + 1)
        const node = q('[data-row="' + rows.indexOf(r) + '"] .lm-readback')
        node.textContent =
          data && r.on
            ? 'Shift ' +
              number(data[3], 2) +
              ', ' +
              number(data[4], 2) +
              (merge
                ? ' · ' +
                  number(data[5]) +
                  ' EV · ' +
                  number(data[6] * 100, 1) +
                  '% weight · ' +
                  data[7] +
                  ' excluded'
                : '')
            : ''
      }
    }
    function show() {
      const overlay = focus && focus !== anchor && focus.src && anchor?.src
      q('#lmPair').hidden = q('#lmMix').hidden = !overlay
      q('#lmOutput').hidden = !!overlay || !q('#lmOutput').hasAttribute('src')
      q('#lmWelcome').hidden = !!overlay || !q('#lmOutput').hidden
      q('#lmCaption').textContent = overlay
        ? focus.title + ' over ' + anchor.title
        : valid
          ? p.method
          : 'Result preview'
      if (!overlay) return
      const [before, after] = q('#lmPair').children
      before.src = anchor.src
      after.src = focus.src
      after.style.opacity = q('#lmMix').value / 100
      const w = anchor.image.shape.x,
        h = anchor.image.shape.y
      const frame = q('#lmView')
      const factor = Math.min((frame.clientWidth - 18) / w, (frame.clientHeight - 18) / h)
      q('#lmPair').style.width = factor * w + 'px'
      q('#lmPair').style.height = factor * h + 'px'
      const shift = (r, k) => {
        const applied = table.find((v) => v[0] === r.id + 1)
        return !drag && applied ? applied[k === 'x' ? 3 : 4] : r[k]
      }
      after.style.transform =
        'translate(' +
        ((shift(focus, 'x') - shift(anchor, 'x')) * 100) / w +
        '%, ' +
        ((shift(focus, 'y') - shift(anchor, 'y')) * 100) / h +
        '%)'
    }

    function pending(now = false) {
      const token = ++generation
      valid = false
      submit.disabled = true
      queued = false
      clearTimeout(timer)
      try {
        parameters()
      } catch (e) {
        status(e.message, true)
        return
      }
      if (!now && !live) return status('Settings changed. Click Preview to check the result.')
      status('Combining inputs…')
      if (now) refresh(token)
      else timer = setTimeout(() => refresh(token), 360)
    }
    async function refresh(token) {
      if (!alive() || token !== generation) return
      if (rendering) {
        queued = true
        return
      }
      rendering = true
      try {
        const data = await render(parameters())
        if (!alive() || token !== generation) return
        const title = merge ? 'Bracket alignment' : 'Stack alignment'
        table = data.tables.filter((t) => t.name.startsWith(title)).at(-1)?.rows || []
        q('#lmOutput').src = data.preview
        const img = data.images[data.image]
        const shape = img.shape
        status(shape.x + ' × ' + shape.y + ' · ' + img.dtype + ' · ' + data.history.at(-1).message)
        valid = true
        submit.disabled = false
        details()
        show()
      } catch (e) {
        if (token === generation && alive()) status(e.message, true)
      } finally {
        rendering = false
        if (queued) {
          queued = false
          refresh(generation)
        }
      }
    }
    let thumbTimer
    function scheduleThumbs() {
      clearTimeout(thumbTimer)
      thumbTimer = setTimeout(thumbnails, 150)
    }
    q('#lmList').addEventListener('scroll', scheduleThumbs)
    async function thumbnails() {
      if (!alive()) return
      const rootBox = q('#lmList').getBoundingClientRect()
      const visible = [...q('#lmList').querySelectorAll('[data-row]')]
        .filter((el) => {
          const area = el.getBoundingClientRect()
          return area.bottom >= rootBox.top - 60 && area.top <= rootBox.bottom + 130
        })
        .map((el) => rows[+el.dataset.row])
      const usable = [...new Set([focus, anchor, ...visible])].filter(Boolean)
      const pending = usable.filter(
        (v) => !v.loading && (!v.src || (focus && [focus, anchor].includes(v) && !v.large)),
      )
      if (!pending.length) return
      const part = []
      let amount = 0
      for (const row of pending) {
        amount += row.image.shape.x * row.image.shape.y
        if (amount > 100000000 || part.length >= 24) break
        row.loading = true
        part.push(row)
      }
      const large = !!focus || rows.length <= 12
      const current = rows
      try {
        const pictures = await read(
          part.map((v) => (p.axis === axes[0] ? v.id : { [p.axis === axes[1] ? 'z' : 't']: v.id })),
          large ? 760 : 160,
        )
        if (!alive() || rows !== current) return
        for (const [j, v] of pictures.entries()) {
          const row = part[j]
          row.src = v.preview
          row.large = large
          const btn = q('[data-row="' + rows.indexOf(row) + '"] [data-lm=compare]')
          const img = btn.querySelector('img') || new Image()
          img.alt = ''
          img.src = v.preview
          if (!img.isConnected) btn.prepend(img)
        }
        show()
        if (part.length < pending.length || (focus && !large)) scheduleThumbs()
      } catch (e) {
        if (alive()) q('#lmHelp').textContent = e.message
      } finally {
        part.forEach((row) => (row.loading = false))
      }
    }
    function included() {
      scheduleThumbs()
      if (!anchor?.on) anchor = selected()[0]
      if (focus === anchor || !focus?.on) focus = null
      table = []
      list()
      show()
      pending()
    }
    root.addEventListener('input', (e) => {
      const el = e.target
      if (el.id === 'lmMix') return show()
      const k = el.dataset.mix,
        prop = el.dataset.k
      if (!k && !prop) return
      if (el.type === 'number' && !el.validity.valid) {
        ++generation
        valid = false
        submit.disabled = true
        return status('Choose a number within the indicated limits.', true)
      }
      if (k) {
        p[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value
        if (k === 'axis') {
          initialise(true)
          list()
          thumbnails()
        }
      } else if (prop) {
        const row = rows[+el.closest('[data-row]').dataset.row]
        if (prop === 'on') {
          row.on = el.checked
          return included()
        }
        if (prop === 'anchor') {
          anchor = row
          row.on = true
          return included()
        }
        row[prop] = prop === 'ev' && el.value === '' ? '' : Number(el.value)
      }
      table = []
      sync()
      details()
      show()
      pending()
    })
    root.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-lm]')
      if (!btn) return
      const k = btn.dataset.lm
      if (k === 'render') {
        focus = null
        show()
        return pending(true)
      }
      if (k === 'all' || k === 'none') {
        rows.forEach((v, i) => (v.on = k === 'all' && i < limit))
        return included()
      }
      if (k === 'reset') {
        for (const v of rows) {
          v.x = v.y = 0
          v.ev = ''
        }
        return included()
      }
      if (k === 'compare') {
        const r = rows[+btn.closest('[data-row]').dataset.row]
        if (!anchor) {
          anchor = r
          anchor.on = true
          return included()
        }
        focus = r === anchor ? null : r
        scheduleThumbs()
      } else focus = null
      root
        .querySelectorAll('[data-row]')
        .forEach((node) => node.classList.toggle('lm-focus', focus === rows[+node.dataset.row]))
      show()
    })
    const pair = q('#lmPair')
    pair.onpointerdown = (e) => {
      if (!focus || e.button !== 0) return
      e.preventDefault()
      // Keep the computed alignment in view while changing its manual correction.
      const offset = table.find((v) => v[0] === focus.id + 1)
      const ref = table.find((v) => v[0] === anchor.id + 1)
      drag = {
        x: focus.x,
        y: focus.y,
        sx: e.clientX,
        sy: e.clientY,
        k: anchor.image.shape.x / pair.getBoundingClientRect().width,
        offset: [0, 1].map((k) =>
          offset && ref ? offset[k + 3] - ref[k + 3] : k === 0 ? focus.x - anchor.x : focus.y - anchor.y,
        ),
      }
      pair.setPointerCapture(e.pointerId)
    }
    pair.onpointermove = (e) => {
      if (!drag || !focus) return
      const x = (e.clientX - drag.sx) * drag.k,
        y = (e.clientY - drag.sy) * drag.k
      focus.x = Math.min(4096, Math.max(-4096, number(drag.x + x, 2)))
      focus.y = Math.min(4096, Math.max(-4096, number(drag.y + y, 2)))
      const row = q('[data-row="' + rows.indexOf(focus) + '"]')
      row.querySelector('[data-k=x]').value = focus.x
      row.querySelector('[data-k=y]').value = focus.y
      const { x: w, y: h } = anchor.image.shape
      pair.lastElementChild.style.transform =
        'translate(' + ((drag.offset[0] + x) * 100) / w + '%, ' + ((drag.offset[1] + y) * 100) / h + '%)'
    }
    pair.onpointerup =
      pair.onpointercancel =
      pair.onlostpointercapture =
        () => {
          if (!drag) return
          drag = null
          pending()
        }
    const observer = new ResizeObserver(() => {
      if (!alive()) observer.disconnect()
      else if (!drag) show()
    })
    observer.observe(q('#lmView'))
    list()
    thumbnails()
    pending(true)
  }
  return { editor, controls, applies, reindex }
})()
