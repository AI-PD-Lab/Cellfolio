// Chat creates ordinary Figure steps on the reviewed page. Use only explicit
// artwork IDs and the model numbers saved with the drawing. Captions are not
// read to work out what to animate.
const AssistantTurntable = (() => {
  const T = Turntable
  const check = (v, m) => {
    if (!v) throw Error(m)
  }
  const nouns =
    /\b(?:protein(?:s)?|3[ -]?d (?:models?|drawings?|views?|illustrations?)|structures?|selection|selected|drawings?|this|it|them)\b/
  const animations =
    /\b(?:turntable|3[ -]?d (?:spin|rotation|playback)|model (?:sequence|playback|animation))\b/
  const models = /\b(?:models|model numbers|saved models)\b/
  const time = /(-?\d+(?:\.\d+)?)\s*(ms|milliseconds?|s|sec(?:ond)?s?)\b/
  const frames = /(-?\d+(?:\.\d+)?)\s*frames?\b(?!\s*(?:per|\/))/
  const rate = /(-?\d+(?:\.\d+)?)\s*(?:fps|frames?\s*(?:per|\/)\s*(?:second|sec|s))\b/
  const revision =
    /\b(?:reverse|backward[s]?|back and forth|ping[ -]?pong|play once|loop|yaw|pitch|roll|tilt|smooth(?:ly|er)?|ease in|linear|constant|fixed distance|steady|fit each (?:angle|frame|view)|camera only|rotation only|(?:stop|no) (?:the )?(?:rotation|turn|spin)|captions?|clockwise|anticlockwise|counterclockwise|(?:only|play|use|all|no|without) (?:the |saved |all )?models)\b/
  const clean = (q) =>
    String(q)
      .replace(/"[^"]*"|“[^”]*”|‘[^’]*’/g, ' ')
      .toLowerCase()
      .replace(/−/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^(?:(?:now|then|and|please)[, ]+)+/, '')
  function intent(value, context = false) {
    const s = clean(value)
    if (
      !s ||
      /\b(?:export|download|import|template|example|workflow|diagram|save|write|saying|called|reading)\b/.test(
        s,
      )
    )
      return false
    if (
      animations.test(s) &&
      /^(?:make|build|create|add|give|use|set|stop|remove|reverse|change|rotate|play|animate|show|start|put|turn|spin|3[ -]?d|turntable)\b/.test(
        s,
      )
    )
      return true
    if (/^(?:play|cycle|animate|loop|step through)\b/.test(s) && (models.test(s) || /\b3[ -]?d\b/.test(s)))
      return true
    if (/^spin\b/.test(s) && (nouns.test(s) || s === 'spin')) return true
    if (
      /^(?:turn|rotate|tilt|roll)\b/.test(s) &&
      nouns.test(s) &&
      (time.test(s) || frames.test(s) || rate.test(s) || /\b(?:animation|as a movie|in a loop)\b/.test(s))
    )
      return true
    if (
      !context ||
      /\b(?:steps?|slides?|transition|fade|poses?|path|motion path|storyboard|between|each step)\b/.test(s)
    )
      return false
    if (
      /^(?:set|move|hide|change|colou?r|edit|rotate)\b.*\b(?:text|font|size|label|axis|mask|part|position|width|graph)\b/.test(
        s,
      )
    )
      return false
    return (
      (revision.test(s) ||
        frames.test(s) ||
        rate.test(s) ||
        time.test(s) ||
        /[-\d.]+\s*(?:°|degrees?\b)/.test(s)) &&
      /^(?:add|animate|give|reverse|stop|only|use|play|show|hide|drop|link|remove|with|without|include|no|now|make|keep|change|set|turn|tilt|roll|spin|rotate|pitch|yaw|loop|run|go|fit|steady|linear|smooth|ease|back|camera|rotation|models|constant|fixed|[.\d-])/.test(
        s,
      )
    )
  }
  function modelList(s, drawings) {
    const list =
      /\bmodels?(?: numbers?| in (?:this )?order)?\s*[:#]?\s*(\d+(?:\s*(?:,|then|and|to|through|[–-])\s*(?:and\s+)?\d+)*)\b(?!\s*(?:fps|s|seconds?|frames?)\b)/.exec(
        s,
      )
    if (list) {
      const match = list[1].match(/^(\d+)\s*(?:to|through|[–-])\s*(\d+)$/)
      if (match) {
        const a = Number(match[1]),
          b = Number(match[2])
        check(Math.abs(b - a) < 24, 'Choose up to 24 models.')
        return Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => a + i * Math.sign(b - a))
      }
      check(!/(?:to|through|[–-])/.test(list[1]), 'Choose one model range or a comma-separated list.')
      return list[1].match(/\d+/g).map(Number)
    }
    const available = T.common(drawings)
    check(
      available.length > 1,
      'Save at least two common models in the selected drawings to play a model sequence.',
    )
    return available
  }
  // Match a named axis and a signed number, with a fallback for “spin this
  // drawing through 180 degrees”. Keep a model order such as 1,5,3 intact.
  function angles(s) {
    const out = {}
    const axis = (v) => (/tilt|pitch/.test(v) ? 'pitch' : v === 'roll' ? 'roll' : 'yaw')
    for (const m of s.matchAll(
      /\b(yaw|pitch|tilt|roll|rotate|spin|turn)\s+(?:(?:to|by|through|of|is|it|left|right|up|down)\s+)*(-?\d+(?:\.\d+)?)(?:\s*(?:degrees?\b|°)|\b(?![.,]\d|\s*(?:s|sec(?:ond)?s?|frames?|fps|ms|models?)\b))/g,
    ))
      out[axis(m[1])] = Number(m[2])
    if (!Object.keys(out).length) {
      const simple = /(-?\d+(?:\.\d+)?)\s*(?:degrees?\b|°)/.exec(s)
      if (simple) out[axis(/\b(yaw|tilt|pitch|roll)\b/.exec(s)?.[1])] = Number(simple[1])
    }
    if (out.yaw != null && /\b(?:left|anticlockwise|counterclockwise)\b/.test(s))
      out.yaw = -Math.abs(out.yaw)
    if (out.pitch != null && /\bdown\b/.test(s)) out.pitch = -Math.abs(out.pitch)
    return out
  }
  function prepare(raw, page, ids, index, apply, hasPrevious) {
    const s = clean(raw),
      list = page.storyboard || [],
      specific = /\b(?:step|slide) #?(\d+)\b/.exec(s)
    const step = specific
      ? Number(specific[1])
      : hasPrevious && !/\b(?:new|append|another|at the end)\b/.test(s)
        ? index
        : undefined
    if (specific) check(step > 0 && step <= list.length, 'Choose an existing step.')
    const entry = step ? list[step - 1] : null,
      active = entry?.turntable
    if (/^(?:stop|remove)\b/.test(s) && animations.test(s)) {
      const target = step ?? list.findLastIndex((o) => o.turntable) + 1
      check(target > 0 && list[target - 1]?.turntable, 'Choose a step with a 3D turntable.')
      apply({ action: 'stopTurntable', step: target })
      return { step: target, change: 'Stopped 3D playback and kept the drawings' }
    }
    const available = Storyboard.content(page)
    const picked = available.filter((o) => ids?.includes(o.id))
    const explicit = /\b(?:selected|selection)\b/.test(s)
    const useExisting = active && !explicit
    const drawings = useExisting
      ? available.filter((o) => active.objects.includes(o.id))
      : (ids?.length || explicit ? picked : available).filter(T.source)
    check(
      drawings.length &&
        (useExisting || ids?.length || drawings.length === 1 || /\b(?:all|both)\b/.test(s)),
      'Select the editable 3D drawing or drawings to animate.',
    )
    const captionIds = picked.filter(T.caption).map((o) => o.id)
    let captions = useExisting ? active.captions : captionIds
    if (/\b(?:no|drop|remove|hide|without) (?:the )?captions?\b/.test(s)) captions = []
    else if (/\b(?:live )?captions?\b/.test(s)) {
      captions = captionIds.length ? captionIds : captions
      check(captions.length, 'Select a plain text box with the drawing to use as a caption.')
    }
    const selected = [...drawings.map((o) => o.id), ...captions]
    const t = { ...(active || {}) }
    delete t.objects
    delete t.captions
    const a = angles(s)
    const spin = /\b(?:spin|turntable|rotate|3[ -]?d rotation)\b/.test(s)
    const sequence = models.test(s) || /\bmodel (?:animation|playback|sequence)\b/.test(s)
    const still =
      /\b(?:no rotation|without (?:a |the )?(?:rotation|spin|turning|spinning)|only play (?:the )?models|models only|stop (?:the )?(?:turn|spin|rotation))\b/.test(
        s,
      )
    const camera =
      /\b(?:camera only|no models|without (?:the )?models|rotation only|stop (?:the )?models)\b/.test(s)
    if (camera) delete t.models
    else if (
      sequence &&
      (!t.models || /\b(?:all (?:the |saved )?models|models? (?:numbers? )?[\d:#])/.test(s))
    )
      t.models = modelList(s, drawings)
    if (still || (/\binstead\b/.test(s) && Object.keys(a).length))
      Object.assign(t, { yaw: 0, pitch: 0, roll: 0 })
    Object.assign(t, a)
    if (!T.angles.some((k) => t[k]) && !still && (spin || camera || !t.models) && !Object.keys(a).length)
      t.yaw = 360
    const backwards = /\b(?:reverse|backwards?|anticlockwise|counterclockwise)\b/.test(s)
    if (backwards) {
      if (!/\b(?:turn|spin|rotation|direction|camera|anticlockwise|counterclockwise)\b/.test(s) && t.models)
        t.models = [...t.models].reverse()
      if (!sequence || spin) for (const k of T.angles) if (t[k] && !(k in a)) t[k] = -t[k]
    }
    if (/\b(?:swing|back and forth|ping[ -]?pong)\b/.test(s)) t.cycle = 'swing'
    else if (/\bonce\b/.test(s)) t.cycle = 'once'
    else if (/\bloop\b/.test(s)) t.cycle = 'loop'
    if (/\b(?:smooth(?:ly|er)?|ease in)\b/.test(s)) t.easing = 'smooth'
    else if (/\b(?:linear|constant)\b/.test(s)) t.easing = 'linear'
    if (/\b(?:steady|fixed distance)\b/.test(s)) t.framing = 'steady'
    else if (/\bfit each (?:angle|frame|view)\b/.test(s)) t.framing = 'fit'
    const seconds = time.exec(s),
      speed = rate.exec(s),
      count = frames.exec(s)
    const holdMs = seconds ? Math.round(Number(seconds[1]) * (seconds[2].startsWith('m') ? 1 : 1000)) : null
    const fps = speed ? Number(speed[1]) : null
    if (count) t.frames = Number(count[1])
    else if (
      !entry?.movie &&
      active &&
      !T.angles.some((k) => t[k]) &&
      (sequence || still || active.cycle !== t.cycle)
    )
      delete t.frames
    else if (!entry?.movie && active && T.angles.some((k) => t[k]) && !T.angles.some((k) => active[k]))
      delete t.frames
    if (entry?.movie && t.frames == null) t.frames = Storyboard.info(page).steps[step - 1].movie.count
    if (fps != null && holdMs != null) {
      check(fps >= 0.1 && fps <= 50, 'Choose a frame rate from 0.1 to 50 fps.')
      const total = (fps * holdMs) / 1000
      check(
        Math.abs(total - Math.round(total)) < 1e-6 && (!count || t.frames === Math.round(total)),
        'Choose a duration and frame rate that agree with the whole frame count.',
      )
      t.frames = Math.round(total)
    }
    const options = {
      action: 'turntable',
      turntable: t,
      ...(entry ? { step } : {}),
      ...(holdMs != null ? { holdMs } : fps != null ? { fps } : {}),
    }
    apply(options, selected)
    return {
      step: entry ? step : list.length + 1,
      change: t.models ? 'Prepared a sequence of saved models' : 'Prepared a 3D turntable',
    }
  }
  return { intent, prepare }
})()
