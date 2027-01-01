// Callouts are attached to a position along a drawn chain or the visible
// center of an included group. Label centers stay in the picture plane.
const ProteinLabels = (() => {
  const max = 24
  const leaders = { elbow: 'Elbow', straight: 'Straight', none: 'No line' }
  const markers = { ring: 'Ring', dot: 'Dot', none: 'No marker' }
  const papers = { halo: 'White halo', white: 'White box', ink: 'Solid color', none: 'No background' }
  const fields = ['text', 'color', 'size', 'paper', 'leader', 'marker', 'x', 'y']
  const defaults = { size: 10, color: '#203454', paper: 'halo', leader: 'elbow', marker: 'ring' }
  const fail = (v, message = 'Check the settings of this protein label.') => {
    if (!v) throw Error(message)
  }
  const number = (x, lo = 0, hi = 1) => {
    fail(Number.isFinite(x) && x >= lo && x <= hi)
    return x
  }
  const integer = (x, lo, hi) => {
    fail(Number.isInteger(x))
    return number(x, lo, hi)
  }
  const keys = (obj, allowed = []) =>
    fail(
      obj &&
        typeof obj === 'object' &&
        !Array.isArray(obj) &&
        Object.keys(obj).every((k) => allowed.includes(k)),
    )
  const round = (x) => Math.round(x * 1000) / 1000
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
  function words(s) {
    fail(
      typeof s === 'string' && !/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/.test(s),
      'Use a single line of text.',
    )
    const clean = s.trim().normalize('NFC')
    fail(clean.length && Array.from(clean).length <= 46, 'Use 1 to 46 characters for each label.')
    return clean
  }
  function measure(v) {
    // The same local outlines are used in previews, drawings and exports.
    const base = Letterforms('inter1')
    let width = 0,
      prev = '',
      last = base
    const glyphs = []
    for (const c of v.text) {
      const f = Object.hasOwn(base.body, c) ? base : Letterforms('sans1')
      const g = f.body[c]
      fail(g, 'Choose characters available in the drawing fonts.')
      if (prev && last === f) width += (f.kern[prev + c] || 0) / f.units
      if (g[1]) glyphs.push([width, 1 / f.units, g[1]])
      width += g[0] / f.units
      last = f
      prev = c
    }
    const size = Math.min(v.size, 228 / Math.max(0.01, width))
    fail(size >= 3.5, 'Shorten the label to keep the text legible.')
    return { glyphs, size, w: width * size + size * 0.7, h: size * 1.52 }
  }
  function anchor(item, d) {
    if (item.component != null) {
      fail(item.key == null && item.position == null, 'Choose a chain position or an included component.')
      const component = integer(item.component, 1, 512)
      fail(
        !d || d.components?.some((c) => c.id === component),
        'Choose a component included in this drawing.',
      )
      return { component }
    }
    const key = item.key
    fail(typeof key === 'string' && /^[a-zA-Z0-9._:+-]{1,24}$/.test(key), 'Choose a chain for this label.')
    const chain = d?.chains.find((c) => c.key === key)
    fail(!d || chain, 'Choose a chain included in this drawing.')
    const position = integer(item.position, 1, 10000)
    fail(!d || position <= chain.xyz.length / 3, 'Choose a position within the selected chain.')
    return { key, position }
  }
  function read(rows, d, flat = false) {
    fail(Array.isArray(rows) && rows.length <= max, 'Use up to 24 labels per drawing.')
    const seen = new Set()
    return rows.map((t) => {
      keys(t, [...fields, ...(flat ? ['at', 'index'] : ['hidden', 'component', 'position', 'key'])])
      const v = { ...defaults, ...t }
      const out = { text: words(v.text), size: number(v.size, 4, 22), color: v.color }
      fail(typeof v.color === 'string' && /^#[a-fA-F0-9]{6}$/.test(v.color), 'Select a label color.')
      for (const [k, table] of [
        ['leader', leaders],
        ['marker', markers],
        ['paper', papers],
      ]) {
        fail(typeof v[k] === 'string' && Object.hasOwn(table, v[k]))
        out[k] = v[k]
      }
      if (flat || v.x != null || v.y != null) {
        out.x = number(v.x)
        out.y = number(v.y)
      }
      measure(out)
      if (flat) {
        fail(Array.isArray(v.at) && v.at.length === 2 && !seen.has(v.index))
        seen.add(v.index)
        return { ...out, index: integer(v.index, 0, max - 1), at: v.at.map((n) => number(n, -1024, 1280)) }
      }
      if (t.hidden != null) {
        fail(typeof t.hidden === 'boolean')
        if (t.hidden) out.hidden = true
      }
      return { ...anchor(v, d), ...out }
    })
  }
  function bounds(label, x = label.x * 256, y = label.y * 256) {
    const { w, h } = measure(label)
    return { x: clamp(x, w / 2 + 2, 254 - w / 2), y: clamp(y, h / 2 + 2, 254 - h / 2), w, h }
  }
  const inBox = (p, q, gap = 0) =>
    Math.abs(p.x - q.x) <= q.w / 2 + gap && Math.abs(p.y - q.y) <= q.h / 2 + gap
  function avoid(label, at, used, points) {
    const { w, h } = measure(label),
      [a, b] = at
    const left = w / 2 + 4,
      top = h / 2 + 4
    let best = Infinity,
      box
    function tryPosition(x, y) {
      x = clamp(x, left, 256 - left)
      y = clamp(y, top, 256 - top)
      const candidate = { x, y, w, h }
      const dx = x - a,
        dy = y - b
      const dist = Math.hypot(dx, dy)
      let cost = Math.abs(dist - 56) + Math.abs(dy) * 0.18
      if (dist < 26 || inBox({ x: a, y: b }, candidate, 9)) cost += 380
      for (const u of used) {
        const overlapX = (w + u.w) / 2 + 4 - Math.abs(x - u.x)
        const overlapY = (h + u.h) / 2 + 4 - Math.abs(y - u.y)
        if (overlapX > 0 && overlapY > 0) cost += 10000 + overlapX * overlapY
        for (const t of [0.2, 0.4, 0.6, 0.8]) if (inBox({ x: a + t * dx, y: b + t * dy }, u, 2)) cost += 80
      }
      if (cost >= best) return
      for (const p of points) {
        if (inBox(p, candidate, 5)) cost += 36
        if (cost >= best) return
      }
      box = candidate
      best = cost
    }
    for (let step = 0; step < 21; step++) {
      const y = top + (step * (256 - 2 * top)) / 20
      const x = left + (step * (256 - 2 * left)) / 20
      tryPosition(left, y)
      tryPosition(256 - left, y)
      tryPosition(x, top)
      tryPosition(x, 256 - top)
    }
    for (let i = 0; i < 16; i++) {
      const a1 = (i * Math.PI) / 8
      tryPosition(a + Math.cos(a1) * (w / 2 + 37), b + Math.sin(a1) * 51)
    }
    return box
  }
  function place(view, chainHits, groupHits) {
    if (!view.labels?.length) return {}
    const coords = new Map()
    for (const p of chainHits) coords.set(p.key + '/' + p.position, [p.x, p.y])
    const groups = new Map()
    for (const p of groupHits) {
      const s = groups.get(p.component) || [0, 0, 0]
      s[0] += p.x
      s[1] += p.y
      s[2]++
      groups.set(p.component, s)
    }
    for (const [k, [x, y, n]] of groups) coords.set(k, [round(x / n), round(y / n)])
    const used = [],
      plans = []
    for (const [index, label] of view.labels.entries()) {
      if (label.hidden) continue
      const at = coords.get(label.component ?? label.key + '/' + label.position)
      if (!at) continue
      const box = label.x == null ? null : bounds(label)
      if (box) used.push(box)
      plans.push({ index, label, at, box })
    }
    const points = []
    if (plans.some((p) => !p.box)) {
      for (const list of [chainHits, groupHits])
        for (let i = 0; i < list.length; i += Math.max(1, Math.ceil(list.length / 600)))
          points.push(list[i])
    }
    const labels = plans.map(({ index, label, at, box }) => {
      if (!box) {
        box = avoid(label, at, used, points)
        used.push(box)
      }
      label.x = box.x / 256
      label.y = box.y / 256
      return { index, at, ...Object.fromEntries(fields.map((k) => [k, label[k]])) }
    })
    return labels.length ? { labels } : {}
  }
  function leader(label) {
    const { x, y, w, h } = bounds(label),
      [a, b] = label.at
    const c = label.color
    const r = label.size * 0.29
    const dx = x - a,
      dy = y - b
    const z = label.size * 0.106
    const dot = (radius, fill, line, width) =>
      '<circle cx="' +
      a +
      '" cy="' +
      b +
      '" r="' +
      round(radius) +
      '" fill="' +
      fill +
      '" stroke="' +
      line +
      '" stroke-width="' +
      round(width) +
      '"/>'
    let art = ''
    if (label.leader !== 'none' && (Math.abs(dx) > w / 2 || Math.abs(dy) > h / 2)) {
      const elbow = label.leader === 'elbow' && Math.abs(dx) > w / 2 + 8
      const u = Math.max(
        1 - w / (2 * Math.max(0.0001, Math.abs(dx))),
        1 - h / (2 * Math.max(0.0001, Math.abs(dy))),
      )
      const dest = elbow ? [x - (Math.sign(dx) * w) / 2, y] : [a + u * dx, b + u * dy]
      const bend = elbow ? [dest[0] - Math.sign(dx) * Math.min(11, Math.abs(dx) - w / 2 - 2), y] : dest
      const length = Math.hypot(bend[0] - a, bend[1] - b)
      const offset = Math.min(0.99, (label.marker === 'none' ? 0 : r) / Math.max(0.0001, length))
      const line =
        'M' +
        [a + (bend[0] - a) * offset, b + (bend[1] - b) * offset].map(round).join(' ') +
        'L' +
        bend.map(round).join(' ') +
        (elbow ? 'L' + dest.map(round).join(' ') : '')
      const stroke = (color, width) =>
        '<path d="' + line + '" stroke="' + color + '" stroke-width="' + round(width) + '" fill="none"/>'
      art = stroke('#ffffff', z * 2.35) + stroke(c, z)
    }
    if (label.marker === 'dot') art += dot(r, c, '#ffffff', z)
    if (label.marker === 'ring') art += dot(r, 'none', '#ffffff', z * 2.5) + dot(r, 'none', c, z * 1.25)
    return art
  }
  function caption(label) {
    const { x, y, w, h } = bounds(label),
      { glyphs, size } = measure(label)
    const ink = label.paper === 'ink',
      color = ink ? '#ffffff' : label.color
    let art = ''
    if (ink || label.paper === 'white') {
      art =
        '<rect x="' +
        round(x - w / 2) +
        '" y="' +
        round(y - h / 2) +
        '" width="' +
        round(w) +
        '" height="' +
        round(h) +
        '" rx="' +
        round(size * 0.31) +
        '" fill="' +
        (ink ? label.color : '#ffffff') +
        '"/>'
    }
    const paths = glyphs
      .map(
        ([start, k, path]) =>
          '<path transform="translate(' +
          round(x - w / 2 + (start + 0.35) * size) +
          ' ' +
          round(y + size * 0.35) +
          ') scale(' +
          k * size +
          ' ' +
          -k * size +
          ')" d="' +
          path +
          '"/>',
      )
      .join('')
    if (label.paper === 'halo') {
      const backdrop = glyphs
        .map(
          ([start, k, path]) =>
            '<path transform="translate(' +
            round(x - w / 2 + (start + 0.35) * size) +
            ' ' +
            round(y + size * 0.35) +
            ') scale(' +
            k * size +
            ' ' +
            -k * size +
            ')" stroke-width="' +
            round(0.26 / k) +
            '" d="' +
            path +
            '"/>',
        )
        .join('')
      art += '<g stroke="#ffffff" fill="#ffffff">' + backdrop + '</g>'
    }
    return (
      '<g data-name="Label ' +
      (label.index + 1) +
      '">' +
      art +
      '<g fill="' +
      color +
      '">' +
      paths +
      '</g></g>'
    )
  }
  function markup(list) {
    if (!list?.length) return ''
    return (
      '<g data-name="Pointers">' +
      list.map(leader).join('') +
      '</g><g data-name="Labels">' +
      list.map(caption).join('') +
      '</g>'
    )
  }
  const actions = ['addLabel', 'updateLabel', 'removeLabel', 'arrangeLabels']
  function change(view, d, options) {
    const { action, values, index } = options
    fail(actions.includes(action))
    const items = (view.labels || []).map((t) => ({ ...t }))
    if (action === 'addLabel') {
      fail(index == null, 'New labels go at the end of the list.')
      items.push(values)
    } else if (action === 'arrangeLabels') {
      fail(index == null && values == null && items.length, 'Arrange all labels on the drawing.')
      for (const t of items) {
        if (t.hidden) continue
        delete t.x
        delete t.y
      }
    } else {
      fail(Number.isInteger(index) && items[index], 'Choose an existing label.')
      if (action === 'removeLabel') {
        fail(values == null)
        items.splice(index, 1)
      } else {
        keys(values, [...fields, 'key', 'position', 'component', 'hidden', 'auto'])
        fail(Object.keys(values).length > 0)
        const t = items[index]
        if (values.component != null) {
          delete t.key
          delete t.position
        }
        if (values.key != null || values.position != null) delete t.component
        const { auto, ...patch } = values
        if (auto != null) {
          fail(auto === true && patch.x == null && patch.y == null)
          delete t.x
          delete t.y
        }
        Object.assign(t, patch)
      }
    }
    return read(items, d)
  }
  function guide() {
    return {
      limit: max,
      defaults,
      leaders,
      markers,
      papers,
      targets:
        'Give text plus either key and position (one-based within a drawn chain), or component (included group number). Text may have up to 46 characters. Supply x and y as fractions of the icon frame or omit both to place automatically. Size is 4–22 in a 256-unit frame. The marker follows the active model. Hidden or clipped targets have no callout.',
      editing:
        'On one editable layer use action addLabel with values. Use updateLabel with a zero-based index and changed values. Set hidden to toggle, or auto true to place it again. Use removeLabel with index, or arrangeLabels to reposition all visible labels. In an update, values.labels replaces the list.',
    }
  }
  return { actions, read, change, place, markup, bounds, defaults, leaders, markers, papers, max, guide }
})()
