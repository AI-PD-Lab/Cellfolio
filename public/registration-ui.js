// Geometric edits are made on copies of the input positions. The underlying
// tiles and registration parameters are untouched until the form is accepted.
const ImageAlignment = (() => {
  const pairOps = [
    'registration.spline_align',
    'image.transform_landmark_correspondences',
    'image.transform_landmarks',
    'image.transform_mls',
  ]
  const tileOps = ['registration.tile_grid', 'registration.tile_collection', 'registration.elastic_tiles']
  const round = (x) => Math.round(x * 1000) / 1000
  const encode = (rows) => rows.map((v) => v.map(round).join(', ')).join('\n')
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
  function points(raw, xyOnly = false) {
    const values = []
    for (let line of (raw || '').trim().split(/\r?\n/)) {
      line = line.trim()
      if (!line || /^#|^dim\s*=/i.test(line)) continue
      line = line.match(/;\s*\(([^()]+)\)\s*$/)?.[1] || line
      for (const part of line.split(';')) {
        if (!part.trim()) continue
        const pair = part
          .replace(/[()]/g, '')
          .trim()
          .split(/[,\s]+/)
          .map(Number)
        if (!pair.every(Number.isFinite) || pair.length < 2 || pair.length > (xyOnly ? 2 : 3))
          throw Error('Use one X,Y pair per line.')
        values.push(pair)
      }
    }
    return values
  }
  function controls(key) {
    const { button: b } = LabUI
    const html =
      (pairOps.includes(key)
        ? b(
            'markPairs',
            'crosshair',
            'Match landmarks',
            'Pick matching points on the source and target',
            'border',
          )
        : tileOps.includes(key)
          ? b(
              'arrangeTiles',
              'layout-grid',
              'Arrange tiles',
              'Move the images and set exact tile positions',
              'border',
            )
          : '') +
      ([
        'registration.tile_collection',
        'registration.elastic_tiles',
        'registration.spline_import',
      ].includes(key)
        ? b(
            'mappingText',
            'upload',
            key === 'registration.spline_import' ? 'Open transform' : 'Open tile positions',
            'Load local coordinate text',
            'lab-link',
          )
        : '')
    return html ? '<div class="lab-row lab-wrap reg-controls">' + html + '</div>' : ''
  }
  function exports(recipe) {
    const steps = recipe.steps.filter((s) => s.enabled !== false)
    return [
      ...(steps.some((x) => tileOps.includes(x.op))
        ? [['tile_config', 'Fiji · registered tile positions']]
        : []),
      ...(steps.some((x) => ['registration.spline_align', 'registration.spline_import'].includes(x.op))
        ? [
            ['warp', 'bUnwarpJ · direct transform'],
            ['warp_inverse', 'bUnwarpJ · inverse transform'],
            ['warp_raw', 'bUnwarpJ · dense coordinate map'],
          ]
        : []),
    ]
  }
  function textFile(trial, update) {
    const upload = document.createElement('input')
    upload.type = 'file'
    upload.accept = '.txt,.csv,.tsv,.map'
    upload.onchange = async () => {
      const file = upload.files[0]
      if (!file) return
      try {
        if (file.size > 120000)
          throw Error('Choose a coordinate file under 120 KB or export B-spline coefficients.')
        const text = await file.text()
        if (trial.op === 'registration.spline_import') update({ transform: text })
        else {
          const coords = points(text)
          if (coords.length < 2 || coords.length > 24)
            throw Error('Choose 2–24 tile positions in image order.')
          update({
            positions: encode(coords),
            ...(trial.op === 'registration.elastic_tiles' ? { layout: 'Coordinates' } : {}),
          })
        }
      } catch (e) {
        toast(e.message)
      }
    }
    upload.click()
  }
  const field = (name, label, min, max) =>
    '<label class="lab-row"><span>' +
    label +
    '</span><input type="number" step="any" aria-label="' +
    label +
    '" data-reg="' +
    name +
    '"' +
    (min != null ? ' min="' + min + '"' : '') +
    (max != null ? ' max="' + max + '"' : '') +
    '></label>'
  const button = (id, icon, label, desc) =>
    '<button type="button" class="border" data-action="' +
    id +
    '" title="' +
    esc(desc || label) +
    '" aria-label="' +
    esc(desc || label) +
    '">' +
    (icon ? ico(icon) : '') +
    esc(label) +
    '</button>'
  const selector = (name, choices, value) =>
    '<select aria-label="' +
    name +
    '" data-reg="' +
    name +
    '">' +
    LabUI.options(choices, value) +
    '</select>'
  function tools() {
    return (
      '<div class="lab-row reg-top">' +
      button('fit', 'maximize', 'Fit', 'Fit all images') +
      button('minus', 'minus', '', 'Zoom out') +
      '<span class="lab-quiet" data-reg="zoom"></span>' +
      button('plus', 'plus', '', 'Zoom in') +
      '<div class="spacer"></div>' +
      button('undo', 'undo-2', 'Undo') +
      button('clear', 'rotate-ccw', 'Reset') +
      '</div>'
    )
  }
  function modal(ui, title, body, ok, save) {
    ui.overlay(title, '<div class="reg-editor">' + body + '</div>', ok, save)
    const el = ui.query('.reg-editor'),
      q = (k) => el.querySelector(k),
      get = (k) => q('[data-reg="' + k + '"]'),
      act = (k) => q('[data-action="' + k + '"]')
    const error = el.closest('form').querySelector('.lab-error')
    const accept = el.closest('form').querySelector('[type=submit]')
    const on = () => el.isConnected && ui.alive()
    const report = (msg) => (error.textContent = msg)
    const history = []
    function store(value) {
      history.push(structuredClone(value))
      if (history.length > 60) history.shift()
      act('undo').disabled = false
    }
    function undo() {
      const out = history.pop()
      act('undo').disabled = !history.length
      return out
    }
    act('undo').disabled = true
    const listener = new ResizeObserver(() => {
      if (!on()) listener.disconnect()
      else el.dispatchEvent(new Event('resize'))
    })
    listener.observe(el)
    return { el, get, q, on, report, store, undo, accept }
  }
  async function match(ui, { trial, source, images, thumbnails, update }) {
    const params = trial.params
    const single = ['image.transform_landmarks', 'image.transform_mls'].includes(trial.op)
    const left = trial.op === 'registration.spline_align' ? 'source_landmarks' : 'source_points'
    const right = left === 'source_landmarks' ? 'target_landmarks' : 'target_points'
    const pairs = [points(params[left], true), points(params[right], true)]
    if (!single && images.length < 2) throw Error('Add a second source image before matching landmarks.')
    let target = single
      ? source
      : Number.isInteger(params.target) && source !== params.target
        ? params.target
        : images.findIndex((v, i) => i !== source)
    if (!images[target]) throw Error('Choose another target image.')
    if (Math.abs(pairs[0].length - pairs[1].length) > 1)
      throw Error('Match the number of source and target coordinates first.')
    let selected = 0,
      zoom = 1,
      imgs = [images[source], images[target]],
      centers = [
        [0.5, 0.5],
        [0.5, 0.5],
      ],
      drag,
      version = 0
    const { el, get, q, on, report, store, undo, accept } = modal(
      ui,
      'Match landmarks',
      tools() +
        '<div class="reg-pair">' +
        ['Source', 'Target']
          .map(
            (label, i) =>
              '<div><div class="lab-row reg-name"><b>' +
              label +
              '</b>' +
              (i === 1 && !single
                ? selector(
                    'Reference image',
                    images.map((v, k) => [k, k + 1 + ' · ' + v.name]).filter(([k]) => k !== source),
                    target,
                  )
                : '<span>' + esc(images[source].name) + '</span>') +
              '</div><div class="reg-view" data-side="' +
              i +
              '"><div class="reg-plane"><img draggable="false" alt="' +
              label +
              ' preview"><div></div></div></div></div>',
          )
          .join('') +
        '</div>' +
        '<div class="lab-row reg-editor-row">' +
        selector('Pair', [], 0) +
        field('x0', 'X₁', 0) +
        field('y0', 'Y₁', 0) +
        field('x1', 'X₂', 0) +
        field('y1', 'Y₂', 0) +
        button('delete', 'trash-2', '', 'Remove this pair') +
        '</div>' +
        '<div class="lab-quiet reg-guide" aria-live="polite"></div>',
      'Use landmarks',
      () => {
        if (pairs[0].length !== pairs[1].length) throw Error('Complete both sides of the last pair.')
        if (!pairs[0].length) throw Error('Add a matching pair first.')
        return update({
          [left]: encode(pairs[0]),
          [right]: encode(pairs[1]),
          ...(single ? {} : { target }),
        })
      },
    )
    const views = [...el.querySelectorAll('.reg-view')]
    function select() {
      const n = Math.max(...pairs.map((a) => a.length))
      selected = clamp(selected, 0, Math.max(0, n - 1))
      get('Pair').innerHTML = LabUI.options(
        n ? Array.from({ length: n }, (_, i) => [i, 'Pair ' + (i + 1)]) : [[0, 'No pairs']],
        selected,
      )
      for (let i = 0; i < 2; i++)
        for (let j = 0; j < 2; j++) {
          const field = get((j ? 'y' : 'x') + i),
            point = pairs[i][selected]
          field.value = point ? round(point[j]) : ''
          field.disabled = !point
          field.max = j ? imgs[i].shape.y : imgs[i].shape.x
        }
      q('[data-action=delete]').disabled = !n
      q('.reg-guide').textContent =
        (pairs[0].length > pairs[1].length
          ? 'Click the same feature on the target.'
          : pairs[0].length < pairs[1].length
            ? 'Click the same feature on the source.'
            : (n ? n + ' matched · ' : '') + 'Click a feature on each image to add a pair.') +
        ' Drag a marker to refine it. Shift-drag to pan. Zoom with the wheel.'
    }
    function draw() {
      get('zoom').textContent = Math.round(zoom * 100) + '%'
      views.forEach((v, i) => {
        const plane = v.firstElementChild
        const { x, y } = imgs[i].shape
        const scale = zoom * Math.min(v.clientWidth / x, v.clientHeight / y)
        Object.assign(plane.style, {
          width: x * scale + 'px',
          height: y * scale + 'px',
          left: v.clientWidth * 0.5 - centers[i][0] * x * scale + 'px',
          top: v.clientHeight * 0.5 - centers[i][1] * y * scale + 'px',
        })
        plane.lastElementChild.innerHTML = pairs[i]
          .map(
            ([a, b], k) =>
              '<span class="reg-dot ' +
              (selected === k ? 'is-current' : '') +
              '" data-index="' +
              k +
              '" style="left:' +
              (a / x) * 100 +
              '%;top:' +
              (b / y) * 100 +
              '%"><i></i><b>' +
              (k + 1) +
              '</b></span>',
          )
          .join('')
        v.classList.toggle('is-waiting', pairs[i].length < pairs[1 - i].length)
      })
      select()
    }
    async function load() {
      const n = ++version
      accept.disabled = true
      report('')
      imgs = [images[source], images[target]]
      try {
        const rows = await thumbnails(single ? [source] : [source, target], 930)
        if (!on() || n !== version) return
        views.forEach((v, i) => {
          v.querySelector('img').src = rows[i && !single ? 1 : 0].preview
        })
        draw()
        accept.disabled = false
      } catch (e) {
        if (on() && n === version) report(e.message)
      }
    }
    const save = () => store({ pairs, target })
    const setZoom = (z) => {
      zoom = clamp(z, 1, 16)
      if (zoom === 1)
        centers = [
          [0.5, 0.5],
          [0.5, 0.5],
        ]
      draw()
    }
    views.forEach((v, i) => {
      const coords = (e) => {
        const r = v.firstElementChild.getBoundingClientRect()
        const { x, y } = imgs[i].shape
        const a = (e.clientX - r.left) / r.width,
          b = (e.clientY - r.top) / r.height
        return [
          round(clamp(a * x, 0.5, x - 0.5)),
          round(clamp(b * y, 0.5, y - 0.5)),
          a >= 0 && a <= 1 && b >= 0 && b <= 1,
        ]
      }
      v.onpointerdown = (e) => {
        e.preventDefault()
        const [a, b, inside] = coords(e)
        if (e.shiftKey || e.button === 1)
          drag = { i, pan: true, center: [...centers[i]], x: e.clientX, y: e.clientY }
        else {
          if (e.button !== 0 || !inside) return
          const dot = e.target.closest('.reg-dot')
          if (!dot && pairs[i].length > pairs[1 - i].length) {
            report('Pick the matching point in the highlighted view first.')
            return
          }
          if (!dot && pairs[i].length >= 512) {
            report('Choose up to 512 pairs.')
            return
          }
          report('')
          save()
          if (dot) selected = +dot.dataset.index
          else {
            selected = pairs[i].length
            pairs[i].push([a, b])
          }
          drag = { i }
          draw()
        }
        v.setPointerCapture(e.pointerId)
      }
      v.onpointermove = (e) => {
        if (drag?.i !== i) return
        if (drag.pan) {
          const r = v.firstElementChild.getBoundingClientRect()
          centers[i] = [
            clamp(drag.center[0] - (e.clientX - drag.x) / r.width, 0, 1),
            clamp(drag.center[1] - (e.clientY - drag.y) / r.height, 0, 1),
          ]
        } else pairs[i][selected] = coords(e).slice(0, 2)
        draw()
      }
      v.onpointerup = v.onlostpointercapture = v.onpointercancel = () => (drag = null)
      v.onwheel = (e) => {
        e.preventDefault()
        const [a, b] = coords(e),
          shape = imgs[i].shape
        const size = clamp(zoom * Math.exp(-e.deltaY * 0.004), 1, 16)
        const delta = 1 - zoom / size
        centers[i] = [a / shape.x, b / shape.y].map((p, j) =>
          clamp(centers[i][j] + (p - centers[i][j]) * delta, 0, 1),
        )
        setZoom(size)
      }
    })
    el.onchange = (e) => {
      const k = e.target.dataset.reg
      if (!k) return
      if (k === 'Reference image') {
        save()
        target = +e.target.value
        pairs[0] = []
        pairs[1] = []
        setZoom(1)
        return load()
      }
      if (k === 'Pair') selected = +e.target.value
      if (/^[xy][01]$/.test(k)) {
        if (!e.target.checkValidity() || e.target.value === '') {
          e.target.reportValidity()
          return
        }
        save()
        pairs[+k[1]][selected][k[0] === 'x' ? 0 : 1] = +e.target.value
      }
      draw()
    }
    el.onclick = (e) => {
      const k = e.target.closest('button')?.dataset.action
      if (!k) return
      if (k === 'plus' || k === 'minus' || k === 'fit')
        return setZoom(k === 'fit' ? 1 : zoom * (k === 'plus' ? 1.5 : 1 / 1.5))
      if (k === 'undo') {
        const state = undo()
        if (!state) return
        ;[pairs[0], pairs[1]] = state.pairs
        if (target !== state.target) {
          target = state.target
          get('Reference image').value = target
          load()
        }
      }
      if (k === 'delete' || k === 'clear') {
        save()
        for (const a of pairs)
          if (k === 'delete') a.splice(selected, 1)
          else a.length = 0
      }
      draw()
    }
    el.addEventListener('resize', draw)
    draw()
    await load()
  }

  function initialPositions(params, imgs) {
    let cols = clamp(Math.trunc(params.across || Math.ceil(Math.sqrt(imgs.length))), 1, imgs.length)
    const rows = Math.ceil(imgs.length / cols),
      flow = params.order || 'Row-by-row'
    const ow = 1 - (params.overlap_x ?? 10) / 100,
      oh = 1 - (params.overlap_y ?? 10) / 100
    const calculated = imgs.map(({ shape }, i) => {
      const byCol = flow === 'Column-by-column' || flow === 'Snake by columns'
      let r = byCol ? i % rows : Math.floor(i / cols)
      let c = byCol ? Math.floor(i / rows) : i % cols
      if (flow === 'Snake by rows' && r % 2) c = cols - c - 1
      if (flow === 'Snake by columns' && c % 2) r = rows - r - 1
      return [round(c * imgs[0].shape.x * ow), round(r * imgs[0].shape.y * oh), 0]
    })
    const manual = points(params.positions || '')
    if (manual.length && manual.length !== imgs.length)
      throw Error('Use one position per tile, or clear the list to start with a grid.')
    return manual.length ? manual.map(([x, y, z = 0]) => [x, y, z]) : calculated
  }
  async function arrange(ui, { trial, source, images, thumbnails, update }) {
    const params = trial.params
    const indices = params.images?.trim()
      ? params.images
          .trim()
          .split(/[,\s]+/)
          .map((x) => Number(x) - 1)
      : images.map((_, i) => i)
    if (
      indices.length < 2 ||
      indices.length > 24 ||
      new Set(indices).size !== indices.length ||
      indices.some((k) => !Number.isInteger(k) || !images[k])
    )
      throw Error('Choose two to 24 different source images.')
    const selected = indices.map((i) => images[i])
    const useZ = selected[0].shape.z > 1 && trial.op !== 'registration.elastic_tiles'
    const elastic = trial.op === 'registration.elastic_tiles'
    const beginning = initialPositions(params, selected)
    let coords = structuredClone(beginning),
      zoom = 1,
      opacity = 0.72,
      scale = 1,
      ox = 0,
      oy = 0,
      chosen = 0,
      drag
    const { el, get, q, on, report, store, undo, accept } = modal(
      ui,
      'Arrange tiles',
      tools() +
        '<div class="reg-tiles"><div class="reg-mosaic" tabindex="0" role="application" aria-label="Tile layout. Drag to move tiles, or nudge a selected tile with arrow keys."></div>' +
        '<div class="reg-side lab-scroll"><h4>Tiles</h4>' +
        selected
          .map(
            (img, i) =>
              '<button type="button" class="reg-tile-btn" data-pick="' +
              i +
              '"><b>' +
              (i + 1) +
              '</b><span>' +
              esc(img.name) +
              '</span></button>',
          )
          .join('') +
        '<h4>Position in pixels</h4>' +
        field('x', 'X') +
        field('y', 'Y') +
        (useZ ? field('z', 'Z') : '') +
        '<label class="lab-field"><span>Preview opacity</span><input aria-label="Preview opacity" data-reg="opacity" type="range" min=".1" max="1" value=".72" step=".01"></label>' +
        (elastic
          ? ''
          : '<label class="lab-check"><input type="checkbox" data-reg="refine" ' +
            (params.refine ? 'checked' : '') +
            '>Refine overlap on apply</label>') +
        '</div></div>' +
        '<div class="lab-quiet reg-guide">Drag tiles to align them. Use the arrow keys to nudge, Shift for 10 pixels, or Shift-drag to pan. Fit shows the full layout.</div>',
      'Use positions',
      () => {
        const args = {
          images: indices.map((k) => k + 1).join(', '),
          positions: encode(coords.map((pos) => (useZ ? pos : pos.slice(0, 2)))),
        }
        if (elastic) args.layout = 'Coordinates'
        else args.refine = get('refine').checked
        return update(args, elastic ? trial.op : 'registration.tile_collection')
      },
    )
    const canvas = q('.reg-mosaic')
    const views = [
      ...selected.map(({ name }, i) => {
        const div = document.createElement('div')
        div.dataset.tile = i
        div.className = 'reg-tile'
        div.innerHTML = '<img draggable="false" alt="' + esc(name) + '"><b>' + (i + 1) + '</b>'
        canvas.append(div)
        return div
      }),
    ]
    function draw() {
      get('zoom').textContent = Math.round(zoom * 100) + '%'
      selected.forEach((v, i) => {
        const [x, y] = coords[i]
        const { x: w, y: h } = v.shape
        Object.assign(views[i].style, {
          left: ox + x * scale + 'px',
          top: oy + y * scale + 'px',
          width: w * scale + 'px',
          height: h * scale + 'px',
        })
        views[i].firstElementChild.style.opacity = opacity
        views[i].classList.toggle('is-current', chosen === i)
        q('[data-pick="' + i + '"]').classList.toggle('is-on', chosen === i)
      })
      for (const [j, k] of ['x', 'y', 'z'].entries()) if (get(k)) get(k).value = round(coords[chosen][j])
    }
    function fit() {
      const minX = Math.min(...coords.map((p) => p[0])),
        minY = Math.min(...coords.map((p) => p[1]))
      const maxX = Math.max(...coords.map((p, i) => p[0] + selected[i].shape.x))
      const maxY = Math.max(...coords.map((p, i) => p[1] + selected[i].shape.y))
      zoom = 1
      scale = Math.min(canvas.clientWidth / (maxX - minX), canvas.clientHeight / (maxY - minY)) * 0.86
      ox = (canvas.clientWidth - (maxX + minX) * scale) / 2
      oy = (canvas.clientHeight - (maxY + minY) * scale) / 2
      draw()
    }
    function magnify(ratio, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) {
      const value = clamp(zoom * ratio, 0.2, 35)
      scale *= value / zoom
      ox = x - ((x - ox) * value) / zoom
      oy = y - ((y - oy) * value) / zoom
      zoom = value
      draw()
    }
    canvas.onwheel = (e) => {
      e.preventDefault()
      const r = canvas.getBoundingClientRect()
      magnify(Math.exp(-e.deltaY * 0.004), e.clientX - r.left, e.clientY - r.top)
    }
    canvas.onpointerdown = (e) => {
      e.preventDefault()
      canvas.focus({ preventScroll: true })
      const tile = e.target.closest('[data-tile]')
      const pan = !tile || e.shiftKey || e.button === 1
      if (!pan) {
        chosen = +tile.dataset.tile
        store(coords)
      }
      drag = { pan, x: e.clientX, y: e.clientY, ox, oy, start: [...coords[chosen]] }
      canvas.setPointerCapture(e.pointerId)
      draw()
    }
    canvas.onpointermove = (e) => {
      if (!drag) return
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y
      if (drag.pan) {
        ox = drag.ox + dx
        oy = drag.oy + dy
      } else {
        const snap = e.altKey ? round : Math.round
        coords[chosen] = [snap(drag.start[0] + dx / scale), snap(drag.start[1] + dy / scale), drag.start[2]]
      }
      draw()
    }
    canvas.onpointerup = canvas.onlostpointercapture = canvas.onpointercancel = () => (drag = null)
    canvas.onkeydown = (e) => {
      const dx = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
      const dy = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
      if (!dx && !dy) return
      e.preventDefault()
      store(coords)
      coords[chosen][0] += dx * (e.shiftKey ? 10 : 1)
      coords[chosen][1] += dy * (e.shiftKey ? 10 : 1)
      draw()
    }
    el.onclick = (e) => {
      const choice = e.target.closest('[data-pick]')
      if (choice) {
        chosen = +choice.dataset.pick
        draw()
        canvas.focus({ preventScroll: true })
        return
      }
      const k = e.target.closest('button')?.dataset.action
      if (k === 'plus' || k === 'minus') magnify(k === 'plus' ? 1.5 : 1 / 1.5)
      if (k === 'fit') fit()
      if (k === 'undo') {
        coords = undo() || coords
        draw()
      }
      if (k === 'clear') {
        store(coords)
        coords = structuredClone(beginning)
        fit()
      }
    }
    get('opacity').oninput = (e) => {
      opacity = Number(e.target.value)
      draw()
    }
    el.onchange = (e) => {
      const k = ['x', 'y', 'z'].indexOf(e.target.dataset.reg)
      if (k < 0) return
      if (e.target.value === '' || !Number.isFinite(+e.target.value)) return draw()
      store(coords)
      coords[chosen][k] = clamp(+e.target.value, -16384, 16384)
      draw()
    }
    el.addEventListener('resize', fit)
    fit()
    accept.disabled = true
    try {
      const rows = await thumbnails(indices, 400)
      if (!on()) return
      rows.forEach((v, i) => (views[i].firstElementChild.src = v.preview))
      accept.disabled = false
    } catch (e) {
      if (on()) report(e.message)
    }
  }
  return { controls, pairOps, tileOps, match, arrange, textFile, exports }
})()
