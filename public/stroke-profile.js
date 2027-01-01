// Profile entries are [position, width factor, optional balance]. Interpolate
// edge distances independently. Changing just one side then leaves the other
// side fixed over the whole interval between neighboring handles.
const StrokeProfile = (() => {
  const check = (ok, message) => {
    if (!ok) throw Error(message)
  }
  function number(v, min, max) {
    check(Number.isFinite(v) && v >= min && v <= max, 'Choose a value between ' + min + ' and ' + max + '.')
    return v
  }
  const base = (p) => p.nib?.offset ?? 0
  function edges(p, row) {
    const bias = row[2] ?? base(p)
    const r = (row[1] * p.width) / 2
    return { left: r * (1 + bias), right: r * (1 - bias), balance: bias }
  }
  // On a straight centerline, the editor's eased width on each interval is
  // a cubic. Its two controls have the same normal distances as their ends.
  function straight(p, start, end, xy = (x, y) => x + ' ' + y) {
    const [x, y] = start,
      dx = end[0] - x,
      dy = end[1] - y,
      len = Math.hypot(dx, dy)
    const at = (f, w) => xy(x + dx * f + (dy / len) * w, y + dy * f - (dx / len) * w)
    const rows = p.profile.map((row) => [p.reverse ? 1 - row[0] : row[0], edges(p, row)])
    if (p.reverse) rows.reverse()
    function edge(values, left) {
      const offset = ([, v]) => (left ? v.left : -v.right)
      const first = values[0]
      let d =
        left || first[1].left + first[1].right > 0 ? (left ? 'M' : 'L') + at(first[0], offset(first)) : ''
      for (let j = 1; j < values.length; j++) {
        const a = values[j - 1],
          b = values[j]
        const span = (b[0] - a[0]) / 3
        d +=
          p.smooth === false
            ? 'L'
            : 'C' + at(a[0] + span, offset(a)) + ' ' + at(b[0] - span, offset(b)) + ' '
        d += at(b[0], offset(b))
      }
      return d
    }
    return edge(rows, true) + edge(rows.reverse(), false) + 'Z'
  }
  function at(p, t) {
    const list = p.profile
    const f = Math.min(1, Math.max(0, t))
    const j = list.findIndex((v, i) => i > 0 && v[0] >= f)
    const a = list[j - 1],
      b = list[j]
    const x = (f - a[0]) / (b[0] - a[0])
    const u = p.smooth === false ? x : x * x * (3 - 2 * x)
    const width = a[1] + (b[1] - a[1]) * u
    const offset = base(p)
    if (a[2] == null && b[2] == null) return { width, balance: offset, explicit: false }
    const start = (a[2] ?? offset) * a[1]
    const end = (b[2] ?? offset) * b[1]
    const delta = start + (end - start) * u
    const balance =
      width > 1e-10 ? Math.max(-1, Math.min(1, delta / width)) : ((u < 0.5 ? a[2] : b[2]) ?? offset)
    return { width, balance, explicit: true }
  }
  const sample = (p, t) => at(p, p.reverse ? 1 - t : t)
  function row(p, t, index, factor) {
    const a = sample(p, t)
    return [index, factor ?? a.width, ...(a.explicit ? [a.balance] : [])]
  }
  function setSides(p, index, left, right) {
    const item = p.profile[index]
    const length = number(left, 0, 8 * p.width) + number(right, 0, 8 * p.width)
    check(length <= 8 * p.width + 1e-8, 'Keep the total width below eight times the base width.')
    item[1] = Math.min(8, length / p.width)
    item[2] = length ? (left - right) / length : 0
    return p
  }
  function edit(p, a) {
    if (a.pixels != null) {
      number(a.pixels, 0, 8 * p.width)
      check(a.value === undefined, 'Choose an absolute width or a width factor.')
      a = { ...a, value: Math.min(8, a.pixels / p.width) }
    }
    const list = p.profile
    const side = a.left != null || a.right != null
    check(
      !side || (a.value === undefined && a.balance === undefined),
      'Enter edge distances or a total width and balance.',
    )
    let i = a.index
    if (i == null) {
      const t = number(a.at, 0.00001, 0.99999)
      check(list.length < 64, 'Keep at most 64 width handles.')
      i = list.findIndex((v) => v[0] >= t)
      check(list[i - 1][0] < t && list[i][0] > t, 'Choose a position between existing handles.')
      const current = at(p, t)
      list.splice(i, 0, [t, current.width, ...(current.explicit ? [current.balance] : [])])
    } else {
      check(Number.isSafeInteger(i) && i >= 0 && i < list.length, 'Choose an existing width handle.')
      if (a.value === null) {
        check(i > 0 && i < list.length - 1, 'Keep the first and last width handles.')
        check(a.at == null && a.balance === undefined, 'Remove the handle separately from a width edit.')
        list.splice(i, 1)
        return p
      }
      if (a.at != null) {
        const x = number(a.at, 0, 1)
        check(
          i > 0 && i < list.length - 1 && list[i - 1][0] < x && list[i + 1][0] > x,
          'Move between adjacent handles.',
        )
        list[i][0] = x
      }
    }
    if (side) {
      const { left, right } = edges(p, list[i])
      return setSides(p, i, a.left ?? left, a.right ?? right)
    }
    if (a.value != null) list[i][1] = number(a.value, 0, 8)
    if (a.balance === null) list[i].length = 2
    else if (a.balance != null) list[i][2] = number(a.balance, -1, 1)
    return p
  }
  function validateEdit(item) {
    check(
      item &&
        typeof item === 'object' &&
        !Array.isArray(item) &&
        Object.keys(item).every((k) =>
          ['index', 'at', 'value', 'balance', 'left', 'right', 'pixels'].includes(k),
        ),
      'Choose a width handle and its new settings.',
    )
    if (item.pixels !== undefined) number(item.pixels, 0, 8000)
    if (item.at !== undefined) number(item.at, 0, 1)
    if (item.index !== undefined)
      check(
        Number.isSafeInteger(item.index) && item.index >= 0 && item.index < 64,
        'Choose a width handle.',
      )
    check(item.at != null || item.index != null, 'Choose a width handle or a position.')
    if (item.index == null) check(item.value !== null, 'Choose an existing handle to remove.')
    if (item.value != null) number(item.value, 0, 8)
    if (item.balance != null) number(item.balance, -1, 1)
    for (const k of ['left', 'right']) if (item[k] !== undefined) number(item[k], 0, 8000)
  }
  function sides(p, mode) {
    check(['center', 'mirror'].includes(mode), 'Choose center or mirror.')
    for (const row of p.profile) row[2] = mode === 'center' ? 0 : -(row[2] ?? base(p))
    return p
  }
  function edits(p, list) {
    check(Array.isArray(list) && list.length <= 128, 'Use up to 128 width edits.')
    for (const item of list) {
      validateEdit(item)
      edit(p, item)
    }
    return p
  }
  function current(o) {
    if (InkStudio.shape(o)) return InkStudio.current(o)
    const p = structuredClone(o.construction.settings)
    check(p.action === 'profile', 'Select a stroke with an editable width profile.')
    p.width = Math.min(1000, Math.max(0.1, p.width * Appearance.strokeFactor(o)))
    const [a, b, c, d] = o.matrix
    if (a * d - b * c < 0) mirror(p)
    return p
  }
  function mirror(p) {
    for (const r of p.profile) if (r[2] != null) r[2] *= -1
  }
  function handles(path, p) {
    const round = (n) => Math.round(n * 1e5) / 1e5
    return p.profile.map((r, index) => {
      const [f, width] = r
      const t = p.reverse ? 1 - f : f
      const [x, y, nx, ny] = InkStudio.at(path, t)
      const { left, right, balance } = edges(p, r)
      return {
        index,
        at: f,
        width,
        balance,
        left,
        right,
        point: [round(x), round(y)],
        normal: [round(nx), round(ny)],
      }
    })
  }
  // The grips sit just outside the painted edges. Dragging one edge can
  // preserve the opposite distance, or preserve their existing proportions.
  function drag(p, handle, side, point, offset, independent) {
    const [x, y] = point,
      [cx, cy] = handle.point,
      [nx, ny] = handle.normal
    const d = Math.max(0, ((x - cx) * nx + (y - cy) * ny) * (side === 'left' ? 1 : -1) - offset)
    const other = side === 'left' ? handle.right : handle.left
    if (independent || (handle[side] === 0 && other > 0)) {
      return { [side]: Math.min(Math.max(0, p.width * 8 - other), d) }
    }
    const ratio = 1 + (side === 'left' ? 1 : -1) * handle.balance
    return { value: Math.min(8, (2 * d) / (p.width * (ratio || 1))), ...(ratio ? {} : { balance: 0 }) }
  }
  function nearest(path, p, point) {
    const location = path.getNearestLocation(point)
    if (!location || !(path.length > 0)) return 0
    return p.reverse ? 1 - location.offset / path.length : location.offset / path.length
  }
  function positions(n, p) {
    const uniform = Array.from({ length: n + 1 }, (_, i) => i / n)
    for (const [x] of p.profile) {
      const f = p.reverse ? 1 - x : x
      if (Math.abs(Math.round(f * n) - f * n) > 1e-7) uniform.push(f)
    }
    return uniform.length === n + 1 ? uniform : uniform.sort((a, b) => a - b)
  }
  return {
    sample,
    at,
    row,
    edges,
    straight,
    edit,
    edits,
    sides,
    validateEdit,
    handles,
    mirror,
    current,
    drag,
    nearest,
    positions,
  }
})()
