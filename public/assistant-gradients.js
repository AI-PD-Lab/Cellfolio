// Keep requests about an existing gradient separate from creating an overlay.
const AssistantGradients = (() => {
  const summary = (o) =>
    ['paints', 'effects'].flatMap((section) =>
      (o.appearance?.[section] || []).flatMap((p, index) =>
        !p.hidden &&
        p.stops &&
        FieldPaint.ramps.includes(p.type) &&
        ['fill', 'stroke', 'gradientOverlay'].includes(p.kind)
          ? [{ section, index, kind: p.kind, type: p.type, stopCount: p.stops.length }]
          : [],
      ),
    )
  const help = (text) => ({ text, used: true, actions: ['appearance'] })
  function parse(q) {
    let s = q
      .toLowerCase()
      .replace(/[\u2010-\u2015\u2212]/g, '-')
      .replace(/colour/g, 'color')
      .trim()
      .replace(/^(?:(?:please|(?:could|can|would) you(?: please)?|now|then|and)\s+)+/, '')
      .replace(/[.!?]+$/, '')
      .replace(/\b(?:the|its|my|a|an|selected|this)\s+/g, '')
      .trim()
      .replace(/\s+/g, ' ')
    if (s.includes('@') || /\b(?:not|except|never|avoid|without|instead|unless)\b/.test(s)) return
    if (
      /^(?:set|move|change|adjust|update) (?:(?:opacity|midpoint|position|color) (?:of |after |for )?)?(?:color )?stop #?\d+ /.test(
        s,
      ) &&
      !/\b(?:gradient|fill|stroke|overlay|paint|effect)\b/.test(s)
    )
      s += ' on gradient'
    const target = s.match(
      /\b(?:(linear|radial|conical|diamond|square|mirror(?:ed)?|spiral) (?:(?:gradient )?(fill|stroke|overlay)|gradient)|gradient(?: (fill|stroke|overlay))?|(paint|effect) #?(\d+))\b/,
    )
    if (!target) return
    const [, shape, kind, kind2, stack, n] = target
    const type = shape === 'mirrored' ? 'mirror' : shape
    const key = kind || kind2
    const label = {
      type,
      kind: key === 'overlay' ? 'gradientOverlay' : key,
      ...(stack ? { section: stack + 's', index: Number(n) - 1 } : {}),
    }
    s = s
      .replace(target[0], '@')
      .replace(/@'s\b/, '@')
      .replace(/\b(?:set|change|adjust|make|give|update|move)\s+/, '')
      .replace(/\b(?:degrees?|deg)\b/g, '°')
      .replace(/\s+(%|°)/g, '$1')
      .replace(/\bpercent\b/, '%')
      .replace(/\s+%/g, '%')
      .replace(/\b(?:axis|aspect) ratio\b/, 'aspect')
      .replace(/\bshear angle\b/, 'shear')
      .replace(/^(aspect|shear|angle|length) (?:of |for |on )?@/, '@ $1')
      .replace(
        /^@ (?:to |with )?([+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:%|°)?) (aspect|shear|angle|length)$/,
        '@ $2 $1',
      )
      .replace(
        /^@ (?:to )?(?:have |use )?(?:an? )?(aspect|shear|angle|length) (?:of |to |by |at )?/,
        '@ $1 ',
      )
    s = s.replace(/^@ (?:to )?([+-]?\d+(?:\.\d+)?)°$/, '@ angle $1°')
    if (/^@ (?:to )?(?:counter-?clockwise|anticlockwise|clockwise)$/.test(s))
      return { label, values: { reverse: !s.endsWith(' clockwise') } }
    if (
      /^(?:reverse|invert|flip) (?:sweep (?:of |on )?@|@ (?:sweep|direction))$/.test(s) ||
      (type === 'conical' && s === 'reverse @')
    )
      return { label, values: { reverse: 'toggle' } }
    if (/^reverse (?:colors (?:of |on |in )?@|@ colors|@)$/.test(s) && !(stack && s === 'reverse @'))
      return { label, values: { reverseStops: true } }
    let m
    if ((m = s.match(/^@ (aspect|shear|angle|length) ([+-]?(?:\d+(?:\.\d+)?|\.\d+))([%°]?)$/))) {
      const [, k, x, unit] = m
      if (
        (unit === '%' && ['shear', 'angle'].includes(k)) ||
        (unit === '°' && ['length', 'aspect'].includes(k))
      )
        return
      return { label, values: { [k]: Number(x) / (unit === '%' ? 100 : 1) } }
    }
    if (
      (m = s.match(
        /^(rotate|turn) @ (?:(by|to) )?([+-]?(?:\d+(?:\.\d+)?|\.\d+))°(?: (counter-?clockwise|anticlockwise|clockwise))?$/,
      )) &&
      (!stack || type)
    ) {
      return {
        label,
        values: {
          [m[2] === 'to' ? 'angle' : 'turn']: Number(m[3]) * (m[4] && m[4] !== 'clockwise' ? -1 : 1),
        },
      }
    }
    // Numbered stops refer to the displayed order, including hard transitions.
    s = s
      .replace(
        /^(opacity|color|midpoint|position) (?:of |after |for )?(?:color )?stop #?(\d+)/,
        'stop $2 $1',
      )
      .replace(/^@ (?:color )?stop #?(\d+)/, 'stop $1 @')
      .replace(
        /^stop #?(\d+)(?: (opacity|color|midpoint|position))? (?:in |on |of |for )?@ /,
        (_, i, f) => 'stop ' + i + ' ' + (f ? f + ' ' : ''),
      )
      .replace(/^stop #?(\d+) (.+) (?:in|on|of|for) @$/, 'stop $1 $2')
    if (
      !s.includes('@') &&
      (m = s.match(
        /^stop #?(\d+) (?:(opacity|color|midpoint|position) )?(?:to |at )?(#[a-f\d]{3,6}|(?:dark |light )?[a-z]+|\d+(?:\.\d+)?%)(?: (opacity|midpoint))?$/,
      ))
    ) {
      const [, i, attr, v, last] = m
      const key = attr || last || (v.endsWith('%') ? 'position' : 'color')
      if ((attr && last) || (key === 'color' ? v.endsWith('%') : !v.endsWith('%'))) return
      const stop = { index: Number(i) - 1 }
      if (key === 'color') return { label, values: { stop }, token: v }
      stop[key === 'position' ? 'at' : key] = Number(v.slice(0, -1)) / 100
      return { label, values: { stop } }
    }
    if (
      (m = s.match(
        /^(?:insert|add) (#[a-f\d]{3,6}|(?:dark |light )?[a-z]+) (?:color )?stop (?:to |in |on )?@ at (\d+(?:\.\d+)?)%$/,
      ))
    )
      return { label, values: { insert: { at: Number(m[2]) / 100 } }, token: m[1] }
    if ((m = s.match(/^(?:delete|remove) (?:color )?stop #?(\d+) from @$/)))
      return { label, values: { remove: Number(m[1]) - 1 } }
    if (type && /^@ to (?:#[0-9a-f]{3,6}|(?:dark |light )?[a-z]+)$/.test(s))
      return { hint: 'Choose a stop to recolor. Try “Change stop 2 on the ' + type + ' gradient to blue”.' }
  }
  function suggest(c, q, env, ink) {
    const spec = parse(q)
    if (!spec) return
    if (spec.hint) return help(spec.hint)
    if (
      c.scope !== 'selected' ||
      c.omitted ||
      !c.layers.length ||
      c.layers.some((l) => l.locked) ||
      c.layers.length > 48
    )
      return help('Select up to 48 unlocked layers with gradients to preview this edit.')
    const { label, values, token } = spec
    if (token) {
      const color = ink(token)
      if (!color) return help('Choose a color name or a six-digit hex color for the stop.')
      ;(values.insert || values.stop).color = color
    }
    const commands = [],
      kinds = new Set()
    let changed = 0
    try {
      for (const { ref } of c.layers) {
        const o = env.doc?.things.find((t) => t.id === env.refs?.get(ref))
        if (!o || o.hidden || o.locked) return help('Choose visible, unlocked artwork.')
        const matches = summary(o).filter((g) =>
          Object.entries(label).every(([k, v]) => v == null || v === g[k]),
        )
        if (!matches.length)
          return help(
            'Select a matching gradient fill, stroke or overlay on each layer. You can add one in Appearance.',
          )
        if (matches.length > 1)
          return help(
            'Several gradients match. Name the fill, stroke or overlay, or give its number from the bottom. For example, “Set paint 2 shear to 12°”.',
          )
        const { section, index, kind, type } = matches[0]
        const options = { action: 'gradient', section, index, values }
        const copy = { ...o }
        Appearance.edit(copy, options)
        if (JSON.stringify(copy.appearance) === JSON.stringify(o.appearance)) continue
        const found = commands.find((c) => c.options.index === index && c.options.section === section)
        if (found) found.ids.push(ref)
        else commands.push({ op: 'appearance', ids: [ref], options })
        kinds.add(type + ' ' + (kind === 'gradientOverlay' ? 'overlay' : kind))
        changed++
      }
    } catch (e) {
      return help(e.message)
    }
    if (!changed) return help('The selected gradients already have those settings.')
    return {
      text:
        'Review the ' + [...kinds].join(', ') + ' on ' + changed + (changed === 1 ? ' layer.' : ' layers.'),
      commands,
      used: true,
    }
  }
  return { summary, intent: (q) => !!parse(q), suggest }
})()
