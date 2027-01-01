// Visible image annotations are separate from the current measurement
// selection. List numbers match Overlay → List elements in the image.
const OverlayTools = (() => {
  const applies = (id) => id === 'overlay.annotate' || id === 'overlay.edit'
  const adding = (s) => s?.op === 'overlay.annotate'
  const editing = (s) => s?.op === 'overlay.edit'
  const format = ['font_size', 'align', 'angle', 'bold', 'background']
  const fill = ['fill', 'fill_opacity']
  const axes = ['c', 'z', 't']
  const fields = {
    Recolor: ['color'],
    'Line width': ['stroke_width'],
    Fill: fill,
    'Change text': ['text'],
    'Format text': format,
    Rename: ['label'],
    'Show labels': ['labels', 'place', 'color', 'font_size', 'background', 'bold'],
    Move: ['dx', 'dy'],
    'Move to': ['target_x', 'target_y'],
    Scale: ['sx', 'sy', 'pivot'],
    Rotate: ['angle', 'pivot'],
    'Set position': axes,
  }
  const shapes = {
    Rectangle: ['x', 'y', 'w', 'h', 'stroke_width', ...fill],
    Ellipse: ['x', 'y', 'w', 'h', 'stroke_width', ...fill],
    Text: ['text', 'x', 'y', ...format],
    Line: ['x', 'y', 'x2', 'y2', 'stroke_width'],
    Path: ['points', 'stroke_width'],
    Selection: ['stroke_width', ...fill],
  }
  const names = {
    rect: 'Rectangle',
    oval: 'Ellipse',
    line: 'Line',
    polyline: 'Path',
    text: 'Text',
    strokes: 'Strokes',
    freehand: 'Freehand',
    polygon: 'Polygon',
    point: 'Points',
    mask: 'Mask',
    arrow: 'Arrow',
    image: 'Image',
    scalebar: 'Scale bar',
    time_stamp: 'Time stamp',
    calibration_bar: 'Calibration',
  }
  const count = (d) => d?.images?.[d.image]?.overlays || 0
  const selected = (s, d) =>
    s.params.indices?.trim() === 'last' ? [count(d)] : RegionSeries.parse(s.params.indices || '', count(d))
  const first = (s, d) => d?.overlayItems?.[(selected(s, d)?.[0] || 1) - 1]
  const single = (s) => ['Select', 'Update', 'Move to'].includes(s.params.action)
  function show(s, k) {
    if (!applies(s.op)) return true
    const p = s.params || {}
    if (adding(s))
      return ['kind', 'label', 'color', ...axes].includes(k) || shapes[p.kind || 'Selection']?.includes(k)
    const a = p.action || 'Recolor'
    if (k === 'action' || k === 'indices') return true
    if (['cx', 'cy'].includes(k)) return p.pivot === 'Custom' && ['Rotate', 'Scale'].includes(a)
    return fields[a]?.includes(k) ?? false
  }
  function defaults(s, op) {
    for (const k of Object.keys(s.params)) if (!show(s, k)) delete s.params[k]
    for (const f of op.params) if (show(s, f.name) && s.params[f.name] == null) s.params[f.name] = f.default
  }
  function attach(s, op, d, why) {
    const p = s.params
    if (adding(s)) {
      if (why === 'start' && !d.region) p.kind = 'Rectangle'
      if (['start', 'kind'].includes(why) && p.kind !== 'Selection') {
        const { x, y } = d.images[d.image].shape
        const at = (d, k) => Math.round(d * k * 10) / 10
        Object.assign(p, {
          x: at(x, 0.2),
          y: at(y, 0.28),
          w: at(x, 0.35),
          h: at(y, 0.32),
          x2: at(x, 0.68),
          y2: at(y, 0.59),
        })
        if (p.kind === 'Path')
          p.points = JSON.stringify([
            [
              [p.x, p.y],
              [p.x + p.w, p.y],
              [p.x + p.w, p.y + p.h],
            ],
          ])
      }
    } else if (editing(s)) {
      if (why === 'start') p.indices = count(d) ? '1' : ''
      if (single(s) && selected(s, d)?.length !== 1) p.indices = count(d) ? '1' : ''
      const v = first(s, d)
      if (v && ['start', 'action', 'pick'].includes(why)) {
        if (why === 'start' && v.type === 'text') p.action = 'Change text'
        if (p.action === 'Move to') {
          const [x, y] = v.type === 'text' ? [v.x, v.y] : v.bounds || []
          if (Number.isFinite(x) && Number.isFinite(y)) Object.assign(p, { target_x: x, target_y: y })
        }
        const cur = p.action === 'Show labels' ? v.labels : v
        if (cur) {
          for (const k of [
            'text',
            'angle',
            'align',
            'color',
            'bold',
            'font_size',
            'stroke_width',
            'background',
            'place',
          ]) {
            if (
              show(s, k) &&
              cur[k] != null &&
              (k !== 'color' || /^#[0-9a-f]{6}$/i.test(cur[k])) &&
              !(k === 'angle' && p.action === 'Rotate')
            )
              p[k] = cur[k]
          }
        }
        if (p.action === 'Show labels' && v.labels) p.labels = v.labels.source
        if (p.action === 'Rename') p.label = v.name || ''
        if (p.action === 'Set position')
          for (const k of axes) p[k] = v.position?.[k] != null ? v.position[k] + 1 : 0
        if (p.action === 'Fill') {
          const match = /^(#[0-9a-f]{6})([0-9a-f]{2})?$/i.exec(v.fill)
          p.fill = match?.[1] || '#378be6'
          p.fill_opacity = match ? Math.round((parseInt(match[2] || 'ff', 16) * 100) / 255) : 32
        }
      }
    }
    defaults(s, op)
  }
  function pick(s, op, d, value) {
    const ids = selected(s, d) || [],
      id = Number(value)
    if (value === 'all') s.params.indices = ''
    else if (value === 'last') s.params.indices = 'last'
    else
      s.params.indices = RegionSeries.pack(
        single(s) ? [id] : ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id],
      )
    if ((selected(s, d) || []).length === 1) attach(s, op, d, 'pick')
  }
  const dragMode = (s) =>
    adding(s) && s.params.kind && s.params.kind !== 'Selection'
      ? s.params.kind
      : editing(s) && ['Move', 'Move to'].includes(s.params.action)
        ? s.params.action
        : ''
  function help(s) {
    if (!applies(s.op)) return ''
    const msg = adding(s)
      ? {
          Text: 'Click the image to set the baseline. Positive angles turn counterclockwise.',
          Rectangle: 'Drag a rectangle on the image. Hold Shift for a square.',
          Ellipse: 'Drag an ellipse on the image. Hold Shift for a circle.',
          Line: 'Drag from the start to the end of the line.',
          Path: 'Draw a stroke on the image. Hold Shift to add a separate stroke.',
          Selection: 'Uses the active selection. Area fills leave the measured values unchanged.',
        }[s.params.kind || 'Selection']
      : {
          'Set position': 'Channel, Z slice and time point count from 1. Zero follows every plane.',
          'Move to': 'Click a new upper left corner on the image. For text, click the anchor.',
          Move: 'Drag on the image to move the chosen items. Hold Alt to pan.',
          Rotate: 'Positive angles turn clockwise. Text turns around its anchor.',
          'Line width': 'Only the drawn outline changes. The measurement width stays the same.',
          'Show labels': 'Label area, line and point annotations. Numbers follow the full layer order.',
          Update: 'Choose one item to replace with the active selection.',
          Select: 'Use this outline as the active selection and go to its saved plane.',
          Hide: 'Hidden items remain available for measurements.',
          Remove: 'Remove the chosen annotations. Disable this step to restore them.',
        }[s.params.action]
    return msg ? '<p class="lab-help">' + msg + '</p>' : ''
  }
  function list(s, d) {
    if (!editing(s)) return ''
    const all = d?.overlayItems || [],
      n = count(d)
    if (!n) return '<p class="lab-help lab-warning">Draw an annotation first.</p>'
    const ids = selected(s, d),
      blank = ids?.length === 0
    const warn = !ids || ((single(s) || s.params.action === 'Remove') && blank)
    const summary = !ids
      ? 'Check the list numbers.'
      : warn
        ? 'Pick an item below.'
        : blank
          ? 'All ' + n + ' items'
          : ids.length + ' of ' + n + ' items'
    const quick = (key, text, on) =>
      '<button type="button" data-cmd="annotationPick:' +
      key +
      '" aria-pressed="' +
      !!on +
      '">' +
      text +
      '</button>'
    const items = all
      .slice(0, 120)
      .map((r) => {
        const title = r.name || r.text || names[r.type] || r.type
        const c = /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : '#8b92a3'
        const pin = axes
          .filter((k) => r.position?.[k] != null)
          .map((k) => k.toUpperCase() + (r.position[k] + 1))
          .join(' ')
        const sub = [
          r.name || r.text ? names[r.type] || r.type : '',
          pin,
          r.hidden ? 'Hidden' : !r.onPlane ? 'Other plane' : '',
        ]
          .filter(Boolean)
          .join(' · ')
        return (
          '<button type="button" data-cmd="annotationPick:' +
          r.number +
          '" aria-pressed="' +
          !!ids?.includes(r.number) +
          '" title="' +
          esc(title + ' · ' + sub) +
          '"><i style="background:' +
          c +
          '"></i><span>' +
          r.number +
          ' · ' +
          esc(title) +
          '</span>' +
          (sub ? '<small>' + esc(sub) + '</small>' : '') +
          '</button>'
        )
      })
      .join('')
    return (
      '<div class="il-series-pick il-annotations"><div>' +
      (single(s)
        ? ''
        : quick('all', s.params.action === 'Remove' ? 'Clear picks' : 'All', blank && !warn)) +
      quick('last', 'Last', s.params.indices === 'last') +
      '<span class="lab-help' +
      (warn ? ' lab-warning' : '') +
      '">' +
      summary +
      '</span></div><div class="il-series-rows">' +
      items +
      '</div>' +
      (n > 120 ? '<p class="lab-help">First 120 shown. Use list numbers for the rest.</p>' : '') +
      '</div>'
    )
  }
  function gesture(s, x, y, shift) {
    const p = s.params
    const kind = dragMode(s)
    return {
      type: 'annotation',
      kind,
      x,
      y,
      points: [[x, y]],
      dx: p.dx || 0,
      dy: p.dy || 0,
      append: kind === 'Path' && shift,
      initial: p.points,
    }
  }
  function drag(g, x, y, shift, scale) {
    const { x: x0, y: y0, kind } = g
    if (kind === 'Move') return { type: 'line', x1: x0, y1: y0, x2: x, y2: y, width: 1 }
    if (kind === 'Text' || kind === 'Move to') return { type: 'point', points: [[x, y]] }
    if (kind === 'Path') {
      const [a, b] = g.points.at(-1)
      if (Math.hypot(x - a, y - b) * scale > 1.3 && g.points.length < 4500) g.points.push([x, y])
      return { type: 'polyline', points: g.points }
    }
    if (kind === 'Line') return { type: 'line', x1: x0, y1: y0, x2: x, y2: y, width: 1 }
    if (shift) {
      const d = Math.min(Math.abs(x - x0), Math.abs(y - y0))
      x = x0 + Math.sign(x - x0) * d
      y = y0 + Math.sign(y - y0) * d
    }
    return {
      type: kind === 'Ellipse' ? 'oval' : 'rect',
      x: Math.min(x0, x),
      y: Math.min(y0, y),
      w: Math.abs(x - x0),
      h: Math.abs(y - y0),
    }
  }
  function finish(g, x, y, shift, scale) {
    const v = drag(g, x, y, shift, scale)
    if (g.kind === 'Move')
      return { dx: Math.round((g.dx + x - g.x) * 100) / 100, dy: Math.round((g.dy + y - g.y) * 100) / 100 }
    if (g.kind === 'Move to') return { target_x: x, target_y: y }
    if (g.kind === 'Text') return { x, y }
    if (g.kind === 'Path') {
      if (g.points.length < 2) return
      const paths = g.append ? JSON.parse(g.initial) : []
      if (!Array.isArray(paths)) throw Error('Use a list of strokes before appending.')
      paths.push(g.points)
      return { points: JSON.stringify(paths) }
    }
    if (g.kind === 'Line') return g.x !== x || g.y !== y ? { x: g.x, y: g.y, x2: x, y2: y } : null
    if (v.w < 0.01 || v.h < 0.01) return
    return Object.fromEntries(['x', 'y', 'w', 'h'].map((k) => [k, +v[k].toFixed(3)]))
  }

  function request(raw, previous = null) {
    const q = String(raw || '')
      .trim()
      .replace(/[.!?]+$/, '')
      .replace(/^(?:(?:now|then|also|next|please|and|can you|could you|would you)[, ]+)+/i, '')
      .replace(/ +/g, ' ')
    const prev = previous?.id === 'image:overlay.annotate'
    const prevEdit = previous?.id === 'image:overlay.edit'
    if (
      !q ||
      q.length > 720 ||
      /[\r\n]|\b(?:not|don['’]t|never|unless|except|avoid|should|how|why|which|what|where|explain|instead of)\b/i.test(
        q,
      )
    )
      return null
    const step = (id, values, replace = false) => ({
      ...(replace ? { replace: true } : {}),
      step: { id: 'image:overlay.' + id, values },
    })
    const mark = (kind, values = {}, color) =>
      step('annotate', { kind, ...values, ...(color ? { color } : {}) })
    const numbers = (v) => {
      const text = (v || '')
        .toLowerCase()
        .trim()
        .replace(/#(\d)/g, '$1')
        .replace(/,? *(?:and|&) */g, ',')
        .replace(/ +(?:to|through) +|–/g, '-')
      if (text === 'last') return 'last'
      const n = RegionSeries.parse(text, 5000)
      return n ? RegionSeries.pack(n) : null
    }
    const edit = (action, value, opts = {}) => {
      const indices = numbers(value)
      if (
        indices === null ||
        (['Select', 'Update', 'Move to'].includes(action) &&
          indices !== 'last' &&
          RegionSeries.parse(indices, 5000)?.length !== 1)
      )
        return null
      return step('edit', { action, indices, ...opts })
    }
    const as = (action, rest) =>
      previous.values?.action === action
        ? step('edit', { ...previous.values, ...rest }, true)
        : step('edit', { action, indices: previous.values?.indices || '', ...rest })
    let m
    if (prev || prevEdit) {
      const params = previous.values || {}
      const change = (opts) => step('annotate', { ...params, ...opts }, true)
      if ((m = q.match(/^(?:make it|use|change (?:the )?color to|set (?:the )?color to) (#[0-9a-f]{6})$/i)))
        return prev ? change({ color: m[1] }) : as('Recolor', { color: m[1] })
      if (
        (m = q.match(
          /^(?:make (?:the )?(?:outline|line)|use|set (?:the )?(?:outline|line) width to) (\d+(?:\.\d+)?) ?px(?: wide)?$/i,
        )) &&
        params.kind !== 'Text'
      )
        return prev ? change({ stroke_width: +m[1] }) : as('Line width', { stroke_width: +m[1] })
      if (prev && params.kind === 'Text') {
        if ((m = q.match(/^(?:change (?:the )?text to|call it|label it|make it) ["“]([^"”]{1,250})["”]$/i)))
          return change({ text: m[1] })
        if (
          (m = q.match(/^(?:rotate|tilt) (?:it|the text) (?:by |to )?(-?\d+(?:\.\d+)?)(?: ?°| degrees?)$/i))
        )
          return change({ angle: +m[1] })
        if (
          (m = q.match(
            /^(?:use|set (?:the )?font size to) (\d+)(?: ?px| pixels?)(?: text| type| letters?)$/i,
          ))
        )
          return change({ font_size: +m[1] })
        if (/^(?:center (?:it|the text)|make it centered)$/i.test(q)) return change({ align: 'Center' })
        if (/^(?:make it bold|use bold text)$/i.test(q)) return change({ bold: true })
      }
      if (
        prev &&
        ['Text', 'Rectangle', 'Ellipse'].includes(params.kind) &&
        (m = q.match(/^(?:move it|move the (?:text|drawing)) to (\d+(?:\.\d+)?)[, ]+(\d+(?:\.\d+)?)$/i))
      )
        return change({ x: +m[1], y: +m[2] })
      if (
        prevEdit &&
        (m = q.match(
          /^(?:only |use |choose |for |apply (?:it |this )?to |change to )?(?:annotations?|overlays?) (.+)$/i,
        ))
      ) {
        const indices = numbers(m[1])
        if (indices !== null) return step('edit', { ...params, indices }, true)
      }
    }
    if (!/\b(?:annotations?|overlays?|outline|drawing|image text)\b/i.test(q)) return null
    if (
      (m = q.match(
        /^(?:outline (?:the |my )?(?:selected (?:region|area)|current selection|selection)|(?:add|copy) (?:the |my )?(?:selection|selected (?:region|area)) (?:as an? annotation|to (?:the )?overlay))(?: (?:in|with) (#[0-9a-f]{6}))?$/i,
      ))
    )
      return mark('Selection', {}, m[1])
    if (
      (m = q.match(
        /^(?:add|draw|place|write) (?:an? )?(?:overlay text|image text|text annotation|annotation|overlay label) ["“]([^"”]{1,250})["”] at \(?(\d+(?:\.\d+)?)[, ]+(\d+(?:\.\d+)?)\)?(?: in (#[0-9a-f]{6}))?$/i,
      ))
    )
      return mark('Text', { text: m[1], x: +m[2], y: +m[3] }, m[4])
    if (
      (m = q.match(
        /^(?:draw|add|place) (?:an? )?(?:(?:annotation|overlay) )?(ellipse|oval|rectangle|box)(?: (?:annotation|overlay))? at \(?(\d+(?:\.\d+)?)[, ]+(\d+(?:\.\d+)?)\)?(?: sized?| size| measuring)? (\d+(?:\.\d+)?) ?(?:x|by|×) ?(\d+(?:\.\d+)?)(?: ?px)?(?: in (#[0-9a-f]{6}))?$/i,
      ))
    )
      return mark(
        /ellipse|oval/i.test(m[1]) ? 'Ellipse' : 'Rectangle',
        { x: +m[2], y: +m[3], w: +m[4], h: +m[5] },
        m[6],
      )
    if (
      (m = q.match(
        /^(?:draw|add) (?:an? )?(?:overlay line|line annotation) from (\d+(?:\.\d+)?)[, ]+(\d+(?:\.\d+)?) to (\d+(?:\.\d+)?)[, ]+(\d+(?:\.\d+)?)(?: in (#[0-9a-f]{6}))?$/i,
      ))
    )
      return mark('Line', { x: +m[1], y: +m[2], x2: +m[3], y2: +m[4] }, m[5])
    const s = q
      .replace(/\b(?:annotations?|overlay items?|overlays?)\b/i, 'items')
      .replace(
        /^(move items .+?) (left|right|up|down) (?:by )?(\d+(?:\.\d+)?) ?(?:px|pixels?)$/i,
        '$1 $3 px $2',
      )
    if ((m = s.match(/^(hide|show|select|duplicate|number|label) (?:the |all )?items(?: (.*))?$/i))) {
      const action = {
        hide: 'Hide',
        show: 'Show',
        select: 'Select',
        duplicate: 'Duplicate',
        label: 'Show labels',
        number: 'Show labels',
      }[m[1].toLowerCase()]
      return edit(
        action,
        m[2],
        action === 'Show labels'
          ? { labels: /^number/i.test(q) ? 'Numbers' : 'Names or numbers', background: true }
          : {},
      )
    }
    if ((m = s.match(/^(?:recolor|paint|color) items (.+?) (?:to |in |with )?(#[a-f0-9]{6})$/i)))
      return edit('Recolor', m[1], { color: m[2] })
    if ((m = s.match(/^fill items (.+?) (?:in |with )?(#[a-f0-9]{6})(?: at (\d+(?:\.\d+)?)%)?$/i)))
      return edit('Fill', m[1], { fill: m[2], fill_opacity: +(m[3] || 100) })
    if ((m = s.match(/^rename items (.+?) (?:to )?["“]([^"”]{1,110})["”]$/i)))
      return edit('Rename', m[1], { label: m[2] })
    if ((m = s.match(/^move items (.+?) to \(?(\d+(?:\.\d+)?) *, *(\d+(?:\.\d+)?)\)?(?: ?px)?$/i)))
      return edit('Move to', m[1], { target_x: +m[2], target_y: +m[3] })
    if ((m = s.match(/^move items (.+?) (?:by )?(\d+(?:\.\d+)?) ?(?:px|pixels?) (left|right|up|down)$/i))) {
      const dir = m[3].toLowerCase(),
        amount = +m[2] * (['left', 'up'].includes(dir) ? -1 : 1)
      return edit('Move', m[1], { [['left', 'right'].includes(dir) ? 'dx' : 'dy']: amount })
    }
    if ((m = s.match(/^(?:pin|set) items (.+?) to (?:the )?(slice|channel|frame|time point) (\d+)$/i)))
      return edit('Set position', m[1], {
        [{ slice: 'z', channel: 'c' }[m[2].toLowerCase()] || 't']: +m[3],
      })
    if ((m = s.match(/^(?:move|bring|send) items (.+?) to (?:the )?(front|back)$/i)))
      return edit(/^back$/i.test(m[2]) ? 'Send to back' : 'Bring to front', m[1])
    return null
  }
  return { applies, show, attach, pick, list, help, dragMode, gesture, drag, finish, request }
})()
