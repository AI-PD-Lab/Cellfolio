// An editable image owns one bounded set of rendered planes. Presentation
// steps refer to layer IDs. The source, measurements and poster stay intact.
const FigureMovie = (() => {
  const maxFrames = 240
  const maxSide = 1440
  const check = (ok, message) => {
    if (!ok) throw Error(message)
  }
  function object(v, keys) {
    check(
      v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every((k) => keys.includes(k)),
      'Check the playback settings.',
    )
  }
  function num(v, min, max, what, integer = false) {
    check(
      (integer ? Number.isSafeInteger(v) : Number.isFinite(v)) && v >= min && v <= max,
      'Choose ' + what + ' between ' + min + ' and ' + max + '.',
    )
    return v
  }
  function pick(v, choices) {
    check(choices.includes(v), 'Choose ' + choices.join(', ') + '.')
    return v
  }
  const axes = { t: 'Time', z: 'Depth', c: 'Channels' }
  const modes = { line: 'Moving line', both: 'Line and reveal', reveal: 'Reveal only' }
  const links = { value: 'Recorded position', index: 'Plane number', relative: 'Across the plot' }
  const accent = '#db4c45'
  const color = (v) => {
    check(typeof v === 'string' && /^#[a-fA-F0-9]{6}$/.test(v), 'Use a six-digit marker color.')
    return v
  }
  function settings(raw = {}) {
    object(raw, [
      'axis',
      'first',
      'last',
      'step',
      'merge',
      'mono',
      'units',
      'labels',
      'prefix',
      'timeOrigin',
      'zOrigin',
      'fontSize',
      'background',
    ])
    const cfg = {
      step: num(raw.step ?? 1, 1, 4096, 'a sampling interval', true),
      labels: pick(raw.labels ?? 'none', ['none', 'overlay']),
    }
    if (raw.axis != null) cfg.axis = pick(raw.axis, Object.keys(axes))
    for (const k of ['first', 'last'])
      if (raw[k] != null) cfg[k] = num(raw[k], 0, 10000000, 'a source index', true)
    check(cfg.last == null || cfg.last >= (cfg.first ?? 0), 'End the sequence at or after its first plane.')
    for (const k of ['merge', 'mono', 'units']) if (raw[k] != null) cfg[k] = pick(raw[k], [true, false])
    for (const k of ['timeOrigin', 'zOrigin'])
      if (raw[k] != null) cfg[k] = num(raw[k], -1e9, 1e9, 'an origin')
    if (raw.fontSize != null) cfg.fontSize = num(raw.fontSize, 6, 360, 'a timestamp size', true)
    if (raw.background != null) cfg.background = color(raw.background)
    if (raw.prefix != null) {
      check(short(raw.prefix, 50), 'Use up to 50 characters in the label prefix.')
      cfg.prefix = raw.prefix
    }
    return cfg
  }
  const short = (v, n) => typeof v === 'string' && v.length <= n && !/[\u0000-\u001f]/.test(v)
  const png = 'data:image/png;base64,'
  function pngSize(uri, w, h) {
    if (
      typeof uri !== 'string' ||
      !uri.startsWith(png + 'iVBORw0KGgoAAAANSUhEUg') ||
      uri.length < png.length + 60
    )
      return false
    const raw = uri.slice(png.length)
    if (
      raw.length % 4 ||
      /[^a-zA-Z0-9+/]/.test(raw.slice(0, -2)) ||
      !/^(?:[a-zA-Z0-9+/]{2}|[a-zA-Z0-9+/]=|==)$/.test(raw.slice(-2))
    )
      return false
    // Inspect just the two ends of the encoded image. A truncated stack can
    // have a valid header and still leave a blank frame in every export.
    const tail = raw.slice(-20)
    const end = atob(tail)
    if (btoa(end) !== tail || !end.endsWith('\0\0\0\0IEND\xaeB\x60\x82')) return false
    const bytes = Uint8Array.from(atob(raw.slice(0, 32)), (ch) => ch.charCodeAt(0))
    const view = new DataView(bytes.buffer)
    return view.getUint32(16) === w && view.getUint32(20) === h
  }
  function validate(movie) {
    object(movie, ['config', 'indices', 'size', 'values', 'labels', 'unit', 'frames'])
    const { size, indices, values, labels, unit, frames } = movie
    const config = settings(movie.config),
      axis = pick(config.axis, Object.keys(axes))
    check(
      Array.isArray(size) &&
        size.length === 2 &&
        size.every((v) => Number.isSafeInteger(v) && v > 0 && v <= maxSide),
      'Check playback image dimensions.',
    )
    const n = frames?.length
    check(
      Array.isArray(frames) && n >= 2 && n <= maxFrames,
      'Use 2–240 image planes. Choose a wider range or change the sampling interval.',
    )
    check(
      size[0] * size[1] * n <= 11000000 &&
        frames.every((f) => typeof f === 'string') &&
        frames.reduce((n, f) => n + f.length, 0) <= 60 * 1024 * 1024,
      'Choose fewer planes or smaller playback images.',
    )
    check(
      [indices, values, labels].every((a) => Array.isArray(a) && a.length === n) && short(unit, 120),
      'Check the playback coordinates.',
    )
    const merge = axis === 'c' && config.merge
    const last = config.last ?? indices[n - 1 - (merge ? 1 : 0)]
    check(
      Math.floor((last - (config.first ?? 0)) / config.step) + 1 + (merge ? 1 : 0) === n,
      'Check the saved playback range.',
    )
    for (let i = 0; i < n; i++) {
      const index = (config.first ?? 0) + config.step * i
      const merged = merge && i === n - 1
      check(
        indices[i] === (merged ? null : index) &&
          short(labels[i], 320) &&
          (merged ? values[i] === null : Number.isFinite(values[i])),
        'Check the saved plane number, label and position.',
      )
      check(pngSize(frames[i], ...size), 'Use matching PNG planes for image playback.')
    }
    return {
      config,
      size: [...size],
      indices: [...indices],
      values: [...values],
      labels: [...labels],
      unit,
      frames: [...frames],
    }
  }
  // The desktop file limit applies across all boards, including the original
  // image and each poster. Avoid decoding the base64 data just to count it.
  function capacity(layers, limit = 128 * 1024 * 1024) {
    if (!layers.some((o) => o.imageLab?.movie)) return
    let size = 0
    for (const o of layers) {
      size += o.src?.length || 0
      for (const src of o.imageLab?.sources || []) size += src.bytes?.length || 0
      for (const f of o.imageLab?.movie?.frames || []) size += f.length
      check(
        size < limit,
        'The images and playback frames exceed the project file limit. Use a larger sampling interval or remove unused playback frames.',
      )
    }
  }
  const source = (o) =>
    o?.kind === 'image' && o.imageLab?.sources?.length && !o.imageLab.recipe?.presentation
  const graph = (o) =>
    o?.kind === 'chart' && ScientificDrawing.canDraw(o.chart) && !o.chart.plot.categories?.length
  const caption = (o) => o?.kind === 'text' && !o.typeset && !o.field
  function selectedCaptions(layers, ids) {
    const picked = layers.filter((o) => caption(o) && ids.includes(o.id))
    // A group selection often contains panel letters, headings and credits.
    // Only opt into multiple captions when their text has placeholders.
    return picked
      .filter((o) => picked.length === 1 || /\{(?:value|label|unit|index)\}/.test(o.text))
      .map((o) => o.id)
  }
  const summary = ({ frames, ...rest }) => ({ ...rest, count: frames.length })
  async function render(lab, options, request) {
    check(lab?.sources?.length, 'Place an editable image stack from Image Lab first.')
    check(!lab.recipe?.presentation, 'Use the editable image stack before making a grid or a 3D view.')
    const config = settings(options)
    const result = await request({
      sources: lab.sources,
      recipe: lab.recipe,
      export: 'player',
      maxSide,
      sequence: config,
      includeRegions: false,
    })
    const { size, indices, values, labels, unit, frames, axis } = result.sequence
    return validate({ config: { ...config, axis }, size, indices, values, labels, unit, frames })
  }
  async function refresh(target, lab, request) {
    const movie = target?.imageLab?.movie
    if (!movie || !lab) return
    try {
      lab.movie = await render(lab, movie.config, request)
    } catch (error) {
      throw Error(
        'Could not update image playback. ' +
          error.message +
          ' Make a copy or remove playback from this image first.',
      )
    }
  }
  function same(a, b) {
    return (
      a.config?.axis === b.config?.axis &&
      a.unit === b.unit &&
      a.frames.length === b.frames.length &&
      a.indices.every((v, i) => v === b.indices[i] && a.values[i] === b.values[i])
    )
  }
  const trackFields = ['mode', 'link', 'scale', 'offset', 'color', 'reverse', 'startFrame', 'endFrame']
  function track(raw, things, layers, strict = false) {
    object(raw, ['images', 'graphs', 'captions', ...trackFields])
    const map = new Map(things.map((o) => [o.id, o]))
    const included = new Set(layers)
    const used = new Set()
    function ids(list, test, limit, what) {
      check(Array.isArray(list) && list.length <= limit, 'Choose up to ' + limit + ' ' + what + '.')
      return list.filter((id) => {
        check(
          typeof id === 'string' && /^[\w-]{1,80}$/.test(id) && !used.has(id),
          'Use each layer just once for playback.',
        )
        used.add(id)
        const ok = included.has(id) && test(map.get(id))
        check(ok || !strict, 'Choose visible ' + what + ' on this page.')
        return ok
      })
    }
    const images = ids(
      raw.images,
      (o) => source(o) && o.imageLab.movie?.frames?.length,
      8,
      'images with prepared frames',
    )
    const graphs = ids(raw.graphs ?? [], graph, 16, 'graphs with numeric X axes')
    const captions = ids(raw.captions ?? [], caption, 8, 'text labels')
    check(images.length || !strict, 'Choose an image with prepared frames.')
    if (!images.length) return null
    const movies = images.map((id) => map.get(id).imageLab.movie)
    const m = movies[0]
    check(
      movies.slice(1).every((other) => same(m, other)),
      'Play images together only when their planes, coordinates and units match.',
    )
    const n = m.frames.length
    const result = {
      images,
      graphs,
      captions,
      mode: pick(raw.mode ?? 'line', Object.keys(modes)),
      link: pick(raw.link ?? 'value', Object.keys(links)),
      scale: num(raw.scale ?? 1, 1e-12, 1e12, 'an X multiplier'),
      offset: num(raw.offset ?? 0, -1e12, 1e12, 'an X offset'),
      color: color(raw.color ?? accent),
      reverse: pick(raw.reverse ?? false, [false, true]),
    }
    if (raw.startFrame != null)
      result.startFrame = num(raw.startFrame, 1, n - 1, 'a first playback frame', true)
    if (raw.endFrame != null)
      result.endFrame = num(raw.endFrame, (result.startFrame ?? 1) + 1, n, 'a final playback frame', true)
    return result
  }
  function remap(v, map) {
    const list = (key) => v[key].map((id) => map.get(id))
    return { ...v, images: list('images'), graphs: list('graphs'), captions: list('captions') }
  }
  function details(v, things) {
    if (!v) return null
    const layers = new Map(things.map((o) => [o.id, o]))
    const clip = layers.get(v.images[0])?.imageLab?.movie
    if (!clip) return null
    const first = (v.startFrame ?? 1) - 1,
      last = (v.endFrame ?? clip.frames.length) - 1
    const count = last - first + 1
    return { clip, count, first, last }
  }
  function info(v, things) {
    const data = details(v, things)
    if (!data) return null
    const { clip, count, first, last } = data
    return {
      ...v,
      axis: clip.config.axis,
      count,
      unit: clip.unit,
      from: clip.labels[v.reverse ? last : first],
      to: clip.labels[v.reverse ? first : last],
    }
  }
  function painter(v, things, plane) {
    const data = details(v, things)
    if (!data) return null
    const { clip, count, first, last } = data
    const frame = num(plane ?? count - 1, 0, count - 1, 'a frame index', true)
    const k = v.reverse ? last - frame : first + frame
    const pos = v.link === 'index' ? (clip.indices[k] == null ? null : clip.indices[k] + 1) : clip.values[k]
    const fraction = (k - first) / (last - first)
    return (o) => {
      if (v.images.includes(o.id)) o.src = o.imageLab.movie.frames[k]
      else if (v.captions.includes(o.id)) {
        const value = clip.labels[k]
        const pattern = /\{(label|index|unit|value)\}/g
        o.text = pattern.test(o.text)
          ? o.text.replace(
              pattern,
              (_, key) =>
                ({
                  label: value,
                  index: clip.indices[k] == null ? '' : clip.indices[k] + 1,
                  unit: clip.unit,
                  value: clip.values[k] == null ? '' : Number(clip.values[k].toPrecision(8)),
                })[key],
            )
          : value
        for (const field of ['runs', 'wraps', 'originalInk']) delete o[field]
      } else if (v.graphs.includes(o.id)) {
        if (v.link !== 'relative' && pos == null) return
        o.frameCursor = {
          ...(v.link === 'relative' ? { fraction } : { x: pos * v.scale + v.offset }),
          color: v.color,
          mode: v.mode,
        }
      }
    }
  }
  // Assemble on a new page so a failed render, a mismatched time base or a
  // cancellation never writes half a step. Reuse prepared frames on timing edits.
  async function prepare(d, options, request, fromCache) {
    object(options, [
      'images',
      'graphs',
      'captions',
      'sequence',
      'fps',
      'holdMs',
      'step',
      'name',
      'changeAll',
      'remove',
      ...trackFields,
    ])
    const { images, sequence, remove, changeAll } = options
    check(
      Array.isArray(images) &&
        images.length > 0 &&
        images.length <= 8 &&
        new Set(images).size === images.length,
      'Choose one to eight different image stacks.',
    )
    for (const v of [remove, changeAll]) if (v != null) pick(v, [true, false])
    if (remove)
      check(
        Object.keys(options).every((k) => ['images', 'remove'].includes(k)),
        'To remove playback, supply only the image list.',
      )
    const selected = new Set(images)
    const page = { ...d, things: d.things.slice() }
    const editAt = options.step == null ? null : Storyboard.stepIndex(d.storyboard || [], options.step)
    const playable = new Set(Storyboard.content(d).map((o) => o.id))
    const clips = []
    let total = 0
    for (const id of images) {
      const index = d.things.findIndex((o) => o.id === id)
      const image = d.things[index]
      check(
        source(image),
        'Choose an editable image stack on this page. For an image grid or a 3D view, place its source stack separately.',
      )
      check(!image.locked, 'Unlock the image first.')
      const lab = { ...image.imageLab }
      if (remove) {
        check(lab.movie, 'Choose images that have prepared frames.')
        delete lab.movie
      } else {
        check(playable.has(id), 'Unhide the image before preparing playback.')
        const cfg = settings(sequence ?? lab.movie?.config)
        const fresh = lab.movie && JSON.stringify(cfg) === JSON.stringify(settings(lab.movie.config))
        if (!fresh) {
          const usedElsewhere = d.storyboard?.some((s, i) => i !== editAt && s.movie?.images.includes(id))
          check(
            !usedElsewhere || changeAll,
            'This image is playing in another step. Reuse its saved frames, make a copy or allow the new range on all its steps.',
          )
          lab.movie = await (fromCache ? fromCache(image, cfg, request) : render(lab, cfg, request))
        }
        total += lab.movie.frames.reduce((n, f) => n + f.length, 0)
        check(total <= 88 * 1024 * 1024, 'Choose a shorter range or fewer stacks to play together.')
        clips.push({ id, ...summary(lab.movie) })
      }
      page.things[index] = { ...image, imageLab: lab }
    }
    if (remove) {
      if (page.storyboard) page.storyboard = Storyboard.validate(page.storyboard, page.things)
      return { page, clips }
    }
    capacity(Artboards.items(page))
    const movie = { images, graphs: options.graphs, captions: options.captions }
    for (const k of trackFields) if (options[k] != null) movie[k] = options[k]
    const { name, step, fps, holdMs } = options
    const action = { action: 'movie', movie, name, step, fps, holdMs }
    // Clear the previous track before validating a range that may be shorter.
    if (editAt != null && page.storyboard[editAt].movie) {
      page.storyboard = page.storyboard.map((s, i) => (i === editAt ? { ...s, movie: undefined } : s))
      if (fps == null && holdMs == null) action.holdMs = d.storyboard[editAt].holdMs
    }
    Storyboard.edit(page, [], action)
    const index = editAt ?? page.storyboard.length - 1
    const info = Storyboard.info(page)
    return { page, clips, index, step: info.steps[index], durationMs: info.durationMs }
  }
  return {
    maxFrames,
    maxSide,
    accent,
    axes,
    modes,
    links,
    trackFields,
    settings,
    validate,
    capacity,
    summary,
    render,
    refresh,
    graph,
    caption,
    selectedCaptions,
    source,
    same,
    track,
    remap,
    details,
    info,
    painter,
    prepare,
  }
})()
