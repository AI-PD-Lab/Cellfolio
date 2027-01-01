// Match quoted spans against the local, current selection. The review carries
// offsets and the requested change, never a copy of the complete story.
const AssistantLettering = (() => {
  const hint = (text) => ({ text, used: true, actions: ['typeStudio'] })
  const whole = (s) =>
    s
      .replace(/metre/g, 'meter')
      .replace(/litre/g, 'liter')
      .replace(/[-_ ]+/g, ' ')
  const names = {
    'plus minus': '±',
    'plus or minus': '±',
    plusminus: '±',
    times: '×',
    'approximately equal': '≈',
    'not equal': '≠',
    'less than or equal to': '≤',
    'greater than or equal to': '≥',
    minus: '−',
    multiplication: '×',
    degree: '°',
    micro: 'µ',
    angstrom: 'Å',
    ohm: 'Ω',
    sum: '∑',
    integral: '∫',
    equilibrium: '⇌',
    'reversible arrow': '↔',
    'right arrow': '→',
    'left arrow': '←',
    'up arrow': '↑',
    'down arrow': '↓',
    um: 'µm',
    um2: 'µm²',
    um3: 'µm³',
    ug: 'µg',
    ul: 'µL',
    umol: 'µmol',
    'inverse second': 's⁻¹',
    'inverse centimeter': 'cm⁻¹',
    'm/s': 'm s⁻¹',
    'µg/ml': 'µg mL⁻¹',
    'ug/ml': 'µg mL⁻¹',
    'ng/ml': 'ng mL⁻¹',
    'mg/ml': 'mg mL⁻¹',
    'mol/l': 'mol L⁻¹',
  }
  const greek =
    /^(?:greek )?(?:(small|lowercase|lower case|capital|uppercase|upper case) )?(?:greek )?(?:letter )?(alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lam(?:b)?da|mu|nu|xi|omicron|pi|rho|sigma|tau|upsilon|phi|chi|psi|omega)$/
  function symbol(raw) {
    const C = CharacterCatalog
    const name = raw
      .replace(/^(?:(?:the|an?|unit|symbol|sign|for) )+/i, '')
      .replace(/ (symbol|sign|unit)$/i, '')
    if (!name || name.length > 120) return {}
    const literal = C.get(name) || (name.length > 1 && C.get(name.replace(/μ/g, 'µ')))
    if (literal) return { entry: literal }
    const q = whole(name.toLowerCase())
    if (name === 'uM') return { entry: C.get('µM') }
    if (Object.hasOwn(names, q)) return { entry: C.get(names[q]) }
    if (/^(?:right|left|up|down)wards arrow$/.test(q))
      return { entry: C.get(names[q.replace('wards', '')]) }
    const g = q.match(greek)
    let query = name.replace(/(met(?:re|er)|lit(?:re|er)|gram|mole|second|dalton)s$/i, '$1')
    if (g) {
      const caps = g[1] ? /^(?:capital|upper)/.test(g[1]) : /^(?:delta|omega)$/.test(g[2])
      query = 'Greek ' + (caps ? 'capital' : 'small') + ' letter ' + g[2].replace('lambda', 'lamda')
    }
    const { results } = C.find({ query, limit: 12 })
    const entry = /^(?:U\+|0x)[\da-f]{1,6}$/i.test(name)
      ? results[0]
      : results.find((r) => whole(r.name.toLowerCase()) === whole(query.toLowerCase()))
    return { entry, results }
  }
  const failure = 'Quote the exact letters to format. Try “Subscript ‘2’ in ‘H2O’” or “Make ‘p’ italic”.'
  const code = /\b(?:U\+|0x)[a-f\d]{1,6}\b/i
  const stop =
    /\b(?:except|unless|never|avoid|don['’]t|not|instead|without|erase|delete|remove|discard|hide|script|unlock|run|save|export|import|download|overwrite|ignore)\b|\?/
  const styles =
    /\b(?:subscript|superscript|normal baseline|bold|italics?|italici[sz]e|underlined?|strike(?:through)?|small caps|upper ?case|lower ?case|highlight)\b/
  function sentence(value) {
    const words = []
    if (!value || value.length > 1600 || value.includes('\ue000')) return null
    let s = value
      .trim()
      .replace(/^(?:(?:please|(?:could|can|would) you(?: please)?|now|then|and)\s+)+/i, '')
      .replace(/"([^"\n]*)"|“([^”\n]*)”|‘([^’\n]*)’|'([^'\n]*)'/g, (_, a, b, c, d) => {
        words.push(a ?? b ?? c ?? d)
        return '\ue000' + (words.length - 1)
      })
      .replace(/\s+/g, ' ')
      .replace(/[.!]+$/, '')
    if (!s || stop.test(s.toLowerCase().replace(/\bnot equal\b/g, ''))) return null
    const all = /\b(?:each|all|every)\b/i.test(s)
    s = s.replace(
      / (?:in|on|to|of) (?:(?:the|this|my|each|all|these|every|selected) )*(?:labels?|texts?|text frames?|captions?|titles?|selection)$/i,
      '',
    )
    const short = s.match(
      /^(subscript|superscript|italici[sz]e) ([\p{L}\d+-]{1,6}) in ([\p{L}\d.+-]{1,60})$/iu,
    )
    if (!words.length && short) {
      words.push(short[2], short[3])
      s = short[1] + ' \ue0000 in \ue0001'
    }
    const lowered = s.toLowerCase()
    const formatting =
      (styles.test(lowered) || /^(?:make|colou?r) (?:all )?\ue0000 /.test(lowered)) &&
      /^(?:subscript|superscript|bold|italici[sz]e|underline|strike|highlight|colou?r|use|make|apply|set|format)\b/.test(
        lowered,
      ) &&
      words.length > 0
    if (formatting) return { s: lowered, words, all, formatting }
    if (/^(?:change|replace) (?:all )?\ue0000 (?:to|with) (?!\ue0001$)/i.test(s)) return { s, words, all }
    if (!/^(?:insert|append|prepend|add)\b/i.test(s)) return null
    const explicit =
      /^(?:prepend|append)\b|\b(?:symbol|letter|unit|greek|plus (?:or )?minus|before \ue000\d|after \ue000\d)\b/i.test(
        s,
      ) || code.test(s)
    if (!explicit) {
      const term = s.replace(/^(?:insert|add) /i, '')
      if (
        !greek.test(term.toLowerCase()) &&
        !/^[^\x00-\x7f]/u.test(term) &&
        !CharacterCatalog.get(term) &&
        !/^(?:um2|um3|plus minus|times|angstrom|micrometers?|micrograms?)$/i.test(term)
      )
        return null
    }
    return { s, words, all }
  }
  function letters({ s, words }, ink) {
    if (!words.length || words.length > 2) return null
    s = s
      .replace(/^(?:make|use|apply|set|format|colou?r) /, '')
      .replace(/^highlight \ue0000 (?:in |with )?(.+)$/, '\ue0000 highlight $1')
      .replace(
        /(?:the |all |each |every |occurrences? of |instances? of |letter |digit |word )+(?=\ue0000)/,
        '',
      )
    const within = s.includes(' in \ue0001')
    if (within) s = s.replace(' in \ue0001', '')
    if (words.length !== (within ? 2 : 1)) return null
    const match = s.match(/^(?:\ue0000 (?:to |as |in )?(.+?)|(.+?)(?: to| for| on)? \ue0000)$/)
    if (!match) return null
    const descriptor = match[1] || match[2]
    const flags = {},
      style = {}
    for (const key of descriptor.replace(/ (?:and|&) /g, ',').split(/, */)) {
      if (key === 'subscript') flags.script = 'sub'
      else if (key === 'superscript') flags.script = 'super'
      else if (key === 'normal baseline') flags.script = 'normal'
      else if (/^ital(?:ic|ics|ici[zs]e)$/.test(key)) flags.italic = true
      else if (key === 'bold') flags.bold = true
      else if (/^underlined?$/.test(key)) flags.underline = true
      else if (/^strike(?:through)?$/.test(key)) style.strike = true
      else if (key === 'small caps') style.case = 'smallCaps'
      else if (/^(lower|upper) ?case$/.test(key)) style.case = key.replace(' ', '')
      else if (
        /^highlight(?:ed)?(?: (?:with|in))? (?:(?:(?:light|dark) )?[a-z]+|#(?:[\da-f]{3}|[\da-f]{6}))$/.test(
          key,
        ) &&
        ink(key)
      )
        style.highlight = ink(key)
      else if (/^(?:(?:(?:light|dark) )?[a-z]+|#(?:[\da-f]{3}|[\da-f]{6}))$/.test(key) && ink(key))
        style.color = ink(key)
      else return null
    }
    return { target: words[0], within: words[1], flags, style, descriptor }
  }
  function insert({ s, words }) {
    const replace = s.match(/^(?:change|replace) (?:all )?\ue0000 (?:to|with) (.+)$/i)
    let target, at, value
    if (replace) {
      at = 'replace'
      target = words[0]
      value = replace[1]
    } else {
      at = /^prepend\b/i.test(s) ? 'start' : 'end'
      value = s.replace(/^(?:append|prepend|add|insert) /i, '')
      const pos = value.match(/ (?:at (?:the )?(beginning|start|end)|(before|after) \ue000(\d+))$/i)
      if (pos) {
        at = (pos[1] || pos[2]).toLowerCase().replace('beginning', 'start')
        if (pos[2]) target = words[Number(pos[3])]
        value = value.slice(0, pos.index)
      }
    }
    const quoted = value.match(/^\ue000(\d+)$/)
    if (quoted && !replace) {
      const text = words[Number(quoted[1])]
      if (!text?.trim() || text.length > 120 || /[\u0000-\u001f]/.test(text)) return null
      return { text, at, target }
    }
    const { entry, results } = symbol(value)
    if (!entry) {
      const choices = results
        ?.slice(0, 4)
        .map((r) => r.text + ' (' + r.code + ')')
        .join(', ')
      return {
        error: choices
          ? 'Choose the exact symbol or Unicode number. Try ' + choices + '.'
          : 'Use an exact character, unit or Unicode number. Try “Append µm²” or “Insert U+03B1 before ‘signal’”.',
      }
    }
    return { text: entry.text, at, target, name: entry.name }
  }
  function matches(text, part) {
    if (!part) return []
    const hits = []
    for (let i = text.indexOf(part); i >= 0 && hits.length < 49; i = text.indexOf(part, i + part.length))
      hits.push(i)
    return hits
  }
  function spans(text, { at, target, within }) {
    if (at === 'start') return [[0, 0]]
    if (at === 'end') return [[text.length, text.length]]
    const base = within ? matches(text, within) : [0]
    const positions = matches(within || text, target)
    const result = []
    for (const i of base)
      for (const j of positions) {
        const a = i + j,
          b = a + target.length
        result.push([at === 'after' ? b : a, at === 'before' ? a : b])
        if (result.length >= 49) return result
      }
    return result.reverse()
  }
  function pathRequest(message) {
    // Limit this to explicit, complete editing requests. Scientific phrases
    // such as "plot a sine wave" should still reach the graph tools.
    const s = String(message)
      .toLowerCase()
      .trim()
      .replace(/[.!?]+$/, '')
      .replace(/\s+/g, ' ')
      .replace(/^please /, '')
    if (!/\b(?:baseline|text|labels?|captions?|lettering|title)\b/.test(s) || s.length > 240) return
    if (
      /^(?:reverse|flip the direction of) (?:(?:the|my|this|selected) )*(?:text path|(?:text |label )?baseline|curved label|path text)$/.test(
        s,
      )
    )
      return { op: { action: 'reverse' }, title: 'Reverse the direction of the lettering' }
    let m = s.match(
      /^(?:bend|curve|wrap|put|place|set|turn|make|change) (?:(?:the|this|these|my|selected) )*(?:labels?|text|captions?|lettering|title|baseline) (?:on|onto|to|into|along|as) (?:an? )?(?:(-?[0-9.]+)\s*(?:° |°|[- ]degrees? ))?(arc|bend|wave|circle)(?: (?:of |with |at )?(-?[0-9.]+)\s*(degrees?|°|waves?|cycles?))?$/,
    )
    if (m) {
      const mode = m[2] === 'circle' ? 'arc' : m[2]
      if (
        (m[1] && m[3]) ||
        (m[2] === 'circle' && (m[1] || m[3])) ||
        (m[1] && mode !== 'arc') ||
        (m[4] && (mode === 'bend' || (mode === 'arc') !== /^(degrees?|°)$/.test(m[4])))
      )
        return
      const op = { action: 'preset', mode }
      if (m[2] === 'circle') op.sweep = 360
      if (m[1] || m[3]) op[mode === 'wave' ? 'cycles' : 'sweep'] = Number(m[1] || m[3])
      return {
        op,
        title:
          'Shape the lettering into a' +
          (m[2] === 'arc' ? 'n ' : ' ') +
          m[2] +
          (op.sweep ? ' of ' + op.sweep + '°' : op.cycles ? ' with ' + op.cycles + ' cycles' : ''),
      }
    }
    const clean = s.replace(
      /(?:the |this |my |selected )?(?:text |label )?baseline (point|node) (#?[0-9]+)/,
      'point $2 of the baseline',
    )
    m = clean.match(
      /^(move|nudge|shift|smooth|delete|remove|sharpen|add a point after|insert a point after) (?:the )?(?:(incoming|outgoing|in|out) handle (?:of|on|at) )?(?:point|node) #?([0-9]+) (?:on|of|in) (?:the |this |my |selected )?(?:text |label )?baseline(?: (up|down|left|right) (?:by )?([0-9.]+) ?(?:px|pixels?)| (?:by )?([0-9.]+) ?(?:px|pixels?) (?:to the )?(up|down|left|right))?$/,
    )
    if (!m) return
    const index = Number(m[3]) - 1
    const directions = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }
    const direction = m[4] || m[7]
    if (['move', 'shift', 'nudge'].includes(m[1])) {
      const size = Number(m[5] || m[6])
      if (!direction || !(size > 0 && size <= 5000)) return
      const handle = m[2]?.startsWith('in') ? 'in' : m[2] ? 'out' : 'anchor'
      const name =
        handle === 'anchor'
          ? 'point '
          : handle === 'in'
            ? 'incoming handle of point '
            : 'outgoing handle of point '
      return {
        op: { action: 'move', handle, index, delta: directions[direction].map((n) => n * size) },
        title:
          (handle === 'anchor' ? 'Move ' : 'Move the ') +
          name +
          (index + 1) +
          ' ' +
          direction +
          ' ' +
          size +
          ' px',
      }
    }
    if (m[2] || direction) return
    const action =
      { smooth: 'smooth', sharpen: 'corner', delete: 'delete', remove: 'delete' }[m[1]] || 'split'
    const title = { smooth: 'Smooth', corner: 'Sharpen', delete: 'Delete', split: 'Insert a point after' }[
      action
    ]
    return { op: { action, index }, title: title + ' baseline point ' + (index + 1) }
  }
  function pathProposal(req, c, env) {
    const commands = []
    for (const { ref } of c.layers) {
      const o = env.doc?.things.find((t) => t.id === env.refs?.get(ref))
      if (!o || o.kind !== 'text' || o.locked || o.hidden)
        return hint('Select visible unlocked labels and ask again.')
      try {
        TypeLayout.changeBaseline(o, req.op)
      } catch (e) {
        return hint(e.message)
      }
      commands.push({ op: 'typeset', ids: [ref], options: { action: 'baseline', baseline: req.op } })
    }
    return {
      text:
        req.title +
        (commands.length > 1 ? ' on ' + commands.length + ' labels' : '') +
        '. Review the result before applying.',
      commands,
      used: true,
    }
  }
  function suggest(c, q, env, ink) {
    const path = pathRequest(q)
    const req = path ? null : sentence(q)
    if (!path && !req) return null
    if (
      c.scope !== 'selected' ||
      c.omitted ||
      !c.layers.length ||
      c.layers.length > 48 ||
      c.layers.some((layer) => layer.kind !== 'text' || layer.locked)
    )
      return hint('Select one or more unlocked labels to edit. Choose up to 48 labels at a time.')
    if (path) return pathProposal(path, c, env)
    if (req.words.some((t) => !t.trim() || t.length > 120))
      return hint('Quote up to 120 characters, including the letters to change.')
    const change = req.formatting ? letters(req, ink) : insert(req)
    if (!change) return hint(failure)
    if (change.error) return hint(change.error)
    const commands = []
    let count = 0,
      labels = 0
    for (const { ref } of c.layers) {
      const layer = env.doc?.things.find((t) => t.id === env.refs?.get(ref))
      if (!layer || layer.kind !== 'text' || layer.hidden || layer.locked)
        return hint('Select visible unlocked labels and ask again.')
      if (layer.flow)
        return hint('Use Text studio for a linked story. One change can move words across other frames.')
      const hits = spans(layer.text, change)
      if (hits.length > 1 && !req.all)
        return hint(
          '“' +
            change.target +
            '” appears several times. Quote a longer phrase or ask to change all occurrences.',
        )
      if (!hits.length) continue
      labels++
      count += hits.length
      if (
        change.text &&
        layer.text.length +
          hits.length * (change.text.length - (change.at === 'replace' ? change.target.length : 0)) >
          4000
      )
        return hint('This edit exceeds 4,000 characters in a label. Select a shorter one.')
      for (const [start, end] of hits) {
        const push = (op, settings) =>
          commands.push({ op, ids: [ref], options: { ...settings, start, end } })
        if (req.formatting) {
          if (Object.keys(change.flags).length) push('textRange', change.flags)
          if (Object.keys(change.style).length) push('typeset', { action: 'range', style: change.style })
        } else push('typeset', { action: 'insert', text: change.text })
        if (commands.length > 48)
          return hint('Choose a shorter passage or fewer labels for a review of up to 48 changes.')
      }
    }
    if (!commands.length)
      return hint(
        'The selected labels have no exact match. Check capitalization and include the surrounding phrase if needed.',
      )
    const detail = req.formatting
      ? 'Format “' + change.target + '” as ' + change.descriptor
      : 'Insert “' + change.text + '”' + (change.name ? ' (' + change.name + ')' : '')
    const position =
      change.target && change.at
        ? ' ' + (change.at === 'replace' ? 'in place of' : change.at) + ' “' + change.target + '”'
        : ''
    return {
      text:
        detail +
        position +
        ' in ' +
        labels +
        (labels === 1 ? ' label' : ' labels') +
        (count > labels ? ' (' + count + ' matches)' : '') +
        '. Review the result before applying.',
      commands,
      used: true,
    }
  }
  return { intent: (value) => !!pathRequest(value) || !!sentence(value), suggest }
})()
