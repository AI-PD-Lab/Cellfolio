// Color maps travel with their channel. Saving to the local shelf is optional.
function colorRamp(colors) {
  const clean = colors?.filter?.((v) => /^#[0-9a-f]{6}$/i.test(v)) || []
  return clean.length > 1 ? 'linear-gradient(90deg,' + clean.join(',') + ')' : '#747c90'
}

function paletteDialog(ui, { meta, channel, original, preview, apply }) {
  const { request, fileBytes, binary } = LabUI
  const key = 'cellfolio.image.palettes.v1'
  const snapshot = channel.palette ? { palette: channel.palette } : { lut: channel.lut }
  const action = (id, icon, label, desc, cls = '') =>
    '<button type="button" class="' +
    cls +
    '" data-lut="' +
    id +
    '" aria-label="' +
    esc(desc || label) +
    '" title="' +
    esc(desc || label) +
    '">' +
    (icon ? ico(icon) : '') +
    esc(label) +
    '</button>'
  const solid = (name, colors, mode = 'oklab', positions) => ({
    name,
    colors,
    mode,
    ...(positions ? { positions } : {}),
  })
  const custom = [
    solid('Midnight mint', ['#050a24', '#254b83', '#098b91', '#93cfa6', '#fff5ba']),
    solid('Coral', ['#100619', '#69206c', '#d24169', '#ff985e', '#fff4c0']),
    solid('Ice and ember', ['#132f66', '#258fc3', '#f8f6ea', '#da704c', '#771738']),
    solid('Sea glass', ['#031621', '#00454d', '#12ad8a', '#f7f9c9']),
    solid('Black to color', ['#000000', '#ff9e1a'], 'rgb'),
    solid('Low and high', ['#1666ff', '#25273b', '#eff1f9', '#ff2a4c'], 'rgb', [0, 0.004, 0.996, 1]),
    solid('Three bands', ['#2d2850', '#0d9b91', '#ffbd5b'], 'steps'),
  ]
  let saved = []
  try {
    const data = JSON.parse(localStorage.getItem(key))
    if (Array.isArray(data))
      saved = data
        .filter(
          (s) =>
            s &&
            typeof s.name === 'string' &&
            Array.isArray(s.colors) &&
            s.colors.length <= 256 &&
            s.colors.every((x) => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x)),
        )
        .slice(0, 100)
  } catch {}
  let data,
    named = '',
    selected = 0,
    table = [],
    serial = 0,
    timer,
    activeKey = '',
    importTicket = 0
  ui.overlay(
    'Channel color map',
    '<div class="il-pal"><div class="pal-side">' +
      '<label class="lab-search">' +
      ico('search') +
      '<input type="search" data-pal-search aria-label="Find color maps" placeholder="Find color maps…"></label>' +
      '<div class="lab-scroll" data-pal-list></div><div class="lab-row">' +
      action('import', 'upload', 'Import LUT', 'Open an ImageJ .lut or a text LUT', 'border') +
      action('export', 'download', 'Export', 'Save the current map as a Fiji .lut file') +
      '<input type="file" accept=".lut,.txt,.csv,.tsv" data-pal-file hidden></div></div>' +
      '<div class="pal-main"><div class="lab-row pal-head"><h4>' +
      esc(channel.name || 'Active channel') +
      '</h4><div class="spacer"></div><span class="lab-quiet" data-pal-state role="status"></span>' +
      action('compare', 'eye', 'Before', 'Hold to see the current display', 'border') +
      action('reset', 'rotate-ccw', '', 'Reset to the original map') +
      '</div>' +
      '<div class="pal-preview"><img alt="Color map preview" draggable="false"></div>' +
      '<div class="lab-row"><input data-pal-name maxlength="72" aria-label="Color map name" required>' +
      action('save', 'bookmark-plus', 'Save', 'Save a copy to My maps on this device', 'border') +
      action('forget', 'trash-2', '', 'Remove this saved map', 'negative') +
      '</div><div class="pal-track"><button type="button" data-pal-ramp title="Click to add or select a color" aria-label="Add or select a color on the gradient"></button><div data-pal-stops></div></div>' +
      '<div class="pal-tools lab-row"><select data-pal-mode aria-label="Interpolation"><option value="rgb">sRGB</option><option value="linear">Linear light</option><option value="oklab">Oklab</option><option value="steps">Nearest</option></select>' +
      '<div class="spacer"></div>' +
      action('add', 'plus', 'Stop', 'Insert a color stop') +
      action('remove', 'minus', '', 'Remove selected stop') +
      action('reverse', 'arrow-left-right', '', 'Reverse colors', 'border') +
      action(
        'reduce',
        'sliders-horizontal',
        'Simplify',
        'Replace this table with a five-stop approximation',
        'border',
      ) +
      '</div><div class="lab-row pal-chosen">' +
      action('prev', 'chevron-left', '', 'Previous color') +
      '<select data-pal-index aria-label="Selected stop"></select>' +
      action('next', 'chevron-right', '', 'Next color') +
      '<input data-pal-color type="color" aria-label="Stop color"><input data-pal-hex aria-label="Hex color" maxlength="7" spellcheck="false" pattern="#[a-fA-F0-9]{6}" required>' +
      '<div class="spacer"></div><label class="lab-row"><input data-pal-pos aria-label="Stop position in percent" type="number" step="any" min="0" max="100" required>%</label></div>' +
      '<div class="lab-quiet" data-pal-hint></div></div></div>',
    'Apply color map',
    async () => {
      if (!data || loading) return false
      clearTimeout(timer)
      ++serial
      const ok = await apply(settings())
      if (ok === false) throw Error('Could not apply this color map.')
      return true
    },
  )
  const root = ui.query('.il-pal'),
    q = (s) => root.querySelector(s),
    form = root.closest('form'),
    error = form.querySelector('.lab-error')
  const ok = form.querySelector('[type=submit]'),
    field = (k) => q('[data-pal-' + k + ']'),
    btn = (k) => q('[data-lut="' + k + '"]')
  const ramp = field('ramp'),
    stops = field('stops'),
    img = q('img'),
    state = field('state')
  let rendered = original,
    comparing = false,
    loading = false
  img.src = original
  const active = () => root.isConnected && ui.alive()
  const descriptor = (input) => request('image_palette', input, ui.events.signal)
  const settings = () => (named ? { lut: named } : { palette: structuredClone(data) })
  const positions = () => data.positions || data.colors.map((_, i, a) => i / (a.length - 1))
  const message = (s = '') => (error.textContent = s)
  const status = (s) => (state.textContent = s)
  let choices = []
  function gallery(pick = false) {
    const query = field('search').value.toLowerCase().trim()
    const rows = [
      ['My maps', saved.map(({ names, ...map }) => map)],
      ['Editable ramps', custom],
      ...meta.lutGroups.map((g) => [g.name, g.luts]),
    ]
    choices = []
    field('list').innerHTML =
      rows
        .map(([group, maps]) => {
          const options = maps
            .map((map, i) => {
              const id = group + '_' + i
              const title = typeof map === 'string' ? map : map.name
              if (query && !(group + ' ' + title).toLowerCase().includes(query)) return ''
              const idx = choices.length
              choices.push([typeof map === 'string' ? { lut: map } : { palette: map }, id])
              const selected = activeKey ? id === activeKey : title === named
              const colors = typeof map === 'string' ? meta.swatches[map] : map.colors
              return (
                '<button type="button" class="pal-option ' +
                (selected ? 'is-on' : '') +
                '" data-pal-key="' +
                idx +
                '" aria-pressed="' +
                selected +
                '" title="' +
                esc(title) +
                '"><i style="background:' +
                colorRamp(colors) +
                '"></i><span>' +
                esc(title) +
                '</span></button>'
              )
            })
            .join('')
          return options ? '<h4>' + esc(group) + '</h4>' + options : ''
        })
        .join('') || '<p class="lab-quiet">No matching color maps</p>'
    if (pick) q('.pal-option.is-on')?.scrollIntoView({ block: 'nearest' })
    btn('forget').hidden = !activeKey.startsWith('My maps_')
  }
  function display(colors) {
    ramp.style.background = colorRamp(colors)
  }
  function select(index, refresh = true) {
    selected = Math.min(data.colors.length - 1, Math.max(0, index))
    const color = data.colors[selected],
      at = positions()[selected],
      n = data.colors.length
    field('color').value = field('hex').value = color
    field('pos').value = +(at * 100).toFixed(6)
    field('pos').disabled = !selected || selected === n - 1
    btn('prev').disabled = !selected
    btn('next').disabled = selected === n - 1
    btn('remove').disabled = n === 2
    btn('add').disabled = n === 256
    btn('reduce').hidden = n <= 5
    if (refresh) {
      field('index').innerHTML = data.colors
        .map((_, i) => '<option value="' + i + '">' + (i + 1) + ' / ' + n + '</option>')
        .join('')
      stops.innerHTML = data.colors
        .map((c, i) =>
          n <= 24 || selected === i
            ? '<button type="button" data-pt="' +
              i +
              '" title="Color ' +
              (i + 1) +
              '" aria-label="Color stop ' +
              (i + 1) +
              '" class="' +
              (selected === i ? 'is-active' : '') +
              '" style="background:' +
              c +
              ';left:' +
              100 * positions()[i] +
              '%"></button>'
            : '',
        )
        .join('')
    }
    field('index').value = selected
    field('hint').textContent =
      n <= 24
        ? 'Click the ramp to add a stop. Drag a stop or enter its position. The original pixel values stay unchanged.'
        : 'This table has ' +
          n +
          ' colors. Click the ramp to edit one, or simplify to five stops for a custom gradient.'
  }
  function refresh(schedule = true) {
    field('name').setCustomValidity('')
    field('name').value = data.name
    field('mode').value = data.mode
    select(selected)
    if (schedule) changed()
  }
  async function render(ticket, input, known) {
    if (!active() || ticket !== serial) return
    try {
      const result = known || (await descriptor(input))
      if (!active() || ticket !== serial) return
      table = result.table
      display(table)
      const view = await preview(input)
      if (!active() || ticket !== serial) return
      rendered = view.preview
      if (!comparing) img.src = rendered
      status('Preview')
    } catch (e) {
      if (active() && ticket === serial) {
        status('')
        message(e.message)
      }
    }
  }
  function changed() {
    clearTimeout(timer)
    message()
    status('Updating…')
    if (named || activeKey) {
      named = ''
      activeKey = ''
      gallery()
    }
    if (data.colors.length <= 24) {
      const ps = positions()
      ramp.style.background =
        'linear-gradient(90deg,' + data.colors.map((c, i) => c + ' ' + ps[i] * 100 + '%').join(',') + ')'
    }
    const ticket = ++serial
    timer = setTimeout(() => render(ticket, settings()), 185)
  }
  async function load(input, id = '') {
    const ticket = ++serial
    clearTimeout(timer)
    message()
    status('Loading…')
    q('.pal-main').inert = true
    ok.disabled = loading = true
    try {
      const result = await descriptor(input)
      if (!active() || ticket !== serial) return
      data = result.palette
      named = input.lut || ''
      activeKey = id
      selected = 0
      refresh(false)
      gallery(true)
      render(ticket, settings(), result)
    } catch (e) {
      if (ticket === serial) {
        status('')
        message(e.message)
      }
    } finally {
      if (active() && ticket === serial) {
        loading = false
        ok.disabled = !data
        q('.pal-main').inert = !data
      }
    }
  }

  function insert(value) {
    if (data.colors.length >= 256) return
    const ps = positions(),
      gaps = ps.slice(1).map((v, i) => v - ps[i])
    if (value === undefined) {
      const k = gaps.indexOf(Math.max(...gaps))
      value = (ps[k] + ps[k + 1]) / 2
    }
    const i = ps.findIndex((x) => x >= value)
    if (i <= 0 || Math.abs(ps[i] - value) < 0.0001 || Math.abs(ps[i - 1] - value) < 0.0001)
      return select(Math.max(0, i))
    ps.splice(i, 0, value)
    data.positions = ps
    data.colors.splice(i, 0, table[Math.round(255 * value)] || data.colors[i - 1])
    selected = i
    refresh()
  }
  function move(value, drag) {
    const ps = positions()
    if (!selected || selected === ps.length - 1) return
    const lower = ps[selected - 1],
      upper = ps[selected + 1],
      margin = Math.min(0.0001, (upper - lower) * 0.1)
    if (!Number.isFinite(value) || (!drag && (value <= lower || value >= upper))) {
      select(selected)
      message('Enter a position between the adjacent stops.')
      return
    }
    ps[selected] = Math.max(lower + margin, Math.min(upper - margin, value))
    data.positions = ps
    const handle = q('[data-pt="' + selected + '"]')
    if (handle) handle.style.left = 100 * ps[selected] + '%'
    if (drag) field('pos').value = +(ps[selected] * 100).toFixed(2)
    changed()
  }
  function paint(color) {
    if (!/^#[a-fA-F0-9]{6}$/.test(color)) return
    data.colors[selected] = color.toLowerCase()
    field('color').value = color
    field('hex').value = color
    const pt = q('[data-pt="' + selected + '"]')
    if (pt) pt.style.background = color
    changed()
  }
  const mouse = (e) =>
    Math.min(
      1,
      Math.max(0, (e.clientX - ramp.getBoundingClientRect().left) / Math.max(1, ramp.clientWidth)),
    )
  let drag
  stops.onpointerdown = (e) => {
    if (loading || !data || e.button !== 0 || !e.target.matches('[data-pt]')) return
    e.preventDefault()
    select(+e.target.dataset.pt)
    const handle = q('[data-pt="' + selected + '"]')
    handle.focus({ preventScroll: true })
    handle.setPointerCapture(e.pointerId)
    drag = e.pointerId
  }
  stops.onpointermove = (e) => {
    if (e.pointerId === drag && !loading && data) move(mouse(e), true)
  }
  stops.onlostpointercapture = stops.onpointercancel = stops.onpointerup = () => (drag = undefined)
  stops.onkeydown = (e) => {
    if (!data || loading || !e.target.matches('[data-pt]')) return
    const k = +e.target.dataset.pt
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      selected = k
      select(k, false)
      move(positions()[k] + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 0.05 : 0.01), true)
    }
  }
  ramp.onclick = (e) => {
    if (!data || loading) return
    const x = e.detail ? mouse(e) : 0.5
    const delta = positions().map((p) => Math.abs(p - x)),
      i = delta.indexOf(Math.min(...delta))
    if (delta[i] < 0.012 || data.colors.length > 24) return select(i)
    insert(x)
  }
  field('search').oninput = () => gallery()
  field('search').onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      q('[data-pal-key]')?.click()
    }
  }
  field('index').onchange = (e) => select(+e.target.value)
  field('mode').onchange = (e) => {
    if (data && !loading) {
      data.mode = e.target.value
      changed()
    }
  }
  field('name').oninput = (e) => {
    if (data && !loading) {
      const value = e.target.value.trim()
      data.name = value || 'Custom'
      e.target.setCustomValidity(value ? '' : 'Enter a map name.')
      changed()
    }
  }
  field('color').oninput = (e) => {
    if (!loading && data) paint(e.target.value)
  }
  field('hex').oninput = (e) => {
    if (!loading && data) paint(e.target.value)
  }
  field('pos').onchange = (e) => {
    if (data && !loading) move(e.target.valueAsNumber / 100, false)
  }
  field('file').onchange = async (e) => {
    const f = e.target.files[0]
    e.target.value = ''
    if (!f) return
    if (f.size > 65536) return message('Choose a LUT smaller than 64 KiB.')
    try {
      const ticket = ++importTicket
      const bytes = await fileBytes(f)
      if (active() && ticket === importTicket)
        load({ palette: { name: f.name.replace(/\.[^.]+$/, '').slice(0, 72) || 'Imported', bytes } })
    } catch (e) {
      message(e.message)
    }
  }
  const compare = btn('compare')
  const toggle = (hold) => {
    comparing = hold
    img.src = hold ? original : rendered
    compare.classList.toggle('is-on', hold)
  }
  compare.onpointerdown = (e) => {
    compare.setPointerCapture(e.pointerId)
    toggle(true)
  }
  compare.onkeydown = (e) => {
    if (['Enter', ' '].includes(e.key)) toggle(true)
  }
  compare.onlostpointercapture = compare.onblur = compare.onkeyup = () => toggle(false)
  function persist(list) {
    if (list.length > 100) throw Error('Remove a saved map first. You can keep 100 maps on this device.')
    localStorage.setItem(key, JSON.stringify(list))
    saved = list
  }
  async function handle(action) {
    if (action === 'import') return field('file').click()
    if (action === 'reset') return load(snapshot)
    if (!data || loading) return
    if (action === 'add') return insert()
    if (action === 'remove' && data.colors.length > 2) {
      const ps = positions()
      ps.splice(selected, 1)
      ps[0] = 0
      ps[ps.length - 1] = 1
      data.positions = ps
      data.colors.splice(selected, 1)
      return refresh()
    }
    if (action === 'prev' || action === 'next') return select(selected + (action === 'next' ? 1 : -1))
    if (action === 'reverse') {
      data.colors.reverse()
      if (data.positions) data.positions = data.positions.map((x) => 1 - x).reverse()
      selected = data.colors.length - 1 - selected
      return refresh()
    }
    if (action === 'forget') {
      const id = +activeKey.slice('My maps_'.length)
      if (activeKey.startsWith('My maps_')) {
        persist(saved.filter((_, i) => i !== id))
        activeKey = ''
        gallery()
        status('Removed from My maps')
      }
      return
    }
    if (!['save', 'export', 'reduce'].includes(action) || !form.reportValidity()) return
    const ticket = serial
    const input = settings()
    const result = await descriptor(input)
    if (!active() || ticket !== serial) return
    if (action === 'export') return binary(result.file.bytes, result.file.type, 'lut', result.palette.name)
    if (action === 'save') {
      const p = result.palette
      let i = 2
      const originalName = p.name
      const sameName = (n) => saved.find((x) => x.name === n)
      while (sameName(p.name) && JSON.stringify(sameName(p.name)) !== JSON.stringify(p)) {
        p.name = originalName.slice(0, 66) + ' ' + i++
      }
      persist([p, ...saved.filter((x) => x.name !== p.name)])
      field('search').value = ''
      data = p
      named = ''
      activeKey = 'My maps_0'
      message()
      refresh(false)
      gallery(true)
      status('Saved to My maps')
    } else {
      data = solid(
        data.name,
        [0, 64, 128, 191, 255].map((i) => result.table[i]),
        'rgb',
      )
      selected = 0
      refresh()
    }
  }
  root.onclick = (e) => {
    const option = e.target.closest('[data-pal-key]')
    if (option) return load(...choices[+option.dataset.palKey])
    const action = e.target.closest('[data-lut]')?.dataset.lut
    if (action) handle(action).catch((e) => message(e.message))
    const pt = e.target.closest('[data-pt]')
    if (pt && e.detail === 0 && !loading) select(+pt.dataset.pt)
  }
  gallery()
  load(snapshot)
}
