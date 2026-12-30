// Color tables for presentation layers. Only the resulting transform goes
// into a saved recipe. File selections and matching images stay in this panel.
function lookupStudio({ guide, ui, current, stack, update, busy }) {
  const { help, options, binary, fileBytes, request } = LabUI
  const label = (look) => (typeof look === 'string' ? look : look?.name || 'Imported look')
  const value = (l) => l.params?.look ?? guide.presets[0]
  const chips = (key) =>
    (guide.swatches[key] || [])
      .filter((c) => /^#[\da-f]{6}$/i.test(c))
      .map((c) => '<i style="background:' + c + '"></i>')
      .join('')
  const button = (id, icon, text) =>
    '<button type="button" class="border" data-grade="' +
    id +
    '">' +
    ico(icon) +
    '<span>' +
    esc(text) +
    '</span></button>'
  const row = (id, text, list, selected) =>
    '<label class="gr-row"><span>' +
    esc(text) +
    '</span><select data-gr="' +
    id +
    '">' +
    options(list, selected) +
    '</select></label>'
  const file = (id, text) =>
    '<label class="gr-file"><b>' +
    esc(text) +
    '</b><span>Choose image…</span><input type="file" data-gr="' +
    id +
    '" accept=".png,.jpg,.jpeg,.webp"></label>'
  const fitNote = new WeakMap()
  let openGrid = false
  function panel(l) {
    const look = value(l),
      builtIn = typeof look === 'string',
      name = label(look)
    const dimensions = builtIn
      ? ''
      : [look.shaper ? look.shaper + ' samples' : '', look.edge ? look.edge + '³' : '']
          .filter(Boolean)
          .join(' → ')
    const fit = !builtIn && fitNote.get(look)
    return (
      '<div class="px-grade">' +
      '<div class="gr-choose"><details class="gr-presets"' +
      (openGrid ? ' open' : '') +
      '><summary title="Browse color looks"><span>' +
      esc(name) +
      '</span>' +
      ico('chevron-down') +
      '</summary><div>' +
      guide.presets
        .map(
          (k) =>
            '<button type="button" data-grade="preset" data-look="' +
            esc(k) +
            '" aria-pressed="' +
            (k === look) +
            '"><div>' +
            chips(k) +
            '</div>' +
            esc(k) +
            '</button>',
        )
        .join('') +
      '</div></details><input type="file" accept=".cube,.3dl,.png" data-gr="file" hidden>' +
      button('open', 'folder-open', 'Import') +
      '</div>' +
      (!builtIn ? '<small>' + esc(dimensions || 'Imported table') + '</small>' : '') +
      (fit ? '<p class="gr-fit">' + esc(fit) + '</p>' : '') +
      '<output role="status" aria-live="polite"></output>' +
      '<details><summary>Match a color grade</summary>' +
      help(
        'Choose the same sRGB image before and after a global edit. Use identical crop and alignment. The two references stay local.',
      ) +
      file('before', 'Original') +
      file('after', 'Edited') +
      row(
        'smooth',
        'Smoothing',
        [
          [0.25, 'Fine'],
          [0.65, 'Balanced'],
          [1.25, 'Smooth'],
          [2, 'Extra smooth'],
        ],
        0.65,
      ) +
      button('infer', 'wand-sparkles', 'Estimate color look') +
      '</details>' +
      '<details><summary>Export color table</summary>' +
      row(
        'source',
        'Include',
        [
          ['one', 'This adjustment'],
          ['all', 'All visible layers'],
        ],
        'one',
      ) +
      row(
        'format',
        'Format',
        [
          ['cube', '3D Cube (.cube)'],
          ['3dl', '3DL (.3dl)'],
          ['hald', 'Hald image (.png)'],
        ],
        'cube',
      ) +
      row('size', 'Grid edge', [9, 17, 33, 65], 33) +
      help(
        'This adjustment includes strength, color space and blending before masks. To combine layers, first hide masks and spatial effects. Export samples display RGB, including the 0 and 1 endpoints.',
      ) +
      button('save', 'download', 'Save LUT') +
      '</details></div>'
    )
  }
  async function source(file) {
    if (!file) throw Error('Choose both the original and the edited image.')
    if (file.size > 24 * 1024 ** 2) throw Error('Use files of up to 24 MiB each.')
    return { name: file.name, bytes: await fileBytes(file) }
  }
  function bind(node, l) {
    const host = node.querySelector('.px-grade')
    if (!host) return
    const input = (k) => host.querySelector('[data-gr="' + k + '"]'),
      alert = host.querySelector('output')
    const grid = host.querySelector('.gr-presets')
    grid.ontoggle = () => {
      if (host.isConnected) openGrid = grid.open
    }
    input('format').onchange = () => {
      const hald = input('format').value === 'hald'
      input('size').innerHTML = options(
        hald ? [4, 9, 16, 25, 36, 49, 64] : [5, 9, 17, 33, 65],
        hald ? 16 : 33,
      )
    }
    for (const id of ['before', 'after'])
      input(id).onchange = (e) => {
        e.target.previousElementSibling.textContent = e.target.files[0]?.name || 'Choose image…'
      }
    const here = () => host.isConnected && ui.alive() && l === current()
    const info = (text, error = false) => {
      alert.classList.toggle('gr-error', error)
      alert.textContent = text
      if (text) alert.scrollIntoView({ block: 'nearest' })
    }
    async function perform(action) {
      if (host.inert || !here()) return
      host.inert = true
      busy(true)
      info(
        action === 'infer'
          ? 'Estimating color changes…'
          : action === 'save'
            ? 'Sampling RGB range…'
            : 'Reading colors…',
      )
      try {
        const send = (args) => request('color_lut', args, ui.events.signal)
        if (action === 'save') {
          const { kind, effect, opacity, params, blend } = l
          const layers =
            input('source').value === 'all' ? stack() : [{ kind, effect, opacity, params, blend }]
          const name = input('source').value === 'all' ? 'Color adjustments' : label(value(l))
          const { file } = await send({
            layers,
            name,
            export: input('format').value,
            size: +input('size').value,
          })
          if (here()) {
            binary(file.bytes, file.type, file.ext, name)
            info('Saved ' + name + '.' + file.ext)
          }
          return
        }
        let result
        if (action === 'infer') {
          const infer = await Promise.all(['before', 'after'].map((key) => source(input(key).files[0])))
          if (!here()) return
          result = await send({
            infer,
            name: infer[1].name.replace(/\.[^.]+$/, ''),
            smoothing: +input('smooth').value,
          })
        } else {
          const file = input('file').files[0]
          const format = { png: 'hald', cube: 'cube', '3dl': '3dl' }[
            file.name.split('.').at(-1).toLowerCase()
          ]
          if (!format) throw Error('Choose a .cube, .3dl or Hald .png table.')
          const look = { ...(await source(file)), format }
          if (!here()) return
          result = await send({ look })
        }
        if (!here()) return
        const { look } = result.layer.params
        if (result.fit) {
          const { rmse, heldOut, occupiedFraction } = result.fit
          fitNote.set(
            look,
            'Estimated from matched pixels. RMSE ' +
              rmse.toFixed(2) +
              ' / 255 on ' +
              heldOut.toLocaleString() +
              ' held-out pixels. ' +
              Math.round(occupiedFraction * 100) +
              '% of grid points sampled. Check unfamiliar colors before reuse.',
          )
        }
        openGrid = false
        update(l, look, action === 'infer')
      } catch (error) {
        if (here()) info(error.message, true)
      } finally {
        input('file').value = ''
        host.inert = false
        busy(false)
      }
    }
    input('file').onchange = (e) => {
      if (e.target.files.length) perform('read')
    }
    host.onclick = (e) => {
      const button = e.target.closest('[data-grade]')
      if (!button || !here()) return
      e.preventDefault()
      const action = button.dataset.grade
      if (action === 'open') return input('file').click()
      if (action === 'preset') {
        openGrid = true
        return update(l, button.dataset.look, false)
      }
      perform(action)
    }
  }
  return { panel, bind }
}
