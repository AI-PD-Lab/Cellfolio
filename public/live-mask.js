// Every live mask on a layer reads the *same* unmasked local artwork.
// Combining masks changes coverage, never the colors sampled by a later mask.
const LiveMasks = (() => {
  const active = (list) => list?.some((m) => m.kind === 'live' && !m.hidden)
  function response(mask, input, emit, strength = true) {
    let gate = EffectRange.coverage(mask.range, input, emit)
    if (mask.feather) gate = emit('feGaussianBlur', `in="${gate}" stdDeviation="${mask.feather}"`)
    const a = strength ? mask.opacity : 1
    if (a < 1 || mask.invert) {
      const slope = mask.invert ? -a : a
      const base = mask.invert ? 1 : 1 - a
      gate = emit(
        'feComponentTransfer',
        `in="${gate}"`,
        `<feFuncA type="linear" slope="${slope}" intercept="${base}"/>`,
      )
    }
    return gate
  }
  function layer(o, list, id, body, pad, bounds, maskDefinition, preview) {
    const chain = list.filter((m) => !m.hidden)
    if (!chain.length) return body
    const code = ['<feMerge result="surface"><feMergeNode in="SourceGraphic"/></feMerge>']
    const defs = []
    const emit = (tag, attrs, children = '') => {
      const key = 'gate' + code.length
      code.push(`<${tag} ${attrs} result="${key}">${children}</${tag}>`)
      return key
    }
    const comp = (a, b, op) => emit('feComposite', `in="${a}" in2="${b}" operator="${op}"`)
    const flood = (ink) => emit('feFlood', `flood-color="${ink}"`)
    const white = flood('white')
    let gate = white
    for (const [i, m] of chain.entries()) {
      if (m.opacity === 0) continue
      const op = i === 0 ? 'replace' : m.combine || 'intersect'
      let next
      if (m.kind === 'live') next = response(m, 'SourceGraphic', emit, false)
      else {
        const token = id + '-spatial' + i
        defs.push(maskDefinition(o, { ...m, opacity: 1 }, token, pad))
        defs.push(
          `<g id="${token}-input" transform="translate(${pad} ${pad})"><rect ${bounds} fill="white" mask="url(#${token})"/></g>`,
        )
        next = emit('feImage', `${bounds} preserveAspectRatio="none" href="#${token}-input"`)
      }
      if (op !== 'replace')
        next = comp(gate, next, { add: 'over', subtract: 'out', intersect: 'in', xor: 'xor' }[op])
      gate =
        m.opacity === 1
          ? next
          : emit(
              'feComposite',
              `in="${next}" in2="${gate}" operator="arithmetic" k2="${m.opacity}" k3="${1 - m.opacity}"`,
            )
    }
    if (preview) {
      const inside = comp(white, gate, 'in')
      comp(comp(inside, flood('black'), 'over'), 'surface', 'in')
    } else comp('surface', gate, 'in')
    const name = id + '-selection'
    return `<defs>${defs.join('')}<filter id="${name}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB" ${bounds}>${code.join('')}</filter></defs><g filter="url(#${name})">${body}</g>`
  }
  // Coverage is display-space and weighted by incoming alpha. Never include a
  // hidden mask, the underlying colors, or the user's source file in a report.
  async function inspect(layer, box, settings, graphics) {
    if (!graphics?.pixels) throw Error('Use the desktop app to sample a mask.')
    if (layer.hidden || layer.scaleBar || layer.plane)
      throw Error('Choose a visible layer without projection or a scale bar.')
    const { section = 'masks', index, bins = false, preview = false, samples = [] } = settings
    if (
      !['masks', 'effects'].includes(section) ||
      (index != null && (!Number.isInteger(index) || index < 0))
    )
      throw Error('Give the mask or effect number starting at zero.')
    if (
      typeof bins !== 'boolean' ||
      typeof preview !== 'boolean' ||
      !Array.isArray(samples) ||
      samples.length > 128 ||
      samples.some((p) => !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite))
    )
      throw Error('Use up to 128 page points and boolean preview or bins options.')
    const effect = section === 'effects'
    const list = layer.appearance?.[section] || []
    const entry = list[index]
    if (effect && (!entry || entry.hidden || (!entry.range && (!entry.mask || entry.mask.hidden))))
      throw Error('Choose a visible effect with a mask or range.')
    if (!effect && (index == null ? !list.some((m) => !m.hidden) : !entry || entry.hidden))
      throw Error('Choose a visible layer mask.')
    const f = TonalAdjustments.sampleFrame(layer, box, effect ? index + 1 : 0)
    const input = f.scene.things[0]
    if (!effect && index != null) input.appearance.masks = [entry]
    const { pixels, width, height, image } = await graphics.pixels(f.scene, f.width, true, {
      focusId: layer.id,
      ...(effect ? { rangePreview: index } : { livePreview: true }),
    })
    const hist = Array(256).fill(0)
    let weight = 0,
      selected = 0
    const round = (x) => Math.round(x * 1e6) / 1e6
    for (let i = 0; i < pixels.length; i += 4) {
      const alpha = pixels[i + 3]
      if (!alpha) continue
      const value = Math.min(pixels[i], alpha)
      weight += alpha
      selected += value
      hist[Math.round((255 * value) / alpha)] += alpha / 255
    }
    const at = ([x, y]) => {
      const i = Math.floor(((x - f.x) * width) / f.w),
        j = Math.floor(((y - f.y) * height) / f.h)
      if (i < 0 || j < 0 || i >= width || j >= height) return null
      const n = (j * width + i) * 4
      return pixels[n + 3] ? round(Math.min(1, pixels[n] / pixels[n + 3])) : null
    }
    return {
      layer: layer.id,
      section,
      ...(index == null ? {} : { index }),
      width,
      height,
      mean: weight ? round(selected / weight) : null,
      ...(samples.length ? { samples: samples.map(at) } : {}),
      ...(bins ? { bins: hist.map(round) } : {}),
      ...(preview ? { preview: 'data:image/png;base64,' + image } : {}),
      note: 'Approximate opacity-weighted coverage on visible artwork. Values run from 0 to 1. Transparent and off-layer points are null. A single mask ignores its combination with other masks. Effects include their range and mask.',
    }
  }
  return { active, response, layer, inspect }
})()
