// The layer editor and palette page share one SVG and one undo history.
const IconTonesUI = (() => {
  const I = IconTones,
    C = ColorBook
  function paints(svg, parts) {
    const changes = []
    const layers = new Map(parts.map((a) => [a.n, a]))
    const attrs = ['fill', 'stroke', 'stop-color', 'color', 'flood-color', 'style']
    for (const node of [
      svg,
      ...svg.querySelectorAll('style,[fill],[stroke],[color],[stop-color],[flood-color],[style]'),
    ]) {
      if (node.localName === 'style') {
        const original = node.textContent
        if (ColorStyle.literalList(original).length)
          changes.push((map) => {
            node.textContent = ColorStyle.sourcePaints(original, map)
          })
      }
      for (const field of attrs) {
        const body = node.getAttribute(field)
        if (!body) continue
        const direct = field !== 'style',
          text = direct ? field + ':' + body : body
        if (!ColorStyle.literalList(text).length) continue
        const a = layers.get(node)
        changes.push((map) => {
          const value = ColorStyle.sourcePaints(text, map)
          if (!direct && a) a.style = value
          else node.setAttribute(field, direct ? value.slice(field.length + 1) : value)
        })
      }
    }
    for (const a of parts) {
      a.original = a.ink.toUpperCase()
      a.strokeBase = a.border
    }
    return (map) => {
      for (const fn of changes) fn(map)
      for (const a of parts) {
        a.ink = map[a.original] || a.original
        a.border = map[a.strokeBase] || a.strokeBase
      }
    }
  }
  const action = (key, label, icon, cls = '') =>
    '<button type="button" class="' +
    cls +
    '" data-ict="' +
    key +
    '" title="' +
    esc(label) +
    '" aria-label="' +
    esc(label) +
    '">' +
    (icon ? ico(icon) : '') +
    '<span>' +
    esc(label) +
    '</span></button>'
  const shades = (list, map = {}) => {
    const colors =
      list.length > 10
        ? Array.from({ length: 10 }, (_, i) => list[Math.round((i * (list.length - 1)) / 9)])
        : list
    return (
      '<span class="ictStrip">' +
      colors
        .map((c) => '<i data-ict-chip="' + c + '" style="background:' + (map[c] || c) + '"></i>')
        .join('') +
      '</span>'
    )
  }
  const toneBtn = (color, tip, attr, selected = false) =>
    '<button type="button" ' +
    attr +
    ' class="ictTone" style="background:' +
    color +
    '" aria-label="' +
    esc(tip) +
    '" title="' +
    esc(tip) +
    '" aria-pressed="' +
    selected +
    '"></button>'
  const key = 'cellfolio.image.palettes.v1'
  function stored() {
    try {
      const data = JSON.parse(localStorage.getItem(key))
      if (Array.isArray(data))
        return data
          .filter(
            (r) =>
              typeof r?.name === 'string' &&
              Array.isArray(r.colors) &&
              r.colors.length >= 2 &&
              r.colors.length <= 256 &&
              r.colors.every(C.valid),
          )
          .slice(0, 100)
    } catch {}
    return []
  }
  function create(ctx) {
    const { el, model, svg, parts } = ctx
    if (!model?.families.length) return null
    const base = paints(svg, parts)
    const groups = model.families
    const get = ctx.map
    let idx = Math.max(
        0,
        groups.findIndex((f) => f.title === 'Nucleus'),
      ),
      enabled = false,
      activePaint = null,
      compare = false,
      recipe = null,
      offset = 0,
      own = stored(),
      custom = []
    const family = () => groups[idx]
    const anchor = () => activePaint || family().anchor
    const current = (color, map = get()) => map[color] || color
    const choice = () => current(anchor())
    const left = el.querySelector('.peLeft')
    const right = el.querySelector('.peRight')
    const styles = document.createElement('section')
    styles.className = 'ictRight'
    el.append(styles)
    const toolbar = document.createElement('div')
    toolbar.className = 'ictTabs'
    toolbar.setAttribute('role', 'group')
    toolbar.setAttribute('aria-label', 'Edit icon')
    toolbar.innerHTML = action('layers', 'Layers', 'layers') + action('colors', 'Colors', 'palette')
    left.prepend(toolbar)
    const palette = document.createElement('div')
    palette.className = 'ictPanel'
    left.append(palette)
    const hasColor = groups.some((f) => !f.neutral)
    const partName = family().title
    const tooltip = 'Click a color on the drawing to pick its family. Double-click to edit one shade.'
    const q = (s) => el.querySelector('#ict' + s)
    const b = (s) => el.querySelector('[data-ict="' + s + '"]')
    const all = (s) => [...el.querySelectorAll(s)]
    const warning = (m) => {
      q('Note').textContent = m
    }
    const label = (title, id) => '<label for="ict' + id + '">' + title + '</label>'
    const kits = I.presets
      .map(
        (x, j) =>
          '<button type="button" class="ictKit" data-ict-preset="' +
          x.id +
          '" aria-pressed="false" title="' +
          esc(x.name) +
          '">' +
          shades(x.colors) +
          '<span>' +
          esc(x.name) +
          '</span></button>',
      )
      .join('')
    palette.innerHTML =
      '<div class="peRow"><strong>Color families</strong><small>' +
      model.total +
      ' colors</small></div><div class="ictGroups">' +
      groups
        .map(
          (g, j) =>
            '<button data-ict-family="' +
            j +
            '" type="button"><span>' +
            esc(g.title) +
            '</span>' +
            shades(g.colors, get()) +
            '</button>',
        )
        .join('') +
      '</div><div class="ictFoot">' +
      action('reset', 'Reset palette', 'rotate-ccw', 'border') +
      '<button type="button" id="ictCompare" class="border" title="Press to see original colors" aria-label="Hold to compare original colors">' +
      ico('split-square-horizontal') +
      '<span>Hold</span></button></div>'
    styles.innerHTML =
      '<div class="peRow"><strong id="ictTitle">' +
      esc(partName) +
      '</strong>' +
      action('clear', 'Reset family', 'rotate-ccw', 'ictSmall') +
      '</div>' +
      '<div class="ictPick"><input id="ictPicker" aria-label="New base color" type="color"><input spellcheck="false" id="ictHex" maxlength="7" aria-label="Hex color"><button type="button" data-ict="single" title="Change one shade" aria-label="Change one shade">' +
      ico('pipette') +
      '</button></div>' +
      '<div class="ictOne"><span id="ictMode"></span><button type="button" data-ict="group" id="ictGroup">' +
      ico('link-2') +
      'Link shades</button></div>' +
      '<div id="ictSamples"></div><div class="ictCtl"><div class="ictPair">' +
      action('preserve', 'Shaded', '') +
      action('flat', 'Solid', '') +
      '</div>' +
      artRange('ictDepth', 'Shade range', 0, 180, 100) +
      artRange('ictStrength', 'Strength', 0, 100, 100) +
      '</div><div class="ictThemes">' +
      '<div class="peRow"><strong>Whole icon</strong><div>' +
      action('prev', 'Previous color order', 'arrow-left', 'ictSmall') +
      action('next', 'Next color order', 'arrow-right', 'ictSmall') +
      '</div></div>' +
      '<div id="ictKits">' +
      kits +
      '</div>' +
      label('Other palettes', 'Library') +
      '<select id="ictLibrary" aria-label="Other palettes"></select>' +
      '<label class="ictCheck"><input id="ictNeutrals" type="checkbox" ' +
      (!hasColor ? 'checked disabled' : '') +
      '> Include grays &amp; white</label></div>' +
      '<details id="ictSaveBox"><summary>' +
      ico('bookmark-plus') +
      'Save current palette</summary><div class="peRow"><input id="ictName" maxlength="64" placeholder="Palette name" aria-label="Palette name">' +
      action('save', 'Save', '', 'border') +
      '</div></details>' +
      '<p role="status" id="ictNote"></p>'
    function library() {
      custom = []
      function options(list) {
        return list
          .map((row) => '<option value="' + custom.push(row) + '">' + esc(row.name) + '</option>')
          .join('')
      }
      q('Library').innerHTML =
        '<option value="">Choose palette…</option>' +
        (doc.swatches?.length
          ? options([{ name: 'Project colors', colors: doc.swatches.map((r) => r.color).slice(0, 256) }])
          : '') +
        (own.length ? '<optgroup label="Saved on this device">' + options(own) + '</optgroup>' : '') +
        '<optgroup label="Graph palettes">' +
        options(
          Object.entries(ScienceData.paints).map(([k, colors]) => ({
            name: k[0].toUpperCase() + k.slice(1),
            colors,
          })),
        ) +
        '</optgroup>'
    }
    function chips() {
      const map = get()
      for (const n of palette.querySelectorAll('[data-ict-chip]'))
        n.style.background = current(n.dataset.ictChip, map)
      for (const n of q('Samples').querySelectorAll('button')) {
        const v = n.dataset.ictSample
        n.style.background = current(v, map)
        n.title = v === current(v, map) ? v : v + ' → ' + current(v, map)
        n.setAttribute('aria-label', 'Edit shade ' + n.title)
        n.setAttribute('aria-pressed', String(v === activePaint))
      }
    }
    function refresh(live = false) {
      const lock = I.locked(ctx.edits())
      q('Hex').value = choice()
      if (!live || document.activeElement !== q('Picker')) q('Picker').value = choice()
      const whole = recipe?.action === 'theme'
      b('prev').disabled = b('next').disabled = !whole
      for (const n of all('[data-ict-preset]'))
        n.setAttribute('aria-pressed', String(n.dataset.ictPreset === recipe?.preset))
      for (const n of all('[data-ict-family]'))
        n.setAttribute('aria-pressed', String(Number(n.dataset.ictFamily) === idx))
      b('layers').setAttribute('aria-pressed', String(!enabled))
      b('colors').setAttribute('aria-pressed', String(enabled))
      b('single').setAttribute('aria-pressed', String(!!activePaint))
      b('flat').setAttribute('aria-pressed', String(+q('Depth').value === 0))
      b('preserve').setAttribute('aria-pressed', String(+q('Depth').value > 0))
      q('Group').hidden = !activePaint
      const shade = !!activePaint || (!whole && family().colors.length === 1)
      q('Depth').disabled = shade
      b('flat').disabled = b('preserve').disabled = shade
      const label = family().title
      q('Title').textContent = label
      q('Mode').textContent = activePaint
        ? 'Single shade'
        : family().colors.length === 1
          ? 'One color'
          : family().colors.length + ' linked shades'
      for (const name of ['Depth', 'Strength']) q(name).previousElementSibling.value = q(name).value + '%'
      if (!live) {
        const active = (els) => els.slice(0, 48)
        const arr = family().colors
        const slice =
          arr.length <= 48
            ? arr
            : Array.from({ length: 48 }, (_, i) => arr[Math.round((i * (arr.length - 1)) / 47)])
        if (activePaint && !slice.includes(activePaint)) slice[0] = activePaint
        q('Samples').innerHTML = active(slice)
          .map((c) => toneBtn(current(c), c, 'data-ict-sample="' + c + '"', c === activePaint))
          .join('')
      }
      chips()
      b('reset').disabled = !Object.keys(get()).length
      q('Compare').disabled = b('reset').disabled
      b('clear').disabled = !family().colors.some((c) => get()[c])
      if (enabled)
        $('#peHint').textContent = lock ? 'Unlock all parts in Layers to edit base colors.' : tooltip
      warning(
        lock
          ? 'Parts are locked.'
          : (whole ? 'Shading controls affect the whole palette. ' : '') +
              'Layer fills and tints stay above base colors.',
      )
    }
    const change = (a, stream = false) => {
      try {
        if (I.locked(ctx.edits())) throw Error('Unlock all parts in Layers before changing base colors.')
        const seed = a.action === 'theme' && recipe?.action === 'theme' ? recipe.seed : get()
        const operation = {
          ...a,
          strength: a.action === 'reset' ? 100 : +q('Strength').value,
          depth: +q('Depth').value,
          includeNeutrals: q('Neutrals').checked,
          offset,
        }
        const next = I.change(model, seed, operation)
        ctx.set(next, stream)
        recipe =
          a.action === 'reset' ? null : { ...operation, seed: a.action === 'theme' ? seed : undefined }
        refresh(stream)
      } catch (e) {
        warning(e.message)
      }
    }
    const setColor = (to, stream = false) =>
      change({ action: activePaint ? 'swatch' : 'family', anchor: anchor(), to }, stream)
    const adjust = (stream = false) => {
      if (recipe) change(recipe, stream)
      else setColor(choice(), stream)
    }
    function focus(j, paint = null) {
      recipe = null
      idx = j
      activePaint = paint
      q('Depth').value =
        family().colors.length > 1 && family().colors.every((v) => current(v) === current(family().anchor))
          ? 0
          : 100
      q('Strength').value = 100
      q('Library').value = ''
      refresh()
    }
    const theme = (a) => {
      offset = 0
      activePaint = null
      if (a.preset) q('Library').value = ''
      change({ action: 'theme', ...a })
    }
    function save() {
      const title = q('Name').value.trim()
      if (!title || own.some((x) => x.name === title)) return warning('Choose a unique palette name.')
      if (own.length >= 100) return warning('Remove an existing palette in Image Lab first.')
      const list = groups.filter((f) => q('Neutrals').checked || !f.neutral)
      const colors = list.map((g) => current(g.anchor))
      if (colors.length === 1 && list[0].colors.length > 1)
        colors.push(
          ...list[0].colors
            .filter((c) => c !== list[0].anchor)
            .slice(0, 255)
            .map((c) => current(c)),
        )
      if (colors.length < 2) return warning('Choose at least two colors to save.')
      try {
        const records = [{ name: title, colors, mode: 'oklab' }, ...own]
        localStorage.setItem(key, JSON.stringify(records))
        own = records
        library()
        q('SaveBox').open = false
        q('Name').value = ''
        warning('Available in Color studio and Image Lab on this device.')
      } catch {
        warning('Could not save this palette. Check device storage.')
      }
    }
    const mode = (on) => {
      enabled = on
      el.classList.toggle('ictActive', enabled)
      styles.hidden = !on
      palette.hidden = !on
      right.hidden = on
      svg.style.cursor = enabled ? 'crosshair' : 'default'
      ctx.update()
      if (on) refresh()
    }
    function command(e) {
      const t = e.target.closest('button')
      if (!t) return
      const { ict, ictFamily, ictPreset, ictSample } = t.dataset
      if (ictFamily != null) return focus(+ictFamily)
      if (ictSample) return focus(idx, activePaint === ictSample ? null : ictSample)
      if (ictPreset) return theme({ preset: ictPreset })
      if (ict === 'layers' || ict === 'colors') return mode(ict === 'colors')
      if (ict === 'group' || ict === 'single')
        return focus(idx, ict === 'single' && !activePaint ? family().anchor : null)
      if (ict === 'flat' || ict === 'preserve') {
        q('Depth').value = ict === 'flat' ? 0 : 100
        return adjust()
      }
      if (ict === 'next' || ict === 'prev') {
        offset += ict === 'next' ? 1 : -1
        return adjust()
      }
      if (ict === 'clear' || ict === 'reset') {
        q('Strength').value = q('Depth').value = 100
        return change({ action: 'reset', anchor: ict === 'clear' ? family().anchor : null })
      }
      if (ict === 'save') save()
    }
    for (const panel of [styles, toolbar, palette]) panel.addEventListener('click', command)
    styles.oninput = (e) => {
      if (e.target === q('Picker')) setColor(e.target.value.toUpperCase(), true)
      if (e.target === q('Depth') || e.target === q('Strength')) adjust(true)
    }
    styles.onchange = (e) => {
      ctx.end()
      const t = e.target
      if (t === q('Hex')) {
        try {
          setColor(C.hex(t.value.trim()))
        } catch {
          t.value = choice()
          warning('Use a hex color such as #657FC1.')
        }
      } else if (t === q('Library') && t.value) theme({ colors: custom[+t.value - 1].colors })
      else if (t === q('Neutrals') && recipe?.action === 'theme') adjust()
      else refresh()
    }
    styles.onkeydown = (e) => {
      if (e.key === 'Enter' && (e.target === q('Hex') || e.target === q('Name'))) {
        e.preventDefault()
        if (e.target === q('Name')) save()
        else e.target.blur()
      }
    }
    const showOriginal = (flag) => {
      if (flag === compare) return
      compare = flag
      q('Compare').classList.toggle('on', flag)
      ctx.preview(flag ? {} : get())
    }
    q('Compare').onpointerdown = (e) => {
      if (e.button !== 0) return
      e.currentTarget.setPointerCapture(e.pointerId)
      showOriginal(true)
    }
    q('Compare').onpointerup =
      q('Compare').onpointercancel =
      q('Compare').onlostpointercapture =
        () => showOriginal(false)
    q('Compare').onkeydown = (e) => {
      if (e.key === ' ') showOriginal(true)
    }
    q('Compare').onblur = q('Compare').onkeyup = () => showOriginal(false)
    function pick(slot, single) {
      const part = parts[slot]
      const v = part.original
      const j = groups.findIndex((f) => f.colors.includes(v))
      if (j < 0 || part.color.startsWith('url('))
        return warning('For a gradient or a symbol, choose a shade from the color list.')
      focus(j, single ? v : null)
      b('colors').focus({ preventScroll: true })
      all('[data-ict-family]')[j].scrollIntoView({ block: 'nearest' })
      const patch = ctx.edits()[slot]
      if (patch?.fill || patch?.tint || patch?.stroke)
        warning('This part also has a fill, outline or tint. Edit it under Layers.')
    }
    library()
    styles.hidden = palette.hidden = true
    for (const item of [styles, toolbar, palette]) lucide.createIcons({ root: item })
    focus(idx)
    return {
      get enabled() {
        return enabled
      },
      base,
      pick,
      refresh,
      snapshot: () => ({ idx, activePaint, recipe }),
      restore(state) {
        if (!state) return
        idx = state.idx
        activePaint = state.activePaint
        recipe = state.recipe
        if (!recipe) return focus(idx, activePaint)
        offset = recipe.offset
        q('Depth').value = recipe.depth
        q('Strength').value = recipe.strength
        q('Neutrals').checked = recipe.includeNeutrals
        q('Library').value = recipe.colors
          ? custom.findIndex((v) => JSON.stringify(v.colors) === JSON.stringify(recipe.colors)) + 1
          : ''
      },
      reset: () => {
        recipe = null
        activePaint = null
        offset = 0
        q('Depth').value = q('Strength').value = 100
        q('Library').value = ''
      },
    }
  }
  return { create }
})()
