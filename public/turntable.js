// Reproject the saved illustration for each pose. A sequence switches
// between real drawing states only. No path is inferred between models.
const Turntable = (() => {
  const P = ProteinArt,
    M = P.models
  const cycles = { loop: 'Loop', once: 'Play once', swing: 'Back and forth' }
  const easing = { linear: 'Constant', smooth: 'Ease in and out' }
  const angles = ['yaw', 'pitch', 'roll']
  const fields = ['objects', 'captions', 'cycle', 'frames', 'models', 'easing', 'framing', ...angles]
  const check = (v, m = 'Check the settings for the 3D turntable.') => {
    if (!v) throw Error(m)
  }
  const choice = (v, all) => {
    check(typeof v === 'string' && Object.hasOwn(all, v))
    return v
  }
  const angle = (v) => {
    check(Number.isFinite(v) && Math.abs(v) <= 1440, 'Choose an angle from −1440° to 1440°.')
    return v
  }
  const source = (o) => !!o?.trace?.drawing && !o.parts && !o.partSets
  const caption = (o) => o?.kind === 'text' && !o.typeset && !o.field
  const idsFor = (o) => M.ids(o.trace.drawing)
  const common = (objects) =>
    objects.length ? idsFor(objects[0]).filter((id) => objects.every((o) => idsFor(o).includes(id))) : []
  const path = (models, cycle) =>
    cycle === 'swing' && models.length > 2 ? models.concat(models.slice(1, -1).reverse()) : models
  function track(raw, things, layers, strict = false) {
    check(
      raw &&
        typeof raw === 'object' &&
        !Array.isArray(raw) &&
        Object.keys(raw).every((k) => fields.includes(k)),
    )
    const set = new Set(layers),
      byId = new Map(things.map((o) => [o.id, o])),
      used = new Set()
    function ids(list, test, what) {
      check(Array.isArray(list) && list.length <= 8, 'Choose up to eight ' + what + '.')
      return list.filter((id) => {
        check(
          typeof id === 'string' && /^[\w-]{1,80}$/.test(id) && !used.has(id),
          'Use each layer just once in a turntable.',
        )
        used.add(id)
        const ok = set.has(id) && test(byId.get(id))
        check(ok || !strict, 'Choose visible ' + what + ' on this page.')
        return ok
      })
    }
    const objects = ids(raw.objects, source, 'editable 3D drawings without individual path edits')
    const captions = ids(raw.captions ?? [], caption, 'plain text labels')
    check(objects.length || !strict, 'Choose a 3D drawing to animate.')
    if (!objects.length) return null
    const cycle = choice(raw.cycle ?? 'loop', cycles)
    const timing = choice(raw.easing ?? 'linear', easing)
    const framing = choice(raw.framing ?? 'steady', P.framing)
    const commonIds = common(objects.map((k) => byId.get(k)))
    let models = []
    if (raw.models != null) {
      M.list(raw.models)
      models = raw.models.filter((n) => commonIds.includes(n))
      check(
        !strict || models.length === raw.models.length,
        'Choose model numbers saved in every selected drawing.',
      )
      if (!models.length) return null
    }
    const yaw = angle(raw.yaw ?? (models.length || raw.pitch != null || raw.roll != null ? 0 : 360))
    const pitch = angle(raw.pitch ?? 0),
      roll = angle(raw.roll ?? 0)
    const turning = Boolean(yaw || pitch || roll)
    if (!turning && models.length < 2) {
      check(!strict, 'Set an angle or choose two or more models.')
      return null
    }
    const steps = path(models, cycle)
    const frames = raw.frames ?? (turning ? Math.max(60, steps.length) : steps.length)
    const min = Math.max(2, steps.length, cycle === 'swing' && turning ? 3 : 2)
    check(
      Number.isInteger(frames) && frames >= min && frames <= 300,
      'Set a frame count between ' + min + ' and 300 for this sequence.',
    )
    return {
      objects,
      captions,
      yaw,
      pitch,
      roll,
      frames,
      cycle,
      easing: timing,
      framing,
      ...(models.length ? { models } : {}),
    }
  }
  function remap(v, map) {
    return {
      ...v,
      objects: v.objects.map((k) => map.get(k)),
      captions: v.captions.map((k) => map.get(k)),
      ...(v.models ? { models: v.models.slice() } : {}),
    }
  }
  const norm = (a) => ((a + 5400 + 180) % 360) - 180
  const round = (a) => Math.round(a * 100) / 100 || 0
  function pose(v, frame) {
    const n = v.frames
    check(Number.isInteger(frame) && frame >= 0 && frame < n, 'Choose a frame on this 3D turntable.')
    const peak = Math.floor(n / 2)
    let t =
      v.cycle === 'once'
        ? frame / (n - 1)
        : v.cycle === 'loop'
          ? frame / n
          : frame <= peak
            ? frame / peak
            : (n - frame) / (n - peak)
    if (v.easing === 'smooth') t = t * t * (3 - 2 * t)
    const steps = path(v.models || [], v.cycle)
    const model = steps[Math.floor((frame * steps.length) / n)]
    return {
      frame: frame + 1,
      ...(model != null ? { model } : {}),
      yaw: v.yaw * t,
      pitch: v.pitch * t,
      roll: v.roll * t,
    }
  }
  function label(v, p) {
    const a = angles.filter((k) => v[k] !== 0).map((k) => round(p[k]) + '°')
    return (p.model ? 'Model ' + p.model : '') + (p.model && a.length ? ' · ' : '') + a.join(' / ')
  }
  function info(v) {
    const start = pose(v, 0),
      end = pose(v, v.frames - 1)
    return { ...v, count: v.frames, from: label(v, start), to: label(v, end) }
  }
  function painter(v, things, plane) {
    if (!v) return null
    const p = pose(v, plane ?? v.frames - 1)
    const first = things.find(
      (o) =>
        v.objects.includes(o.id) &&
        !o.hidden &&
        !o.folioHidden &&
        !o.maskLayer &&
        o.opacity !== 0 &&
        source(o),
    )
    if (!first) return null
    const value = label(v, p)
    const fields = {
      index: p.frame,
      total: v.frames,
      model: p.model ?? first.trace.drawing.model,
      label: value,
      yaw: round(p.yaw),
      pitch: round(p.pitch),
      roll: round(p.roll),
    }
    return (o) => {
      if (v.objects.includes(o.id)) {
        const d = o.trace.drawing
        const base = o.trace.view
        const drawing = p.model == null ? d : M.choose(d, p.model)
        const view = { ...base, framing: v.framing }
        for (const k of angles) view[k] = norm(base[k] + p[k])
        try {
          o.trace = P.project(drawing, view, false)
        } catch (e) {
          throw Error('3D frame ' + p.frame + ' · ' + e.message)
        }
        delete o.src
      } else if (v.captions.includes(o.id)) {
        const tags = /\{(label|model|index|total|yaw|pitch|roll)\}/g
        o.text = tags.test(o.text) ? o.text.replace(tags, (_, k) => String(fields[k])) : value
        for (const field of ['runs', 'wraps', 'originalInk']) delete o[field]
      }
    }
  }
  function join(movie, turntable) {
    if (!movie || !turntable) return
    check(
      !turntable.captions.some((k) => movie.captions.includes(k)),
      'Choose separate captions for the image and the 3D turntable.',
    )
    check(
      turntable.frames === movie.count,
      'Set the 3D turntable to ' + movie.count + ' frames to play it with the image, or use another step.',
    )
  }
  const help =
    'Use action turntable to append, or pass step to edit a step by ID or number from one. Select editable protein drawings and plain captions or pass turntable.objects and turntable.captions as ID lists. Set yaw, pitch and roll as relative signed degrees and frames (2–300). The default is yaw 360 over 60 frames. Use cycle loop, once or swing and easing linear or smooth. Framing steady holds the camera distance fixed. Use fit to fit each view independently. Use models for an ordered list of saved model numbers. With models alone each drawing is shown once per pass. Set fps or holdMs. Captions accept {label}, {model}, {index}, {total}, {yaw}, {pitch}, {roll}. Angles are displacements in degrees. stopTurntable keeps the layers.'
  return {
    track,
    source,
    caption,
    common,
    remap,
    pose,
    label,
    info,
    painter,
    join,
    cycles,
    easing,
    angles,
    help,
  }
})()
