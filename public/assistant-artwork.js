// Local requests use the same validated, reviewable commands as the editor.
// Read structural settings from a single selected layer, never from its name.
const AssistantArtwork = (() => {
  const clean = (s) =>
    s
      .toLowerCase()
      .replace(/[\u2010-\u2015_]/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
  const intro = /^(?:(?:please|(?:could|can|would) you(?: please)?|now|then|and)\s+)+/
  const start = /^(?:add|insert|place|draw|create|make) (?:me )?(?:(?:a|an|the|new|editable|adjustable) )*/
  const veto =
    /\b(?:how|where|why|which|what|when|help|find|except|unless|never|avoid|don['’]t|not|instead of|without|erase|delete|remove|discard|hide|script|unlock|run|save|export|import|download|overwrite|ignore|diagram|flowchart|example|template)\b|["“”\u2192?]|->|=>/
  const copyRef =
    /\b(?:copy|repeat|motif|spine|bouton|terminal|lipid|phospholipid|receptor|bead|pore|channel|axon|cell|cadherin|marker)\b/
  const copyNoun =
    '(copy|repeat|motif|spine|bouton|terminal|lipid|phospholipid|receptor|bead|pore|channel|axon|cell|cadherin)'
  const ord = '(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last|\\d+(?:st|nd|rd|th)?)'
  const byName = new RegExp('\\b' + ord + ' ' + copyNoun + '\\b')
  const byNumber = new RegExp('\\b' + copyNoun + '\\s*(?:number |#)?(\\d+)\\b')
  const pickLayer = /\b(?:layer|track|row)\s*(?:number |#)?(\d+)\b/
  const address = /\b(?:wells?|rows?|columns?)\b|\b[a-p]\d+\b/
  const plain = (s) => clean(s).replace(/-/g, ' ')
  const action =
    /^(?:set|change|paint|shade|highlight|colou?r|recolou?r|fill|label|mark|use|make|restore|reset|move|rotate|scale|resize|turn|flip|open|close|adjust|increase|reduce|switch)\b/
  const vessel =
    /\b(?:level|liquid|microtube|test tube|vial|flask|beaker|tube|bottle|lid|cap|phases?|sediment|particles|bubbles|graduations?|bands?)\b/
  const vesselAliases = {
    tube: 'test_tube',
    'hinged tube': 'microtube',
    microtube: 'microtube',
    'micro tube': 'microtube',
    vial: 'sample_vial',
    flask: 'erlenmeyer',
    'erlenmeyer flask': 'erlenmeyer',
    beaker: 'full_beaker',
    bottle: 'stock_bottle',
    cuvette: 'cuvette',
    'round flask': 'round_flask',
    dish: 'dish_cover',
  }
  const shortName = (s) => plain(s).replace(/\s+icon$/, '')
  const propose = (text, op, options, ref) => ({
    text,
    used: true,
    commands: [{ op, options, ...(ref ? { ids: [ref] } : {}) }],
  })
  const help = (text, id = 'panel:icons') => ({ text, actions: [id] })
  function selection(c, env, match) {
    if (c.scope !== 'selected' || c.omitted || c.layers.length !== 1 || c.layers[0].locked) return null
    const ref = c.layers[0].ref
    const o = env.doc?.things.find((t) => t.id === env.refs?.get(ref))
    return o && !o.hidden && !o.locked && match(o) ? { o, ref } : null
  }
  function placement(c, w, h = w) {
    const scale = Math.min(1, (c.width * 0.86) / w, (c.height * 0.8) / h)
    w = Math.round(w * scale)
    h = Math.round(h * scale)
    return { x: (c.width - w) / 2, y: (c.height - h) / 2, w, h }
  }
  function intent(value) {
    const s = clean(value).replace(intro, '')
    return (
      !veto.test(s) &&
      action.test(s) &&
      (address.test(s) || vessel.test(s) || byName.test(s) || byNumber.test(s))
    )
  }
  function paint(M, raw, values, colorNames, ink) {
    let s = raw.replace(/\ball(?: of)?(?: the)? (?:positions|wells)\b/g, '*')
    const reset = /^(?:reset|restore)\b/.test(s)
    const normalize = (words) =>
      words
        .replace(
          /\b(?:and|the|selected|with|for|in|on|of|plate|grid|array|paint|fill|highlight|colou?r|recolou?r|shade|mark|make|change|set|reset|restore|position|positions|rows?|wells?|columns?)\b/g,
          ' ',
        )
        .replace(/\b(?:through|thru|to)\b\s*(?=[a-z]?\d+|[a-z]\b)|\s*-\s*/g, ':')
        .replace(/\bto\b/g, ' ')
        .replace(/^[\s,;]+|[\s,;]+$/g, '')
        .trim()
    const colors = new RegExp(
      '#(?:[0-9a-f]{6}|[0-9a-f]{3})\\b|\\b(?:' +
        [...colorNames].sort((a, b) => b.length - a.length).join('|') +
        ')\\b',
      'g',
    )
    const wells = {}
    const set = (expr, tone) => {
      const range = normalize(expr)
      if (!range) throw Error('Include a position such as A1, a row or a rectangle before each color.')
      for (const key of M.wellTargets(values, range)) wells[key] = tone
    }
    if (reset) set(s, null)
    else {
      const hits = Array.from(s.matchAll(colors))
      let cursor = 0
      for (const hit of hits) {
        set(s.slice(cursor, hit.index), ink(hit[0]))
        cursor = hit.index + hit[0].length
      }
      if (!hits.length || normalize(s.slice(cursor)))
        throw Error('Give the positions first, then the color. Try “Paint A1:B3 teal and row D orange”.')
    }
    return wells
  }
  function plate(M, c, key, tail, target, inks) {
    const values = {}
    let s = tail
    const dims = s.match(/\b(\d+)\s*(?:rows?\s*)?(?:by|[x×])\s*(\d+)(?:\s*columns?)?\b/)
    if (dims) {
      values.rows = +dims[1]
      values.cols = +dims[2]
      s = s.replace(dims[0], ' ')
    }
    for (const [k, re] of [
      ['rows', /\b(\d+) rows?\b/],
      ['cols', /\b(\d+) columns?\b/],
    ]) {
      const size = s.match(re)
      if (size) {
        values[k] = +size[1]
        s = s.replace(re, ' ')
      }
    }
    s = s.replace(/\b(?:(?:row and column|address|position) )?labels?\b/g, () => {
      values.labels = true
      return ' '
    })
    const shape = s.match(/\b(rounded square|square|round|diamond)(?:[ -]wells?)?\b/)
    if (shape) {
      values.shape = shape[1] === 'rounded square' ? 'cut' : shape[1]
      s = s.replace(shape[0], ' ')
    }
    const params = { values }
    const current = M.normal(key, { values: { ...target?.o.illustration?.values, ...values } }).values
    if (address.test(s) || /\*/.test(s)) params.wells = paint(M, s, current, inks.names, inks.ink)
    else if (!Object.keys(values).length && s.trim())
      throw Error('Try “Paint A1:B3 teal and row D orange” or set the rows and columns.')
    const count = Object.keys(params.wells || {}).length
    return propose(
      'Review the ' +
        current.rows +
        ' × ' +
        current.cols +
        ' layout' +
        (count
          ? ' with ' +
            count +
            ' ' +
            (count === 1 ? 'position' : 'positions') +
            ' ' +
            (Object.values(params.wells)[0] == null ? 'restored' : 'recolored')
          : '') +
        '.',
      'illustration',
      target ? { action: 'update', ...params } : { preset: key, ...placement(c, 336), ...params },
      target?.ref,
    )
  }
  function glass(M, c, key, tail, target, inks) {
    const values = {},
      colors = {}
    const s = tail
    const level = s.match(/(-?\d+(?:\.\d+)?)\s*%/)
    if (/(?:\d|\b)\s*(?:ml|ul|μl|µl|milliliters?|microliters?)\b/.test(s))
      throw Error('Use a liquid height from 0% to 100%. The drawing does not convert volume to height.')
    if (level) values.level = +level[1]
    else if (/\bhalf\b/.test(s)) values.level = 50
    else if (/\bempty\b/.test(s)) values.level = 0
    else if (/\bfull\b/.test(s)) values.level = 100
    const angle = s.match(/(-?\d+(?:\.\d+)?)\s*(?:°|degrees?\b)/)
    if (/\b(?:cap|lid|opening)\b/.test(s)) {
      if (angle) values.opening = +angle[1]
      else if (/\bclose(?:d)?\b/.test(s)) values.opening = 0
      else if (/\bopen\b/.test(s)) values.opening = 115
      if (values.opening != null) values.closure = 'flip'
    }
    const marks = s.match(/\b(\d+) graduations?\b/)
    if (marks) values.graduations = +marks[1]
    const ink = inks.ink(s)
    if (ink) colors.feature = ink
    for (const [word, name] of [
      ['two phases?', 'layer'],
      ['bands?', 'bands'],
      ['(?:pellet|sediment)', 'pellet'],
      ['bubbles?', 'bubbles'],
      ['particles?', 'dots'],
      ['uniform', 'plain'],
    ])
      if (new RegExp('\\b' + word + '\\b').test(s)) values.pattern = name
    if (s.trim() && !Object.keys(values).length && !ink)
      throw Error('Try “Set the liquid level to 65%” or “Open the lid to 110 degrees”.')
    const normalized = M.normal(key, { values: { ...target?.o.illustration?.values, ...values } })
    return propose(
      'Review the ' +
        M.definition(key).title.toLowerCase() +
        ' with a liquid height of ' +
        normalized.values.level +
        '%' +
        (values.opening != null ? ' and lid at ' + values.opening + '°' : '') +
        '.',
      'illustration',
      {
        ...(target ? { action: 'update' } : { preset: key, ...placement(c, 245) }),
        values,
        ...(ink ? { colors } : {}),
      },
      target?.ref,
    )
  }
  function changeCopy(B, s, c, env, inks) {
    const first = s.match(byName),
      last = s.match(byNumber)
    if (!first && !last) return null
    const name = first ? first[2] : last[1]
    const failure = (text) => help(text, 'panel:brushes')
    const target = selection(c, env, (o) => o.ribbon)
    const layer = s.match(pickLayer)
    if (!target)
      return layer || ['copy', 'repeat', 'motif', 'bouton'].includes(name)
        ? failure('Select one biological brush to change a repeat.')
        : null
    const { o, ref } = target
    const token = first ? first[1] : last[2]
    const ordinal = parseInt(token, 10)
    const number = Number.isFinite(ordinal)
      ? ordinal
      : 1 + 'first second third fourth fifth sixth seventh eighth ninth tenth'.split(' ').indexOf(token)
    const choices = B.compile(o, true).copies
    const key = { terminal: 'bouton', lipid: 'phospholipid' }[name] || name
    const matching = choices.filter((t) =>
      layer
        ? t.track === +layer[1] - 1
        : ['copy', 'motif', 'repeat'].includes(key) || plain(B.alphabet[t.kind]).split(' ').includes(key),
    )
    const relevant = [...new Set(matching.map((p) => p.track))]
    if (relevant.length !== 1)
      return failure(
        relevant.length
          ? 'Name a layer as well as a copy. Try “Color copy 3 on layer ' + (relevant[0] + 1) + ' blue”.'
          : 'Choose a repeated motif on a visible brush layer.',
      )
    const part =
      token === 'last'
        ? matching.at(-1)
        : ['copy', 'motif', 'repeat'].includes(key)
          ? matching.find((p) => p.copy === number - 1)
          : matching[number - 1]
    if (!part)
      return failure(
        'This layer has ' + matching.length + ' matching repeats. Choose a number within that range.',
      )
    const index = part.track,
      copy = part.copy
    const params = { index, copy }
    const style = B.copyStyle(o.ribbon.tracks[index], part.edit)
    const values = {}
    const color = inks.ink(s)
    if (color)
      values[/\b(?:outline|border|edge)\b/.test(s) ? 'edge' : /\bdetail\b/.test(s) ? 'detail' : 'color'] =
        color
    const angle = s.match(/(-?\d+(?:\.\d+)?)\s*(?:°|degrees?\b)/)
    if (angle) values.turn = (/\bby\b/.test(s) ? style.turn : 0) + +angle[1]
    const percent = s.match(/(-?\d+(?:\.\d+)?)\s*%/)
    if (percent) {
      const frac = +percent[1] / 100
      if (/\b(?:move|along|position|place)\b/.test(s)) values.position = frac
      else if (/\b(?:bigger|larger|increase|smaller|reduce|scale|size|resize)\b/.test(s)) {
        const sign = /\b(?:smaller|reduce)\b/.test(s) ? -1 : 1
        values.size = /\b(?:to|at)\s+\d+(?:\.\d+)?\s*%/.test(s) ? frac : style.size * (1 + sign * frac)
      }
    }
    if (/\bflip\b/.test(s)) values.flip = !style.flip
    const reset = /^(?:restore|reset)\b/.test(s)
    if (!reset && !Object.keys(values).length)
      return failure(
        'Choose a color, rotation, scale or position. Try “Make the third copy on layer 1 orange”.',
      )
    const options = { ...params, action: reset ? 'resetCopy' : 'editCopy', ...(reset ? {} : { values }) }
    if (reset && !part.edited) return failure('That copy already uses the layer settings.')
    B.revise(structuredClone(o), options)
    return propose(
      'Review ' +
        (reset ? 'the original style on ' : 'the changes to ') +
        B.alphabet[part.kind].toLowerCase() +
        ' ' +
        (copy + 1) +
        ' on layer ' +
        (index + 1) +
        '.',
      'bioBrush',
      options,
      ref,
    )
  }
  function suggest(E, c, raw, env, inks) {
    const M = E.author.BioDesign,
      B = E.author.BioBrush
    const s = clean(raw).replace(intro, '').replace(/[.!]$/, '')
    if (!s || veto.test(s)) return null
    const add = start.test(s)
    if (!add && !action.test(s)) return null
    if (!add || (s.startsWith('make ') && !/^make (?:a |an |new |another |me )/.test(s))) {
      if (copyRef.test(s)) {
        const changed = changeCopy(B, s, c, env, inks)
        if (changed) return changed
      }
      const target = selection(c, env, (o) => o.kind === 'icon' && M.has(o.key))
      if (target) {
        const { key } = target.o,
          family = M.definition(key).family
        if (
          family === 'array' &&
          (address.test(s) || /\b(?:plate|grid|array)\b.*(?:by|shape|labels|[x×]\d)/.test(s))
        )
          return plate(M, c, key, s, target, inks)
        if (family === 'vessel' && (vessel.test(s) || /\b(?:fill|half|full)\b/.test(s)))
          return glass(M, c, key, s, target, inks)
      }
      if (
        !add &&
        address.test(s) &&
        /\b(?:wells?|[a-km-p]\d+)\b/.test(s) &&
        /\b(?:paint|colou?r|recolou?r|fill|restore|reset|shade|highlight|mark)\b/.test(s)
      )
        return help('Select one editable plate or grid to paint these positions.')
      if (!add && /\b(?:liquid level|lid angle)\b/.test(s))
        return help('Select one adjustable vessel first.')
    }
    if (!add) return null
    const term = s.replace(start, '').trim()
    const simple = shortName(term)
    if (
      !term ||
      (/\b(?:label|text|caption|title|heading|module|block|dna|duplex)\b/.test(term) &&
        !/wells? plate/.test(term))
    )
      return null
    const catalog = M.list()
    const exact = catalog.find((t) => plain(t.title) === simple || plain(t.key) === simple)
    if (
      exact &&
      !['array', 'vessel'].includes(exact.family) &&
      /\b(?:adjustable|editable|illustration)\b/.test(s)
    ) {
      return propose('Review the editable ' + exact.title.toLowerCase() + '.', 'illustration', {
        preset: exact.key,
        ...placement(c, 238),
      })
    }
    const p = term.match(/^(\d+)[ -]?wells?(?: plate| grid)?\b/)
    if (p) {
      const key = 'bio_plate' + p[1]
      if (!M.has(key))
        return help('Choose a 6, 12, 24, 48, 96 or 384-well plate. You can also set rows and columns.')
      return plate(M, c, key, term.slice(p[0].length).replace(/^ icon\b/, ''), null, inks)
    }
    const entries = [
      ...catalog
        .filter((p) => p.family === 'array' || p.family === 'vessel')
        .map((p) => [plain(p.title), p.key]),
      ...Object.entries(vesselAliases).map(([name, key]) => [name, 'bio_' + key]),
    ]
    entries.sort((a, b) => b[0].length - a[0].length)
    const found = entries.find(([name]) => simple === name || simple.startsWith(name + ' '))
    if (found) {
      const [name, key] = found
      const tail = term
        .slice(name.length)
        .replace(/\bicon$/, '')
        .trim()
      if (M.definition(key).family === 'array') return plate(M, c, key, tail, null, inks)
      return glass(M, c, key, tail, null, inks)
    }
    const brush = simple
      .replace(/^(?:biological )?brush (?:of |for )?/, '')
      .replace(/ (?:brush|stroke)$/, '')
    if (/^(?:lipid bilayer|bilayer|membrane)$/.test(brush)) return null
    const material = B.catalog().find((t) => plain(t.label) === brush || plain(t.id) === brush)
    if (material && (!exact || /\bbrush\b/.test(term))) {
      const circle = B.closedForms.includes(material.path)
      return propose(
        'Review the ' + material.label.toLowerCase() + ' brush. Open Copies to adjust one repeat.',
        'bioBrush',
        { preset: material.id, ...placement(c, circle ? 376 : 560, circle ? 376 : 255) },
      )
    }
    return null
  }
  function safe(E, c, q, env, ink, names) {
    try {
      return suggest(E, c, q, env, { ink, names })
    } catch (error) {
      return help(error.message, copyRef.test(q) ? 'panel:brushes' : 'panel:icons')
    }
  }
  return { suggest: safe, intent }
})()
