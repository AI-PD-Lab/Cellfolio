// Width operations refer to a grip number or distance along the stored
// centerline. The chat summary never contains the source path or samples.
const AssistantStrokes = (() => {
  function describe(o) {
    if (!PathStudio.canPressure(o)) return
    if (!PathStudio.profileSource(o)) return { canApply: true }
    const p = StrokeProfile.current(o)
    return {
      handles: p.profile.length,
      base: Math.round(p.width * 1e4) / 1e4,
      ink: !!p.nib,
      smooth: p.smooth,
      reverse: p.reverse,
    }
  }
  function parse(value) {
    const s = value
      .toLowerCase()
      .trim()
      .replace(/[.!?]+$/, '')
      .replace(/^(?:(?:please|(?:could|can|would) you(?: please)?|now|then|and)\s+)+/, '')
      .replace(/\b(?:my|this|these|their|the|selected|a|an|all)\s+/g, '')
      .replace(/\b(?:stroke pressure|pressure|stroke width|line width) profiles?\b/g, 'width profile')
      .replace(/\b(?:width|pressure) (?:points?|grips?|handles?)\b/g, 'width handle')
      .replace(/\s*(?:pixels?|px)\b/g, 'px')
      .replace(/\s*(?:percent\b|%)/g, '%')
      .replace(/\s+/g, ' ')
      .trim()
    let m
    if (
      (m = s.match(
        /^(?:apply|use|give|set|change) (?:(?:curves?|strokes?|lines?) )?(?:width profile to )?([a-z]+(?:[ -]way arrow| arrow)?)(?: width| pressure)? profile(?: (?:on|to|for) (?:curves?|lines?|strokes?))?$/,
      )) ||
      (m = s.match(/^(?:set|change|switch) width profile to ([a-z]+(?:[ -]way arrow| arrow)?)$/))
    ) {
      const key = m[1]
        .replace(/[ -]/g, '')
        .replace(/^tapered$/, 'taper')
        .replace(/^twowayarrow$/, 'twoway')
      const profile = Object.keys(PathStudio.profiles).find((k) => k.toLowerCase() === key)
      if (profile) return { profile }
      return
    }
    if (/^reverse (?:width profile|profile of (?:strokes?|lines?))$/.test(s)) return { reverse: 'toggle' }
    if (
      /^(?:swap|mirror) (?:sides of width profile|width profile sides|width handle sides|width profile)$/.test(
        s,
      )
    )
      return { side: 'mirror' }
    if (/^(?:center|centre) (?:width handle|width profile)$/.test(s)) return { side: 'center' }
    if (
      (m = s.match(
        /^(?:set|make|change) (?:stroke base width|base stroke width|width profile base|base width of (?:stroke|line)s?) (?:to )?(\d+(?:\.\d+)?)px$/,
      ))
    )
      return { width: Number(m[1]) }
    if ((m = s.match(/^(?:set|make|change) width profile (?:to )?(smooth|linear|straight)$/)))
      return { smooth: m[1] === 'smooth' }
    if (
      (m = s.match(
        /^(?:match|copy|share) width profile(?:s)?(?: (?:of|on|across|between) (?:lines?|strokes?|curves?))?( and (?:base )?widths?)?$/,
      ))
    )
      return { match: m[1] ? 'size' : 'shape' }
    const edit = (v) => ({ widthEdits: [v] })
    if (
      (m = s.match(
        /^(?:insert|add) width handle at (\d+(?:\.\d+)?)%(?: (?:at|with|of) (?:width )?(\d+(?:\.\d+)?)px(?: wide)?)?$/,
      ))
    )
      return edit({ at: Number(m[1]) / 100, ...(m[2] ? { pixels: Number(m[2]) } : {}) })
    if ((m = s.match(/^(?:move|position) width handle #?(\d+) (?:to |at )?(\d+(?:\.\d+)?)%$/)))
      return edit({ index: Number(m[1]) - 1, at: Number(m[2]) / 100 })
    if ((m = s.match(/^(?:remove|delete) width handle #?(\d+)$/)))
      return edit({ index: Number(m[1]) - 1, value: null })
    if ((m = s.match(/^(?:center|centre) width handle #?(\d+)$/)))
      return edit({ index: Number(m[1]) - 1, balance: 0 })
    if (
      (m = s.match(
        /^(?:set|change|make) (?:(left|right)(?: edge| side)? (?:of |at |on )?)?width handle #?(\d+)(?: (left|right)(?: edge| side)?)? (?:to )?(\d+(?:\.\d+)?)(px|%)(?: wide)?$/,
      ))
    ) {
      const side = m[1] || m[3],
        number = Number(m[4])
      if ((m[1] && m[3]) || (side && m[5] === '%')) return
      return edit({
        index: Number(m[2]) - 1,
        ...(side ? { [side]: number } : m[5] === '%' ? { value: number / 100 } : { pixels: number }),
      })
    }
  }
  const help = (text) => ({ text, used: true, actions: ['pressure'] })
  function suggest(c, q, env) {
    const change = parse(q)
    if (!change) return
    if (
      c.scope !== 'selected' ||
      c.omitted ||
      !c.layers.length ||
      c.layers.some((l) => l.locked) ||
      c.layers.length > 48
    )
      return help('Select up to 48 unlocked lines or pressure strokes to preview a width change.')
    const list = c.layers.map(({ ref }) => env.doc?.things.find((o) => o.id === env.refs?.get(ref)))
    if (!list.every(PathStudio.canPressure))
      return help(
        'Select visible pressure strokes, ink strokes, plain lines or unfilled curves. Keep connected arrows and filled shapes separate.',
      )
    const options = { action: 'pressure', ...change }
    try {
      const proposed = PathStudio.create(list, options)
      if (proposed.every((o, i) => JSON.stringify(o) === JSON.stringify(list[i])))
        return help('The selected strokes already use those widths.')
    } catch (error) {
      return help(error.message)
    }
    const label = change.profile
      ? PathStudio.profileName(change.profile) + ' profile'
      : change.match
        ? change.match === 'shape'
          ? 'Shared profile'
          : 'Shared widths and profile'
        : 'Stroke width'
    const text =
      label +
      ' · ' +
      list.length +
      (list.length === 1 ? ' stroke.' : ' strokes.') +
      (change.match ? ' The lowest selected stroke supplies the profile.' : '') +
      ' Review the result on the original centerlines.'
    return { text, used: true, commands: [{ op: 'curve', ids: c.layers.map((l) => l.ref), options }] }
  }
  const guide = () => ({
    details:
      'Use only action pressure here. Set an existing pressure or ink stroke width, profile, smooth, reverse (toggle, true or false), side (center or mirror), or match (shape or size from the lowest selected stroke). A plain line needs a preset. Use widthEdits for individual zero-based handles, for example {index:1,left:14} or {index:2,pixels:18}. A point at a new fraction is {at:0.6,pixels:12}.',
    presets: Object.keys(PathStudio.profiles),
    example: { action: 'pressure', profile: 'arrow', width: 16 },
  })
  return { intent: (q) => !!parse(q), describe, suggest, guide }
})()
