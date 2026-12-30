function createTileEditor({
  q,
  ui,
  base,
  pick,
  b,
  both,
  hex,
  range,
  check,
  row,
  num,
  entry,
  items,
  record,
  redraw,
  help,
}) {
  const T = TilePaint
  const fmt = (v) => Math.round(v * 1000) / 1000
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v))
  const plain = (s) => s.kind === 'vector' || s.kind === 'stamp'
  const extra = (s) =>
    s.kind === 'icon'
      ? nameOf(byId[s.key])
      : s.kind === 'vector'
        ? 'Vector shape'
        : s.kind === 'bitmap'
          ? 'Embedded image'
          : ''
  const choices = () =>
    doc.things.filter(
      (o) =>
        !items.includes(o) && (o.kind === 'icon' || (o.kind === 'image' && o.src) || PathStudio.shape(o)),
    )
  const label = (v) => esc(extra(v.source) || 'Built-in motif')
  function panel(v) {
    const s = v.source
    const unit = v.scaleWith ? '%' : 'px'
    const min = v.scaleWith ? 0.1 : 1
    const options = Object.entries(T.stamps).map(([k, [name]]) => [k, name])
    if (s.kind !== 'stamp') options.unshift(['', extra(s)])
    return (
      '<div class="tile-choices">' +
      pick('tile.stamp', 'Motif', s.stamp || '', options) +
      row(
        b('tile:icon', 'search', 'Icons') +
          b('tile:upload', 'upload', 'Image') +
          (choices().length ? b('tile:layer', 'layers', 'Layer') : ''),
      ) +
      '</div>' +
      (plain(s) ? hex('v.color', 'Motif color', v.color) : help(label(v))) +
      pick('v.tiling', 'Repeat', v.tiling, Object.entries(T.layouts)) +
      pick('v.tileFit', 'Fit', v.tileFit, Object.entries(T.repeat)) +
      both(
        num('tile.w', 'Width (' + unit + ')', fmt(v.tileSize[0]), min, 40000),
        num('tile.h', 'Height (' + unit + ')', fmt(v.tileSize[1]), min, 40000),
      ) +
      check('tile.scale', 'Scale with shape', v.scaleWith) +
      range('tile.gap', 'Padding (%)', fmt(v.gap * 100), 0, 98, 1) +
      range('v.angle', 'Grid angle (°)', v.angle, -180, 180) +
      range('v.rotate', 'Motif angle (°)', v.rotate, -180, 180) +
      both(
        num('tile.x', 'Shift X (px)', fmt(v.shift[0]), -40000, 40000),
        num('tile.y', 'Shift Y (px)', fmt(v.shift[1]), -40000, 40000),
      ) +
      check('background', 'Include background', !!v.background) +
      (v.background ? hex('v.background', 'Background', v.background) : '') +
      row(b('tile:square', 'square', 'Make square') + b('tile:reset', 'rotate-ccw', 'Reset position'))
    )
  }
  function edit(v, key, val) {
    if (key === 'stamp' && val) {
      v.source = T.source({ kind: 'stamp', stamp: val })
      return true
    }
    if (key === 'scale') {
      const dims = T.size(v, base)
      v.scaleWith = val
      v.tileSize = dims.map((n, j) =>
        val ? clamp((n * 100) / (j ? base.h : base.w), 0.1, 40000) : clamp(n, 1, 40000),
      )
      return true
    }
    if (key === 'w' || key === 'h') v.tileSize[key === 'w' ? 0 : 1] = val
    if (key === 'x' || key === 'y') v.shift[key === 'x' ? 0 : 1] = val
    if (key === 'gap') v.gap = val / 100
    return false
  }
  function use(v, s) {
    if (!ui.alive() || v !== entry()) return
    v.source = T.source(s)
    record('paints')
    redraw()
  }
  function search(v) {
    let choice = ''
    ui.overlay(
      'Choose a repeating icon',
      '<input id="tileSearch" type="search" aria-label="Find a tile icon" placeholder="Search Bio and ML icons"><div id="tileResults"></div>',
      'Use icon',
      async () => {
        if (!choice) throw Error('Choose an icon.')
        const key = choice
        await loadIcon(key)
        use(v, { kind: 'icon', key })
      },
      'check',
    )
    const results = q('#tileResults')
    const find = () => {
      const query = q('#tileSearch').value.trim()
      const rows = query
        ? engine.search(query, 48)
        : [
            'tc',
            'ab_igg',
            'b583',
            'b212',
            'cell7',
            'ml_table',
            'ml_bars',
            'ml_document',
            'ml_tree',
            'ml_encoder',
            'ml_decoder',
            'ml_cnn',
          ]
            .filter((k) => byId[k])
            .map((k) => ({ id: k, name: nameOf(byId[k]) }))
      choice = rows[0]?.id || ''
      results.innerHTML =
        rows
          .map(
            ({ id, name }) =>
              '<button type="button" class="border" data-tile-icon="' +
              esc(id) +
              '" aria-pressed="' +
              (choice === id) +
              '" title="' +
              esc(name) +
              '"><img alt=""><span>' +
              esc(name) +
              '</span></button>',
          )
          .join('') || help('Try a different search.')
      for (const el of results.querySelectorAll('button')) {
        const key = el.dataset.tileIcon
        loadIcon(key)
          .then((uri) => {
            if (el.isConnected) el.querySelector('img').src = uri
          })
          .catch(() => {})
      }
    }
    results.onclick = (e) => {
      const button = e.target.closest('button[data-tile-icon]')
      if (!button) return
      choice = button.dataset.tileIcon
      for (const b of results.querySelectorAll('button'))
        b.setAttribute('aria-pressed', String(b === button))
    }
    q('#tileSearch').oninput = find
    find()
  }
  async function file(v, f) {
    if (!f || v?.type !== 'tile') return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type) || f.size > 5999000)
      throw Error('Choose a PNG, JPEG or WebP under 6 MB.')
    const src = 'data:' + f.type + ';base64,' + (await LabUI.fileBytes(f))
    const s = T.source({ kind: 'bitmap', src })
    const img = new Image()
    img.src = src
    await img.decode()
    if (f.size > 1000000) ui.message('This fill adds a copy of the image to the project.')
    use(v, s)
  }
  function action(v, k) {
    if (k === 'icon') return search(v)
    if (k === 'upload') {
      const f = document.createElement('input')
      f.type = 'file'
      f.accept = 'image/png,image/jpeg,image/webp'
      f.onchange = () => ui.event(file, v, f.files[0])
      f.click()
      return
    }
    if (k === 'layer') {
      const list = choices()
      return ui.overlay(
        'Use a layer as a pattern',
        pick(
          'tileLayer',
          'Layer',
          0,
          list.map((o, i) => [String(i), layerCaption(o)]),
        ) +
          help(
            'This takes the original image, library artwork or vector outline. Effects, cropping and scientific source data stay on the original layer.',
          ),
        'Use layer',
        (el) => use(v, T.snapshot(list[+el.querySelector('select').value])),
        'layers',
      )
    }
    if (k === 'square') {
      const width = T.size(v, base)[0]
      v.tileSize[1] = v.scaleWith ? clamp((100 * width) / base.h, 0.1, 40000) : width
    }
    if (k === 'reset') {
      v.angle = v.rotate = 0
      v.shift = [0, 0]
    }
    record('paints')
    redraw()
  }
  function overlay(v, handle, guide) {
    const [w, h] = T.size(v, base)
    const [dx, dy] = v.shift
    const angle = v.angle
    const half = geo.rotate(base.w / 2 - dx, base.h / 2 - dy, -angle)
    const x = clamp(Math.round(half[0] / w - 0.5) * w, -base.w, base.w),
      y = clamp(Math.round(half[1] / h - 0.5) * h, -base.h, base.h)
    const point = (u, t) => {
      const [a, b] = geo.rotate(u + x, t + y, angle)
      return [a + dx, b + dy]
    }
    const a = point(0, 0),
      b = point(w, 0),
      c = point(w, h),
      d = point(0, h)
    return (
      guide('M' + [a, b, c, d].map((p) => p.join(' ')).join('L') + 'Z') +
      handle(a, 'tileMove', '#5441c8') +
      handle(c, 'tileSize', '#fff') +
      handle(b, 'tileTurn', '#FAD06B')
    )
  }
  function move(v, key, old, dx, dy) {
    if (key === 'tileMove') {
      v.shift = old.shift.map((n, j) => clamp(n + (j ? dy : dx), -40000, 40000))
      return
    }
    const [x, y] = geo.rotate(dx, dy, -old.angle)
    if (key === 'tileTurn') {
      const w = T.size(old, base)[0]
      v.angle = fmt(((old.angle + (Math.atan2(y, x + w) * 180) / Math.PI + 540) % 360) - 180)
      return
    }
    const [a, b] = old.tileSize
    const min = v.scaleWith ? 0.1 : 1
    v.tileSize = [
      clamp(a + x * (v.scaleWith ? 100 / base.w : 1), min, 40000),
      clamp(b + y * (v.scaleWith ? 100 / base.h : 1), min, 40000),
    ]
  }
  return { panel, edit, action, overlay, move, file }
}
