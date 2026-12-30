// Compare blur models against the same source plane and display limits.
// The preview is disposable. Only the chosen recipe step enters undo history.
const RestoreUI = (() => {
  const tabs = [
    ['restore.detail', 'Restore'],
    ['restore.blur', 'Simulate blur'],
    ['restore.psf', 'Create PSF'],
  ]
  const action = (key, title, icon = '', on = false) =>
    '<button type="button" class="' +
    (on ? 'is-on' : '') +
    '" data-restore="' +
    key +
    '">' +
    (icon ? ico(icon) : '') +
    esc(title) +
    '</button>'
  function open(ui, { step, meta, image, images, read, save }) {
    const entries = new Map(meta.filter((op) => op.id.startsWith('restore.')).map((m) => [m.id, m]))
    const setup = entries.get('restore.detail')
    const guide = setup.restorationGuide
    const defs = new Map(setup.params.map((p) => [p.name, p]))
    const p = { ...Object.fromEntries(setup.params.map((v) => [v.name, v.default])), ...step.params }
    const shape = image.shape
    const quick = shape.t * shape.c * shape.z * shape.x * shape.y < 3000000
    let op = step.op,
      tab = op === 'restore.psf' ? 'only' : 'split',
      timer = null,
      request = 0,
      reply = null,
      source = null,
      split = 50,
      busy = false,
      retry = false,
      saving = false
    const detail = () => op === 'restore.detail',
      kernel = () => op === 'restore.psf'
    const optionsFor = (key) =>
      Object.fromEntries(
        entries
          .get(key)
          .params.filter((v) => p[v.name] != null && p[v.name] !== '')
          .map((v) => [v.name, p[v.name]]),
      )
    ui.overlay(
      'Restore detail',
      '<div id="rcEditor"><div id="rcOps"></div><div class="rc-body"><div id="rcControls"></div>' +
        '<div class="rc-preview"><div id="rcViews"></div>' +
        '<div id="rcCompare"><img id="rcOriginal" alt="Input"><img id="rcOutput" alt="Result"><span id="rcLeft">Original</span><span id="rcRight">Result</span><i></i>' +
        '<input type="range" min="0" max="100" step="0.5" value="50" aria-label="Before and after divider"></div><div id="rcGraph" hidden></div>' +
        '<div id="rcMetrics"></div><div id="rcState" role="status"></div></div></div>' +
        '<div class="rc-row rc-foot">' +
        action('preview', 'Update preview', 'refresh-cw') +
        '<label class="lab-check"><input id="rcAuto" type="checkbox" ' +
        (quick ? 'checked' : '') +
        '>Live preview</label><div class="spacer"></div><span>Creates a separate 32-bit image</span></div></div>',
      'Apply step',
      async () => {
        if (!reply || saving) return false
        saving = true
        try {
          const ok = await save(op, optionsFor(op))
          if (!ok) throw Error('Check the input, output dimensions and later recipe steps.')
          return true
        } finally {
          saving = false
        }
      },
    )
    const root = ui.query('#rcEditor')
    const q = (s) => root.querySelector(s),
      go = root.closest('form').querySelector('[type=submit]')
    const live = () => root.isConnected && ui.alive()
    const row = (...values) => '<div class="rc-pair">' + values.join('') + '</div>'
    function field(key, label) {
      const def = defs.get(key)
      const val = p[key] ?? ''
      const text = esc(label || def.label)
      const bind = ' data-rc-field="' + key + '"'
      let input = ''
      if (def.type === 'bool')
        return (
          '<label class="lab-check"><input type="checkbox"' +
          bind +
          (val ? ' checked' : '') +
          '>' +
          text +
          '</label>'
        )
      if (def.type === 'image' || def.type === 'choice') {
        const choices =
          def.type === 'image'
            ? [
                ['', 'Choose reference…'],
                ...images.flatMap((im, i) => (im === image ? [] : [[i, i + 1 + ' · ' + im.name]])),
              ]
            : def.choices
        input = '<select' + bind + '>' + LabUI.options(choices, val) + '</select>'
      } else
        input =
          '<input type="number" step="' +
          (def.type === 'int' ? 1 : 'any') +
          '" min="' +
          def.min +
          '" max="' +
          def.max +
          '" value="' +
          esc(String(val)) +
          '"' +
          bind +
          '>'
      return '<label class="rc-label"><span>' + text + '</span>' + input + '</label>'
    }
    function controls() {
      q('#rcOps').innerHTML = tabs.map(([key, title]) => action(key, title, '', key === op)).join('')
      const advanced = q('#rcControls details')?.open
      const vol = p.dimension === '3D volumes'
      const measured = p.kernel === 'Measured image'
      const rl = p.method === 'Richardson–Lucy',
        w = p.method === 'Wiener'
      let kernelParams = ''
      if (measured)
        kernelParams =
          field('measured') +
          row(field('channel'), field('center')) +
          field('dark') +
          '<p>' +
          esc(guide.kernel) +
          '</p>'
      else {
        if (p.kernel === 'Gaussian') kernelParams = field('sigma')
        else if (p.kernel === 'Motion') kernelParams = row(field('length'), field('angle'))
        else
          kernelParams = field('radius', p.kernel === 'Airy' ? 'First dark ring (px)' : 'Disk radius (px)')
        if (vol)
          kernelParams +=
            field('z_sigma') + '<p>The axial profile is Gaussian and independent of the lateral shape.</p>'
      }
      q('#rcControls').innerHTML =
        field('kernel') +
        kernelParams +
        (kernel() ? field('dimension') : row(field('dimension'), field('boundary'))) +
        (detail()
          ? '<div class="rc-method">' +
            field('method') +
            '<p>' +
            esc(guide.methods[p.method]) +
            '</p></div>' +
            (w
              ? field('penalty', 'Noise / signal power')
              : row(field('iterations'), rl ? field('tv', 'TV denoising') : field('penalty'))) +
            field('result')
          : '') +
        (!kernel()
          ? '<details ' +
            (advanced ? 'open' : '') +
            '><summary>More settings</summary>' +
            field('background') +
            (detail()
              ? (w ? '' : field('tol', 'Stop at relative change')) +
                (p.method === 'Landweber' ? field('damping') : '') +
                (!rl ? field('positive') : '')
              : '') +
            '</details>'
          : '') +
        '<p>' +
        esc(guide.interpretation) +
        '</p>'
      icons()
    }
    function updateStatus(text, error = false) {
      const note = q('#rcState')
      note.textContent = text
      note.classList.toggle('is-error', error)
    }
    function line() {
      const wrap = q('#rcCompare')
      wrap.style.setProperty('--pos', (tab === 'split' ? split : 0) + '%')
      wrap.classList.toggle('rc-both', tab === 'split')
      wrap.querySelector('input').hidden = tab !== 'split'
    }
    function show() {
      const plot = reply?.plots?.findLast(
        (v) => v.title === (kernel() ? 'PSF cross section' : 'Restoration convergence'),
      )
      if (tab === 'chart' && !plot) tab = kernel() ? 'only' : 'split'
      const graph = tab === 'chart'
      q('#rcViews').innerHTML =
        (!kernel() ? action('split', 'Compare', 'columns-2', tab === 'split') : '') +
        action('only', kernel() ? 'Kernel' : 'Output', 'image', tab === 'only') +
        (plot ? action('chart', kernel() ? 'Cross section' : 'Convergence', 'chart-spline', graph) : '')
      q('#rcGraph').hidden = !graph
      q('#rcCompare').hidden = graph
      q('#rcRight').textContent = kernel() ? 'PSF' : detail() ? p.result : 'Simulated'
      if (graph) q('#rcGraph').innerHTML = ScientificDrawing.svg(ScienceData.chart({ plot }))
      line()
      icons()
    }
    const fmt = (v) => (v == null ? '–' : String(+v.toPrecision(4)))
    function metrics() {
      const get = (name) => reply.tables.find((t) => t.name === name)?.rows || []
      const axes = get('PSF axes')
      const table = get(detail() ? 'Restored images' : 'Blurred images')
      const summary = get('PSF summary')[0]
      const values = [
        [
          'PSF size',
          axes
            .map((v) => v[1])
            .reverse()
            .join(' × '),
        ],
        ['Peak', fmt(summary?.[2])],
      ]
      if (detail() && table.length) {
        values.push(
          ['Iterations', Math.max(...table.map((v) => v[3]))],
          ['Mean residual RMS', fmt(table.reduce((sum, v) => sum + v[4], 0) / table.length)],
        )
      } else if (kernel()) values.push(['Sum', fmt(summary?.[1])])
      else values.push(['Planes or volumes', table.length])
      q('#rcMetrics').innerHTML = values
        .map(([k, v]) => '<span>' + esc(k) + '<b>' + esc(String(v)) + '</b></span>')
        .join('')
    }
    function change(now = false) {
      ++request
      clearTimeout(timer)
      retry = false
      reply = null
      go.disabled = true
      q('#rcMetrics').innerHTML = ''
      q('#rcViews').innerHTML = ''
      root.classList.add('rc-wait')
      if (!now && !q('#rcAuto').checked) {
        updateStatus('Update the preview to see your changes.')
        return
      }
      updateStatus('Rendering preview…')
      timer = setTimeout(render, now ? 0 : 340)
    }
    async function render() {
      if (!live()) return
      if (busy) {
        retry = true
        return
      }
      busy = true
      const id = request
      try {
        if (!source) {
          source = (await read(null)).preview
          if (!live() || id !== request) return
          q('#rcOriginal').src = source
        }
        const cfg = optionsFor(op)
        const invalid = entries
          .get(op)
          .params.find((d) => (d.type === 'int' || d.type === 'float') && cfg[d.name] == null)
        if (invalid) throw Error('Enter ' + invalid.label + '.')
        const data = await read(op, cfg)
        if (!live() || id !== request) return
        reply = data
        q('#rcOutput').src = data.preview
        root.classList.remove('rc-wait')
        metrics()
        show()
        updateStatus(data.history.at(-1)?.message || 'Ready')
        go.disabled = false
      } catch (err) {
        if (!live() || id !== request) return
        reply = null
        updateStatus(err.message, true)
      } finally {
        busy = false
        if (retry) {
          retry = false
          render()
        }
      }
    }
    root.oninput = (e) => {
      const node = e.target
      if (node.matches('[type=range]')) {
        split = Number(node.value)
        line()
        return
      }
      if (node.type !== 'number') return
      p[node.dataset.rcField] = node.value === '' ? null : Number(node.value)
      change()
    }
    root.onchange = (e) => {
      const node = e.target
      if (node.id === 'rcAuto') {
        if (node.checked) change(true)
        return
      }
      const key = node.dataset.rcField
      if (!key || node.type === 'number') return
      p[key] =
        node.type === 'checkbox'
          ? node.checked
          : key === 'measured' && node.value !== ''
            ? Number(node.value)
            : node.value
      if (node.tagName === 'SELECT') controls()
      change()
    }
    root.onclick = (e) => {
      const key = e.target.closest('button')?.dataset.restore
      if (!key || saving) return
      if (key.startsWith('restore.')) {
        op = key
        tab = kernel() ? 'only' : 'split'
        controls()
        change()
      } else if (key === 'preview') change(true)
      else if (reply) {
        tab = key
        show()
      }
    }
    controls()
    change()
  }
  return { open }
})()
