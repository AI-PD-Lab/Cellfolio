// Resize rules follow the plane of the page. A stored reference rectangle
// prevents proportional fits and size limits accumulating round-off or drift
// when width and height change in separate edits.
const Constraints = (() => {
  const defaults = {
    x: 'start',
    y: 'start',
    width: 'fixed',
    height: 'fixed',
    fit: 'free',
    styles: false,
    minWidth: 0,
    minHeight: 0,
    maxWidth: 0,
    maxHeight: 0,
  }
  const align = ['start', 'center', 'end', 'relative']
  const resize = ['fixed', 'scale', 'stretch']
  const fit = ['free', 'contain', 'cover', 'width', 'height']
  const sizeKeys = ['minWidth', 'minHeight', 'maxWidth', 'maxHeight']
  const check = (v, m) => {
    if (!v) throw Error(m)
  }
  const token = (v) =>
    typeof v === 'string' &&
    /^[\w-]{1,80}$/.test(v) &&
    !['constructor', 'prototype', '__proto__'].includes(v)
  const guide = () => ({
    defaults,
    align,
    resize,
    fit,
    optionsHelp: [
      'With no frame, constrain to the artboard. Supply the ID of an ordinary layer to follow its position and dimensions. Frame bounds are evaluated before rotation. Labels stay upright. Set clear:true to unpin.',
      'Choose x and y alignment independently. start, center and end retain the offset from that edge or center. relative preserves the fractional center. Width and height can stay fixed, scale in proportion to the frame or stretch by the change in frame size. Stretch keeps both margins by default.',
      'Use fit contain (smaller ratio), cover (larger ratio), width or height to preserve aspect. minWidth, minHeight, maxWidth and maxHeight limit size in page px, 0 leaves a limit unset. styles scales font sizes, strokes and brush units with the artwork.',
      'With together:true, the selection follows one shared bounding box. Manual adjustments establish a new reference. Locked items and assemblies containing them stay fixed. For attached connectors, constrain the targets instead.',
      'On an artboard or canvas resize, pins apply automatically unless scale or center is set. Pass constraints:true to honor pins even when fitting the rest, or false to rebase them without moving the artwork. Use inspect_figure with constraints:true to see the full dependency list.',
    ],
    recipes: [
      { op: 'constraints', ids: ['legend'], options: { x: 'end', y: 'end' } },
      {
        op: 'constraints',
        ids: ['label'],
        options: { frame: 'photo', x: 'center', y: 'end', width: 'stretch' },
      },
      {
        op: 'constraints',
        ids: ['plot', 'key'],
        options: {
          together: true,
          width: 'scale',
          height: 'scale',
          fit: 'contain',
          x: 'relative',
          y: 'relative',
          styles: true,
        },
      },
      { op: 'artboard', options: { action: 'duplicate', width: 1800, height: 800, constraints: true } },
    ],
  })
  const box = (items) => {
    const x = Math.min(...items.map((o) => o.x)),
      y = Math.min(...items.map((o) => o.y))
    return {
      x,
      y,
      w: Math.max(...items.map((o) => o.x + o.w)) - x,
      h: Math.max(...items.map((o) => o.y + o.h)) - y,
    }
  }
  const changed = (a, b) => !a || !b || ['x', 'y', 'w', 'h'].some((k) => Math.abs(a[k] - b[k]) > 1e-6)
  const rect = (d) => ({ x: 0, y: 0, w: d.w, h: d.h })
  const base = (parent, child) => [
    parent.w,
    parent.h,
    child.x - parent.x,
    child.y - parent.y,
    child.w,
    child.h,
  ]
  function settings(value) {
    check(
      value && typeof value === 'object' && !Array.isArray(value),
      'Choose a valid set of layout constraints.',
    )
    const v = { ...defaults, ...value }
    for (const k of Object.keys(v))
      check(
        Object.hasOwn(defaults, k) || ['frame', 'bundle', 'base'].includes(k),
        'Unknown layout constraint.',
      )
    check(
      align.includes(v.x) &&
        align.includes(v.y) &&
        resize.includes(v.width) &&
        resize.includes(v.height) &&
        fit.includes(v.fit),
      'Choose a valid anchor and resizing mode.',
    )
    check(typeof v.styles === 'boolean', 'Choose whether to resize text and strokes.')
    for (const k of sizeKeys)
      check(
        Number.isFinite(v[k]) && v[k] >= 0 && v[k] <= 50000,
        'Use a size limit between 0 and 50,000 px.',
      )
    check(
      (!v.maxWidth || v.minWidth <= v.maxWidth) && (!v.maxHeight || v.minHeight <= v.maxHeight),
      'Minimum sizes cannot exceed maximum sizes.',
    )
    for (const key of ['frame', 'bundle'])
      if (key in v) check(token(v[key]), 'Use a valid layout parent or collection ID.')
    check(
      Array.isArray(v.base) &&
        v.base.length === 6 &&
        v.base.every((x) => Number.isFinite(x) && Math.abs(x) <= 200000) &&
        v.base[0] > 0 &&
        v.base[1] > 0 &&
        v.base[4] >= 0 &&
        v.base[5] >= 0,
      'Check the original frame and artwork sizes.',
    )
    v.base = [...v.base]
    return v
  }
  function project(v, parent) {
    const [pw, ph, x, y, w, h] = v.base
    const dimension = (m, n, p, q) => (m === 'fixed' ? n : m === 'scale' ? (n * q) / p : n + q - p)
    const position = (mode, start, length, p, q, next) =>
      mode === 'end'
        ? start + q - p + length - next
        : mode === 'center'
          ? start + (q - p + length - next) / 2
          : mode === 'relative'
            ? ((start + length / 2) * q) / p - next / 2
            : start
    const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi || 50000, n))
    let width = dimension(v.width, w, pw, parent.w),
      height = dimension(v.height, h, ph, parent.h)
    if (v.fit !== 'free' && w > 0 && h > 0) {
      const sx = width / w,
        sy = height / h
      const factor =
        v.fit === 'width'
          ? sx
          : v.fit === 'height'
            ? sy
            : v.fit === 'contain'
              ? Math.min(sx, sy)
              : Math.max(sx, sy)
      const min = Math.max(Math.min(w, 1) / w, Math.min(h, 1) / h, v.minWidth / w, v.minHeight / h)
      const max = Math.min((v.maxWidth || 50000) / w, (v.maxHeight || 50000) / h)
      const ratio = Math.max(Math.min(min, max), Math.min(max, factor))
      width = w * ratio
      height = h * ratio
    } else {
      width = w ? clamp(width, v.minWidth || Math.min(w, 1), v.maxWidth) : 0
      height = h ? clamp(height, v.minHeight || Math.min(h, 1), v.maxHeight) : 0
    }
    return {
      x: clamp(parent.x + position(v.x, x, w, pw, parent.w, width), -50000, 50000),
      y: clamp(parent.y + position(v.y, y, h, ph, parent.h, height), -50000, 50000),
      w: width,
      h: height,
    }
  }
  function capture(d) {
    if (!d.things.some((o) => o.pins)) return null
    return {
      board: d.board,
      w: d.w,
      h: d.h,
      things: d.things.map(({ id, x, y, w, h, pins, fs, weight, unit }) => ({
        id,
        x,
        y,
        w,
        h,
        pins,
        fs,
        weight,
        unit,
      })),
    }
  }
  function batches(d, repair = true) {
    const layers = new Map(d.things.map((o) => [o.id, o]))
    const groups = new Map(),
      lookup = new Map()
    for (const o of d.things) {
      const v = o.pins
      if (!v) continue
      const frame = layers.get(v.frame)
      if ((v.frame && (!frame || frame.from || frame.to)) || o.from || o.to) {
        if (!repair) throw Error('Choose a frame on this artboard. Pin the endpoints of connected lines.')
        delete o.pins
        continue
      }
      const key = v.bundle ? 'b:' + v.bundle : 'i:' + o.id
      if (!groups.has(key)) groups.set(key, { key, frame, items: [], v })
      const b = groups.get(key)
      check(
        b.frame === frame &&
          Object.keys(defaults).every((k) => v[k] === b.v[k]) &&
          v.base.every((n, i) => n === b.v.base[i]),
        'Reapply shared constraints to the full selection.',
      )
      b.items.push(o)
      lookup.set(o, b)
    }
    const ordered = [],
      seen = new Set(),
      pending = new Set()
    function add(b, depth) {
      if (seen.has(b)) return
      check(!pending.has(b), 'A layout cannot be pinned to itself or to one of its descendants.')
      check(depth <= 64, 'Keep layout nesting within 64 levels.')
      pending.add(b)
      const parent = lookup.get(b.frame)
      if (parent) add(parent, depth + 1)
      b.depth = (parent?.depth || 0) + 1
      check(b.depth <= 64, 'Keep layout nesting within 64 levels.')
      pending.delete(b)
      seen.add(b)
      ordered.push(b)
    }
    for (const b of groups.values()) add(b, 1)
    return ordered
  }
  function rebase(items, parent) {
    const ref = base(parent, box(items))
    if (ref[0] <= 0 || ref[1] <= 0) return
    for (const o of items) {
      o.pins = { ...o.pins, base: ref }
      if (items.length === 1) delete o.pins.bundle
    }
  }
  function assign(d, items, a) {
    const { clear = false, together = false, frame, ...opts } = a
    check(
      typeof together === 'boolean' && typeof clear === 'boolean',
      'Choose whether to constrain the selection together.',
    )
    const parent = frame == null ? rect(d) : d.things.find((o) => o.id === frame)
    check(
      clear || (parent && !parent.from && !parent.to && parent.w > 0 && parent.h > 0),
      'Choose an existing frame with positive width and height.',
    )
    check(clear || !items.includes(parent), 'Choose a frame outside the selection.')
    const shared = together && items.length > 1
    const bundle = shared ? crypto.randomUUID() : null
    const envelope = shared ? box(items) : null
    const old = new Set(items.map((o) => o.pins?.bundle).filter(Boolean))
    for (const o of items) {
      if (clear) {
        delete o.pins
        continue
      }
      check(!o.from && !o.to, 'Pin the endpoints of a connected line.')
      const pins = settings({
        ...opts,
        ...(frame != null ? { frame } : {}),
        ...(shared ? { bundle } : {}),
        base: base(parent, envelope || o),
      })
      const [, , , , w, h] = pins.base
      if (pins.fit !== 'free' && w > 0 && h > 0)
        check(
          Math.max(pins.minWidth / w, pins.minHeight / h) <=
            Math.min((pins.maxWidth || 50000) / w, (pins.maxHeight || 50000) / h),
          'These limits cannot preserve the aspect ratio.',
        )
      o.pins = pins
    }
    for (const b of batches(d, false)) if (old.has(b.v.bundle)) rebase(b.items, b.frame || rect(d))
    return items
  }
  function remap(items, ids) {
    const groups = new Map()
    for (const o of items) {
      const v = o.pins
      if (!v) continue
      if (v.frame) {
        if (!ids.has(v.frame)) {
          delete o.pins
          continue
        }
        v.frame = ids.get(v.frame)
      }
      if (v.bundle) {
        if (!groups.has(v.bundle)) groups.set(v.bundle, crypto.randomUUID())
        v.bundle = groups.get(v.bundle)
      }
    }
  }

  function changeBox(items, source, b, goal, scaleStyle) {
    const ratio = (to, from) => (from > 0 ? to / from : 1)
    const sx = ratio(goal.w, b.w),
      sy = ratio(goal.h, b.h),
      k = Math.min(sx, sy)
    const scaled = (n, min, max) => Math.max(min, Math.min(max, n * k))
    for (let i = 0; i < items.length; i++) {
      const target = items[i],
        p = source[i]
      const x = goal.x + (p.x - b.x) * sx,
        y = goal.y + (p.y - b.y) * sy
      Object.assign(target, items.length === 1 ? goal : { x, y, w: p.w * sx, h: p.h * sy })
      if (scaleStyle) {
        if (p.fs) target.fs = scaled(p.fs, 0.01, 5000)
        if (p.weight) target.weight = scaled(p.weight, 0.1, 100)
        if (p.unit) target.unit = scaled(p.unit, 1, 1000)
      } else if (p !== target) {
        for (const k of ['fs', 'unit', 'weight']) if (p[k] != null) target[k] = p[k]
      }
      if (p.fs && !target.typeset && target.wraps && Math.abs(sx - (scaleStyle ? k : 1)) > 1e-6)
        delete target.wraps
    }
  }
  // Apply top-down so a child can depend on another constrained layer. The
  // directly manipulated layers establish fresh references on pointer-up.
  function sync(previous, d, { preview = null, resize = false, enabled = true } = {}) {
    if (!d.things.some((o) => o.pins)) return
    const before = new Map((previous?.things || []).map((o) => [o.id, o]))
    const counts = new Map()
    for (const o of before.values())
      if (o.pins?.bundle) counts.set(o.pins.bundle, (counts.get(o.pins.bundle) || 0) + 1)
    for (const { items, v, frame } of batches(d)) {
      const parent = frame || rect(d),
        prior = frame ? before.get(frame.id) : previous ? rect(previous) : null
      if (parent.w <= 0 || parent.h <= 0) continue
      const old = items.map((o) => before.get(o.id))
      const fresh =
        !prior ||
        old.some((o) => !o?.pins || o.pins.frame !== v.frame || o.pins.bundle !== v.bundle) ||
        (v.bundle && items.length !== counts.get(v.bundle))
      const targetMoved = changed(prior, parent)
      const manual = items.some((o, i) => changed(old[i], o))
      if (fresh || items.some((o) => o.locked) || !enabled || (!frame && !resize && targetMoved)) {
        if (!preview && (fresh || targetMoved || manual)) rebase(items, parent)
        continue
      }
      if (preview && items.some((o) => preview.has(o.id))) continue
      const goal = project(v, parent)
      // Canvas() may already have previewed the final snapped position.
      const current = box(items)
      if (!preview && !resize && manual) {
        if (!targetMoved || changed(current, goal)) rebase(items, parent)
        continue
      }
      if (!targetMoved && !preview && !(resize && manual)) continue
      if (preview && !targetMoved && !manual) continue
      const source = resize || preview ? old : items
      if (!targetMoved && (preview || resize)) {
        changeBox(items, old, box(old), box(old), false)
        continue
      }
      changeBox(items, source, box(source), goal, v.styles)
    }
  }
  function page(old, target, options) {
    const enabled = options.constraints ?? (!options.scale && !options.center)
    check(typeof enabled === 'boolean', 'Choose whether to use constraints when resizing.')
    sync(old, target, { resize: true, enabled })
  }
  function describe(d) {
    return batches(d).map(({ items, v, frame }) => ({
      ids: items.map((o) => o.id),
      frame: frame?.id || null,
      frameBox: frame ? { x: frame.x, y: frame.y, w: frame.w, h: frame.h } : rect(d),
      bounds: box(items),
      rules: v,
      blocked: items.some((o) => o.locked),
    }))
  }
  return { defaults, settings, guide, project, capture, batches, assign, remap, sync, page, describe, box }
})()
