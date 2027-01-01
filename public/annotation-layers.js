// Release a snapshot of the visible image annotations. The original drawing and
// measurement coordinates remain editable in Image Lab behind a final Hide step.
const AnnotationLayers = (() => {
  const check = (v, m) => {
    if (!v) throw Error(m)
  }
  const identity = () => crypto.randomUUID()
  const name = (v, fallback) =>
    String(v || '')
      .replace(/[\u0000-\u001f]/g, ' ')
      .trim()
      .slice(0, 100) || fallback
  const groups = {
    items: 'Group each annotation',
    image: 'Group with the image',
    none: 'Individual layers',
  }
  const spin = (x, y, r) => {
    if (!r) return [x, y]
    const a = (r * Math.PI) / 180
    return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]
  }
  function options(raw = {}) {
    check(
      raw &&
        typeof raw === 'object' &&
        !Array.isArray(raw) &&
        Object.keys(raw).every((k) => ['indices', 'group'].includes(k)),
      'Choose annotation numbers and grouping.',
    )
    const { indices = '', group = 'items' } = raw
    check(
      typeof indices === 'string' && indices.length <= 2048,
      'Use at most 2,048 characters for annotation numbers.',
    )
    check(typeof group === 'string' && Object.hasOwn(groups, group), 'Choose how to group annotations.')
    return { indices: indices.trim(), group }
  }
  function eligible(o) {
    check(
      o && o.kind === 'image' && !o.locked && !o.hidden,
      'Choose one visible, unlocked image or place a copy.',
    )
    check(
      !o.symbol && !o.inset && !o.picture && !o.skew && !o.plane && !o.clips?.length && !o.imageLab?.movie,
      'Use Place copy for a still image outside its frame, symbol, clip or 3D transform.',
    )
    check(
      !o.appearance &&
        !o.hue &&
        !o.blur &&
        !o.shadow &&
        (!o.blend || o.blend === 'normal') &&
        (o.opacity ?? 1) === 1,
      'Use Place copy to separate annotations before applying layer effects or transparency.',
    )
  }
  function recipe(input, plan) {
    check(
      plan?.step?.op === 'overlay.edit' &&
        plan.step.params?.action === 'Hide' &&
        plan.step.params.indices &&
        Array.isArray(plan.items) &&
        plan.items.length,
      'Choose one or more visible image annotations.',
    )
    check(
      !input.presentation && !input.cutout && input.overlays !== false,
      'Turn on overlays and use one plane without a cutout or presentation.',
    )
    return { ...input, steps: [...(input.steps || []), structuredClone(plan.step)] }
  }
  function contour(src) {
    const { shape = 'rect', points = [] } = src.crop || {}
    if (shape === 'oval') return 'M0 .5A.5 .5 0 1 1 1 .5A.5 .5 0 1 1 0 .5Z'
    if (shape === 'hex') return 'M.25 0H.75L1 .5 .75 1H.25L0 .5Z'
    if (shape === 'diamond') return 'M.5 0L1 .5 .5 1 0 .5Z'
    if (shape === 'polygon') return 'M' + points.map((q) => q.join(' ')).join('L') + 'Z'
    if (shape === 'round') {
      const radius = Math.min(src.w, src.h) * 0.18
      const x = radius / src.w,
        y = radius / src.h,
        a = 'A' + x + ' ' + y + ' 0 0 1 '
      return (
        'M' +
        x +
        ' 0H' +
        (1 - x) +
        a +
        '1 ' +
        y +
        'V' +
        (1 - y) +
        a +
        (1 - x) +
        ' 1H' +
        x +
        a +
        '0 ' +
        (1 - y) +
        'V' +
        y +
        a +
        x +
        ' 0Z'
      )
    }
    return 'M0 0H1V1H0Z'
  }
  function clip(o, src, cx, cy, angle, pad) {
    const halfW = o.w / 2,
      halfH = o.h / 2
    const theta = ((angle || 0) * Math.PI) / 180,
      c = Math.cos(theta),
      s = Math.sin(theta)
    const dx = Math.abs(c) * halfW + Math.abs(s) * halfH + pad
    const dy = Math.abs(s) * halfW + Math.abs(c) * halfH + pad
    if (cx + dx < 0 || cy + dy < 0 || cx - dx > src.w || cy - dy > src.h) return false
    if (
      (!src.crop || src.crop.shape === 'rect') &&
      cx >= dx &&
      cy >= dy &&
      cx + dx <= src.w &&
      cy + dy <= src.h
    )
      return true
    const reflect = o.flipY ? -1 : 1
    const matrix = [
      (src.w * c) / o.w,
      (-reflect * src.w * s) / o.h,
      (src.h * s) / o.w,
      (reflect * src.h * c) / o.h,
      0.5 - (cx * c + cy * s) / o.w,
      0.5 + (reflect * (cx * s - cy * c)) / o.h,
    ]
    o.appearance = {
      ...o.appearance,
      masks: [{ name: 'Image boundary', kind: 'path', d: contour(src), matrix }],
    }
    return true
  }
  function reflect(o, x, y) {
    if (!x && !y) return
    if (o.kind === 'path') {
      const [a, b, c, d, e, f] = o.matrix
      o.matrix = [x ? -a : a, y ? -b : b, x ? -c : c, y ? -d : d, x ? 1 - e : e, y ? 1 - f : f]
    } else if (o.kind === 'text') {
      if (x !== y) o.flipY = true
      o.rot = (x ? 180 : 0) + (x !== y ? -o.rot : o.rot)
    } else if (o.kind === 'image') {
      if (x) o.flip = true
      if (y) o.flipY = true
    }
  }
  function strip(v) {
    const paths = v.bands.map(([start, h, fill], i) => ({
      name: 'Band ' + (i + 1),
      d: 'M0 ' + start + 'H' + v.w + 'v' + h + 'H0Z',
      fill,
      matrix: [1, 0, 0, 1, 0, 0],
    }))
    return VectorArtwork.validate({ w: v.w, h: v.h, paths })
  }
  function style(o, v, scale) {
    if (v.kind === 'ramp') {
      o.kind = 'image'
      o.iconName = 'Color scale'
      o.vector = strip(v)
      delete o.radius
      delete o.color
    }
    if (v.evenOdd) o.evenOdd = true
    if (v.outline && v.edge)
      o.appearance = {
        effects: [
          { kind: 'outline', color: v.edge, width: Math.max(0.1, Math.min(150, v.outline * scale)) },
        ],
      }
    if (v.alpha >= 0 && v.alpha < 1 && v.fill && v.fill !== 'none') {
      const paints = Appearance.legacy(o)
      for (const p of paints) if (p.kind === 'fill') p.opacity = v.alpha
      o.appearance = { ...o.appearance, paints }
    }
  }
  function transform(src, item, art) {
    const { width, height } = art,
      crop = src.crop || { x: 0, y: 0, w: 1, h: 1 }
    const w = src.w / crop.w,
      h = src.h / crop.h
    check(
      Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0,
      'Choose an image with positive width and height.',
    )
    const scale = Math.sqrt((w * h) / (width * height)),
      layers = []
    const marks = item.parts.map((v) =>
      v.kind === 'ramp' ? { ...v, kind: 'rect', fill: '#ffffff', ramp: true } : v,
    )
    ChartLayers.convert({ x: 0, y: 0, w, h }, marks, null, [width, height], (o, v) => {
      const x = !!src.flip,
        y = !!src.flipY
      const cx = (x ? w - o.x - o.w / 2 : o.x + o.w / 2) - crop.x * w,
        cy = (y ? h - o.y - o.h / 2 : o.y + o.h / 2) - crop.y * h
      style(o, v.ramp ? { ...v, kind: 'ramp' } : v, scale)
      reflect(o, x, y)
      if (!clip(o, src, cx, cy, o.rot, Math.max(0, (v.sw || 0) * scale * 0.55))) return
      const [u, z] = spin(cx - src.w / 2, cy - src.h / 2, src.rot)
      o.x = src.x + src.w / 2 + u - o.w / 2
      o.y = src.y + src.h / 2 + z - o.h / 2
      o.rot = ((src.rot || 0) + o.rot) % 360
      const label = v.kind === 'text' ? v.text : v.role
      o.layerName = name(
        item.name === label ? label : item.name + ' · ' + label,
        'Annotation ' + item.number,
      )
      layers.push(o)
    })
    return layers
  }
  function apply(d, object, art, raw) {
    const { group } = options(raw)
    const at = d.things.findIndex((o) => o.id === object)
    const src = d.things[at]
    eligible(src)
    check(
      art?.items?.length > 0 && art.items.length <= 1000 && art.width > 0 && art.height > 0,
      'Choose one or more visible annotations from this image.',
    )
    const ids = [],
      entries = [],
      layers = []
    const folder =
      group === 'image'
        ? { id: identity(), name: name(src.layerName || src.iconName, 'Annotated image') }
        : null
    const root = [...LayerTree.path(src), ...(folder ? [folder] : [])]
    const clipped = []
    for (const item of art.items) {
      const rows = transform(src, item, art)
      if (!rows.length) {
        clipped.push(item.number)
        continue
      }
      const path =
        group === 'none' || rows.length === 1
          ? root
          : [...root, { id: identity(), name: name(item.name, 'Annotation ' + item.number) }]
      for (const o of rows) {
        LayerTree.put(o, path)
        ids.push(o.id)
        layers.push(o)
      }
      entries.push({ number: item.number, type: item.type, name: item.name, ids: rows.map((o) => o.id) })
    }
    check(ids.length, 'All chosen annotations lie outside this crop. Expand the crop or use Place copy.')
    check(
      d.things.length + ids.length <= 1500,
      'Choose fewer annotations. This artboard has room for ' + (1500 - d.things.length) + ' more layers.',
    )
    if (folder) LayerTree.put(src, root)
    d.things.splice(at + 1, 0, ...layers)
    return {
      ids,
      items: entries,
      group,
      plane: art.pinned,
      clipped,
      remaining: art.remaining,
      hidden: art.step.params.indices,
      text: layers.filter((o) => o.kind === 'text').length,
    }
  }
  // A named drawing or a prior review is required. Ordinary layer requests stay with the editor.
  function request(raw, previous = null) {
    if (typeof raw !== 'string' || raw.length > 1600) return null
    const text = raw
      .toLowerCase()
      .trim()
      .replace(/[.!]+$/, '')
      .replace(/^(?:(?:please|now|then|also|could you|can you|would you)\s+)+/, '')
      .replaceAll(/[–—]/g, '-')
      .replaceAll(/\s+/g, ' ')
    if (
      !text ||
      /\?|\b(?:do not|don['’]t|never|instead of|except|hide|delete|remove|flatten|merge|show|burn|why|how|where|what|undo|not)\b/.test(
        text,
      )
    )
      return null
    const noun = String.raw`(?:image )?(?:annotations?|overlays?|measurement marks?)`
    const named = new RegExp('\\b' + noun + '\\b').test(text)
    const release =
      named &&
      (/^(?:separate|release|detach|split)\b/.test(text) ||
        (/^(?:extract|ungroup)\b/.test(text) && /layers?/.test(text)) ||
        (/\b(?:editable|as (?:an? )?(?:individual |separate |editable |figure |vector )*layers?|(?:in|in ?to|to) (?:individual |separate |editable |figure |vector )*layers?)\b/.test(
          text,
        ) &&
          /^(?:turn|place|move|make|convert|put|bring|copy|extract|create|add|send|image |annotations?|overlays?|measurement )/.test(
            text,
          )))
    const revise =
      previous &&
      /^(?:all\b|only\b|last\b|just\b|keep\b|group\b|as a copy\b|use\b|make\b|update\b|separate\b|together\b|individual\b|no groups?\b|ungroup\b|copy\b|annotations?\b|overlays?\b|with the image\b|on a copy\b|place a copy\b)/.test(
        text,
      )
    if (!release && !revise) return null
    const selection =
      text.match(
        new RegExp(
          '\\b' +
            noun +
            '(?: (?:number|numbers))? (?:#)?(last|\\d[\\d ,#&-]*(?:\\b(?:and|to|through)\\s*#?\\d[\\d ,#&-]*)*)\\b',
        ),
      ) ||
      (revise &&
        text.match(
          /^(?:use |only |just |keep )+(last|\d[\d ,#&-]*(?:\b(?:and|to|through)\s*#?\d[\d ,#&-]*)*)\b/,
        ))
    const all =
      /\ball(?: (?:the|visible|of|image|drawings|them))*\b/.test(text) &&
      !/\bgroup (?:them )?all\b/.test(text)
    const last =
      /\blast (?:image )?(?:annotations?|overlays?|measurement marks?)\b/.test(text) ||
      (revise && text === 'last')
    const individual =
      /\b(?:ungroup(?:ed)?|no groups?|(?:individual|separate) (?:editable )?layers?|(?:keep|leave) (?:them|everything|each (?:part|layer)) separate(?:ly)?)\b/.test(
        text,
      )
    const together =
      /\b(?:with|including|include) (?:the )?(?:image|picture|photo)\b|\b(?:one|single) group\b|\bgroup (?:them |everything )?(?:together|all)\b|^together$/.test(
        text,
      )
    const items =
      /\b(?:group (?:them )?(?:each|by|per|separately)|(?:one )?group per (?:annotation|overlay)|each (?:annotation|overlay) separately)\b/.test(
        text,
      )
    const copy = /\b(?:a |new |on a |as a )copy\b|^copy\b|\bkeep the original\b/.test(text)
    const replace = /\bupdate (?:the )?(?:original|image|picture|photo)\b|\bin place\b/.test(text)
    const numbered = !!(selection || all || last)
    if (!release && !numbered && !individual && !together && !items && !copy && !replace) return null
    if (
      revise &&
      !release &&
      !named &&
      (!numbered || all) &&
      !individual &&
      !together &&
      !items &&
      !copy &&
      !replace &&
      !/^(?:(?:use|keep) )?all(?: (?:of |visible )?(?:them|drawings|visible))?$/.test(text)
    )
      return null
    if ([individual, together, items].filter(Boolean).length > 1 || (copy && replace)) return null
    let indices = previous?.indices ?? ''
    if (last || selection?.[1] === 'last') indices = 'last'
    else if (selection) {
      const ids = RegionSeries.parse(
        selection[1]
          .trim()
          .replaceAll(/#|\s*(?:, )?and\s*|\s*&\s*/g, (s) => (s === '#' ? '' : ','))
          .replaceAll(/\s*(?:through|to)\s*/g, '-')
          .replace(/,$/, ''),
        5000,
      )
      if (!ids?.length || ids.length > 1000)
        return { error: 'Use one-based annotation numbers, for example 1, 3-5 or last.' }
      indices = RegionSeries.pack(ids)
    } else if (all) indices = ''
    else if (
      /\b(?:only|just|first|second|third|named|measurement marks?)\b/.test(text) &&
      named &&
      !selection
    )
      return {
        error:
          'Give annotation numbers from Image Lab for specific items. For example, separate annotations 1 and 3.',
      }
    else if (/\d/.test(text))
      return {
        error: 'Put the numbers after the word annotations, for example Separate annotations 1 and 3.',
      }
    const group = individual ? 'none' : together ? 'image' : items ? 'items' : previous?.group || 'items'
    return { indices, group, copy: copy ? true : replace ? false : !!previous?.copy }
  }
  function summary(art, plan) {
    const n = art.items.length,
      count = art.layers ?? art.ids.length
    return (
      count +
      ' editable layer' +
      (count === 1 ? '' : 's') +
      ' from ' +
      n +
      ' annotation' +
      (n === 1 ? '' : 's') +
      (plan.indices ? ' (' + plan.indices + ')' : '') +
      '. ' +
      groups[plan.group] +
      '. ' +
      (plan.copy ? 'Place a copy. ' : 'Update the image. ') +
      'Measurements stay in Image Lab.' +
      (art.clipped?.length ? ' Outside the crop: ' + art.clipped.join(', ') + '.' : '')
    )
  }
  return { options, eligible, recipe, apply, groups, request, summary }
})()
