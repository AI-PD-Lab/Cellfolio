const BranchUI = (() => {
  const R = Routes,
    B = BranchArrows
  const cap = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
  function handles(o, g, knob, result) {
    const f = g.r.branch,
      all = f.arms.every((v) => v.target)
    const start = R.world(o, g.a),
      end = R.world(o, g.b)
    if (!all) {
      const x = R.point(start, end, [1 + 20 / Math.max(1, scale * Math.hypot(o.w, o.h)), 0])
      result.push(
        '<path d="M' +
          end.join(' ') +
          'L' +
          x.join(' ') +
          '" fill="none" stroke="#9785d7" stroke-width="' +
          1.4 / scale +
          '" stroke-dasharray="' +
          3 / scale +
          ' ' +
          2 / scale +
          '" pointer-events="none"/>',
      )
      knob(
        'base',
        R.point(g.a, g.b, [1 + 20 / Math.max(1, scale * Math.hypot(o.w, o.h)), 0]),
        '#9482d7',
        'Drag to scale and turn the free branches',
        4.6,
      )
    }
    knob(
      'start',
      g.a,
      o.from ? '#118c86' : '#6747dc',
      'Drag the trunk to an object. Option keeps it free.',
      5.8,
      !!o.from,
    )
    knob('split', g.pivot, '#c27b17', 'Slide the fork along its axis', 5.5, true)
    for (const [i, v] of f.arms.entries()) {
      knob(
        'arm:' + i,
        g.parts[i + 1].b,
        v.target ? '#118c86' : '#6747dc',
        'Branch ' + (i + 1) + ' · Drag onto an object. Hold Option to leave it free.',
        5.8,
        !!v.target,
      )
    }
    return result.join('')
  }
  function move(o, orig, type, i, p, event) {
    const route = clone(orig.route),
      f = route.branch,
      v = f.arms[i]
    const [a, b] = R.ends(orig),
      free = event.altKey || event.metaKey || event.ctrlKey
    const c = R.along(a, b, p)
    if (type === 'arm') {
      const hit = routeTarget(...p, o.from, free)
      if (hit) {
        v.target = hit.id
        v.anchor = hit.anchor
      } else {
        delete v.target
        delete v.anchor
      }
      v.at = event.shiftKey ? [1, c[1]] : c
      routeHover = hit
    } else if (type === 'split') {
      f.split = cap(c[0], 0.01, 0.99)
    } else if (type === 'start') {
      const hit = routeTarget(...p, o.id, free)
      if (hit && f.arms.every((v) => v.target !== hit.id)) {
        o.from = hit.id
        route.startAnchor = hit.anchor
        routeHover = hit
      } else {
        delete o.from
        routeHover = null
      }
      if (Math.hypot(p[0] - b[0], p[1] - b[1]) >= 2) R.endpoints(o, p, b)
    } else if (type === 'base') {
      const len = Math.max(2, Math.hypot(p[0] - a[0], p[1] - a[1]) - 20 / scale)
      let angle = Math.atan2(p[1] - a[1], p[0] - a[0])
      if (event.shiftKey) angle = (Math.round(angle / (Math.PI / 4)) * Math.PI) / 4
      R.endpoints(o, a, [a[0] + Math.cos(angle) * len, a[1] + Math.sin(angle) * len])
    } else if (type === 'label' || type === 'armLabel') {
      const t = R.trace(orig),
        slot = type === 'label' ? route : v
      const { labelAt, labelOffset } = R.project(orig, p, t.parts[type === 'label' ? 0 : i + 1])
      slot.labelAt = labelAt
      slot.labelOffset = event.shiftKey ? 0 : labelOffset
    }
    o.route = route
  }
  function finish(r) {
    if (dialog.open) dialog.close()
    mode = 'select'
    toolbar()
    change(() => {
      doc = r.doc
      sel = r.selection
    })
  }
  function release() {
    try {
      finish(engine.author.edit(doc, [{ op: 'branch', ids: sel, options: { action: 'release' } }]))
    } catch (e) {
      toast(e.message)
    }
  }
  const title = (v) => String(v)[0].toUpperCase() + String(v).slice(1)
  const label = (k, name, body) => '<label for="br-' + k + '">' + esc(name) + body + '</label>'
  const select = (k, name, list, value) =>
    label(
      k,
      name,
      '<select id="br-' +
        k +
        '" data-br="' +
        k +
        '">' +
        (Array.isArray(list) ? list.map((v) => [v, title(v)]) : Object.entries(list))
          .map(
            ([key, text]) =>
              '<option value="' +
              esc(key) +
              '"' +
              (key === value ? ' selected' : '') +
              '>' +
              esc(text) +
              '</option>',
          )
          .join('') +
        '</select>',
    )
  const field = (k, name, v, type = 'text', lo = 0, hi = 100, step = 'any') =>
    label(
      k,
      name,
      '<input type="' +
        type +
        '" id="br-' +
        k +
        '" data-br="' +
        k +
        '" ' +
        (type === 'number'
          ? 'required min="' + lo + '" max="' + hi + '" step="' + step + '"'
          : type === 'text'
            ? 'maxlength="200"'
            : '') +
        ' value="' +
        esc(v) +
        '">',
    )
  const pair = (a, b) => '<div class="br-pair">' + a + b + '</div>'
  const tag = (k, name, selected = false, prefix = '') =>
    '<button type="button" class="br-tag' +
    (selected ? ' on' : '') +
    '" data-br-action="' +
    k +
    '" aria-pressed="' +
    selected +
    '">' +
    prefix +
    esc(name) +
    '</button>'
  const diagram = (style) => {
    const sample = {
      x: 0,
      y: 0,
      w: 33,
      h: 0,
      rot: 0,
      kind: 'arrow',
      color: '#6350bd',
      weight: 1.15,
      route: { round: 4, branch: B.validate({ style, span: 0.78 }) },
    }
    return '<svg viewBox="-4 -18 41 36" aria-hidden="true">' + R.draw(sample, false) + '</svg>'
  }
  function open() {
    try {
      editor()
    } catch (error) {
      toast(error.message)
    }
  }
  function editor() {
    const list = sel.map((k) => doc.things.find((o) => o.id === k)).filter(Boolean)
    const orig = list.length === 1 && R.line(list[0]) && !list[0].brush ? list[0] : null
    if (orig?.locked) throw Error('Unlock this connector to edit it.')
    const selected = list.length >= 3 && list.length <= 33 && !list.some(R.line)
    const initial = orig?.route?.branch
      ? clone(orig)
      : engine.author
          .edit(doc, [
            {
              op: 'branch',
              ids: orig || selected ? list.map((o) => o.id) : [],
              options: { action: orig ? 'convert' : 'insert' },
            },
          ])
          .doc.things.find((o) => (orig ? o.id === orig.id : !doc.things.some((v) => v.id === o.id)))
    let model = clone(initial),
      tab = 'fork',
      slot = 0,
      frame = false,
      cache = null
    const locations = doc.things.filter((o) => !R.line(o) && !o.hidden)
    const targets = Object.fromEntries([
      ['', 'Free endpoint'],
      ...locations.map((o, j) => [o.id, j + 1 + ' · ' + engine.author.layerInfo(o).name.slice(0, 55)]),
    ])
    const anchors = {
      auto: 'Automatic',
      center: 'Center',
      left: 'Left',
      right: 'Right',
      top: 'Top',
      bottom: 'Bottom',
    }
    const tipMap = Object.fromEntries(R.tips.map((v) => [v, title(v)]))
    const patterns = {
      solid: 'Solid',
      dash: 'Dashed',
      dots: 'Dotted',
      'dash-dot': 'Dash and dot',
      long: 'Long dash',
    }
    modal(
      orig ? 'Edit branching arrow' : 'Branching arrow',
      '<div class="br-ui"><div class="br-main"><div class="br-hd"><strong id="br-summary"></strong><button type="button" id="br-fit" data-br-action="view"></button></div><div id="br-scene"></div><div id="br-styles"></div><p>Drag a gold fork or a branch end on the canvas. Green ends follow their layers. Hold Option or Alt to detach.</p></div><div class="br-side"><div id="br-nav"></div><div id="br-fields"></div></div></div>' +
        '<div class="br-foot"><button type="button" data-br-action="reset">Reset</button><span id="br-error" role="alert"></span><button type="button" data-a="close">Cancel</button><button type="submit" class="primary">' +
        (orig ? 'Apply changes' : 'Add arrow') +
        '</button></div>',
    )
    const q = (k) => $('#br-' + k)
    const form = dialog.querySelector('form')
    function setError(text = '') {
      q('error').textContent = text
      form.querySelector('button.primary').disabled = !!text
    }
    function refresh() {
      try {
        const o = clone(model)
        o.route = R.validate(o.route)
        B.update(o, new Map(doc.things.map((v) => [v.id, v])))
        const f = o.route.branch
        const inputs = new Set([o.from, ...f.arms.map((v) => v.target)])
        const section = frame
          ? doc.things.filter((v) => v !== orig)
          : doc.things.filter((v) => inputs.has(v.id) && !v.hidden)
        const scope = { ...doc, things: [...section, o] }
        const margin = Math.max(36, (o.weight || 3) * 7 * (o.route.tipScale || 1))
        const box = frame ? { x: 0, y: 0, w: doc.w, h: doc.h } : geo.box(scope.things)
        q('scene').innerHTML = miniSvg(scope)
        const svg = q('scene').querySelector('svg')
        svg.setAttribute(
          'viewBox',
          [box.x - margin, box.y - margin, box.w + 2 * margin, box.h + 2 * margin].join(' '),
        )
        svg.querySelector(':scope > rect:first-child')?.remove()
        q('scene').style.background = doc.paper || '#ffffff'
        const info = B.worldInfo(o)
        q('summary').textContent =
          f.arms.length +
          ' branches · ' +
          (f.arms.filter((v) => v.target).length + Number(!!o.from)) +
          ' linked ends'
        q('fit').textContent = frame ? 'Focus arrow' : 'View page'
        if (tab === 'ends') {
          const point = info.branches[slot].point
          const ns = 'http://www.w3.org/2000/svg'
          const circle = document.createElementNS(ns, 'circle')
          for (const [k, v] of Object.entries({
            cx: point[0],
            cy: point[1],
            r: Math.max(7, (box.w + box.h) * 0.013),
            fill: 'none',
            stroke: '#6747dc',
            'stroke-width': 2,
            'vector-effect': 'non-scaling-stroke',
          }))
            circle.setAttribute(k, v)
          svg.append(circle)
        }
        cache = o
        setError()
      } catch (e) {
        cache = null
        setError(e.message)
      }
    }
    function controls() {
      const r = R.defaults(model),
        f = r.branch
      const gray = f.arms.every((v) => v.at || v.target)
      q('styles').innerHTML = Object.entries(B.styles)
        .map(([v, name]) => tag('style:' + v, name, f.style === v, diagram(v)))
        .join('')
      q('nav').innerHTML =
        tag('tab:fork', 'Fork', tab === 'fork') +
        tag('tab:ends', 'Branches', tab === 'ends') +
        tag('tab:stroke', 'Style', tab === 'stroke')
      let html = ''
      if (tab === 'fork') {
        html =
          pair(
            field('count', 'Branches', f.arms.length, 'number', 2, 32, 1),
            field('split', 'Fork position (%)', Math.round(f.split * 100), 'number', 1, 99),
          ) +
          pair(
            field('span', 'Spread (%)', Math.round(f.span * 100), 'number', 1, 1200),
            field('round', 'Corner radius (px)', r.round, 'number', 0, 500),
          ) +
          pair(
            select('axis', 'Linked axis', B.axes, f.axis),
            field('tension', 'Bend (%)', Math.round(f.tension * 100), 'number', 0, 100),
          ) +
          '<div class="br-rule"></div>' +
          select('root', 'Trunk layer', targets, model.from || '') +
          pair(
            select(
              'startAnchor',
              'Attach to',
              r.startAnchor === 'point' ? { ...anchors, point: 'Custom point' } : anchors,
              r.startAnchor,
            ),
            field('startPad', 'Gap (px)', r.startPad, 'number', 0, 1000),
          ) +
          field('label', 'Trunk label', r.label) +
          '<div class="br-ops">' +
          tag('equal', 'Space free ends') +
          tag('detach', 'Detach all') +
          '</div>'
      } else if (tab === 'ends') {
        slot = Math.min(slot, f.arms.length - 1)
        const v = f.arms[slot]
        html =
          '<div class="br-numbers">' +
          f.arms.map((v, i) => tag('slot:' + i, '' + (i + 1), slot === i)).join('') +
          '</div>' +
          field('armLabel', 'Branch ' + (slot + 1) + ' label', v.label || '') +
          select('target', 'Target layer', targets, v.target || '') +
          pair(
            select('anchor', 'Attach to', anchors, v.anchor || 'auto'),
            select('tip', 'Arrowhead', { '': 'Use shared', ...tipMap }, v.tip || ''),
          ) +
          pair(
            field('armColor', 'Branch color', v.color || model.color, 'color'),
            select('armDash', 'Pattern', { '': 'Use shared', ...patterns }, v.dash || ''),
          ) +
          pair(
            field('labelAt', 'Label at (%)', Math.round((v.labelAt ?? 0.57) * 100), 'number', 0, 100),
            field('labelOffset', 'Offset (px)', Math.round(v.labelOffset ?? 0), 'number', -2000, 2000),
          ) +
          '<div class="br-ops">' +
          tag('add', 'Add') +
          tag('remove', 'Remove') +
          tag('inherit', 'Reset style') +
          '</div>'
      } else {
        html =
          pair(select('start', 'Trunk tip', tipMap, r.start), select('end', 'Branch tips', tipMap, r.end)) +
          '<div class="br-ops">' +
          tag('reverse', 'Reverse shared tips', false, ico('repeat')) +
          '</div>' +
          pair(
            field('color', 'Line color', model.color, 'color'),
            field('weight', 'Width (px)', model.weight, 'number', 0.1, 100),
          ) +
          pair(
            select('dash', 'Line pattern', patterns, r.dash),
            field('tipScale', 'Tip scale', r.tipScale, 'number', 0.2, 6),
          ) +
          field('endPad', 'Branch gap (px)', r.endPad, 'number', 0, 1000) +
          '<div class="br-rule"></div>' +
          pair(
            field('labelSize', 'Label size (px)', r.labelSize, 'number', 4, 300),
            select(
              'placement',
              'Text direction',
              { horizontal: 'Horizontal', along: 'Along line' },
              r.placement,
            ),
          ) +
          pair(
            field('labelColor', 'Label color', r.labelColor, 'color'),
            field('labelPaper', 'Label paper', r.labelPaper === 'none' ? '#ffffff' : r.labelPaper, 'color'),
          ) +
          '<label class="br-c"><input id="br-clear" data-br="clear" type="checkbox"' +
          (r.labelPaper === 'none' ? ' checked' : '') +
          '>Clear label background</label>'
      }
      q('fields').innerHTML = html
      if (tab === 'fork') {
        q('span').disabled = gray
        q('axis').disabled = !f.arms.every((v) => v.target)
        q('round').disabled = !['tree', 'fork'].includes(f.style)
        q('tension').disabled = !['curve', 'fork'].includes(f.style)
        q('startAnchor').disabled = q('startPad').disabled = !model.from
      } else if (tab === 'ends') {
        q('anchor').disabled = !f.arms[slot].target
        const b = q('fields').querySelector('[data-br-action=remove]')
        b.disabled = f.arms.length <= 2
        q('fields').querySelector('[data-br-action=add]').disabled = f.arms.length >= 32
      } else q('labelPaper').disabled = r.labelPaper === 'none'
      icons()
    }

    function freeze() {
      if (!cache) return
      for (const k of ['x', 'y', 'w', 'h', 'rx', 'ry', 'rot']) model[k] = cache[k]
      model.route.branch = clone(cache.route.branch)
    }
    function redraw() {
      controls()
      refresh()
    }
    form.oninput = (e) => {
      const el = e.target,
        k = el.dataset.br
      if (!k) return
      if (!el.checkValidity()) {
        setError('Check the highlighted value.')
        return
      }
      const val = el.type === 'number' ? +el.value : el.value
      if (['target', 'root', 'count'].includes(k)) freeze()
      const r = model.route,
        f = r.branch,
        v = f.arms[slot]
      if (k === 'count') {
        r.branch = B.count(f, val)
        slot = Math.min(slot, val - 1)
      } else if (k === 'root') {
        const old = model.from
        if (val) model.from = val
        else delete model.from
        for (const t of f.arms) if (val && val === t.target) t.target = old
        r.startAnchor = 'auto'
      } else if (k === 'target') {
        if (val && val === model.from) {
          q('error').textContent = 'Choose a target other than the trunk.'
          el.value = v.target || ''
          return
        }
        if (val) v.target = val
        else delete v.target
        v.anchor = 'auto'
      } else if (
        ['labelAt', 'labelOffset', 'tip', 'armLabel', 'armColor', 'armDash', 'anchor'].includes(k)
      ) {
        const name = { armColor: 'color', armLabel: 'label', armDash: 'dash' }[k] || k
        if (val === '') delete v[name]
        else v[name] = k === 'labelAt' ? val / 100 : val
      } else if (k === 'clear') {
        r.labelPaper = el.checked ? 'none' : q('labelPaper').value
        q('labelPaper').disabled = el.checked
      } else if (['split', 'span', 'tension'].includes(k)) f[k] = val / 100
      else if (k === 'axis') f.axis = val
      else if (k === 'weight' || k === 'color') model[k] = val
      else r[k] = val
      if (['target', 'root'].includes(k)) controls()
      refresh()
    }
    form.onchange = (e) => {
      if (e.target.dataset.br === 'count') controls()
    }
    form.onclick = (e) => {
      const el = e.target.closest('[data-br-action]')
      if (!el || el.disabled) return
      const [action, value] = el.dataset.brAction.split(':')
      freeze()
      const r = model.route,
        f = r.branch
      if (action === 'view') {
        frame = !frame
        return refresh()
      }
      if (action === 'slot') slot = +value
      if (action === 'style') f.style = value
      if (action === 'tab') tab = value
      if (action === 'reset') {
        model = clone(initial)
        tab = 'fork'
        slot = 0
      }
      if (action === 'detach') B.detach(model)
      if (action === 'equal') for (const v of f.arms) if (!v.target) delete v.at
      if (action === 'reverse') {
        const { start, end } = R.defaults(model)
        r.start = end
        r.end = start
      }
      if (action === 'inherit') for (const k of ['tip', 'color', 'dash']) delete f.arms[slot][k]
      if (action === 'add' && f.arms.length < 32) {
        f.arms.push({})
        slot = f.arms.length - 1
      }
      if (action === 'remove' && f.arms.length > 2) {
        f.arms.splice(slot, 1)
        slot = Math.min(slot, f.arms.length - 1)
      }
      redraw()
    }
    form.onsubmit = (e) => {
      e.preventDefault()
      if (!cache) return
      try {
        const [start, end] = R.ends(cache)
        const { branch: values, ...route } = cache.route
        const args = {
          action: orig?.route?.branch ? 'update' : orig ? 'convert' : 'insert',
          values,
          route: Object.fromEntries(Object.entries(route).filter(([k]) => B.fields.includes(k))),
          start,
          end,
          root: cache.from ?? null,
          color: cache.color,
          weight: cache.weight,
        }
        const r = engine.author.edit(doc, [{ op: 'branch', ids: orig ? [orig.id] : [], options: args }])
        finish(r)
      } catch (e) {
        setError(e.message)
      }
    }
    redraw()
  }
  return { handles, move, release, open }
})()
acts.branches = BranchUI.open
acts.releaseBranches = BranchUI.release
