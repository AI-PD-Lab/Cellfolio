// Source-node selection is transient. The document only stores the shared
// corner settings and individual exceptions, independent of click order.
function pathCornerControls(path, initial, query) {
  const C = PathStudio.corners
  const { button: b, help, field: f } = LabUI
  const names = { round: 'Round', smooth: 'Smooth', chamfer: 'Chamfer', concave: 'Concave', notch: 'Notch' }
  const shapes = {
    round: 'M4 23V16A12 12 0 0 1 16 4H23',
    smooth: 'M4 23V16C4 5 5 4 16 4H23',
    chamfer: 'M4 23V16L16 4H23',
    concave: 'M4 23V16A12 12 0 0 0 16 4H23',
    notch: 'M4 23V16H16V4H23',
  }
  const short = (v) => Number(v.toFixed(2))
  const model = C.describe(path, { radius: 0 })
  const usable = model.filter((v) => v.available).map((v) => v.index)
  const natural = Math.max(16, Math.min(path.bounds.width, path.bounds.height) / 2)
  const original = initial.nodes ? new Set(initial.nodes) : null
  let selected = new Set(original ? usable.filter((i) => original.has(i)) : usable)
  if (!selected.size) selected = new Set(usable)
  const all = () => {
    selected = new Set(usable)
  }
  const uniform = (a, key) => a.every((o) => o[key] === a[0][key])
  function apply(v, delta) {
    if (!selected.size) return
    if (selected.size !== usable.length) {
      C.update(v, selected, delta)
      return
    }
    const before = C.attributes(v)
    const next = { corner: v.corner, radius: v.radius, ...delta }
    const overrides = []
    for (const index of usable) {
      const o = { ...before(index), ...delta }
      if (o.corner !== next.corner || o.radius !== next.radius) overrides.push({ index, ...o })
    }
    Object.assign(v, next, { cornerOverrides: overrides })
    delete v.nodes
  }
  function panel(v) {
    if (!usable.length)
      return help('Choose a path with a sharp turn. Smooth joins and open ends have no corners.')
    const list = [...selected].map(C.attributes(v))
    const sample = list[0]
    const idx = selected.values().next().value
    const heading =
      selected.size === 1
        ? 'Corner ' + (idx + 1)
        : selected.size === usable.length
          ? 'All ' + usable.length + ' corners'
          : selected.size + ' of ' + usable.length + ' corners'
    const title = `<div class="pc-select"><strong>${heading}</strong>${b('allCorners', 'check-check', 'All', 'Select all corners')}</div>`
    if (!sample) return title + help('Choose a corner or drag a box around several.')
    const kind = uniform(list, 'corner') ? sample.corner : ''
    const radius = uniform(list, 'radius') ? short(sample.radius) : ''
    const amount = kind === 'round' ? 'Radius (px)' : kind ? 'Cut distance (px)' : 'Size (px)'
    const max = Math.min(5000, Math.ceil(Math.max(radius || 0, natural * 1.6) / 10) * 10)
    const styles = C.kinds
      .map(
        (
          k,
        ) => `<button type="button" aria-pressed="${k === kind}" data-cmd="cornerType:${k}" aria-label="${names[k]}" title="${names[k]}">
        <svg viewBox="0 0 27 27" aria-hidden="true"><path d="M4 20V4H21" stroke-dasharray="2 2" opacity=".55"/><path d="${shapes[k]}" stroke-width="2.1"/></svg>
        </button>`,
      )
      .join('')
    return (
      title +
      `<div class="pc-sub">Corner style <strong>${names[kind] || 'Mixed'}</strong></div><div class="pc-types">${styles}</div>` +
      f('radius', amount, radius, 'number', { step: 0.1, min: 0, max: 5000, placeholder: 'Mixed' }) +
      `<input class="pc-range" type="range" min="0" max="${max}" step="0.1" value="${radius === '' ? short(sample.radius) : radius}" aria-label="Drag to change corner size" data-bind="cornerRange">` +
      '<output id="pcResult"></output><div class="pt-row lab-row">' +
      b('sharpCorners', 'square', 'Make sharp') +
      b('matchCorners', 'scan', 'Select similar', 'Select corners with the same style and size') +
      '</div>' +
      help(
        'Click a corner to edit it. Shift, Control or Option adds corners. Drag a handle to set the size.',
      )
    )
  }
  function action(v, k, val) {
    if (k === 'cornerType') apply(v, { corner: val })
    else if (k === 'allCorners') all()
    else if (k === 'sharpCorners') apply(v, { radius: 0 })
    else if (k === 'matchCorners') {
      const get = C.attributes(v),
        a = get([...selected][0])
      selected = new Set(usable.filter((i) => get(i).corner === a.corner && get(i).radius === a.radius))
    } else return false
    return true
  }
  function set(v, value, key) {
    const val = Math.min(5000, Math.max(0, value))
    apply(v, { radius: val })
    const other = query('[data-bind="' + (key === 'radius' ? 'cornerRange' : 'radius') + '"]')
    if (other) {
      if (other.type === 'range' && +other.max < val) other.max = val
      other.value = short(val)
    }
  }
  function draw(v, drag, z, dot) {
    let info
    try {
      info = C.describe(path, v)
    } catch {
      info = model
    }
    const out = query('#pcResult')
    const limited = info.filter((o) => selected.has(o.index) && o.limited)
    if (out) {
      out.classList.toggle('pc-limited', limited.length > 0)
      out.textContent = limited.length
        ? selected.size === 1
          ? 'Fits up to ' + short(limited[0].radius) + ' px here.'
          : limited.length + ' limited by adjacent edges.'
        : selected.size === 1
          ? short(info[[...selected][0]].angle) +
            '° turn · ' +
            short(info[[...selected][0]].radius) +
            ' px applied'
          : ''
    }
    const showAll = usable.length <= 20
    const nodes = [],
      handles = []
    for (const i of usable) {
      const item = info[i],
        picked = selected.has(i)
      const [x, y] = item.point
      nodes.push(dot('node-' + i, x, y, picked))
      if (!item.handle || (!showAll && !picked) || (!showAll && selected.size > 20 && drag?.index !== i))
        continue
      const [cx, cy] = item.handle
      if (Math.hypot(cx - x, cy - y) < 13 * z) continue
      const focus = picked && (selected.size === 1 || drag?.index === i)
      if (focus && item.corner === 'round')
        handles.push(
          `<circle pointer-events="none" cx="${cx}" cy="${cy}" r="${item.radius}" fill="none" stroke="#ad3f6c" stroke-width="${z * 1.3}" stroke-dasharray="${4 * z} ${3 * z}"/>`,
        )
      handles.push(`<path d="M${x} ${y}L${cx} ${cy}" pointer-events="none" fill="none" stroke="${picked ? '#724bd5' : '#68718a'}" stroke-width="${z * 1.2}" stroke-dasharray="${3 * z} ${2 * z}"/>
        <circle data-point="corner-${i}" cx="${cx}" cy="${cy}" r="${z * 5.2}" fill="${picked ? '#d64476' : '#ffffff'}" stroke="${picked ? '#ffffff' : '#6942ce'}" stroke-width="${z * 1.75}"><title>Corner ${i + 1} · ${short(item.radius)} px</title></circle>`)
      if (drag?.index === i && drag.moved) {
        const txt = short(item.radius) + ' px'
        handles.push(
          `<g pointer-events="none" transform="translate(${cx + z * 9} ${cy - z * 30}) scale(${z})"><rect rx="5" width="79" height="23" fill="#38266e"/><text x="39.5" text-anchor="middle" y="16" fill="white" font-size="12">${txt}</text></g>`,
        )
      }
    }
    if (drag?.kind === 'cornerBox') {
      const a = drag.from,
        b = drag.to
      handles.push(
        `<rect pointer-events="none" x="${Math.min(a.x, b.x)}" y="${Math.min(a.y, b.y)}" width="${Math.abs(b.x - a.x)}" height="${Math.abs(b.y - a.y)}" stroke="#6848db" stroke-width="${z}" fill="none" stroke-dasharray="${z * 4} ${z * 3}"/>`,
      )
    }
    return handles.join('') + nodes.join('')
  }
  function begin(v, e, p, key) {
    const add = e.shiftKey || e.altKey || e.metaKey || e.ctrlKey
    if (!key) return { kind: 'cornerBox', from: p, to: p, initial: add ? [...selected] : [] }
    const [handle, number] = key.split('-')
    const index = Number(number)
    if (!model[index]?.available) return null
    if (add) {
      if (selected.has(index)) selected.delete(index)
      else selected.add(index)
      return null
    }
    const group = selected.size < usable.length && selected.has(index) && selected.size > 1
    if (!group) selected = new Set([index])
    const corner = C.attributes(v)(index).corner
    const phi = (model[index].angle * Math.PI) / 360
    const factor = corner === 'round' ? Math.sin(phi) : 1 / Math.max(0.0001, 2 * Math.cos(phi))
    const pos = handle === 'corner' ? C.describe(path, v)[index]?.handle : null
    return {
      kind: 'corner',
      from: p,
      index,
      factor,
      group,
      delta: pos ? [pos[0] - p.x, pos[1] - p.y] : [0, 0],
      x: e.clientX,
      y: e.clientY,
    }
  }
  function move(v, e, p, drag) {
    if (drag.kind === 'cornerBox') {
      const a = drag.from
      drag.to = p
      selected = new Set(drag.initial)
      for (const i of usable) {
        const [x, y] = model[i].point
        if (
          x >= Math.min(a.x, p.x) &&
          x <= Math.max(a.x, p.x) &&
          y >= Math.min(a.y, p.y) &&
          y <= Math.max(a.y, p.y)
        )
          selected.add(i)
      }
      return
    }
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 2) return
    drag.moved = true
    const [x, y] = model[drag.index].point
    const distance = Math.hypot(p.x + drag.delta[0] - x, p.y + drag.delta[1] - y) * drag.factor
    set(v, e.shiftKey ? Math.round(distance / 5) * 5 : Math.round(distance * 10) / 10)
  }
  function end(drag) {
    if (drag.kind === 'corner' && drag.group && !drag.moved) selected = new Set([drag.index])
  }
  function key(v, e) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') all()
    else if (e.key === 'Delete' || e.key === 'Backspace') apply(v, { radius: 0 })
    else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && selected.size) {
      const change = (e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)
      set(v, C.attributes(v)([...selected][0]).radius + change)
    } else return false
    return true
  }
  return { panel, action, set, draw, begin, move, end, key }
}
