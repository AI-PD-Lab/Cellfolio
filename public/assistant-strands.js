// Deliberately limited to display edits on one selected drawing. Neither
// the prompt summary nor the reviewed commands copy the strand lettering.
const AssistantStrands = (() => {
  const clean = (text) =>
    String(text)
      .toLowerCase()
      .trim()
      .replace(/[.!]+$/, '')
      .replace(/[–—]/g, '-')
      .replace(/\s+/g, ' ')
      .replace(/^please /, '')
  const span =
    /\b(?:positions?|sites?|bases?|symbols?) #?(\d+)(?:\s*(?:-|to |through )\s*#?(\d+))? (?:of |on |in |along )?(?:the )?(?:strand ([ab])|((?:both|two) strands))\b/
  const hint = (text) => ({ text, used: true, actions: ['strandStudio'] })
  function parse(text) {
    const q = clean(text)
    if (
      q.length > 320 ||
      !/^(?:recolou?r|colou?r|paint|highlight|show|use|make|change|set|separate|arch|raise|reset|restore|hide|draw|move|turn|put)\b/.test(
        q,
      )
    )
      return
    const m = span.exec(q)
    if (!m) return
    const range = { from: Number(m[1]), to: Number(m[2] || m[1]), strand: m[3]?.toUpperCase() || 'both' }
    const s = q.slice(0, m.index) + '@' + q.slice(m.index + m[0].length)
    return { s, range }
  }
  const marks = {
    disc: 'disc',
    disk: 'disc',
    circle: 'disc',
    dot: 'disc',
    letter: 'letter',
    block: 'block',
    rectangle: 'block',
    capsule: 'capsule',
    pin: 'pin',
    diamond: 'diamond',
    rung: 'rung',
  }
  function options(s, ink, colors) {
    const paint = (values) => ({ action: 'paint', values })
    if (/^(?:reset|restore) (?:the style (?:of|on) )?@$/.test(s)) return { action: 'reset' }
    if (
      /^(?:show|draw|use) (?:only )?(?:the )?backbone(?: only)? (?:at|for|on) @$/.test(s) &&
      /\bonly\b/.test(s)
    )
      return paint({ mark: 'none', showRail: true })
    if (/^(?:show|hide) (?:the )?backbone (?:at|for|on) @$/.test(s))
      return paint({ showRail: s.startsWith('show') })
    if (/^hide (?:the )?(?:symbols|marks) (?:at|for|on) @$/.test(s)) return paint({ mark: 'none' })
    let m = s.match(/^(?:arch|raise|separate) @(?: into an arch)?(?: (?:by |to |at )?([0-9.]+) ?%)?$/)
    if (m) return { action: 'arch', amount: m[1] == null ? 1 : Number(m[1]) / 100 }
    m = s.match(
      /^(?:set|change) (?:the )?(?:(symbol|base|backbone|line) )?(width|length|weight|lift|thickness) (?:at|of|for|on) @ to ([0-9.]+) ?%$/,
    )
    if (m) {
      const [, part, attribute, value] = m
      const line = part === 'backbone' || part === 'line'
      if (
        (line && attribute === 'length') ||
        (part && !line && ['thickness', 'weight'].includes(attribute))
      )
        return
      const field =
        attribute === 'length'
          ? 'span'
          : attribute === 'thickness' || (line && attribute === 'width')
            ? 'weight'
            : attribute
      return paint({ [field]: Number(value) / 100 })
    }
    m = s.match(
      /^(?:(?:make|turn|set|change) @ (?:into |to )?([a-z]+)|(?:use|show|draw|put) ([a-z]+) (?:at|on|for|in) @)$/,
    )
    if (m) {
      const key = (m[1] || m[2]).replace(/s$/, '')
      if (Object.hasOwn(marks, key)) return paint({ mark: marks[key] })
    }
    m = s.match(
      /^(?:recolou?r|colou?r|paint|highlight|make|set|change) (?:(?:the )?(backbone|letters?|symbols?|rail)(?: colou?r)? (?:at|of|for|on) )?@ (?:in |to |with )?([#a-z0-9 ]+)$/,
    )
    if (m && (colors.includes(m[2]) || /^#(?:[0-9a-f]{6}|[0-9a-f]{3})$/.test(m[2]))) {
      const key = ['backbone', 'rail'].includes(m[1])
        ? 'rail'
        : m[1]?.startsWith('letter')
          ? 'ink'
          : 'color'
      return paint({ [key]: ink(m[2]) })
    }
  }
  function suggest(c, q, env, ink, colors) {
    const req = parse(q)
    if (!req) return null
    const op = options(req.s, ink, colors)
    if (!op)
      return hint('Give one style and range, for example “Use pins at positions 4 to 7 on strand B”.')
    const ref = c.layers?.[0]?.ref
    const o = env.doc?.things.find((t) => t.id === env.refs?.get(ref))
    if (c.scope !== 'selected' || c.omitted || c.layers.length !== 1 || !o?.duplex || o.hidden || o.locked)
      return hint('Select one unlocked DNA drawing to style its positions.')
    const { from, to, strand } = req.range
    const change = { ...op, ...req.range }
    try {
      StrandDetails.revise(o.duplex, change)
    } catch (error) {
      return hint(error.message)
    }
    const who = strand === 'both' ? 'both strands' : 'strand ' + strand
    const part = from === to ? 'position ' + from : 'positions ' + from + '–' + to
    const what =
      op.action === 'arch'
        ? 'the arch'
        : op.action === 'reset'
          ? 'the restored brush settings'
          : 'the local style'
    return {
      text: 'Review ' + what + ' at ' + part + ' on ' + who + '.',
      used: true,
      commands: [{ op: 'dnaStyle', ids: [ref], options: change }],
    }
  }
  return { intent: (q) => !!parse(q), suggest }
})()
