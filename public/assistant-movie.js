// Build a small, read-only proposal for the same playback editor used by
// Figure steps. Only the user's latest instruction is interpreted. Artwork,
// image metadata, captions and generated frames are never chat instructions.
const AssistantMovie = (() => {
  const M = FigureMovie,
    S = Storyboard
  const check = (ok, message) => {
    if (!ok) throw Error(message)
  }
  const clean = (value) =>
    String(value ?? '')
      .trim()
      .toLowerCase()
      .replace(/^\/present\s+/, '')
      .replace(/"[^"]*"|“[^”]*”|‘[^’]*’/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(
        /^(?:(?:now|please|then|and|(?:can|could|would|will) you(?: please)?|i(?:'d| would) like (?:you )?to)[, ]+)+/,
        '',
      )
      .replace(/(\d),(\d)/g, '$1.$2')
  const noun =
    /\b(?:images?|image stacks?|stacks?|time[- ]?lapse|time ?points?|z[ -]?slices?|channels?|recording|microscopy (?:video|movie)|image sequence)\b/
  const forbid =
    /^(?:how|what|where|why|when|who|explain|which|tell me|can i|is there|show me how|find|open|help)\b|\b(?:never|not|don['’]t|avoid|except|unless|instead of|delete|overwrite|discard|export|download|import|save|example|template|illustrat(?:e|ion)|workflow|diagram)\b|→|->|=>/
  const graph = /\b(?:graphs?|charts?|plots?|traces?|curves?)\b/
  const noGraphs =
    /\b(?:no|hide|drop|remove|without|unlink|disconnect) (?:any |the |both |all )?(?:graphs?|charts?|plots?|traces?|curves?)\b|\b(?:image|stack) (?:only|alone)\b/
  const noCaption =
    /\b(?:no|hide|drop|remove|without|unlink) (?:a |the |any |all )?(?:live )?(?:captions?|text)\b/
  const label = /\b(?:time ?stamps?|time labels?|frame labels?|(?:label|time|stamp) on (?:the )?image)\b/
  const colors = {
    red: '#d82d35',
    blue: '#2163ce',
    teal: '#007f82',
    green: '#218351',
    purple: '#7044ca',
    orange: '#dc6419',
    white: '#ffffff',
    black: '#12151e',
    pink: '#cc3377',
    yellow: '#f1ba1b',
  }
  const clock = /(-?\d+(?:\.\d+)?)\s*(?:fps|frames?\s*(?:per\s*|\/\s*)(?:second|sec|s))\b/
  const duration =
    /\b(?:for|over|last|duration(?: of)?|in|to)\s*(-?\d+(?:\.\d+)?)\s*(s|sec(?:ond)?s?|ms|milliseconds?)\b/
  const range =
    /\b(?:(?:from|play|show|use|trim to|keep|only)\s+)?(?:frames?|planes?)\s*#?(\d+)\s*(?:[–—-]|(?:through|until|to)\b)\s*(?:(?:frames?|planes?)\s*)?#?(\d+)\b/
  const full =
    /\b(?:full (?:range|length|recording|sequence)|all (?:frames|planes|time ?points)|(?:clear|reset) (?:the )?(?:range|trim)|untrim)\b/
  const sample =
    /\bevery\s+(other|second|third|fourth|fifth|\d+)(?:st|nd|rd|th)?\s+(?:frame|plane|slice|time ?point)\b/
  const change =
    /\b(?:backwards?|forwards?|reverse|rewind|slower|faster|slow down|speed up|double (?:the )?speed|half speed|normal speed|playhead|marker|moving line|cursor|line only|reveal only|just (?:a |the )?(?:line|marker|reveal)|plane number|frame number|by index|recorded (?:time|value|position)|across (?:the )?plot|relative position|calibrated positions?|live captions?|trim|start (?:at|from) frame|end at frame|stop at frame)\b/
  const linked =
    /^(?:link|sync|synchroni[sz]e|follow|connect|show|reveal|include|use|keep|add|with|only|no|unlink|hide|without)\b/
  function intent(value, following = false) {
    const s = clean(value)
    if (!s || s.length > 1600 || forbid.test(s)) return false
    const motion = /^(?:play(?: back)?|preview|run|animate|reverse|sync|synchroni[sz]e)\b/
    if (
      noun.test(s) &&
      (motion.test(s) ||
        clock.test(s) ||
        (/\b(?:playback|as a movie)\b/.test(s) && linked.test(s)) ||
        (linked.test(s) &&
          graph.test(s) &&
          /\b(?:playback|frames?|time ?points?|playhead|marker)\b/.test(s)))
    )
      return true
    if (!following) return false
    return (
      clock.test(s) ||
      duration.test(s) ||
      range.test(s) ||
      full.test(s) ||
      change.test(s) ||
      sample.test(s) ||
      label.test(s) ||
      noCaption.test(s) ||
      noGraphs.test(s) ||
      (linked.test(s) &&
        /\b(?:captions?|graphs?|plots?|charts?|curves?|traces?|channels?|time ?points?|z[ -]?slices?|depth|time|both)\b/.test(
          s,
        )) ||
      /^(?:play|review|preview)(?: it| this| again)?[.!?]?$/.test(s)
    )
  }
  function choose(list, picked, s, kind, prior = []) {
    const name =
      kind === 'images'
        ? 'image stack'
        : kind === 'graphs'
          ? 'graph with a numeric X axis'
          : 'caption text box'
    check(list.length, 'Choose a visible ' + name + ' on this page.')
    const selected = list.filter((o) => picked.includes(o.id))
    const both =
      kind === 'images'
        ? /\bboth (?:images|stacks|image stacks)\b/.test(s)
        : kind === 'graphs'
          ? /\bboth (?:charts|plots|graphs|curves|traces)\b/.test(s)
          : /\bboth (?:captions|text boxes)\b/.test(s)
    const all =
      kind === 'images'
        ? /\ball (?:images|stacks|image stacks)\b/.test(s)
        : kind === 'graphs'
          ? /\ball (?:charts|plots|graphs|curves|traces)\b/.test(s)
          : false
    if (all) return list.map((o) => o.id)
    if (both) {
      const pair = selected.length === 2 ? selected : list
      check(pair.length === 2, 'Select exactly two layers for “both”.')
      return pair.map((o) => o.id)
    }
    const order =
      kind === 'graphs' ? /\b(first|second|third|last) (?:chart|plot|graph|curve|trace)\b/.exec(s) : null
    if (order) {
      const ordered = [...list].sort((a, b) => a.y - b.y || a.x - b.x)
      const idx = { first: 0, second: 1, third: 2, last: ordered.length - 1 }[order[1]]
      check(ordered[idx], 'That graph is missing. Select the graph to follow.')
      return [ordered[idx].id]
    }
    if (selected.length) return selected.map((o) => o.id)
    if (prior.length) return [...prior]
    check(list.length === 1, 'Select the ' + name + ' to use for playback, then ask again.')
    return [list[0].id]
  }
  function draft(page, ids, question, previous) {
    const s = clean(question)
    check(
      intent(s, !!previous),
      'Try “Play this stack at 6 fps”, then “Reverse it” or “Show frames 2 to 10”.',
    )
    const visible = S.content(page)
    const images = visible.filter((o) => M.source(o) && !o.locked)
    const graphs = visible.filter(M.graph)
    const texts = visible.filter(M.caption)
    const steps = page.storyboard || []
    const numbered = s.match(/\bstep\s*(?:#\s*)?(\d+)\b/)
    const append = /\b(?:a |as a |in a )?(?:new|another) step\b/.test(s)
    check(!numbered || !append, 'Choose an existing step or a new step.')
    const ref = numbered ? +numbered[1] : previous?.step
    const explicitStep = ref != null ? steps[S.stepIndex(steps, ref)] : null
    const selected = ids.filter((id) => images.some((o) => o.id === id))
    const prior = previous?.images || explicitStep?.movie?.images
    const chosen = choose(images, selected, s, 'images', prior)
    const matches = steps.filter((step) => step.movie?.images.some((id) => chosen.includes(id)))
    check(
      previous || append || explicitStep || matches.length < 2,
      'This image plays in several steps. Name a step number or ask for a new step.',
    )
    const target = append ? null : explicitStep || (!previous ? matches[0] : null)
    const existing = target?.movie
    const base = previous || existing || {}
    const opts = {
      images: chosen,
      graphs: base.graphs ?? ids.filter((id) => graphs.some((o) => o.id === id)),
      captions: base.captions ?? M.selectedCaptions(texts, ids),
    }
    if (target) opts.step = target.id
    for (const k of M.trackFields) if (base[k] != null) opts[k] = base[k]
    const hideGraph = noGraphs.test(s),
      hideText = noCaption.test(s)
    const wantsGraph =
      graph.test(s) ||
      /\b(?:marker|playhead|moving line|cursor|reveal only|line only|by index|recorded position|(?:plane|frame) number)\b/.test(
        s,
      )
    if (hideGraph) opts.graphs = []
    else if (wantsGraph) opts.graphs = choose(graphs, ids, s, 'graphs', opts.graphs)
    if (hideText) opts.captions = []
    else if (/\b(?:captions?|live text|text box)\b/.test(s)) {
      const custom = texts.filter((o) => /\{(?:label|value|index|unit)\}/.test(o.text))
      const picked = M.selectedCaptions(texts, ids)
      opts.captions = choose(
        texts,
        picked,
        s,
        'captions',
        opts.captions.length ? opts.captions : custom.length === 1 ? [custom[0].id] : [],
      )
    }
    if (/\b(?:reverse|backwards?|rewind)\b/.test(s))
      opts.reverse = /\breverse (?:it|again|the direction)\b/.test(s) ? !opts.reverse : true
    if (/\b(?:forwards?|normal direction)\b/.test(s)) opts.reverse = false
    const frameRate = clock.exec(s),
      span = duration.exec(s)
    check(!frameRate || !span, 'Choose a frame rate or a duration.')
    const oldRate =
      previous?.fps ?? (existing ? (1000 * M.details(existing, page.things).count) / target.holdMs : 6)
    if (span) opts.holdMs = Math.round(+span[1] * (span[2].startsWith('m') ? 1 : 1000))
    else if (frameRate) opts.fps = +frameRate[1]
    else if (/\b(?:slower|slow down|half speed)\b/.test(s)) opts.fps = oldRate / 2
    else if (/\b(?:faster|speed up|double (?:the )?speed)\b/.test(s)) opts.fps = oldRate * 2
    else if (/\bnormal speed\b/.test(s)) opts.fps = 6
    else if (previous?.holdMs != null) opts.holdMs = previous.holdMs
    else if (oldRate < 0.1) opts.holdMs = target.holdMs
    else opts.fps = oldRate
    const source = images.find((o) => o.id === chosen[0])
    check(source, 'Choose an unlocked stack from the original page.')
    let cfg = { ...(previous?.sequence || source.imageLab.movie?.config) }
    const axis = /\b(?:z[ -]?slices?|z[ -]?stack|depth)\b/.test(s)
      ? 'z'
      : /\bchannels?\b/.test(s)
        ? 'c'
        : /\b(?:time ?points?|time[- ]lapse|through time)\b/.test(s)
          ? 't'
          : null
    if (axis && axis !== cfg.axis) {
      cfg = { axis }
      delete opts.startFrame
      delete opts.endFrame
    }
    const sampling = sample.exec(s)
    if (sampling) {
      cfg.step = { other: 2, second: 2, third: 3, fourth: 4, fifth: 5 }[sampling[1]] ?? Number(sampling[1])
      delete opts.startFrame
      delete opts.endFrame
    }
    if (label.test(s))
      cfg.labels = /\b(?:hide|no|without|remove|drop)\b.{0,13}\b(?:time|timestamp|label|frame)/.test(s)
        ? 'none'
        : 'overlay'
    if (/\b(?:merged view|merge(?:d)? (?:the )?channels)\b/.test(s))
      cfg.merge = !/\b(?:no|without|remove)\b/.test(s)
    if (Object.keys(cfg).length) opts.sequence = M.settings(cfg)
    if (full.test(s)) {
      delete opts.startFrame
      delete opts.endFrame
    }
    const ends = range.exec(s)
    if (ends) {
      opts.startFrame = +ends[1]
      opts.endFrame = +ends[2]
    }
    const from = s.match(/\b(?:start|begin) (?:from|at) frame (\d+)\b/),
      to = s.match(/\b(?:end|stop) at frame (\d+)\b/)
    if (from) opts.startFrame = +from[1]
    if (to) opts.endFrame = +to[1]
    if (/\b(?:relative(?: position)?|across (?:the )?(?:plot|graph)|plot width)\b/.test(s))
      opts.link = 'relative'
    else if (/\b(?:by index|(?:frame|plane) numbers?|use (?:the )?index)\b/.test(s)) opts.link = 'index'
    else if (/\b(?:recorded (?:time|value|position)|calibrated positions?|by time)\b/.test(s))
      opts.link = 'value'
    const marker = /\b(?:marker|playhead|moving line|cursor|line)\b/.test(s)
    const reveal = /\breveal\b/.test(s)
    if (
      (reveal && marker && !/\b(?:no|without|hide|remove) (?:the )?(?:line|marker|reveal)\b/.test(s)) ||
      /\b(?:line and reveal|both modes)\b/.test(s)
    )
      opts.mode = 'both'
    else if (
      /\b(?:no|without|hide|remove) (?:the )?reveal\b/.test(s) ||
      /\b(?:line|marker|playhead) only\b/.test(s)
    )
      opts.mode = 'line'
    else if (reveal || /\b(?:no|without|hide|remove) (?:the )?(?:line|marker|playhead)\b/.test(s))
      opts.mode = 'reveal'
    const hex = /(?:^|\s)(#[\da-f]{6})\b/.exec(s)
    const named = Object.keys(colors).find((k) => s.split(/\W+/).includes(k))
    if (marker && (hex || named)) {
      opts.color = hex?.[1] || colors[named]
      if (opts.mode === 'reveal' && !reveal) opts.mode = 'line'
    }
    return opts
  }
  async function prepare(page, ids, question, previous, request, cache) {
    const options = draft(page, ids, question, previous)
    const result = await M.prepare(page, options, request, cache)
    const m = result.step.movie,
      t = result.step.endMs - result.step.atMs
    const plan = { ...options, sequence: result.clips[0].config }
    // Normalize explicit durations to the actual frame rate for later trims.
    if (plan.holdMs != null && (m.count * 1000) / t >= 0.1) {
      delete plan.holdMs
      plan.fps = (m.count * 1000) / t
    }
    const text = [
      M.axes[m.axis] + ' · ' + m.count + ' frames · ' + Number((t / 1000).toFixed(3)) + ' s',
      m.from + ' → ' + m.to,
      ...(m.graphs.length
        ? [
            m.graphs.length +
              (m.graphs.length === 1 ? ' graph' : ' graphs') +
              ' · ' +
              M.links[m.link] +
              ' · ' +
              M.modes[m.mode],
          ]
        : []),
      ...(m.captions.length
        ? [m.captions.length + (m.captions.length === 1 ? ' live caption' : ' live captions')]
        : []),
    ].join('\n')
    return { options, plan, result, text }
  }
  return { intent, draft, prepare }
})()
