// Review-only edits to named display controls. Resolve the current selection
// locally, including per-layer revisions, without sharing pixels or recipes.
const AssistantTones = (() => {
  const intro = /^(?:(?:please|(?:could|can|would) you(?: please)?|now|then|and)\s+)+/
  const start =
    /^(?:limit|add|give|set|change|update|adjust|turn|apply|use|make|shift|rotate|convert|posterize|invert|recolor|recolour|raise|increase|reduce|lower)\b/
  const stop =
    /\b(?:how|where|why|which|what|when|help|find|except|unless|never|avoid|don['’]t|not|instead|without|erase|delete|remove|discard|hide|script|unlock|run|save|export|import|download|overwrite|ignore|diagram|flowchart|example|template|chart|axis|worksheet|calculate|measure|crop|cut|resize|raw pixels|source data)\b|["“”\u2192?]|->|=>/
  const marker =
    /\b(?:live (?:gaussian )?blur|gaussian blur effect|exposure|gamma|levels?|s[- ]curve|contrast curve|tone curve|rgb curve|(?:red|green|blue) (?:channel )?curve|brightness|contrast|saturation|hue shift|posterize|posterization|gr[ea]yscale|black (?:and|&) white|monochrome|negative colors?|invert (?:the |this |my |selected )*(?:colors?|image|layer|selection)|gradi[e]nt map|gradient overlay|color overlay|(?:outer |inner |drop )?shadow|bevel|emboss|(?:outer |inner )?glow|(?:live |color |tonal )?adjustment|effect (?:#|number )?\d+|outline effect|hsl)\b/
  const clean = (s) =>
    s
      .toLowerCase()
      .replace(/[\u2010-\u2015\u2212]/g, '-')
      .replace(/colour/g, 'color')
      .trim()
      .replace(intro, '')
      .replace(/[.!]+$/, '')
      .replace(/\s+/g, ' ')
  const scope = (s) =>
    !/\b(?:levels?|layer|record)\b/.test(s) ||
    !/\b(?:well|liquid|tube|flask|beaker|fill|brush|copy|motif|synapse|protein|cells?|grid|bars?|text size|diagram)\b/.test(
      s,
    )
  function intent(value) {
    const s = clean(value)
    if (!start.test(s) || stop.test(s) || !marker.test(s) || !scope(s)) return false
    if (
      /\b(?:tool|editability|revert|reorder|position|duplicate|move|shrink|flip|align|centre|distribute|rename|select only|compare)\b/.test(
        s,
      )
    )
      return false
    if (/\blevel\b/.test(s) && !/\blevels\b|\b(?:black|white|gamma) level\b/.test(s)) return false
    if (
      /\b(?:threshold|histogram|auto levels|matching|accessibility|minimum contrast|contrast ratio|plot|significance|confidence|predict|logistic|sigmoid|regression|confidence|residual|contour|gamma distribution|gamma model)\b/.test(
        s,
      )
    )
      return false
    return true
  }
  const help = (text) => ({ text, used: true, actions: ['colorAdjustments'] })
  const active = (effects, kind) => effects.findLastIndex((e) => e.kind === kind && !e.hidden)
  const fraction = (n, max = 100, min = 0) => {
    if (!Number.isFinite(n) || n < min || n > max)
      throw Error('Use a value from ' + min + ' to ' + max + '.')
    return n / max
  }
  const colors = (s) => s.match(/#[a-f0-9]{6}\b/g)
  function targeted(s, ink, rangeOnly = false) {
    // Remove range values before parsing numeric effect settings. Unknown
    // targeting terms must not turn a local request into a global correction.
    const restriction = s.match(
      /\b(?:only )?(?:in|on|to|for) (?:only )?(?:the )?(shadows|mid[- ]?tones|highlights|whole layer|entire layer|(?:(?:red|green|blue|brightness|chroma|alpha)(?: channel)? (?:from|between) \d+ (?:to|and) \d+)|(?:red|orange|yellow|green|cyan|teal|blue|purple|violet|magenta|pink) (?:tones?|hues?|areas)|hues? (?:at )?\d+(?:°| degrees?)?(?: (?:±|within|plus or minus) *\d+(?:°| degrees?)?)?)(?: only)?(?= |$)/,
    )
    let target,
      description = ''
    if (restriction) {
      const phrase = restriction[1],
        k = phrase.replace(/[- ]/g, '')
      const [a, b] = phrase.match(/\d+/g)?.map(Number) || []
      if (Object.hasOwn(EffectRange.presets, k)) target = EffectRange.presets[k]
      else if (k.endsWith('layer')) target = null
      else if (/ (?:between|from) /.test(phrase)) {
        const key = phrase.split(' ')[0]
        target = {
          channel: key === 'brightness' ? 'luminance' : key,
          low: fraction(a, 255),
          high: fraction(b, 255),
          soft: 0,
        }
      } else {
        const centers = {
          red: 0,
          orange: 30,
          yellow: 60,
          green: 120,
          teal: 165,
          cyan: 180,
          blue: 230,
          violet: 265,
          purple: 280,
          magenta: 300,
          pink: 330,
        }
        target = {
          channel: 'hue',
          center: a ?? centers[phrase.split(' ')[0]],
          radius: b ?? 25,
          soft: 12,
          minimum: 0.05,
        }
      }
      description = phrase
      s = s.replace(restriction[0], ' ').trim().replace(/\s+/g, ' ')
    }
    if (rangeOnly) return !s && target ? { ...target } : null
    if (
      /\b(?:only|limit(?:ed)? to|shadows|highlights|mid[- ]?tones|hues|selected (?:color|region|area))\b/.test(
        s,
      ) ||
      (!restriction && /^limit\b/.test(s))
    )
      throw Error(
        'Name one range. Try “Raise exposure by 0.5 in the shadows” or “Limit effect 1 to blue hues”.',
      )
    const numbered = s.match(
      /^(?:limit|apply|set|change) (?:the )?(?:adjustment|effect) (?:#|number )?(\d+)$/,
    )
    const result = numbered && restriction ? { index: +numbered[1] - 1, values: {} } : recipe(s, ink)
    if (result && restriction) {
      result.values.range = target
      result.description = description
    }
    return result
  }
  function overlay(s, ink, number) {
    const rest = s.replace(/\bgradient overlay\b/, ' ')
    const input = rest.match(/#[a-z0-9]+|\b(?:dark |light )?[a-z]+\b/g) || []
    const invalid =
      'Use 2–20 color names or hex codes. Try “Add a radial gradient overlay from gold to #6841df”.'
    const stops = []
    for (const word of input) {
      const c = ink(word)
      if (c) stops.push(c)
      else if (word.startsWith('#')) throw Error(invalid)
    }
    const ramp = rest.match(/\b(linear|radial|conical|diamond|square|mirror(?:ed)?|spiral)\b/g) || []
    const directions =
      rest
        .replaceAll('-', ' ')
        .match(
          /\b(top to bottom|bottom to top|left to right|right to left|horizontal|vertical|diagonal)\b/g,
        ) || []
    const degree = rest.match(/([+-]?\d+(?:\.\d+)?)\s*(?:°|degrees?\b)/)
    if (number.length !== Number(!!degree) || ramp.length > 1 || directions.length + Number(!!degree) > 1)
      throw Error('Choose a single gradient type or angle. Use Appearance to place individual stops.')
    if (
      stops.length === 1 ||
      stops.length > 20 ||
      (!stops.length &&
        /\bfrom\b/.test(rest.replace(/(?:top to bottom|left to right|bottom to top|right to left)/g, '')))
    )
      throw Error(invalid)
    const type = ramp[0]?.replace('mirrored', 'mirror')
    const angle = degree
      ? Number(degree[1])
      : {
          horizontal: 0,
          vertical: 90,
          diagonal: 45,
          'left to right': 0,
          'top to bottom': 90,
          'right to left': 180,
          'bottom to top': -90,
        }[directions[0]]
    if (angle != null && (!Number.isFinite(angle) || Math.abs(angle) > 360))
      throw Error('Use an angle between −360 and 360 degrees.')
    const modes = rest
      .replace(/\b(soft|hard) light\b/g, '$1-light')
      .replace(/\bcolor (burn|dodge)\b/g, 'color-$1')
    const names = modes.split(/[^a-z-]+/)
    const blends = Appearance.modes.filter((k) =>
      k === 'color'
        ? /\b(?:in color mode|color (?:blend(?:ing)? )?mode|blend(?:ing)? mode (?:to )?color)\b/.test(modes)
        : names.includes(k),
    )
    if (blends.length > 1) throw Error('Choose a single blend mode for the gradient.')
    const blend = blends[0]
    return (old) => {
      const next = { ...old }
      if (stops.length) next.stops = stops.map((c, i) => [i / (stops.length - 1), c])
      if (blend) next.blend = blend
      if (type) next.type = type
      if (angle != null || (type && type !== old.type)) {
        const rad = ((angle ?? 0) * Math.PI) / 180
        const dx = 0.5 * Math.cos(rad),
          dy = 0.5 * Math.sin(rad)
        next.start = next.type === 'linear' ? [0.5 - dx, 0.5 - dy] : [0.5, 0.5]
        next.end = [0.5 + dx, 0.5 + dy]
      }
      return next
    }
  }
  function recipe(s, ink) {
    let kind,
      values = {}
    const amount = s.match(
      /(?:opacity|strength)(?: of| to| at)?\s*(\d+(?:\.\d+)?)\s*%|(\d+(?:\.\d+)?)\s*%\s*(?:opacity|strength)/,
    )
    if (amount) {
      values.opacity = fraction(+(amount[1] ?? amount[2]))
      s = s.replace(amount[0], '')
    }
    const number =
      s
        .replace(/#[\da-f]{3,6}\b/g, '')
        .match(/[+-]?(?:\d+(?:\.\d+)?|\.\d+)/g)
        ?.map(Number) || []
    const [a, b] = number
    const direction = /^(?:reduce|lower)\b/.test(s) ? -1 : 1
    const numbered = s.match(/\b(?:adjustment|effect) (?:#|number )?(\d+)\b/)
    if (numbered && amount && number.length === 1) return { index: +numbered[1] - 1, values }
    const channel = s.match(/\b(red|green|blue|rgb)\b/)?.[1] || 'rgb'
    let patch
    if (/\b(?:live (?:gaussian )?blur|gaussian blur effect)\b/.test(s)) {
      if (number.length > 1 || /\b(?:radius|blur)\b.*%/.test(s))
        throw Error('Use one blur size in pixels. Try “Add a live Gaussian blur of 5 px”.')
      kind = 'blur'
      const keep =
        /\b(?:preserv(?:e|ing)|keep(?:ing)?|retain(?:ing)?) (?:the )?(?:transparency|alpha|edges)\b/.test(s)
      const spill = /\b(?:blur|soften) (?:the )?(?:transparency|alpha|edges)\b/.test(s)
      if (keep && spill) throw Error('Choose whether to preserve transparency or blur the edges.')
      patch = (old) => ({
        ...old,
        blur:
          a == null
            ? old.blur
            : /^(?:increase|reduce|raise|lower)\b/.test(s)
              ? old.blur + direction * a
              : a,
        preserveAlpha: keep ? true : spill ? false : (old.preserveAlpha ?? false),
      })
    } else if (/\b(?:input|output) gamma\b/.test(s)) {
      if (number.length !== 1) throw Error('Choose one input or output gamma, from 0.1 to 10.')
      kind = 'exposure'
      values[s.includes('input gamma') ? 'workingGamma' : 'gamma'] = a
    } else if (/\b(?:curve|s-curve)\b/.test(s)) {
      kind = 'curves'
      const preset = /\b(?:s[- ]curve|contrast curve)\b/.test(s)
        ? 'contrast'
        : /\b(?:lift|shadow)\b/.test(s)
          ? 'lift'
          : null
      if (preset) {
        patch = (old) => ({
          ...old,
          channels: { ...old.channels, [channel]: structuredClone(TonalAdjustments.presets[preset]) },
        })
      } else if (number.length === 2) {
        const x = fraction(a, 255),
          y = fraction(b, 255)
        patch = (old) => {
          const p = structuredClone(old.channels[channel] || TonalAdjustments.blank(kind))
          const at = p.findIndex(([u]) => Math.abs(u - x) < 1e-5)
          if (at >= 0) p[at] = [x, y]
          else {
            p.push([x, y])
            p.sort((a, b) => a[0] - b[0])
          }
          return { ...old, channels: { ...old.channels, [channel]: p } }
        }
      } else if (!amount) throw Error('Try “Set the red curve to map 110 to 150” or “Add an S-curve”.')
    } else if (!/posteriz/.test(s) && /\b(?:levels|gamma|black level|white level)\b/.test(s)) {
      kind = 'levels'
      const onlyGamma = /\bgamma\b/.test(s) && number.length === 1
      if (!number.length && !amount)
        throw Error('Try “Set levels from 12 to 232” or “Set the blue channel gamma to 1.3”.')
      patch = (old) => {
        const row = [...(old.channels[channel] || TonalAdjustments.blank(kind))]
        if (onlyGamma) row[2] = a
        else if (/\b(?:black|white) level\b/.test(s) && number.length === 1)
          row[/white level/.test(s) ? 1 : 0] = fraction(a, 255)
        else if (number.length) {
          if (number.length < 2 || number.length > 3)
            throw Error('Use a black point and a white point from 0 to 255, followed by optional gamma.')
          row[0] = fraction(a, 255)
          row[1] = fraction(b, 255)
          if (number.length === 3) row[2] = number[2]
        }
        return { ...old, channels: { ...old.channels, [channel]: row } }
      }
    } else if (/\bgradient overlay\b/.test(s)) {
      kind = 'gradientOverlay'
      patch = overlay(s, ink, number)
    } else if (/\bgradient map\b/.test(s)) {
      kind = 'gradientMap'
      const stops = colors(s)
      if (stops?.length === 1) throw Error('Use at least two six-digit hex colors for a gradient map.')
      if (stops) values.map = stops.map((c, i) => [i / (stops.length - 1), c])
      else if (
        !amount &&
        /\b(?:red|orange|yellow|green|blue|teal|violet|purple|magenta|cyan|pink|black|white)\b/.test(s)
      )
        throw Error('Use ordered hex colors. Try “Add a gradient map from #16163b to #ffd95c”.')
    } else if (/\b(?:monochrome|black (?:and|&) white|gr[ae]yscale)\b/.test(s)) {
      kind = 'monochrome'
    } else if (/\b(?:invert|negative colors?)\b/.test(s)) kind = 'invert'
    else if (/\b(?:posterize|posterization)\b/.test(s)) {
      kind = 'posterize'
      if (a != null) values.steps = a
    } else if (/\b(?:brightness|contrast|exposure|saturation|hue shift|hsl)\b/.test(s)) {
      const range = /\bexposure\b/.test(s)
        ? 'stopsEV'
        : /\bbrightness\b/.test(s)
          ? 'brightness'
          : /\bcontrast\b/.test(s)
            ? 'contrast'
            : /\bsaturation\b/.test(s)
              ? 'saturation'
              : 'hue'
      kind =
        range === 'stopsEV'
          ? 'exposure'
          : range === 'saturation' || range === 'hue'
            ? 'hsl'
            : 'brightnessContrast'
      if (number.length > 1) throw Error('Adjust one display value at a time.')
      if (a != null) {
        const shift = direction * a
        const amount = range === 'stopsEV' || range === 'hue' ? shift : shift / 100
        const relative = /\bby\b/.test(s) || /^(?:reduce|lower|raise|increase)\b/.test(s)
        patch = (old) => ({ ...old, [range]: (relative ? old[range] : 0) + amount })
      } else if (!amount)
        throw Error('Specify a value. Try “Set exposure to −0.5 EV” or “Increase contrast by 15%”.')
    } else if (/\b(?:shadow|glow|bevel|emboss|color overlay|outline effect)\b/.test(s)) {
      kind = /\bshadow\b/.test(s)
        ? /inner/.test(s)
          ? 'innerShadow'
          : 'shadow'
        : /\bglow\b/.test(s)
          ? /inner/.test(s)
            ? 'innerGlow'
            : 'glow'
          : /\bbevel\b/.test(s)
            ? 'bevel'
            : /\bemboss\b/.test(s)
              ? 'emboss'
              : /outline/.test(s)
                ? 'outline'
                : 'color'
      const color = ink(s)
      if (color) values.color = color
      const pixels = s.match(/(\d+(?:\.\d+)?)\s*px\b/)
      if (pixels) values[kind === 'outline' ? 'width' : 'blur'] = +pixels[1]
      const blend = Appearance.modes.find((k) =>
        s
          .replace(/color overlay/g, '')
          .split(' ')
          .includes(k),
      )
      if (blend && kind === 'color') values.blend = blend
    } else return
    return { kind, values, patch }
  }
  function suggest(c, q, env, ink) {
    if (!intent(q)) return null
    if (
      c.scope !== 'selected' ||
      c.omitted ||
      !c.layers.length ||
      c.layers.some((l) => l.locked) ||
      c.layers.length > 48
    )
      return help('Select up to 48 unlocked layers to preview this correction.')
    const s = clean(q)
    try {
      const spec = targeted(s, ink)
      if (!spec)
        return help(
          'Choose a specific adjustment or set its opacity. Try “Set adjustment 1 opacity to 45%”.',
        )
      const commands = []
      const labels = new Set()
      for (const { ref } of c.layers) {
        const o = env.doc?.things.find((t) => t.id === env.refs?.get(ref))
        if (!o || o.hidden || o.locked)
          return help('Select visible unlocked artwork before adjusting the display.')
        const list = o.appearance?.effects || []
        let i = spec.index ?? (/^(?:add|apply|use|give|invert)\b/.test(s) ? -1 : active(list, spec.kind))
        if (spec.index != null && (!list[i] || list[i].hidden))
          return help('Choose a visible effect number, counting from 1 at the bottom of the list.')
        if (i < 0 && list.length >= 16)
          return help('This layer already has 16 effects. Edit one of them in Appearance.')
        const current = i >= 0 ? list[i] : Appearance.defaults('effects', spec.kind)
        const v = spec.patch ? spec.patch(current) : { ...current }
        delete v.hidden
        delete v.mask // Preserve the local mask via the update merge.
        const values = Appearance.effect({ ...v, ...spec.values })
        if (i >= 0 && JSON.stringify(current) === JSON.stringify(values)) continue
        labels.add(Appearance.effects[values.kind] + (spec.description ? ' · ' + spec.description : ''))
        if (spec.values.range === null) values.range = null
        const options = {
          action: i < 0 ? 'add' : 'update',
          section: 'effects',
          ...(i < 0 ? {} : { index: i }),
          values,
        }
        const same = commands.find((c) => JSON.stringify(c.options) === JSON.stringify(options))
        if (same) same.ids.push(ref)
        else commands.push({ op: 'appearance', ids: [ref], options })
      }
      if (!commands.length) return help('The selected layers already use those settings.')
      const count = commands.reduce((n, c) => n + c.ids.length, 0)
      return {
        text:
          'Review ' +
          [...labels].join(', ') +
          ' on ' +
          count +
          (count === 1 ? ' layer.' : ' layers.') +
          ' Source images and measurements stay unchanged.',
        commands,
        used: true,
      }
    } catch (error) {
      return help(error.message)
    }
  }
  const restriction = (phrase) => targeted('to ' + phrase, null, true)
  return { suggest, intent, restriction }
})()
