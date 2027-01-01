// Presentation proposals are bounded lists of storyboard operations. They
// read only the user's latest words and explicit layer IDs, never layer text.
// Replaying the same numbered edits works across chat, MCP and edit_figure.
const AssistantStory = (() => {
  const S = Storyboard
  const limit = 80
  const words =
    'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(
      ' ',
    )
  const ordinal =
    'zeroth first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth'.split(' ')
  const noun = '(?:step|slide|frame)'
  const count = '(?:\\d+|' + words.join('|') + ')'
  const numberOf = (s) => (/^\d+$/.test(s) ? Number(s) : words.indexOf(s))
  const clean = (s) =>
    String(s || '')
      .trim()
      .replace(/\s+/g, ' ')
      .replace(
        /^(?:(?:please|(?:can|could|would|will) you(?: please)?|i(?:'d| would) like (?:you )?to)\s+)+/i,
        '',
      )
  const plain = (s) =>
    clean(s)
      .replace(/"[^"]*"|“[^”]*”|‘[^’]*’/g, ' ')
      .toLowerCase()
      .replace(/,(\d)/g, '.$1')
  const selected = /\b(selection|selected|these (?:objects|items|layers|icons)|my picks)\b/
  const protect = /\b(?:not|never|avoid|don['’]t|except|unless|without changing|instead of)\b/
  const inquiry =
    /^(?:how (?:to|do|can|should|would)|what|when|who|why|where|explain|which|find|can i|is there|show me how|tell me|help me (?:with|understand))\b/
  const deck =
    /\b(?:slide ?show|slide deck|story ?board|presentation|figure steps|slides|animated (?:gif|png|webp)|animation|transitions?)\b/
  const ord = '(?:' + ordinal.slice(1).join('|') + '|last|final|\\d+(?:st|nd|rd|th))'
  const numbered = new RegExp(
    '\\b(?:' + noun + '\\s*(?:number\\s+|#)?(' + count + ')|(' + ord + ')\\s+' + noun + ')\\b',
  )
  const numberSlides = new RegExp('\\b(' + count + ')[- ](?:presentation )?(?:slides?|frames?|steps?)\\b')
  const timingWords =
    /\b(?:hold|duration|pace|pause|time|timing|slower|faster|longer|shorter|quicker|slow|speed|smooth|linear|cut|delay|instant|zoom|fades?|fading|cross[- ]?fade|rise|slide in|ease)\b|\d\s*(?:ms|s|sec(?:ond)?s?)\b/
  const review =
    /^(?:let me |show me |start |play |preview |review |present |run )?(?:(?:my|this|the|our|these|current) )?(?:(?:figure|presentation) )?(?:animation|slides|slide ?show|steps|presentation|story ?board)\s*[.?!]?$/
  const opening = /^(?:present|play|preview)(?: it| this| these| the figure| my figure)?[.!?]?$/
  const present = /^(?:present|play|run|start (?:the )?slide ?show)\b/
  const command =
    /^(?:i want|i need|make|convert|turn|reveal|present|play|preview|start|show|animate|use|give|set|put|hold|change|switch|duplicate|rename|name|call|label|add|move|remove|delete|include|exclude|hide|draw|scale|resize|rotate|reset|restore|build|create|generate|fade|slide|arrange|split|highlight|isolate|increase|reduce|slow|speed|shorten|lengthen|extend|cut|pause|zoom|bring|reorder|swap|repeat|replace|restart|rebuild|separate)\b/
  const following = (s) =>
    /^(?:move|animate|send|slide|guide|take|bring|carry|make|follow)\b/.test(s) &&
    /\b(?:along|around|follow(?:s)?|down|on|across)\b.{0,50}\b(?:path|curve|circle|ellipse|line|arrow|stroke|track|loop|guide|rectangle|strand|membrane|dna|route|outline|brush)\b/.test(
      s,
    )
  const pathRevision = (s) =>
    /^(?:(?:reverse|invert)(?: it| (?:the )?(?:path|motion|direction|travel|animation))?|(?:hide|show|remove) (?:the )?(?:motion )?(?:path|guide)|(?:keep|make) (?:it|them|labels|the labels) upright|(?:turn|rotate) (?:with|along) (?:the )?(?:motion )?(?:guide|path|curve)|(?:go|play|run|move)(?: it)? (?:backwards?|forwards?)|(?:start|end|stop|finish|go|move) (?:at |from |to )?\d+\.?\d*\s*%.*)[.!?]?$/.test(
      s,
    )
  function trackOptions(s, current = {}) {
    const next = { ...current }
    if (/\b(?:backwards?|reverse|invert)\b/.test(s)) {
      next.start = current.end ?? 1
      next.end = current.start ?? 0
      if (current.facing && current.facing !== 'fixed')
        next.facing = current.facing === 'forward' ? 'reverse' : 'forward'
    } else if (/\bforwards?\b/.test(s) && (current.start ?? 0) > (current.end ?? 1)) {
      next.start = current.end ?? 1
      next.end = current.start ?? 0
      if (current.facing && current.facing !== 'fixed')
        next.facing = current.facing === 'forward' ? 'reverse' : 'forward'
    }
    const start = /\b(?:from|start(?:ing)?(?: at)?)\s+(-?\d+\.?\d*)\s*%/.exec(s)
    const end =
      /\b(?:to|until|stop(?:ping)?(?: at)?|end(?:ing)?(?: at)?|finish(?:ing)?(?: at)?)\s+(-?\d+\.?\d*)\s*%/.exec(
        s,
      )
    if (start) next.start = +start[1] / 100
    if (end) next.end = +end[1] / 100
    if (/\b(?:rotate|turn|orient|point|tangent|face|facing)\b/.test(s))
      next.facing = (next.start ?? 0) > (next.end ?? 1) ? 'reverse' : 'forward'
    if (/\b(?:upright|fixed|no rotation|without rotating)\b/.test(s)) next.facing = 'fixed'
    if (
      /\b(?:hide|remove|hidden|without showing|invisible|without) (?:the )?(?:motion )?(?:path|guide|curve|line|arrow|stroke)\b/.test(
        s,
      )
    )
      next.showGuide = false
    else if (/\b(?:show|keep) (?:the )?(?:motion )?(?:path|guide|curve|line|arrow|stroke)\b/.test(s))
      next.showGuide = true
    return next
  }
  function choosePath(s, source, ids) {
    const all = S.content(source)
    const picked = all.filter((o) => ids.includes(o.id))
    const tail = s.slice(s.search(/\b(?:along|follow(?:s)?|around|on|across|down)\b/))
    const choices = S.path.choices(all, picked).filter((o) => {
      if (/\b(?:dna|membrane|strand)\b/.test(tail)) return o.kind === 'strand'
      if (/\b(?:ellipse|circle)\b/.test(tail)) return o.kind === 'ellipse'
      if (/\b(?:line|arrow)\b/.test(tail)) return Routes.line(o)
      if (/\brectangle\b/.test(tail)) return o.kind === 'rect'
      return true
    })
    let top = Infinity,
      guide
    for (const o of choices) {
      const rank = S.path.score(o) + (ids.includes(o.id) ? 0 : 4)
      if (rank > top) break
      if (!S.path.usable(o)) continue
      check(
        !guide,
        'Select one motion path together with the objects to move, or choose a guide under Auto steps.',
      )
      top = rank
      guide = o
    }
    check(guide, 'Select one unlinked line, continuous path or brush stroke and the artwork to move.')
    return guide.id
  }
  function selectionEffect(s) {
    s = s.replace(/\bease[- ](?:in(?: and out)?|out)\b/g, '')
    if (
      !selected.test(s) ||
      numbered.test(s) ||
      /\b(?:steps|slides|each|first|one at a time|one by one|in sequence|in order|layer by layer)\b/.test(s)
    )
      return null
    if (/^(?:fade|slide|zoom|animate|bring|reveal)\b/.test(s)) {
      if (/\b(?:out|disappear|leave)\b/.test(s)) return 'exit'
      if (/^(?:animate|reveal)\b/.test(s) || /\b(?:in|appear|together)\b/.test(s)) return 'enter'
    }
    return null
  }
  function intent(value, context = false) {
    const s = plain(value)
    if (!s || protect.test(s) || inquiry.test(s) || s.length > 1600 || /→|⇒|⟶|--?>|=>/.test(s)) return false
    if (AssistantTurntable.intent(clean(value), context)) return true
    if (selectionEffect(s) || following(s) || (context && pathRevision(s))) return true
    if (
      /^(?:animate|present)(?:[.!?]|$| (?:my |the |our |this |these |both |all )?(?:charts?|graphs?|plots?|curves?|data|ink|pen|paths?|outlines?|strokes?|lines?|arrows?|connectors?|brush(?:es)?|strands?|membranes?|dna|helix|helices|page|artboard|figure|draft|design|drawing|diagram|model|selection|selected|slides?|layers?|it|this|that|them|in|from|one|each|workflow|by|everything)\b)/.test(
        s,
      )
    )
      return true
    if (
      /^(?:reveal|show|bring in)\b.*(?:\b(?:steps|one by one|one at a time|in sequence|in order|gradually|sequentially|left[- ]to[- ]right|top[- ]to[- ]bottom|layer by layer|stages)\b|\bselected\b.+\bfirst\b)/.test(
        s,
      )
    )
      return true
    if (/^(?:reveal|animate) (?:it|this|this figure|the figure|the layers|my figure)[.!?]?$/.test(s))
      return true
    if (
      command.test(s) &&
      deck.test(s) &&
      !/\b(?:text|label|title|caption|icon|brush|axis) (?:saying|called|reading|to|named|with)\b/.test(s)
    )
      return true
    if (/\b(?:slide|frame) (?:for|per) (?:each |every )?(?:group|layer|object|step)\b/.test(s)) return true
    if (
      numbered.test(s) &&
      timingWords.test(s) &&
      !/\b(?:workflow|draft|pathway|label|icon|diagram|flowchart)\b/.test(s)
    )
      return true
    if (
      command.test(s) &&
      /\b(?:between (?:the )?steps|(?:every|each|all) steps?)\b/.test(s) &&
      timingWords.test(s)
    )
      return true
    if (command.test(s) && numbered.test(s) && selected.test(s)) return true
    if (!context) return false
    return (
      opening.test(s) ||
      review.test(s) ||
      (command.test(s) &&
        (numbered.test(s) ||
          numberSlides.test(s) ||
          /\bsteps\b/.test(s) ||
          (timingWords.test(s) &&
            !/\b(?:color|colour|font|text|axis|graph|plot|image|brush|icon|to fit|labels?)\b/.test(s)))) ||
      /^(?:a (?:bit|little) )?(?:slower|faster|longer|shorter|quicker|fade|slide in|rise|zoom in|cut|linear|smooth|\d+(?:\.\d+)?\s*(?:ms|s|sec(?:ond)?s?))(?: each)?[.!?]?$/.test(
        s,
      )
    )
  }

  const check = (ok, message) => {
    if (!ok) throw Error(message)
  }
  function number(s, n, fallback) {
    const m = numbered.exec(s)
    if (!m) return fallback
    const raw = m[1] || m[2]
    const v =
      raw === 'last' || raw === 'final'
        ? n
        : /^\d/.test(raw)
          ? parseInt(raw, 10)
          : m[1]
            ? numberOf(raw)
            : ordinal.indexOf(raw)
    check(v > 0 && v <= n, 'Choose a step from 1 to ' + n + '.')
    return v
  }

  const timePattern = new RegExp(
    '(-?(?:\\d+(?:\\.\\d+)?|\\.\\d+|' +
      words.slice(1).join('|') +
      '))\\s*[- ]?\\s*(milliseconds?|ms|seconds?|secs?|s)\\b',
    'g',
  )
  function clock(s) {
    const timing = {}
    const transition =
      /\b(?:no transitions?|without (?:a |any )?transitions?|no animation|cuts?|instant(?:ly)?)\b/.test(s)
        ? 'cut'
        : /\b(?:cross[- ]?fade|fade[sd]?|fading|dissolve)\b/.test(s)
          ? 'fade'
          : /\b(?:rise|rising|float up|slide up)\b/.test(s)
            ? 'rise'
            : /\b(?:zoom(?: in)?|zooming)\b/.test(s)
              ? 'zoom'
              : /\b(?:slide in|slide transition|sliding|slide from (?:the )?(?:left|right|top|bottom|side)|transition to slide)\b/.test(
                    s,
                  )
                ? 'slide'
                : null
    if (/\b(?:draw[- ](?:in|on)(?: transition)?|draw transition|transition to draw)\b/.test(s))
      timing.transition = 'draw'
    else if (transition) timing.transition = transition
    else if (/^slide\b/.test(s) && selectionEffect(s)) timing.transition = 'slide'
    if (timing.transition === 'slide') {
      const direction = s.match(/\b(from|to|towards?)(?: the)? (left|right|top|bottom|up|down)\b/)
      const angle = s.match(/\b(?:angle(?: of)?|at)\s*(-?\d+(?:\.\d+)?)\s*(?:deg(?:rees?)?|°)/)
      const length = s.match(/\b(\d+(?:\.\d+)?)\s*(?:px|pixels?)\b/)
      if (direction) {
        const degrees = { left: 180, right: 0, top: 270, bottom: 90, up: 270, down: 90 }
        timing.direction = (degrees[direction[2]] + (direction[1] === 'from' ? 180 : 0)) % 360
      }
      if (angle) timing.direction = +angle[1]
      if (length) timing.travel = +length[1]
    }
    if (/\blinear(?:ly)?\b/.test(s)) timing.ease = 'linear'
    else if (/\b(?:smooth(?:ly)?|ease in (?:and )?out)\b/.test(s)) timing.ease = 'smooth'
    else if (/\b(?:ease[- ]in|slow start|start slow(?:ly)?)\b/.test(s)) timing.ease = 'in'
    else if (/\b(?:ease[- ]out|slow finish|finish slow(?:ly)?)\b/.test(s)) timing.ease = 'out'
    else if (/\bsine\b/.test(s)) timing.ease = 'sine'
    for (const m of s.matchAll(timePattern)) {
      const val = words.includes(m[1]) ? numberOf(m[1]) : Number(m[1])
      const ms = Math.round(val * (m[2].startsWith('m') ? 1 : 1000))
      const l = s.slice(0, m.index),
        r = s.slice(m.index + m[0].length)
      const fx =
        (following(s) && !/\bhold\b/.test(l)) ||
        ((/^animate\b/.test(s) || selectionEffect(s)) && /\b(?:over|in)\s*$/.test(l)) ||
        /\b(?:transitions?|cross[- ]?fade|fade|dissolve|rise|slide in|zoom|fading)(?:\s+(?:in|over|last|for|to|at|time|of|duration|take|be|times|set|should|takes|is)){0,4}\s*$/.test(
          l,
        ) ||
        /^\s+(?:of )?(?:transition|fade|cross[- ]?fade|rise|zoom|slide in|slide transition|dissolve)\b/.test(
          r,
        )
      const key = fx ? 'transitionMs' : 'holdMs'
      check(timing[key] == null, 'Set one hold time and one transition time per request.')
      timing[key] = ms
    }
    return timing
  }
  function frameMode(s) {
    if (following(s)) return 'path'
    if (
      /^(?:animate|trace|reveal)\b.*\b(?:charts?|graphs?|plots?|curves?|data|ink|pen|paths?|outlines?|strokes?|lines?|arrows?|connectors?|brush(?:es)?|strands?|membranes?|dna|helix|helices)\b/.test(
        s,
      ) &&
      !numbered.test(s) &&
      !/\b(?:one at a time|in order|steps|slides)\b/.test(s)
    )
      return 'draw'
    const effect = selectionEffect(s)
    if (effect) return effect
    if (/\b(?:highlight|emphasize|emphasise|dim the rest|focus|spotlight)\b/.test(s)) return 'focus'
    if (
      /\b(?:one (?:group|layer|object) at a time|in isolation|only (?:the )?(?:new|current)|isolate(?:d)?|separate (?:groups?|objects?)|(?:one |a )?(?:slide|frame) (?:per|for (?:each|every)))\b/.test(
        s,
      )
    )
      return 'isolate'
    return 'reveal'
  }
  function order(s) {
    if (selected.test(s) && /\bfirst\b/.test(s)) return 'first'
    if (/\b(?:selection order|order (?:of selection|i (?:selected|picked|clicked)))\b/.test(s))
      return 'selection'
    if (
      /\b(?:layer by layer|per layer|each layer|every layer|individual layers|one layer at a time)\b/.test(
        s,
      )
    )
      return 'layers'
    if (/\bleft[- ]to[- ]right\b/.test(s)) return 'horizontal'
    if (/\btop[- ]to[- ]bottom\b/.test(s)) return 'vertical'
    if (/\b(?:layer order|bottom (?:layer )?first|stacking order)\b/.test(s)) return 'stack'
    if (/\b(?:reading order|per group|each group|by group|every group|one group at a time)\b/.test(s))
      return 'reading'
    return 'smart'
  }

  // Replay can change only step membership, timing and layer poses. It cannot
  // invoke other operations, parameter aliases, external files or image decoders.
  function replay(source, commands) {
    check(
      Array.isArray(commands) && commands.length <= limit,
      'Use up to ' + limit + ' changes in a presentation preview.',
    )
    const page = { ...source }
    const visible = new Map(S.content(source).map((o) => [o.id, o]))
    for (const c of commands) {
      check(
        c &&
          c.op === 'storyboard' &&
          Object.keys(c).every((k) => ['op', 'ids', 'options'].includes(k)) &&
          [
            'build',
            'add',
            'duplicate',
            'update',
            'include',
            'exclude',
            'only',
            'reset',
            'pose',
            'reorder',
            'remove',
            'turntable',
            'stopTurntable',
          ].includes(c.options?.action) &&
          (c.options.action !== 'turntable' ||
            (c.options.turntable &&
              !('objects' in Object(c.options.turntable)) &&
              !('captions' in Object(c.options.turntable)))) &&
          Array.isArray(c.ids) &&
          c.ids.length <= 1500 &&
          new Set(c.ids).size === c.ids.length &&
          c.ids.every((id) => visible.has(id)),
        'Keep the original presentation commands and visible layers.',
      )
      S.edit(
        page,
        c.ids.map((id) => visible.get(id)),
        c.options,
      )
      check(page.storyboard?.length, 'Keep at least one step in a preview.')
    }
    return page
  }
  function changeTime(s, old) {
    const percent = /(\d+(?:\.\d+)?)\s*%/.exec(s)
    const factor = percent ? Number(percent[1]) / 100 : /\b(?:little|bit|slightly)\b/.test(s) ? 0.1 : 0.25
    const direction = /\b(?:slow(?:er)?|longer|extend|lengthen|increase)\b/.test(s)
      ? 1
      : /\b(?:faster|quicker|speed up|shorter|reduce|shorten)\b/.test(s)
        ? -1
        : 0
    const scale = /\b(?:twice as long|double|twice as slow)\b/.test(s)
      ? 2
      : /\b(?:half as long|half the time|halve|twice as fast)\b/.test(s)
        ? 0.5
        : 1 + direction * factor
    if (scale === 1) return null
    const k = /\btransition/.test(s) ? 'transitionMs' : 'holdMs'
    return { [k]: Math.round(old[k] * scale) }
  }
  function motion(s) {
    const pose = {}
    let m
    if (
      (m = /\b(left|right|up|down) (?:by )?(\d+(?:\.\d+)?)\s*(?:px|pixels?)?\b/.exec(s)) ||
      ((m = /\b(\d+(?:\.\d+)?)\s*(?:px|pixels?)?\s*(?:to the )?(left|right|up|down)\b/.exec(s)) &&
        (m = [m[0], m[2], m[1]]))
    ) {
      pose[['left', 'right'].includes(m[1]) ? 'dx' : 'dy'] = Number(m[2]) * (/left|up/.test(m[1]) ? -1 : 1)
    }
    if ((m = /\b(?:turn|rotate|tilt|angle)\b[^0-9-]{0,40}(-?\d+(?:\.\d+)?)\s*(?:deg(?:rees?)?|°)/.exec(s)))
      pose.angle = +m[1] * (/\b(?:counter|anti)[- ]?clockwise\b/.test(s) ? -1 : 1)
    if ((m = /(-?\d+(?:\.\d+)?)\s*%/.exec(s))) {
      if (/\b(?:drawn length|draw up to|draw|reveal|show)\b/.test(s)) pose.drawTo = Number(m[1]) / 100
      else if (/\b(?:opacity|opaque)\b/.test(s)) pose.opacity = Number(m[1]) / 100
      else if (/\b(?:scale|resize|size)\b/.test(s)) pose.scale = Number(m[1]) / 100
    }
    return pose
  }
  function prepare(source, ids, question, previous = null, scopeDraft = false) {
    const s = plain(question),
      q = clean(question)
    check(
      !protect.test(s) && !inquiry.test(s) && q.length <= 1600,
      'Try “Reveal this figure in steps” or “Hold step 2 for 3 seconds”.',
    )
    check(S.content(source).length, 'Place artwork on this page before making slides.')
    let commands = previous?.commands ?? []
    let page = replay(source, commands)
    const apply = (options, ids = []) => {
      const op = { op: 'storyboard', ids: [...ids], options }
      if (options.action === 'build' && !options.append) commands = []
      check(commands.length < limit, 'Apply this preview before making more changes.')
      commands = [...commands, op]
      page = replay(page, [op])
    }
    const n = page.storyboard?.length || 0
    let index = previous?.step ?? 1
    if (n)
      check(Number.isInteger(index) && index > 0 && index <= n, 'Choose a step in the same presentation.')
    const focusTurn = Boolean(previous && page.storyboard?.[index - 1]?.turntable)
    if (!scopeDraft && AssistantTurntable.intent(q, focusTurn)) {
      const answer = AssistantTurntable.prepare(q, page, ids, index, apply, focusTurn)
      return { ...answer, page, commands, present: present.test(s), info: S.info(page) }
    }
    const selectedIds = () => {
      check(ids?.length, 'Select the layers on the page first.')
      return ids
    }
    const marker = s
      .replace(new RegExp('\\b(' + ord + ') transition\\b'), '$1 step')
      .replace(new RegExp('\\btransition (' + count + ')\\b'), 'step $1')
    const transitionTarget = marker !== s && !numbered.test(s)
    const target = numbered.test(s) || transitionTarget
    const match = numberSlides.exec(s)
    const desired =
      match &&
      !/\b(?:per|for|before|after|each)\b/.test(
        s
          .slice(match.index + match[0].length)
          .trim()
          .split(' ')[0],
      )
        ? numberOf(match[1])
        : undefined
    const timing = clock(s),
      sort = order(s)
    let mode = frameMode(s)
    const selection = mode === 'path' || selected.test(s) || ['first', 'selection'].includes(sort)
    const moving = mode === 'path' || (timing.transition === 'slide' && selectionEffect(s)) ? {} : motion(s)
    const pose = Object.keys(moving).length > 0
    const swap =
      /\bswap (?:steps?|slides?|frames?) (\d+) (?:and|with) (?:step |slide |frame )?(\d+)\b/.exec(s)
    const movingTo =
      /\b(?:move|put|place|bring)\b.*?\b(before|after|to position|to the (?:start|end)|to)\s*(?:(?:step|slide|frame) )?(\d+)?\b/.exec(
        s,
      )
    const creating =
      (!target &&
        !swap &&
        !pose &&
        (desired != null ||
          sort !== 'smart' ||
          mode !== 'reveal' ||
          /^(?:animate|reveal|rebuild|restart|split)\b/.test(s) ||
          /\b(?:new (?:presentation|slides|sequence)|into (?:a |an )?(?:presentation|slides|animation|steps|slide deck))\b/.test(
            s,
          ))) ||
      (!n &&
        !target &&
        !swap &&
        (intent(q) ||
          /^(?:\d+(?: steps?)?|auto|steps|reveal|slides|presentation|animate|build|start|new|show|play|present|preview|storyboard|create)\b/.test(
            s,
          )))
    const changedTime = Object.keys(timing).length
    const reading =
      present.test(s) ||
      review.test(s) ||
      opening.test(s) ||
      /^(?:show|preview|review)\b.*\b(?:step|frame|slide) \d+/.test(s)
    let change = ''
    if (pathRevision(s) && previous?.commands?.some((c) => c.options?.mode === 'path')) {
      const i = commands.findLastIndex((c) => c.options?.mode === 'path')
      const options = trackOptions(s, commands[i].options)
      commands = commands.map((c, k) => (k === i ? { ...c, options } : c))
      page = replay(source, commands)
      change = 'Updated the motion path'
    } else if (creating) {
      if (mode === 'reveal' && desired === 2 && sort === 'smart' && selection && ids?.length === 1)
        mode = 'enter'
      const amount = desired ?? (/^\d+$/.test(s) ? Number(s) : undefined)
      const opts = { action: 'build', order: sort, mode, ...timing }
      if (amount != null) opts.count = amount
      if (
        n &&
        /\b(?:at the end|append|after these|keep (?:my |the )?(?:earlier|current|existing) (?:steps|slides))\b/.test(
          s,
        )
      )
        opts.append = true
      let chosen = scopeDraft || selection ? selectedIds() : []
      if (mode === 'path') {
        const guide = choosePath(s, source, chosen)
        Object.assign(opts, trackOptions(s), { guide })
        chosen = chosen.filter((k) => k !== guide)
        check(chosen.length, 'Select the objects to move as well as a motion path.')
      }
      if (mode === 'draw') {
        const targets = S.content(source).filter(S.drawable)
        const requested = chosen.length ? new Set(chosen) : null
        const graphs = /\b(?:charts?|graphs?|plots?|curves?|data)\b/.test(s)
        const arrows = /\b(?:arrows?|connectors?)\b/.test(s)
        const dna = /\b(?:dna|helix|helices)\b/.test(s)
        const membrane = /\bmembranes?\b/.test(s)
        const strands = !dna && !membrane && /\bstrands?\b/.test(s)
        const brushes = /\bbrush(?:es)?\b/.test(s)
        const ink = /\b(?:ink|pen)\b/.test(s)
        const paths = /\b(?:paths?|outlines?)\b/.test(s)
        const strokes = !ink && /\bstrokes?\b/.test(s)
        const lines = /\blines?\b/.test(s)
        chosen = targets
          .filter((o) => {
            if (requested && !requested.has(o.id)) return false
            if (o.chart) return graphs
            return (
              strokes ||
              (ink && InkStudio.shape(o)) ||
              (paths && ['ellipse', 'rect', 'path'].includes(o.kind)) ||
              (arrows && (o.kind === 'arrow' || o.kind === 'leader' || o.route)) ||
              (lines && (o.kind === 'line' || o.kind === 'leader')) ||
              (dna && (o.duplex || o.brush === 'helix')) ||
              (membrane &&
                (o.brush === 'membrane' ||
                  [
                    'cellEdge',
                    'bilayer',
                    'mixed',
                    'mono',
                    'fluid',
                    'channel',
                    'surface',
                    'glycocalyx',
                    'dense',
                    'cartoon',
                    'double',
                    'vesicle',
                    'pocket',
                    'droplet',
                    'poreRing',
                    'organelle',
                  ].includes(o.ribbon?.preset) ||
                  o.ribbon?.tracks?.some((t) => t.kind === 'lipid'))) ||
              (strands && o.kind === 'strand') ||
              (brushes && (o.brush || o.kind === 'strand' || InkStudio.shape(o)))
            )
          })
          .map((o) => o.id)
        check(
          chosen.length,
          'No matching strokes or graphs. Check your selection and the visible layers on this page.',
        )
      }
      apply(opts, chosen)
      index = (opts.append ? n : 0) + (['enter', 'exit', 'path'].includes(mode) ? 2 : 1)
      change =
        mode === 'path'
          ? 'Move along a path'
          : mode === 'enter'
            ? 'Bring in the selection together'
            : mode === 'exit'
              ? 'Take out the selection together'
              : mode === 'draw'
                ? 'Draw ' +
                  chosen.length +
                  (chosen.length === 1 ? ' layer' : ' layers') +
                  ' from start to finish'
                : mode === 'focus'
                  ? 'Highlight one group at a time'
                  : mode === 'isolate'
                    ? 'Separate groups'
                    : 'Reveal in sequence'
      if (opts.append) change += ' · added after step ' + n
      if (selection && !scopeDraft && mode !== 'path')
        change += sort === 'first' ? ' · selection first' : ' · other layers stay visible'
    } else {
      check(n, 'Start with “Reveal this figure in steps”, then change an individual step.')
      if (transitionTarget) check(n > 1, 'Use at least two steps for a transition.')
      const step = transitionTarget ? number(marker, n - 1, index) + 1 : number(s, n, index)
      const opts = target ? { step } : { all: true }
      index = step
      if (swap) {
        const [i, j] = [+swap[1], +swap[2]].sort((a, b) => a - b)
        check(i > 0 && i !== j && j <= n, 'Choose two different steps in the preview.')
        apply({ action: 'reorder', step: j, at: i - 1 })
        if (j > i + 1) apply({ action: 'reorder', step: i + 1, at: j - 1 })
        index = i
        change = 'Swapped steps ' + i + ' and ' + j
      } else if (target && movingTo && !selection && !pose) {
        const [, where, to] = movingTo
        const destination = where === 'to the start' ? 1 : where === 'to the end' ? n : Number(to)
        check(
          Number.isInteger(destination) && destination > 0 && destination <= n,
          'Choose a position from 1 to ' + n + '.',
        )
        const at = ['before', 'after'].includes(where)
          ? destination - 1 + (where === 'after' ? 1 : 0) - (step < destination ? 1 : 0)
          : destination - 1
        apply({ action: 'reorder', step, at })
        index = at + 1
        change = 'Moved step ' + step + ' to ' + index
      } else if (target && /^(?:rename|name|call|label)\b/.test(s)) {
        const match = q.match(/["“‘](.+)["”’]\s*[.!?]?$/) || q.match(/(?:\bto\s+|\bas\s+|:\s*)(.+)$/i)
        check(match, 'Put the new step name in quotation marks.')
        apply({ action: 'update', step, name: match[1].trim() })
        change = 'Renamed step ' + step
      } else if (selection && (target || /\b(?:all|every|each) (?:step|frame|slide)s?\b/.test(s))) {
        const action = pose
          ? 'pose'
          : /^(?:hide|exclude|remove)\b/.test(s)
            ? 'exclude'
            : /^(?:reset|restore)\b/.test(s)
              ? 'reset'
              : /\bonly\b/.test(s)
                ? 'only'
                : /^(?:show|include|add|reveal|put)\b/.test(s)
                  ? 'include'
                  : null
        check(
          action && !(action === 'only' && !target),
          'Choose a step and ask to show, hide or move the selected layers.',
        )
        apply({ action, ...opts, ...moving }, selectedIds())
        change = 'Updated selected layers in ' + (target ? 'step ' + step : 'all steps')
      } else if (target && /^(?:delete|remove)\b/.test(s)) {
        check(n > 1, 'Keep at least one step. Use Clear steps in the editor to remove them all.')
        apply({ action: 'remove', step })
        change = 'Removed step ' + step
        index = Math.min(step, n - 1)
      } else if (/^(?:duplicate|copy|repeat)\b/.test(s) && target) {
        apply({ action: 'duplicate', step, ...timing })
        index = step + 1
        change = 'Copied step ' + step
      } else if (pose) {
        check(
          target || /\b(?:every|all) (?:steps?|slides?)\b/.test(s),
          'Choose a step for the selected layers, for example “Move the selection right 30 px in step 2”.',
        )
        apply({ action: 'pose', ...opts, ...moving }, selectedIds())
        change = 'Changed the position or appearance of the selection'
      } else if (changedTime) {
        apply({ action: 'update', ...opts, ...timing })
        change = 'Updated ' + (target ? 'step ' + step : 'all steps')
      } else if (changeTime(s, page.storyboard[step - 1])) {
        const next = page.storyboard.map((old, i) => ({ step: i + 1, ...changeTime(s, old) }))
        for (const row of next) if (!target || row.step === step) apply({ action: 'update', ...row })
        change = 'Changed timing for ' + (target ? 'step ' + step : 'each step')
      } else if (!reading) {
        throw Error('Try “Make 4 slides”, “Use a fade between steps” or “Hold step 2 for 3 seconds”.')
      }
    }
    const info = S.info(page)
    return {
      page,
      commands,
      step: index,
      present: present.test(s),
      info,
      change: change || 'Preview the current presentation',
    }
  }
  return { limit, intent, prepare, replay }
})()
