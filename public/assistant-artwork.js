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
  // Match a complete instruction so "fit the image on the page" still uses
  // layout tools and a question about clipping never produces an edit.
  function frameRequest(value) {
    let line = value.replace(/[.!]$/, '').trim()
    const keep =
      /(?:,? (?:and )?keep(?:ing)? (?:the |its )?(?:same |current )?size(?: on (?:the )?page)?)$/.exec(line)
    if (keep) line = line.slice(0, keep.index)
    const pad = /(?:,? (?:with |add |using )?(\d+(?:\.\d+)?)\s*% (?:of )?(?:margin|padding|space))$/.exec(
      line,
    )
    if (pad) line = line.slice(0, pad.index)
    let frame
    if (
      /^(?:(?:expand|grow|enlarge|extend) (?:the |this |my |the selected )?(?:art|artwork|icon|drawing) frame(?: to (?:show|include) all (?:the )?parts)?|(?:show|reveal) (?:the )?(?:entire|whole|full) icon|(?:fix (?:(?:the |this |my |the selected )?clipped icon|(?:the )?icon clipping)|unclip (?:the |this |my |the selected )?icon)|include all icon parts)$/.test(
        line,
      )
    )
      frame = 'expand'
    if (
      /^(?:fit|trim|shrink) (?:the |this |my |the selected )?(?:(?:art|artwork|icon|drawing) frame|frame to (?:the )?(?:art|artwork|icon|drawing))(?: to (?:the )?(?:art|artwork|drawing|visible parts|all parts))?$/.test(
        line,
      )
    )
      frame = 'fit'
    if (
      /^(?:restore|reset) (?:the |this |my |the selected )?(?:original )?(?:artwork|icon|drawing) frame$/.test(
        line,
      )
    )
      frame = 'original'
    if (!frame) return
    return { frame, ...(pad ? { padding: Number(pad[1]) } : {}), ...(keep ? { keepSize: true } : {}) }
  }
  function frameProposal(options, c, env) {
    if (
      c.scope !== 'selected' ||
      c.omitted ||
      !c.layers.length ||
      c.layers.length > 24 ||
      !c.layers.every((l) => {
        const item = env.doc?.things.find((t) => t.id === env.refs?.get(l.ref))
        return !l.locked && !item?.hidden && !item?.locked && ArtworkFrame.eligible(item)
      })
    )
      return help('Select up to 24 unlocked icons or converted vector drawings.', 'panel:layers')
    if (options.padding != null && (options.frame === 'original' || options.padding > 50))
      return help('Use up to 50% padding with Expand or Fit to art.', 'parts')
    if (
      c.layers.some((l) => env.doc.things.find((t) => t.id === env.refs.get(l.ref)).crop) &&
      !options.keepSize
    )
      return help(
        'The selection has a crop. Add “and keep the same size” to preserve the crop on the page, or clear the crop first.',
        'parts',
      )
    const verb = {
      fit: 'Fit the frame to visible parts',
      expand: 'Expand the frame to include all visible parts',
      original: 'Restore the original icon frame',
    }[options.frame]
    const space = options.frame === 'original' ? '' : ' with ' + (options.padding ?? 2) + '% padding'
    return {
      used: true,
      text:
        verb +
        space +
        '. ' +
        (options.keepSize ? 'Keep the size on the page.' : 'Keep the artwork in place.'),
      commands: [{ op: 'parts', options, ids: c.layers.map((l) => l.ref) }],
    }
  }
  function intent(value) {
    const s = clean(value).replace(intro, '')
    return (
      !veto.test(s) &&
      (!!frameRequest(s) ||
        (action.test(s) && (address.test(s) || vessel.test(s) || byName.test(s) || byNumber.test(s))) ||
        ((action.test(s) || contourVerb.test(s) || start.test(s)) && contourRef.test(s)))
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
  // Match a named motif detail only inside a single selected brush. A
  // numbered row, copy or marker stays explicit in the review.
  const contourRef =
    /\b(?:(?:lipid |phospholipid )?(?:heads?|tails?)|(?:left|right) (?:tail|wall|inset|bead)|gate|nucleus|nuclei|nucleolus|vesicle \d+|granule \d+|part (?:#|number )?\d+)\b/
  const contourVerb =
    /^(?:bend|lengthen|shorten|widen|narrow|stretch|reshape|smooth|straighten|tilt|grow|shrink)\b/
  function contourEdit(B, s, c, env, inks) {
    const focus = selection(c, env, (o) => o.ribbon)
    if (!focus || !contourRef.test(s)) return null
    const { o, ref } = focus
    const fail = (text) => help(text, 'panel:brushes')
    const layers = [...s.matchAll(/\b(?:track|layer|row)\s*(?:#|number )?(\d+)\b/g)]
    const pins = [...s.matchAll(/\b(?:pin|marker)\s*(?:#|number )?(\d+)\b/g)]
    const copies = [...s.matchAll(/\b(?:copy|repeat|motif)\s*(?:#|number )?(\d+)\b/g)]
    const named = s.match(
      /\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last) (?:copy|repeat|motif)\b/,
    )
    if (
      layers.length + pins.length > 1 ||
      copies.length + Number(!!named) > 1 ||
      (pins.length && (copies.length || named)) ||
      /\b(?:layers|rows|copies|markers|repeats) (?:#|number )?\d+|\b(?:and|or) (?:#|number )?\d+/.test(s)
    )
      return fail('Pick one layer, copy or marker at a time.')
    const marker = !!pins.length
    const section = marker ? 'pins' : 'tracks'
    const row = (marker ? pins : layers)[0]
    const requested = s.match(/\bpart (?:#|number )?(\d+)\b/)
    const tail = /\btails?\b/.test(s),
      head = /\bheads?\b/.test(s)
    const details = [...s.matchAll(new RegExp(contourRef.source, 'g'))]
    if (details.length !== 1)
      return fail('Choose one part, or say “both tails” to change the two together.')
    const phrase = details[0][0]
    if (/\b(?:and|or|then|also|but|except)\b/.test(s))
      return fail('Choose one part or one operation per change.')
    const listings = copies.length || named ? B.compile(o, true).copies : []
    const candidates = []
    for (const [index, t] of o.ribbon[section].entries()) {
      if (t.hidden || B.lines.includes(t.kind) || (row && +row[1] !== index + 1)) continue
      const address = { section, index }
      if (copies.length) address.copy = +copies[0][1] - 1
      if (named) {
        if (named[1] === 'last') {
          const match = listings.findLast((p) => p.track === index && !p.hidden)
          if (!match) continue
          address.copy = match.copy
        } else
          address.copy = 'first second third fourth fifth sixth seventh eighth ninth tenth'
            .split(' ')
            .indexOf(named[1])
      }
      if (
        address.copy != null &&
        !listings.some((p) => p.track === index && p.copy === address.copy && !p.hidden)
      )
        continue
      const model = B.inspectMotif(o, address)
      const lipid = ['lipid', 'kink', 'sphingo'].includes(model.kind)
      if (/\b(?:phospho)?lipids?\b/.test(s) && !lipid) continue
      const parts = model.parts.filter((p) => {
        if (requested) return p.part === +requested[1] - 1
        const name = plain(p.name)
        if (head) return name === 'head'
        if (tail) {
          if (/\bleft\b/.test(phrase)) return name === 'left tail'
          if (/\bright\b/.test(phrase)) return name === 'right tail' || name === 'bent tail'
          return /\btail$/.test(name)
        }
        return name === (phrase === 'nuclei' ? 'nucleus' : phrase)
      })
      if (parts.length) candidates.push({ model, address, parts })
    }
    if (candidates.length !== 1)
      return fail(
        candidates.length
          ? 'Name one brush layer. Try “Make the heads on layer 1 wider by 10%”.'
          : 'Choose an existing part on a visible brush layer, copy or marker.',
      )
    const { address, parts, model } = candidates[0]
    if (parts.length > 1 && !/\b(?:tails|both)\b/.test(s))
      return fail('Choose the left tail, the right tail or both tails.')
    const pointRef = s.match(/\b(?:point|node)\s*(?:#|number )?(\d+)\b/)
    const color = inks.ink(s)
    const percents = [...s.matchAll(/([+-]?\d+(?:\.\d+)?)\s*%/g)]
    const degrees = [...s.matchAll(/([+-]?\d+(?:\.\d+)?)\s*(?:°|degrees?\b)/g)]
    const left = s
      .replace(
        /\b(?:layer|copy|track|row|pin|marker|motif|repeat|part|point|node|vesicle|granule)\s*(?:#|number )?\d+\b/g,
        '',
      )
      .replace(/#[a-f0-9]{6}\b/g, '')
      .replace(/[+-]?\d+(?:\.\d+)?\s*(?:%|°|degrees?\b)/g, '')
    if (
      percents.length + degrees.length + Number(!!color) > 1 ||
      /\d|\b(?:except|only if|pixels?)\b/.test(left)
    )
      return fail('Use a single percentage, color or angle per edit. Point positions are in brush units.')
    const percent = percents.length ? Number(percents[0][1]) : null
    const reset = /^(?:reset|restore)\b/.test(s)
    const commands = []
    let proposal = structuredClone(o)
    for (const p of parts) {
      if (reset && !model.edits.some((v) => v.part === p.part)) continue
      const params = { ...address, part: p.part }
      let values
      if (reset) {
        if (pointRef || color || percent != null || degrees.length)
          return fail('Reset an entire motif part or specify a change.')
      } else if (pointRef) {
        const index = +pointRef[1] - 1
        const node = p.nodes[index]
        if (!node || color || degrees.length) return fail('Use a point number shown in Reshape motif.')
        if (/\bsmooth\b/.test(s)) values = { point: { index, smooth: true } }
        else if (/\bcorner\b/.test(s)) values = { point: { index, corner: true } }
        else if (/\b(?:insert|add|split)\b/.test(s))
          values = { point: { index, split: percent == null ? 0.5 : percent / 100 } }
        else if (percent != null && /\bmove\b/.test(s)) {
          const dir = left.replace(phrase, '').match(/\b(?:left|right|up|down)\b/g)
          if (dir?.length === 1) {
            const [dx, dy] = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[dir[0]]
            values = {
              point: { index, to: [node[0] + (dx * percent) / 100, node[1] + (dy * percent) / 100] },
            }
          }
        }
      } else if (color) {
        const k = !p.closed || /\b(?:stroke|outline|border|edge)\b/.test(s) ? 'stroke' : 'fill'
        values = { [k]: color }
      } else if (degrees.length && /\b(?:turn|rotate|tilt)\b/.test(s)) {
        values = { transform: { rotate: +degrees[0][1], pivot: tail ? 'first' : 'center' } }
      } else if (tail && /^(?:bend|straighten)\b/.test(s)) {
        const a = p.nodes[0],
          b = p.nodes.at(-1)
        if (s.startsWith('straighten')) values = { nodes: [a.slice(0, 2), b.slice(0, 2)] }
        else {
          const u = ((percent ?? 15) / 100) * Math.hypot(b[0] - a[0], b[1] - a[1])
          const x = (a[0] + b[0]) / 2 + u * (p.part === 0 ? -1 : 1)
          values = {
            nodes: [
              a.slice(0, 2),
              [x, (a[1] + b[1]) / 2, 0, (a[1] - b[1]) / 6, 0, (b[1] - a[1]) / 6],
              b.slice(0, 2),
            ],
          }
        }
      } else if (percent != null) {
        const shrink =
          /\b(?:smaller|narrow|narrower|shorter|shorten|shrink|reduce|decrease|thinner)\b/.test(s)
        const absolute = /\b(?:to|at)\s+\d+(?:\.\d+)?\s*%(?!\s*(?:wider|narrower|longer|shorter))/.test(s)
        const factor = absolute ? percent / 100 : 1 + ((shrink ? -1 : 1) * percent) / 100
        if (!(factor > 0 && factor <= 10)) return fail('Choose a positive final scale up to 1000%.')
        const wide = /\b(?:width|wider?|narrow(?:er)?|widen|thinner)\b/.test(s)
        const tall = /\b(?:height|length|taller|longer|shorter|shorten|lengthen)\b/.test(s)
        if (wide && p.nodes.every((n) => n[0] === p.nodes[0][0])) values = { width: p.width * factor }
        else if (
          wide ||
          tall ||
          /\b(?:larger|bigger|smaller|resize|scale|grow|shrink|increase|reduce|stretch)\b/.test(s)
        )
          values = {
            transform: { scale: [tall ? 1 : factor, wide ? 1 : factor], pivot: tail ? 'first' : 'center' },
          }
      }
      if (!values && !reset)
        return fail('Name a color or size change. Try “Widen the heads on layer 1 by 10%”.')
      const options = { ...params, action: reset ? 'resetShape' : 'reshape', ...(values ? { values } : {}) }
      proposal = B.revise(proposal, options)
      commands.push({ op: 'bioBrush', ids: [ref], options })
    }
    const label =
      (marker ? 'marker ' : 'layer ') +
      (address.index + 1) +
      (address.copy == null ? '' : ', copy ' + (address.copy + 1))
    if (!commands.length || JSON.stringify(proposal.ribbon) === JSON.stringify(o.ribbon))
      return fail('Those motif parts already use these settings.')
    return {
      used: true,
      text:
        'Review the ' +
        parts.map((p) => p.name.toLowerCase()).join(' and ') +
        ' on ' +
        label +
        '. The brush remains editable.',
      commands,
    }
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
    const frame = frameRequest(s)
    if (frame) return frameProposal(frame, c, env)
    const add = start.test(s)
    if (action.test(s) || contourVerb.test(s) || add) {
      const contour = contourEdit(B, s, c, env, inks)
      if (contour) return contour
    }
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
