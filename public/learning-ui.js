// Training and check strokes are ordinary named, plane-bound regions.
// Keep them editable in the recipe and in Fiji's ROI Manager.
const ImageLearning = (() => {
  const { button: b, options } = LabUI
  const training = ['segment.train_classifier', 'segment3d.train_classifier']
  const seeds = ['segment.random_walker', 'segment3d.random_walker_3d']
  const palette = ['#526bd5', '#f05c4c', '#23b280', '#f3ac30', '#a260d3', '#e4659a', '#26b7d0', '#beb854']
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi))
  const round = (v) => Math.round(v * 100) / 100
  const dims = (step) => (step.op.startsWith('segment3d') || step.params?.model === 'Voxel (3D)' ? 3 : 2)
  const restore = 'segment.restore_training'
  const grade = 'segment.assess'
  const format = (step) => [...training, ...seeds, grade].includes(step.op)
  const menu = (result) =>
    (result.classifiers || []).map(({ dimensions: d }) => [
      d === 2 ? 'classifier' : 'classifier3d',
      'Reuse training · ' + d + 'D feature set (.cftrain)',
    ])
  function controls(step, key) {
    if (step.op === restore && key === 'training') {
      return (
        '<div class="it-action">' +
        b(
          'loadTraining',
          'folder-open',
          step.params.training ? 'Replace training set' : 'Open training set',
          'Load numeric training data and settings from a .cftrain file',
          'border',
        ) +
        '<p class="lab-quiet">' +
        (step.params.training
          ? Math.ceil(step.params.training.length / 1024) + ' KB · training loaded'
          : 'Export a .cftrain file from a trained image. It includes labeled sample features.') +
        '</p></div>'
      )
    }
    return ''
  }
  function widget(step, models = []) {
    const model = models?.find((c) => c.dimensions === dims(step))
    const info =
      model &&
      !training.includes(step.op) &&
      !seeds.includes(step.op) &&
      [
        'segment.apply_classifier',
        'segment3d.apply_classifier',
        'segment.assess',
        'segment.uncertainty',
        'segment.classifier_info',
      ].includes(step.op)
        ? '<div class="lab-hint">' +
          model.dimensions +
          'D · ' +
          esc(model.classifier) +
          ' · ' +
          model.fitted +
          ' samples<br>' +
          model.classes.map(esc).join(' · ') +
          '</div>'
        : ''
    if (!format(step)) return info
    const label =
      step.op === grade ? 'Mark check regions' : seeds.includes(step.op) ? 'Paint seeds' : 'Paint classes'
    return (
      info +
      '<div class="it-action">' +
      b('learn', 'brush', label, 'Draw examples on the source pixels', 'border') +
      '<p class="lab-quiet">' +
      (step.op === grade
        ? 'Mark separate pixels to compare with predictions.'
        : seeds.includes(step.op)
          ? 'Mark initial seeds directly on the image.'
          : 'Mark examples and preview the classification. Use Check to set aside marks for evaluation.') +
      '</p></div>'
    )
  }
  function pick(update) {
    const reader = document.createElement('input')
    reader.type = 'file'
    reader.accept = '.cftrain,application/json'
    reader.onchange = async () => {
      try {
        const file = reader.files[0]
        if (!file) return
        if (file.size > 12 * 1024 ** 2) throw Error('Choose a training set up to 12 MB.')
        const data = JSON.parse(await file.text())
        if (data.format !== 'cellfolio.training.v1' || typeof data.values !== 'string')
          throw Error('Choose a .cftrain training set.')
        update({ training: JSON.stringify(data) })
      } catch (err) {
        toast(err.message)
      }
    }
    reader.click()
  }
  const btn = (id, icon, label, desc, cls = 'border') =>
    '<button type="button" class="' +
    cls +
    '" data-px="' +
    id +
    '" aria-label="' +
    esc(desc || label) +
    '" title="' +
    esc(desc || label) +
    '">' +
    (icon ? ico(icon) : '') +
    esc(label) +
    '</button>'
  function layout(image, isGrade, seeding) {
    const pos = [
      ['z', 'Slice'],
      ['t', 'Frame'],
    ]
      .filter(([a]) => image.shape[a] > 1)
      .map(
        ([a, label]) =>
          '<label class="lab-row"><span>' +
          label +
          '</span><input type="number" step="1" min="1" max="' +
          image.shape[a] +
          '" aria-label="' +
          label +
          '" data-px="' +
          a +
          '"></label>',
      )
      .join('')
    return (
      '<div class="learn-editor"><div class="lab-row lab-wrap learn-bar">' +
      btn('paint', 'brush', 'Brush') +
      btn('erase', 'eraser', 'Erase', 'Remove a stroke') +
      '<label class="lab-row"><span>Size</span><input type="range" min="1" max="60" step="1" value="6" aria-label="Brush size" data-px="width"><span data-px="size"></span></label>' +
      '<div class="spacer"></div>' +
      btn('minus', 'minus', '', 'Zoom out') +
      btn('fit', 'maximize', 'Fit') +
      btn('plus', 'plus', '', 'Zoom in') +
      btn('undo', 'undo-2', 'Undo') +
      btn('redo', 'redo-2', '', 'Redo') +
      '</div><div class="learn-main"><div class="learn-left"><div class="learn-view"><canvas tabindex="0" role="application" aria-label="Mark examples on the image. Number keys select classes. Alt-click removes a mark."></canvas><div class="learn-progress" aria-live="polite">Loading…</div></div>' +
      '<div class="lab-row lab-wrap learn-controls">' +
      pos +
      '<label class="lab-check"><input type="checkbox" data-px="marks" checked>Marks</label><div class="spacer"></div>' +
      (seeding
        ? ''
        : '<label class="lab-row learn-show"><span>Preview</span><select data-px="display" aria-label="Preview mode">' +
          options(
            [
              ['image', 'Source'],
              ['overlay', 'Class overlay'],
              ['uncertainty', 'Uncertainty'],
              ['compare', 'Check results'],
            ],
            'image',
          ) +
          '</select></label>') +
      '</div><div class="lab-quiet learn-instructions">Paint a few examples of each class. Press 1–9 to switch classes, Alt-click to remove a stroke and Shift-drag to pan.</div></div>' +
      '<div class="learn-side lab-scroll"><div class="lab-row"><h4>Classes</h4><div class="spacer"></div>' +
      (isGrade ? '' : btn('create', 'plus', 'Add', 'Add class')) +
      '</div>' +
      '<div class="learn-classes"></div>' +
      (isGrade
        ? ''
        : '<div class="lab-row learn-title"><input type="color" aria-label="Class color" data-px="color"><input type="text" aria-label="Class name" maxlength="80" data-px="name">' +
          btn('delete', 'trash-2', '', 'Delete empty class') +
          '</div>') +
      '<div class="lab-row"><h4>Marks</h4><div class="spacer"></div>' +
      btn('clear', 'rotate-ccw', 'Clear class', 'Clear marks of this class and type', 'lab-link') +
      '</div>' +
      (seeding || isGrade
        ? ''
        : '<div class="lab-switch">' +
          btn('train', null, 'Train', '', '') +
          btn('check', null, 'Check', '', '') +
          '</div>') +
      '<p class="lab-quiet" data-px="hint"></p>' +
      '<div class="learn-list lab-scroll" data-px="list"></div>' +
      (seeding
        ? ''
        : '<div class="learn-actions">' +
          btn(
            'preview',
            'scan',
            isGrade ? 'Check predictions' : 'Train & preview',
            'Run a preview on this image',
            'primary',
          ) +
          '</div><div data-px="results" class="learn-results"></div>') +
      '</div></div></div>'
    )
  }
  const parse = (name) => /^(class|check):\s*(.+)$/i.exec(name || '')
  const pointDistance = (x, y, [a, b], [c, d]) => {
    const dx = c - a,
      dy = d - b
    const f = clamp(((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1), 0, 1)
    return Math.hypot(x - a - dx * f, y - b - dy * f)
  }
  function shape(roi) {
    if (roi.type === 'line')
      return [
        [roi.x1, roi.y1],
        [roi.x2, roi.y2],
      ]
    return roi.points || []
  }
  function mark(ctx, r, c, checking, scale, index) {
    const pts = shape(r)
    ctx.save()
    ctx.strokeStyle = c
    ctx.fillStyle = c
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.lineWidth = r.width || 1
    ctx.globalAlpha = 0.87
    ctx.beginPath()
    if (r.type === 'point') {
      for (const [x, y] of pts) {
        ctx.moveTo(x, y)
        ctx.arc(x, y, Math.max(1, 2.5 / scale), 0, Math.PI * 2)
      }
      ctx.fill()
    } else if (['rect', 'oval'].includes(r.type)) {
      if (r.type === 'rect') ctx.rect(r.x, r.y, r.w, r.h)
      else ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, 2 * Math.PI)
      ctx.globalAlpha = 0.47
      ctx.fill()
      ctx.globalAlpha = 1
      ctx.stroke()
    } else if (pts.length) {
      ctx.moveTo(...pts[0])
      if (pts.length === 1) ctx.lineTo(...pts[0])
      for (const pt of pts.slice(1)) ctx.lineTo(...pt)
      if (!['polyline', 'line'].includes(r.type)) {
        ctx.closePath()
        ctx.fill()
      }
      ctx.stroke()
      if (checking) {
        ctx.strokeStyle = '#fff'
        ctx.setLineDash([3 / scale, 4 / scale])
        ctx.lineWidth = Math.min((r.width || 1) * 0.36, 2 / scale)
        ctx.stroke()
      }
    }
    if (index != null && checking && pts.length) {
      const [x, y] = pts[0]
      ctx.translate(x, y)
      ctx.scale(1 / scale, 1 / scale)
      ctx.fillStyle = '#fff'
      ctx.strokeStyle = '#11182c'
      ctx.font = '600 10px system-ui'
      ctx.lineWidth = 2
      ctx.setLineDash([])
      ctx.strokeText('✓', 4, -4)
      ctx.fillText('✓', 4, -4)
    }
    ctx.restore()
  }

  async function editor(ui, { step, image, models, regions, shown, run, update }) {
    const { x: w, y: h, z: depth, t: frames } = image.shape
    const isGrade = step.op === grade,
      seeding = seeds.includes(step.op)
    const dim = dims(step)
    const model = models?.find((c) => c.dimensions === dim)
    if (isGrade && !model) throw Error('Apply a matching classifier training step first.')
    const colors = (step.params.class_colors || '').split(/[;,]/).map((s) => s.trim())
    const classes = (
      isGrade
        ? model.classes
        : (step.params.classes || 'background,foreground')
            .split(/[,;]/)
            .map((s) => s.trim())
            .filter(Boolean)
    ).map((name, i) => ({
      name,
      color: isGrade
        ? model.colors[i]
        : /^#[a-f0-9]{6}$/i.test(colors[i])
          ? colors[i]
          : palette[i % palette.length],
    }))
    if (classes.length < 2 || classes.length > 32)
      throw Error('Choose 2–32 classes before using the brush.')
    const other = [],
      marks = []
    regions.forEach((r, i) => {
      const actual = r.regionIndex != null ? shown[step.rois ? r.regionIndex : i] || shown[i] || r : r
      const x = parse(r.name || actual.name)
      const k = x ? classes.findIndex((c) => c.name.toLowerCase() === x[2].trim().toLowerCase()) : -1
      const check = x?.[1].toLowerCase() === 'check'
      if (
        k < 0 ||
        (isGrade && !check) ||
        (seeding && check) ||
        !['polyline', 'line', 'point', 'oval', 'rect', 'polygon', 'freehand'].includes(actual.type)
      )
        other.push(r)
      else marks.push({ k, check, roi: structuredClone(actual), record: structuredClone(r) })
    })
    let checking = isGrade,
      selected = isGrade ? 0 : 1,
      brush = 6,
      erase = false,
      drag,
      cursor,
      source,
      overlay,
      slide = 'image',
      version = 0,
      zoom = 1,
      center = [w / 2, h / 2],
      view = {},
      busy = false
    const pos = { c: image.display.c, z: image.display.z, t: image.display.t }
    const guide = [],
      redo = []
    function data() {
      const names = classes.map((c) => c.name.trim())
      if (
        names.some((v) => !v || /[,;\r\n]/.test(v) || /^(check|class):/i.test(v)) ||
        new Set(names.map((s) => s.toLowerCase())).size !== names.length
      )
        throw Error('Use different, non-empty class names without commas or prefixes.')
      if (other.length + marks.length > 1000) throw Error('Limit this image to 1,000 regions.')
      const rois = other.concat(
        marks.map((m) => ({
          ...m.record,
          name: (m.check ? 'check:' : 'class:') + names[m.k],
          color: classes[m.k].color,
        })),
      )
      const params = isGrade
        ? {}
        : {
            classes: names.join(','),
            ...(!seeding ? { class_colors: classes.map((c) => c.color).join(',') } : {}),
          }
      return { rois, params, position: { ...pos } }
    }
    ui.overlay(
      isGrade
        ? 'Mark check regions'
        : seeding
          ? 'Paint seeds'
          : dim === 3
            ? 'Train a voxel classifier'
            : 'Train a pixel classifier',
      layout(image, isGrade, seeding),
      'Use marks',
      () => {
        if (busy) throw Error('Wait for the preview to finish.')
        return update(data())
      },
    )
    const root = ui.query('.learn-editor')
    const q = (k) => root.querySelector('[data-px="' + k + '"]')
    const canvas = root.querySelector('canvas'),
      viewer = canvas.parentElement,
      notice = root.querySelector('.learn-progress')
    const error = root.closest('form').querySelector('.lab-error')
    const accept = root.closest('form').querySelector('[type=submit]')
    const report = (s) => (error.textContent = s)
    const on = () => root.isConnected && ui.alive()
    const visible = (m) =>
      ['t', 'z'].every((a) => m.roi.position?.[a] == null || m.roi.position[a] === pos[a])
    const setBusy = (value, label) => {
      busy = value
      notice.textContent = label || ''
      notice.hidden = !value
      accept.disabled = value
      if (q('preview')) q('preview').disabled = value
    }
    function sync() {
      root.querySelector('.learn-classes').innerHTML = classes
        .map((c, i) => {
          const count = marks.filter((m) => m.k === i && m.check === checking).length
          return (
            '<button type="button" class="' +
            (i === selected ? 'is-on' : '') +
            '" data-class="' +
            i +
            '" title="' +
            esc(c.name) +
            '"><i style="background:' +
            c.color +
            '"></i><span>' +
            esc(c.name) +
            '</span><b>' +
            count +
            '</b></button>'
          )
        })
        .join('')
      if (!isGrade) {
        q('color').value = classes[selected].color
        q('name').value = classes[selected].name
        q('delete').disabled = classes.length <= 2 || marks.some((m) => m.k === selected)
        q('create').disabled = classes.length >= 32
      }
      q('paint').classList.toggle('is-on', !erase)
      q('erase').classList.toggle('is-on', erase)
      q('train')?.classList.toggle('is-on', !checking)
      q('check')?.classList.toggle('is-on', checking)
      if (q('preview')) {
        const label = checking ? 'Check predictions' : 'Train & preview'
        q('preview').lastChild.textContent = label
        q('preview').setAttribute('aria-label', label)
      }
      q('undo').disabled = !guide.length
      q('redo').disabled = !redo.length
      q('size').textContent = brush + ' px'
      for (const a of ['z', 't']) if (q(a)) q(a).value = pos[a] + 1
      q('hint').textContent = checking
        ? 'Set aside marks for evaluation. Dotted white lines show checks.'
        : seeding
          ? 'Place a seed in each region.'
          : 'Label varied examples of each class. Later marks take priority where they meet.'
      let n = 0
      q('list').innerHTML = marks
        .map((m, i) => {
          if (m.k !== selected || m.check !== checking) return ''
          const z = m.roi.position?.z ?? pos.z,
            t = m.roi.position?.t ?? pos.t
          return (
            '<div class="lab-row"><button type="button" data-jump="' +
            i +
            '">' +
            (checking ? 'Check ' : 'Mark ') +
            ++n +
            (depth > 1 ? ' · Z ' + (z + 1) : '') +
            (frames > 1 ? ' · T ' + (t + 1) : '') +
            '</button><button type="button" data-drop="' +
            i +
            '" title="Remove this mark" aria-label="Remove mark ' +
            n +
            '">×</button></div>'
          )
        })
        .join('')
      q('clear').disabled = n === 0
      paint()
    }
    function paint() {
      const ctx = canvas.getContext('2d')
      const ratio = clamp(devicePixelRatio || 1, 1, 2.5),
        width = viewer.clientWidth,
        height = viewer.clientHeight
      if (!width || !height) return
      if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
        canvas.width = Math.round(width * ratio)
        canvas.height = Math.round(height * ratio)
      }
      const scale = zoom * Math.min(width / w, height / h) * 0.96
      view = { scale, x: width / 2 - center[0] * scale, y: height / 2 - center[1] * scale }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.clearRect(0, 0, width, height)
      const img = overlay || source
      if (!img) return
      ctx.translate(view.x, view.y)
      ctx.scale(scale, scale)
      ctx.imageSmoothingEnabled = scale < 5
      ctx.drawImage(img, 0, 0, w, h)
      if (q('marks').checked)
        marks.forEach((m, i) => {
          if (visible(m)) mark(ctx, m.roi, classes[m.k].color, m.check, scale, i)
        })
      if (drag?.roi) mark(ctx, drag.roi, classes[selected].color, checking, scale)
      if (cursor && !busy) {
        ctx.beginPath()
        ctx.arc(cursor.x, cursor.y, brush / 2, 0, Math.PI * 2)
        ctx.lineWidth = 3 / scale
        ctx.strokeStyle = '#252d42'
        ctx.stroke()
        ctx.lineWidth = 1.5 / scale
        ctx.strokeStyle = erase ? 'white' : classes[selected].color
        ctx.stroke()
      }
    }
    function invalidate() {
      overlay = null
      slide = 'image'
      version++
      if (q('display')) q('display').value = slide
      if (q('results')) q('results').textContent = ''
      report('')
      setBusy(false)
    }
    const snap = () => ({ classes: structuredClone(classes), marks: [...marks], checking, selected })
    function save() {
      guide.push(snap())
      if (guide.length > 80) guide.shift()
      redo.length = 0
      invalidate()
    }
    function history(stack, alt) {
      if (!stack.length) return
      alt.push(snap())
      const state = stack.pop()
      classes.splice(0, classes.length, ...state.classes)
      marks.splice(0, marks.length, ...state.marks)
      selected = state.selected
      checking = state.checking
      invalidate()
      sync()
    }
    function status(d) {
      const model = d.classifiers?.find((m) => m.dimensions === dim)
      const score = d.tables?.find((t) => t.name === 'Classifier checks')?.rows?.[0]
      const uncert = d.tables?.find((t) => t.name === 'Prediction uncertainty')?.rows?.[0]
      if (score) {
        const byClass = d.tables.find((t) => t.name === 'Classifier by class')?.rows || []
        return (
          '<strong>' +
          score[1] +
          ' / ' +
          score[0] +
          ' check pixels matched</strong><span>Overlap excluded · ' +
          score[4] +
          ' training, ' +
          score[5] +
          ' conflicting</span>' +
          byClass
            .map(
              (r) => '<span>' + esc(r[0]) + ' · F1 ' + (r[6] != null ? r[6].toFixed(3) : '—') + '</span>',
            )
            .join('')
        )
      }
      if (uncert)
        return (
          '<strong>' +
          Math.round(100 * uncert[6]) +
          '% flagged</strong><span>Normalized entropy ≥ 0.5. Review the brighter pixels.</span>'
        )
      if (model)
        return (
          '<strong>' +
          esc(model.classifier) +
          ' · ' +
          model.fitted +
          ' samples</strong><span>' +
          model.features +
          ' features' +
          (Number.isFinite(model.accuracy)
            ? ' · ' + Math.round(model.accuracy * 100) + '% ' + esc(model.estimate)
            : '') +
          '</span><span>Check separate images to evaluate generalization.</span>'
        )
      return ''
    }
    async function preview(next = 'image') {
      const id = ++version
      setBusy(
        true,
        next === 'image' ? 'Reading plane…' : next === 'compare' ? 'Checking marks…' : 'Computing preview…',
      )
      report('')
      try {
        const result = await run(data(), next)
        if (id !== version || !on()) return
        const image = new Image()
        image.src = result.preview
        await image.decode()
        if (id !== version || !on()) return
        slide = next
        if (next === 'image') {
          source = image
          overlay = null
        } else overlay = image
        if (q('display')) q('display').value = next
        if (q('results')) q('results').innerHTML = next === 'image' ? '' : status(result)
        sync()
      } catch (err) {
        if (id === version && on()) {
          if (q('display')) q('display').value = slide
          report(err.message)
        }
      } finally {
        if (id === version && on()) setBusy(false)
      }
    }
    function resize(z, x, y) {
      const n = clamp(z, 1, 40)
      center =
        n === 1
          ? [w / 2, h / 2]
          : [x, y].map((p, i) => clamp(center[i] + (p - center[i]) * (1 - zoom / n), 0, i ? h : w))
      zoom = n
      paint()
    }
    function coords(e) {
      const r = canvas.getBoundingClientRect()
      const x = (e.clientX - r.left - view.x) / view.scale,
        y = (e.clientY - r.top - view.y) / view.scale
      return {
        x: round(clamp(x, 0.5, w - 0.5)),
        y: round(clamp(y, 0.5, h - 0.5)),
        inside: x >= 0 && x < w && y >= 0 && y < h,
      }
    }
    function remove(x, y) {
      for (let i = marks.length - 1; i >= 0; i--) {
        const m = marks[i]
        if (!visible(m)) continue
        const pts = shape(m.roi),
          r = m.roi
        if (
          (!pts.length && x >= r.x && y >= r.y && x <= r.x + r.w && y <= r.y + r.h) ||
          pts.some(
            (p, j) =>
              pointDistance(x, y, p, pts[Math.max(j - 1, 0)]) <=
              Math.max(7 / view.scale, (r.width || 2) / 2),
          )
        ) {
          save()
          marks.splice(i, 1)
          selected = m.k
          checking = m.check
          sync()
          break
        }
      }
    }

    canvas.onpointerdown = (e) => {
      if (busy || !source || drag) return
      e.preventDefault()
      canvas.focus({ preventScroll: true })
      const { x, y, inside } = coords(e)
      if (e.shiftKey || e.button === 1) drag = { center: [...center], x: e.clientX, y: e.clientY }
      else {
        if (!inside || e.button !== 0) return
        if (erase || e.altKey) return remove(x, y)
        q('marks').checked = true
        drag = {
          roi: { type: 'polyline', points: [[x, y]], width: brush, position: { ...pos }, axes: 'zt' },
        }
      }
      canvas.setPointerCapture(e.pointerId)
      paint()
    }
    canvas.onpointermove = (e) => {
      cursor = coords(e)
      if (drag?.center)
        center = [
          clamp(drag.center[0] - (e.clientX - drag.x) / view.scale, 0, w),
          clamp(drag.center[1] - (e.clientY - drag.y) / view.scale, 0, h),
        ]
      if (drag?.roi) {
        const points = drag.roi.points,
          [x, y] = points.at(-1)
        if (points.length < 12000 && Math.hypot(x - cursor.x, y - cursor.y) > 0.4)
          points.push([cursor.x, cursor.y])
      }
      paint()
    }
    canvas.onpointerleave = () => {
      cursor = null
      paint()
    }
    canvas.onpointerup =
      canvas.onlostpointercapture =
      canvas.onpointercancel =
        (e) => {
          if (!drag) return
          const { roi } = drag
          drag = null
          if (roi && e.type !== 'pointercancel') {
            if (other.length + marks.length >= 1000) {
              report('Up to 1,000 regions can be stored in this set.')
              return
            }
            if (roi.points.length === 1) {
              const [x, y] = roi.points[0]
              if (brush === 1) {
                roi.type = 'point'
                delete roi.width
              } else {
                const a = clamp(x - brush / 2, 0, w),
                  b = clamp(y - brush / 2, 0, h)
                Object.assign(roi, {
                  type: 'oval',
                  x: a,
                  y: b,
                  w: Math.min(w, x + brush / 2) - a,
                  h: Math.min(h, y + brush / 2) - b,
                })
                delete roi.width
                delete roi.points
              }
            }
            save()
            marks.push({ roi, record: roi, k: selected, check: checking })
            sync()
            q('list').scrollTop = q('list').scrollHeight
          } else paint()
        }
    canvas.onwheel = (e) => {
      e.preventDefault()
      const { x, y } = coords(e)
      resize(zoom * Math.exp(-e.deltaY * 0.004), x, y)
    }
    q('width').oninput = (e) => {
      brush = +e.target.value
      q('size').textContent = brush + ' px'
      paint()
    }
    root.onchange = (e) => {
      const k = e.target.dataset.px
      if (k === 'display') return preview(e.target.value)
      if (k === 't' || k === 'z') {
        if (!e.target.checkValidity() || e.target.value === '') {
          sync()
          return
        }
        pos[k] = +e.target.value - 1
        invalidate()
        source = null
        sync()
        return preview()
      }
      if (k === 'color' || k === 'name') {
        const value = e.target.value.trim()
        if (
          k === 'name' &&
          (!value ||
            /[,;\r\n]/.test(value) ||
            /^(check|class):/i.test(value) ||
            classes.some((v, i) => i !== selected && v.name.toLowerCase() === value.toLowerCase()))
        ) {
          report('Class names must be distinct and cannot have commas or reserved prefixes.')
          sync()
          return
        }
        save()
        classes[selected][k] = value
      }
      sync()
    }
    function pickClass(k) {
      selected = k
      erase = false
      sync()
    }
    root.onclick = (e) => {
      const target = e.target.closest('button')
      if (!target) return
      const { px: k, drop, jump } = target.dataset
      if (target.dataset.class != null) return pickClass(+target.dataset.class)
      if (k === 'preview') return preview(isGrade || checking ? 'compare' : 'overlay')
      if (k === 'fit' || k === 'minus' || k === 'plus')
        return resize(k === 'fit' ? 1 : zoom * (k === 'plus' ? 1.5 : 1 / 1.5), ...center)
      if (k === 'undo') return history(guide, redo)
      if (k === 'redo') return history(redo, guide)
      if (k === 'erase' || k === 'paint') erase = k === 'erase'
      if (k === 'train' || k === 'check') checking = k === 'check'
      if (k === 'create') {
        save()
        let n = classes.length + 1
        while (classes.some((c) => c.name.toLowerCase() === 'class ' + n)) n++
        classes.push({ name: 'Class ' + n, color: palette[classes.length % palette.length] })
        selected = classes.length - 1
        sync()
        q('name').focus()
        q('name').select()
      }
      if (k === 'delete') {
        save()
        classes.splice(selected, 1)
        for (let i = 0; i < marks.length; i++)
          if (marks[i].k > selected) marks[i] = { ...marks[i], k: marks[i].k - 1 }
        selected = Math.min(selected, classes.length - 1)
      }
      if (k === 'clear') {
        save()
        for (let i = marks.length - 1; i >= 0; i--)
          if (marks[i].k === selected && marks[i].check === checking) marks.splice(i, 1)
      }
      if (drop != null) {
        save()
        marks.splice(+drop, 1)
      }
      if (jump != null) {
        const { roi } = marks[+jump],
          p = shape(roi)[0] || [roi.x + roi.w / 2, roi.y + roi.h / 2]
        zoom = Math.max(2, zoom)
        center = p
        if (!visible(marks[+jump])) {
          for (const a of ['z', 't']) pos[a] = roi.position?.[a] ?? pos[a]
          invalidate()
          source = null
          sync()
          return preview()
        }
      }
      sync()
    }
    root.onkeydown = (e) => {
      if (e.target.matches('select,input[type=text],input[type=number]') || drag) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) history(redo, guide)
        else history(guide, redo)
      }
      if (/^[1-9]$/.test(e.key) && +e.key <= classes.length && !e.metaKey && !e.ctrlKey) {
        e.preventDefault()
        pickClass(+e.key - 1)
      }
    }
    const observer = new ResizeObserver(() => {
      if (!on()) observer.disconnect()
      else paint()
    })
    observer.observe(viewer)
    sync()
    canvas.focus({ preventScroll: true })
    await preview()
  }
  return { menu, widget, controls, pick, editor, training, format, grade, dims }
})()
