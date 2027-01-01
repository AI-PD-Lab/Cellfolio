// An image request is a local, editable proposal. Never put source pixels,
// results, or the user's file description into an assistant prompt.
const ChatImage = (() => {
  const B = AssistantImage
  const tasks = new Set(),
    views = new WeakMap()
  const supported = /\.(png|jpe?g|bmp|tiff?|webp|gif|stk|lsm)$/i
  const suggestions = [
    ['Gaussian blur', 'Soften detail with a chosen sigma', 'filters.gaussian', 'blend'],
    ['Image histogram', 'See intensity values and link a graph', 'analyze.histogram', 'chart-column'],
    ['Measure', 'Inspect the whole plane or a selection', 'analyze.measure', 'ruler'],
    ['Brightness & contrast', 'Add an editable adjustment layer', 'light', 'sun'],
  ]
  function el(tag, cls = '', text) {
    const e = document.createElement(tag)
    e.className = cls
    if (text != null) e.textContent = String(text)
    return e
  }
  function button(cls, text, run) {
    const b = el('button', cls, text)
    b.type = 'button'
    b.onclick = run
    return b
  }
  function select(cls, title, values, current, run) {
    const label = el('label', cls)
    label.append(el('span', '', title))
    const input = el('select')
    input.setAttribute('aria-label', title)
    for (const [k, v] of values) input.add(new Option(v, String(k)))
    input.value = String(current)
    input.onchange = () => run(input.value)
    label.append(input)
    return label
  }
  function picture(url, alt, cls = '') {
    const img = el('img', cls)
    img.alt = alt
    img.src = url
    return img
  }
  function size(data) {
    const s = data.shape
    return [
      s.x + ' × ' + s.y + ' px',
      s.c > 1 ? s.c + ' channels' : '',
      s.z > 1 ? s.z + ' slices' : '',
      s.t > 1 ? s.t + ' frames' : '',
      data.dtype,
    ]
      .filter(Boolean)
      .join(' · ')
  }
  let reading
  async function attach(file) {
    const key = activeDraft,
      chat = chatKey,
      old = chatAttachment
    if (file.size > 36 * 1024 * 1024) throw Error('Use Image Lab for images over 36 MiB.')
    reading?.abort()
    const task = (reading = new AbortController())
    const current = () =>
      !task.signal.aborted &&
      activeDraft === key &&
      chat === chatKey &&
      old === chatAttachment &&
      panel === 'assistant' &&
      !chatBusy &&
      !dialog.open &&
      home.hidden
    const hint = $('#dataNotice')
    const previous = hint?.textContent
    if (hint) hint.textContent = 'Reading the image on this device…'
    try {
      const fileName = file.name.split(/[\\/]/).at(-1).slice(-165)
      const bytes = await LabUI.fileBytes(file)
      if (!current()) return
      const input = ScienceData.imageLab({ sources: [{ name: fileName, bytes }], recipe: { steps: [] } })
      const result = await LabUI.request(
        'image',
        { ...input, maxSide: 960, includeRegions: false },
        task.signal,
      )
      if (!current()) return
      const summary = B.summary(result)
      chatAttachment = {
        type: 'image',
        input,
        name: fileName,
        preview: result.preview,
        info: size(summary),
        summary,
      }
      chatRevision = -1
      chatSkill = ''
      refreshChat()
      $('#prompt')?.focus()
    } catch (error) {
      if (current()) throw error
    } finally {
      if (task === reading) reading = undefined
      if (hint?.isConnected && !chatBusy && old === chatAttachment) hint.textContent = previous
    }
  }
  function review(data) {
    modal('Attached image', '<div class="cf-source-check ci-check"></div>')
    $('.ci-check').append(
      el('strong', '', data.name),
      picture(data.preview, 'Original attachment'),
      el('p', '', data.info),
      el(
        'small',
        '',
        'Processing stays on this device. Inserting a result includes the original file and its metadata.',
      ),
    )
  }
  function starter(log) {
    const d = chatAttachment
    const start = el('div', 'chatStart ci-intro')
    start.append(picture(d.preview, d.name), el('h2', '', 'Work with this image'), el('p', '', d.info))
    log.append(start)
    const trace = button('border suggestion cf-suggest', '', () =>
      sendChat('Turn this image into an icon', 'image'),
    )
    trace.innerHTML = ico('shapes')
    const card = el('span')
    card.append(el('b', '', 'Image to icon'), el('small', '', 'Turn colors into editable parts'))
    trace.append(card)
    for (const [label, why, code, icon] of suggestions) {
      const b = button('border suggestion cf-suggest', '', () =>
        sendChat((code === 'light' ? 'effect:' : 'image:') + code, 'image'),
      )
      b.innerHTML = ico(icon)
      const choice = el('span')
      choice.append(el('b', '', label), el('small', '', why))
      b.append(choice)
      log.append(b)
    }
    log.append(trace)
  }
  const quick = new Set([
    'image:analyze.histogram',
    'image:analyze.measure',
    'image:filters.gaussian',
    'image:edit.invert',
    'image:filters.median',
    'image:process.sharpen',
    'image:threshold.compute',
    'image:binary.make',
    'effect:invert',
    'effect:light',
    'effect:levels',
  ])
  const target = (d) => (d.attachment || d.prior?.ref.sample ? null : LabUI.selectedImage())
  const key = (d) =>
    [activeDraft, Artboards.active(doc), d.id, d.attachment ? 'file' : target(d)?.id || 'sample'].join(
      '\u0000',
    )
  const fingerprint = (o) =>
    o
      ? JSON.stringify([
          o.imageLab?.recipe,
          o.imageLab?.sources.map(({ bytes, ...rest }) => rest),
          o.src?.length,
          o.iconName,
          o.locked,
        ])
      : ''
  const matches = (d, t) =>
    d.key === key(d) &&
    (!t ||
      (t.id === d.origin &&
        d.stamp === fingerprint(t) &&
        t.src === d.pixels &&
        (t.imageLab?.sources || []).every((s, i) => s.bytes === d.bytes?.[i])))
  const chosen = (d) => d.methods.find((t) => t.id === d.id)
  async function prepare(m, attachment) {
    const library = await LabUI.catalog('image_catalog')
    const methods = m.actions.filter((k) => /^(?:image|effect):/.test(k)).map((k) => B.info(library, k))
    if (!methods.length) return false
    const d = (m.image = {
      methods,
      library,
      id: methods[0].id,
      attachment,
      values: { ...m.labOptions?.[methods[0].id] },
    })
    d.key = key(d)
    const source = target(d)
    if (attachment || source) {
      const shape = attachment?.summary.shape
      const small = shape
        ? shape.x * shape.y * shape.t * shape.z * shape.c <= 4000000
        : (source.imageLab?.recipe?.steps?.length || 0) <= 3 &&
          (source.imageLab?.sources || [{ bytes: source.src }]).every(
            (s) => !s.canvas && (s.bytes || '').length < 1024 * 1024,
          )
      return methods.length === 1 && quick.has(d.id) && small
    }
    return false
  }
  function step(d) {
    return ImageSequence.step(d.id, d.values, d.scope, d.beforeMeasurements)
  }
  function follow(last, text) {
    const d = last?.image
    if (!d?.input || !d.outcome || d.receipt || d.pending || !matches(d, target(d))) return
    const action = ImageSequence.follow(step(d), text)
    if (action) return { d, action }
  }
  function anchor(d) {
    if (d.prior) return d.prior.ref
    const o = target(d)
    return {
      board: Artboards.active(doc),
      draft: activeDraft,
      sample: !!d.sample,
      object: o?.id,
      stamp: fingerprint(o),
      pixels: o?.src,
      bytes: o?.imageLab?.sources.map((s) => s.bytes),
    }
  }
  function stable(d) {
    if (!d.prior) return true
    const r = d.prior.ref
    if (r.board !== Artboards.active(doc) || r.draft !== activeDraft) return false
    if (!r.object) return true
    const o = target(d)
    return (
      o?.id === r.object &&
      fingerprint(o) === r.stamp &&
      o.src === r.pixels &&
      (o.imageLab?.sources || []).every((s, i) => s.bytes === r.bytes?.[i])
    )
  }
  function measured(d) {
    if (
      !d?.input ||
      !d.outcome?.tables?.length ||
      d.pending ||
      d.receipt ||
      !matches(d, target(d)) ||
      !stable(d)
    )
      throw Error('Preview the measurement again with the original image.')
    return {
      input: d.input,
      ref: anchor(d),
      name: d.attachment?.name || target(d)?.iconName || d.outcome.name,
    }
  }
  function same(ref) {
    return stable({ prior: { ref } })
  }
  async function continuePreview({ d, action }, signal) {
    const library = await LabUI.catalog('image_catalog')
    if (signal.aborted) return
    if (d.receipt || !d.input || !matches(d, target(d)) || !stable(d)) stale()
    const params = ImageSequence.clean(library, action.step)
    const previous = d.prior?.steps || []
    const prior = action.replace
      ? d.prior
      : {
          steps: [...previous, step(d)],
          input: d.input,
          after: d.after,
          original: d.prior?.original || d.before,
          ref: anchor(d),
        }
    if (prior?.steps.length >= ImageSequence.limit)
      throw Error('Apply these 12 steps to the image before continuing.')
    const { id, values, scope, beforeMeasurements } = params
    const tool = B.info(library, id)
    const m = {
      skill: 'image',
      lab: 'image',
      actions: [id],
      localOnly: true,
      text: (action.replace ? 'Revised settings · ' : 'Next step · ') + tool.title,
      source: 'On this device',
      labOptions: { [id]: values },
    }
    const next = (m.image = {
      id,
      methods: [tool],
      attachment: d.attachment,
      values,
      scope,
      beforeMeasurements,
      library,
      prior,
      sample: action.replace && !prior ? d.sample : null,
    })
    next.key = key(next)
    return m
  }
  function history(d, root) {
    const n = d.prior.steps.length
    const details = el('details', 'ci-details ci-history')
    const list = el('ol')
    for (const entry of d.prior.steps) list.append(el('li', '', ImageSequence.label(d.library, entry)))
    list.append(el('li', '', chosen(d).title + ' · Current settings'))
    const text = el(
      'small',
      'cd-order',
      'Changes stay in this preview until you insert or update the image. Display layers render after processing and do not change pixel measurements.',
    )
    details.append(
      el(
        'summary',
        '',
        n +
          1 +
          ' steps · ' +
          (d.prior.ref.sample ? 'Simulated image' : d.attachment?.name || 'Selected image'),
      ),
      list,
      text,
    )
    if (d.input) {
      const order = ImageSequence.sequence(d.input)
      if (order.processing.length)
        details.append(
          el(
            'small',
            'cd-order',
            'Processing · ' +
              order.processing
                .map((id) => d.library.commands.find((t) => t.id === id)?.name || id)
                .join(' → '),
          ),
        )
      if (order.display.length)
        details.append(
          el(
            'small',
            'cd-order',
            'Display · ' +
              order.display
                .map((id) => d.library.layers.effects.find((t) => t.id === id)?.name || id)
                .join(' → '),
          ),
        )
    }
    root.append(details)
  }
  function picker(m, body) {
    const d = m.image
    const box = el('details', 'ci-details ci-picker')
    box.append(el('summary', '', 'Add a step'))
    const filter = el('input')
    filter.type = 'search'
    filter.placeholder = 'Find a filter, measurement or effect'
    filter.setAttribute('aria-label', 'Find an image step')
    filter.onkeydown = (e) => e.stopPropagation()
    const items = el('div', 'ci-next')
    const candidates = [
      ...d.library.commands.filter((t) => !t.unavailable).map((t) => [t.name, 'image:' + t.id]),
      ...d.library.layers.effects.filter((t) => !t.unavailable).map((t) => [t.name, 'effect:' + t.id]),
    ]
    const first = [
      'image:filters.gaussian',
      'image:process.subtract_background',
      'image:binary.make',
      'image:analyze.particles',
      'image:analyze.histogram',
      'image:edit.invert',
      'effect:light',
    ]
    function show() {
      const words = filter.value.toLowerCase().trim().split(/\s+/).filter(Boolean)
      const found = words.length
        ? candidates.filter((pair) => words.every((w) => pair.join(' ').toLowerCase().includes(w)))
        : first.map((id) => candidates.find((t) => t[1] === id)).filter(Boolean)
      items.replaceChildren()
      for (const [name, id] of found.slice(0, 40)) {
        const b = button('border', '', () => sendChat(id, 'image', m))
        b.title = id
        b.append(el('span', '', name), el('small', '', id.startsWith('effect:') ? 'Display' : 'Process'))
        items.append(b)
      }
      if (!found.length) items.append(el('small', 'cd-order', 'No match. Try a shorter search.'))
      if (found.length > 40)
        items.append(
          el('small', 'cd-order', 'Showing the first 40 matches. Refine the search to see others.'),
        )
    }
    filter.oninput = show
    box.ontoggle = () => {
      if (box.open) {
        show()
        filter.focus()
        filter.scrollIntoView({ block: 'nearest' })
      }
    }
    box.append(filter, items)
    body.append(box)
  }
  function clear(m) {
    const d = m.image
    d.pending?.abort()
    tasks.delete(m)
    for (const k of [
      'pending',
      'status',
      'outcome',
      'before',
      'after',
      'input',
      'stamp',
      'origin',
      'pixels',
      'bytes',
      'error',
      'receipt',
      'table',
      'plot',
      'resultIndex',
      'placed',
      'applied',
      'previous',
      'refreshed',
      'charts',
      'tables',
      'plots',
    ])
      delete d[k]
  }
  function reset(m, id = m.image.id) {
    const d = m.image
    clear(m)
    d.id = id
    d.key = key(d)
    d.values = { ...m.labOptions?.[id] }
    d.scope = d.sample = undefined
    d.expanded = false
    d.beforeMeasurements = false
  }
  function cancel() {
    reading?.abort()
    for (const m of tasks) {
      clear(m)
      m.image.error = 'Stopped. Your figure is unchanged.'
    }
  }
  function taskFor(m, status) {
    const d = m.image
    const task = (d.pending = new AbortController())
    d.status = status
    tasks.add(m)
    paint(m)
    const here = () => d.pending === task && !task.signal.aborted && messages.includes(m)
    const finish = () => {
      if (d.pending !== task) return
      delete d.pending
      tasks.delete(m)
      paint(m)
      if (views.get(m)?.isConnected && messages.at(-1) === m && panel === 'assistant') {
        const log = $('#messages')
        if (log) {
          const box = views.get(m).getBoundingClientRect()
          log.scrollTop = Math.min(
            log.scrollHeight - log.clientHeight,
            log.scrollTop + box.top - log.getBoundingClientRect().top - 46,
          )
        }
        icons()
      }
    }
    return { signal: task.signal, here, finish }
  }
  function stale() {
    throw Error('The image or page changed. Review the current source and preview again.')
  }
  async function preview(m) {
    if (!messages.includes(m)) return
    const d = m.image
    clear(m)
    const item = chosen(d)
    if (!stable(d)) {
      d.error = 'Reselect the original image to continue.'
      paint(m)
      return
    }
    const t = target(d)
    if (d.key !== key(d)) reset(m)
    const worked = !d.attachment && !t && !d.prior
    d.key = key(d)
    d.origin = t?.id
    d.stamp = fingerprint(t)
    d.pixels = t?.src
    d.bytes = t?.imageLab?.sources.map((s) => s.bytes)
    const job = taskFor(m, 'Creating preview…')
    const check = () => {
      if (!job.here() || !matches(d, target(d))) stale()
    }
    try {
      if (worked && !d.sample) {
        const demo = await LabUI.request('image_example', { id: d.id }, job.signal)
        check()
        d.sample = ScienceData.imageLab(demo)
      }
      const base = worked ? d.sample : d.prior?.input || d.attachment?.input || B.source(t)
      const { input } = B.assemble(item, base, {
        worked,
        values: d.values,
        scope: d.scope,
        beforeMeasurements: d.beforeMeasurements,
      })
      const frame = await LabUI.request(
        'image',
        { ...input, maxSide: 960, includeRegions: false, thresholdPreview: false },
        job.signal,
      )
      check()
      const before =
        d.prior?.after ||
        d.attachment?.preview ||
        t?.src ||
        (
          await LabUI.request(
            'image',
            { sources: input.sources, recipe: { steps: [] }, maxSide: 960, includeRegions: false },
            job.signal,
          )
        ).preview
      check()
      d.input = input
      d.before = before
      d.after = frame.preview
      d.outcome = B.summary(frame)
      const i = frame.tables.findIndex((t) => t.name === 'Measurements')
      const selectedTable = ImageTables.index(input.recipe.steps.at(-1), frame, true)
      const table =
        selectedTable >= 0
          ? selectedTable
          : ['analyze.particles', 'regions.readout'].includes(item.code) && i >= 0
            ? i
            : frame.tables.length - 1
      d.tables = frame.tables.map((t, i) => ({
        ...ImageTables.excerpt(t, i === selectedTable ? input.recipe.steps.at(-1) : null, 12, 10),
        title: t.name,
      }))
      d.charts = frame.plots.map((plot, i) => {
        if (i > 2 && i !== frame.plots.length - 1) return
        try {
          const chart = ScienceData.chart({ plot })
          const [w, h] = ScienceData.sizes(chart)
          const art = engine.item('chart', 0, 0, w, h, { chart })
          return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgDoc({ w, h, things: [art] }))
        } catch {
          return null
        }
      })
      d.resultIndex =
        frame.plots.length && selectedTable < 0
          ? 'p' + (frame.plots.length - 1)
          : table >= 0
            ? 't' + table
            : 'none'
      if (
        (t && Worksheets.dependents(doc, t.id).length) ||
        item.effect ||
        (!frame.tables.length && !frame.plots.length)
      )
        d.resultIndex = 'none'
      if (d.beforeMeasurements && d.charts.length) {
        d.refreshed = d.charts.filter(Boolean).at(-1)
      }
      // The latest few comparisons stay ready. Older operations can always
      // run again from the tab's attachment or current image.
      for (const old of messages.filter((msg) => msg !== m && msg.image?.outcome).slice(0, -3)) {
        const { receipt, placed } = old.image
        clear(old)
        Object.assign(old.image, { receipt, placed })
        paint(old)
      }
    } catch (error) {
      if (job.here()) d.error = error.message
    } finally {
      job.finish()
    }
  }

  function compare(d, large = false) {
    const wrap = el('div', 'ci-review')
    const viewport = el('div', 'ci-view')
    const left = picture(d.before, 'Before processing')
    const right = picture(d.after, 'After processing', 'ci-right')
    viewport.append(left, right, el('i', 'ci-marker'))
    const bar = el('div', 'ci-tabs')
    const slide = el('input', 'ci-split')
    slide.type = 'range'
    slide.setAttribute('aria-label', 'Before and after divider')
    slide.value = 50
    const buttons = []
    function move() {
      viewport.style.setProperty('--divide', slide.value + '%')
      slide.setAttribute('aria-valuetext', slide.value + '% before')
    }
    function mode(current) {
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === current)))
      slide.hidden = current !== 1
      viewport.dataset.mode = String(current)
      move()
    }
    for (const [i, title] of ['Before', 'Split', 'After'].entries()) {
      const b = button('ci-tab', title, () => mode(i))
      bar.append(b)
      buttons.push(b)
    }
    slide.oninput = move
    if (!large) {
      const expand = button('ci-expand', '', () => {
        modal('Compare images', '<div class="ci-large"></div>')
        const box = $('.ci-large')
        box.append(compare(d, true), el('p', '', size(d.outcome)))
      })
      expand.innerHTML = ico('maximize-2')
      expand.setAttribute('aria-label', 'Enlarge comparison')
      expand.title = 'Enlarge comparison'
      bar.append(expand)
    }
    mode(large ? 1 : 2)
    wrap.append(viewport, bar, slide)
    return wrap
  }
  function controls(m, root, body) {
    const d = m.image,
      tool = chosen(d)
    const fields = el('div', 'ci-form')
    const selected = d.sample && B.last(tool, d.sample.recipe)
    const current = { ...selected?.params, ...d.values }
    const advanced = el('details', 'ci-details')
    advanced.open = !!d.expanded
    advanced.append(el('summary', '', 'More settings'))
    advanced.ontoggle = () => {
      if (advanced.isConnected) d.expanded = advanced.open
    }
    let count = 0
    const dirty = () => {
      if (d.pending) return
      clear(m)
      updateBody(m, body)
    }
    const add = (field, id, extra) => {
      const explicit = Object.hasOwn(d.values, id)
      if (!explicit && (extra || count >= 3)) advanced.append(field)
      else {
        fields.append(field)
        count++
      }
    }
    for (const f of tool.fields) {
      if (
        !OverlayTools.show({ op: tool.code, params: current }, f.key) ||
        !RegionSeries.show({ op: tool.code, params: current }, f.key) ||
        !ImageTables.show({ op: tool.code, params: current }, f.key)
      )
        continue
      const v = current[f.key] ?? f.default
      if (v == null || typeof v === 'object') continue
      const label = el('label', 'ci-value')
      const title = el('span', '', f.label)
      let input
      if (f.type === 'choice') {
        input = el('select')
        for (const c of f.choices) input.add(new Option(c, c))
        if (!f.choices.includes(v)) continue
        label.classList.add('ci-choose')
      } else {
        input = el('input')
        if (f.type === 'bool') {
          input.type = 'checkbox'
          input.checked = v
          label.classList.add('ci-check-row')
        } else if (f.type === 'string') {
          input.type = 'text'
          input.maxLength = f.maxLength
          if (f.key === 'indices') input.placeholder = 'All or 1,3-5'
        } else if (f.type === 'color') input.type = 'color'
        else {
          input.type = 'number'
          if (Number.isFinite(f.min)) input.min = f.min
          if (Number.isFinite(f.max)) input.max = f.max
          input.step = f.step
        }
      }
      input.setAttribute('aria-label', f.label)
      input.dataset.property = f.key
      if (input.type !== 'checkbox') input.value = v
      input.oninput = () => {
        d.values[f.key] =
          input.type === 'checkbox'
            ? input.checked
            : input.type === 'number'
              ? input.valueAsNumber
              : input.value
        if (ImageTables.applies(tool.code) && f.key === 'action') {
          for (const k of Object.keys(d.values))
            if (!ImageTables.show({ op: tool.code, params: d.values }, k)) delete d.values[k]
        }
        if (OverlayTools.applies(tool.code)) {
          for (const k of Object.keys(d.values))
            if (!OverlayTools.show({ op: tool.code, params: { ...current, ...d.values } }, k))
              delete d.values[k]
        }
        if (RegionSeries.applies(tool.code)) {
          for (const k of Object.keys(d.values))
            if (!RegionSeries.show({ op: tool.code, params: { ...current, ...d.values } }, k))
              delete d.values[k]
          if (f.key === 'planes' && d.values.planes === 'Saved positions' && selected?.params?.layout)
            d.values.layout = 'One row per region'
        }
        dirty()
        if (
          (OverlayTools.applies(tool.code) && ['action', 'kind', 'pivot'].includes(f.key)) ||
          (RegionSeries.applies(tool.code) && ['action', 'planes', 'pivot'].includes(f.key)) ||
          (ImageTables.applies(tool.code) && f.key === 'action')
        )
          paint(m)
      }
      input.onkeydown = (e) => {
        if (e.key === 'Enter' && input.type === 'number') {
          e.preventDefault()
          preview(m)
        }
      }
      if (input.type === 'checkbox') label.append(input, title)
      else label.append(title, input)
      add(label, f.key, f.advanced)
    }
    const currentTarget = target(d)
    if (B.measurementIndex(tool, d.prior?.input.recipe || currentTarget?.imageLab?.recipe) >= 0) {
      const order = select(
        'ci-order',
        'Filter order',
        [
          ['after', 'After measurements'],
          ['before', 'Before measurements'],
        ],
        d.beforeMeasurements ? 'before' : 'after',
        (v) => {
          d.beforeMeasurements = v === 'before'
          dirty()
          refreshOrder()
        },
      )
      const status = el('small', 'cd-order')
      const refreshOrder = () => {
        status.textContent = d.beforeMeasurements
          ? 'Recalculate the final measurements on filtered pixels.'
          : 'Existing measurements keep their original values.'
      }
      refreshOrder()
      fields.append(order, status)
    } else if (currentTarget && Worksheets.dependents(doc, currentTarget.id).length) {
      fields.append(
        el(
          'small',
          'cd-order',
          tool.effect
            ? 'Display adjustment only. Pixel measurements stay unchanged.'
            : 'This step follows the earlier measurements.',
        ),
      )
    }
    if (tool.scope) {
      add(
        select(
          'ci-scope',
          'Apply to',
          [
            ['stack', 'Whole stack'],
            ['channel', 'Current channel'],
            ['slice', 'Current slice'],
            ['plane', 'Current plane'],
          ],
          d.scope || selected?.scope || 'stack',
          (v) => {
            d.scope = v
            dirty()
          },
        ),
        'scope',
        true,
      )
    }
    if (tool.more)
      advanced.append(el('small', 'cd-order', 'Additional controls are available in Image Lab.'))
    if (advanced.childElementCount > 1) fields.append(advanced)
    if (fields.childElementCount) root.append(fields)
  }
  function outputs(m, holder) {
    const d = m.image,
      r = d.outcome
    if (!r.tables.length && !r.plots.length) return
    const details = el('div', 'ci-result')
    function table() {
      details.replaceChildren()
      if (d.resultIndex?.startsWith('p')) {
        const at = Number(d.resultIndex.slice(1))
        if (d.charts?.[at]) details.append(picture(d.charts[at], r.plots[at].title, 'cd-plot'))
        return
      }
      if (!d.resultIndex?.startsWith('t')) return
      const t = d.tables[Number(d.resultIndex.slice(1))]
      const view = el('details', 'ci-details')
      view.append(el('summary', '', 'View values · ' + t.rows + ' rows × ' + t.columns + ' columns'))
      if (t.firstRow)
        view.append(
          el('small', 'cd-order', 'Rows ' + t.firstRow + '–' + (t.firstRow + t.values.length - 1)),
        )
      if (t.columnNumbers) view.append(el('small', 'cd-order', 'Columns ' + t.columnNumbers.join(', ')))
      view.append(ChatData.table({ name: t.name, rows: t.values, headers: t.headers }))
      if (ImageTables.applies(d.id?.split(':')[1])) view.open = true
      if (t.rows > t.values.length || t.columns > t.headers.length)
        view.append(el('small', 'cd-order', 'Excerpt only. All values are linked.'))
      details.append(view)
      if (messages.at(-1) === m && t.rows) {
        const i = Number(d.resultIndex.slice(1))
        const action = (name, skill, prompt) =>
          button('cd-link ci-analyze', name, () => sendChat(prompt, skill, null, { m, index: i }))
        const row = el('div', 'ci-measure')
        row.append(
          action('Plot values', 'plot', 'Histogram'),
          action('Summarize', 'stats', 'Descriptive statistics'),
        )
        details.append(row)
      }
    }
    holder.append(
      select(
        'ci-output',
        'Also link',
        [
          ['none', 'Image only'],
          ...r.tables.map((v, i) => ['t' + i, 'Worksheet · ' + v.name + ' (' + v.rows + ')']),
          ...r.plots.map((v, i) => ['p' + i, 'Graph · ' + v.title]),
        ],
        d.resultIndex,
        (v) => {
          d.resultIndex = v
          table()
        },
      ),
      details,
    )
    table()
  }
  function updateBody(m, body) {
    if (!body) return
    body.replaceChildren()
    const d = m.image,
      t = target(d),
      tool = chosen(d),
      worked = !t && !d.attachment && !d.prior
    if (d.error) body.append(el('small', 'cd-warn', d.error))
    if (!d.outcome) {
      if (tool.roi && !worked)
        body.append(el('small', 'cd-order', 'Use Image Lab to draw a region if needed.'))
      body.append(
        button(
          (worked ? 'border' : 'primary') + ' ci-preview',
          worked ? 'Preview sample here' : 'Preview here',
          () => preview(m),
        ),
      )
      return
    }
    const r = d.outcome
    if (d.prior) {
      const mode = select(
        'ci-origin',
        'Compare to',
        [
          ['last', 'Previous step'],
          ['original', 'Original image'],
        ],
        d.compareOriginal ? 'original' : 'last',
        (v) => {
          d.compareOriginal = v === 'original'
          updateBody(m, body)
        },
      )
      body.append(mode)
      d.before = d.compareOriginal ? d.prior.original : d.prior.after
    }
    const caption = [size(r), tool.effect ? 'Display adjustment' : r.step].filter(Boolean).join(' · ')
    if (d.before === d.after && (r.tables.length || r.plots.length)) {
      const retained = el('details', 'ci-details')
      retained.append(el('summary', '', 'View source image'), picture(d.before, 'Source image', 'cd-plot'))
      body.append(retained)
    } else body.append(compare(d))
    body.append(el('small', 'cd-order', caption))
    if (r.threshold && tool.code.startsWith('threshold.'))
      body.append(el('small', 'cd-order', 'Threshold range only. Choose Make Binary for a mask.'))
    if (r.notes?.length) {
      const notes = el('details', 'ci-details')
      notes.open = true
      notes.append(el('summary', '', 'Processing notes'))
      for (const value of r.notes) notes.append(el('small', 'cd-order', value))
      body.append(notes)
    }
    if (d.refreshed) {
      body.append(
        el('small', 'cd-order', 'Recalculated graph'),
        picture(d.refreshed, 'Recalculated measurement', 'cd-plot'),
      )
    }
    outputs(m, body)
    const trace = button('cd-link ci-trace', 'Turn this preview into an icon', () =>
      sendChat('Turn this preview into an icon', 'image'),
    )
    trace.disabled = messages.at(-1) !== m
    if (!trace.disabled) body.append(trace)
    if ((d.prior?.steps.length || 0) + 1 < ImageSequence.limit) picker(m, body)
    const line = el('div', 'ci-actions')
    const more = button('border ci-settings', '', () => openReview(m))
    more.title = 'Edit the preview in Image Lab'
    more.setAttribute('aria-label', more.title)
    more.innerHTML = ico('sliders-horizontal') + 'Edit in Image Lab'
    const insert = button('primary ci-copy', t ? 'Insert copy' : 'Insert image', () => accept(m))
    line.append(insert)
    body.append(line)
    if (t) {
      const links = d.beforeMeasurements && Worksheets.dependents(doc, t.id).length
      line.append(
        button('border ci-apply', links ? 'Update image & linked results' : 'Update selected image', () =>
          accept(m, true),
        ),
      )
    }
    line.append(more)
    if (d.attachment) body.append(el('small', 'cd-order', 'Includes the original file and metadata.'))
  }
  const receiptCurrent = (d) => {
    if (!d.receipt) return false
    const o = doc.things.find((o) => o.id === d.placed)
    return !!o && (!d.previous || d.previous !== fingerprint(o) || d.previous === d.applied)
  }
  function paint(m) {
    const root = views.get(m)
    if (!root) return
    const d = m.image
    root.replaceChildren()
    root.removeAttribute('aria-busy')
    if (d.pending) {
      root.setAttribute('aria-busy', 'true')
      root.append(
        el('span', 'cd-order', d.status),
        button('border ci-stop', 'Stop', () => {
          clear(m)
          paint(m)
        }),
      )
      return
    }
    if (receiptCurrent(d)) {
      root.append(el('span', 'cd-receipt', d.receipt))
      const placed = doc.things.find((o) => o.id === d.placed)
      root.append(el('small', 'cd-order', d.details))
      if (d.applied !== fingerprint(placed))
        root.append(el('small', 'cd-order', 'Edited again since this step.'))
      root.append(
        button('border ci-again', d.attachment ? 'Try another version' : 'Edit placed image', () => {
          if (d.attachment) {
            reset(m)
            paint(m)
          } else if (placed && !placed.locked) openImageLab({ target: placed })
          else toast('Unlock the image first.')
        }),
      )
      return
    }
    d.stable = stable(d)
    if (!d.stable) {
      root.append(
        el(
          'small',
          'cd-warn',
          'The selection or source changed. Reselect the original image or start a new preview.',
        ),
      )
      return
    }
    if (d.receipt || key(d) !== d.key || (d.outcome && !matches(d, target(d)))) {
      reset(m)
    }
    if (d.methods.length > 1) {
      root.append(
        select(
          'ci-method',
          'Method',
          d.methods.map((t) => [t.id, t.title]),
          d.id,
          (id) => {
            reset(m, id)
            paint(m)
          },
        ),
      )
    }
    if (d.prior) history(d, root)
    if (d.sample?.recipe?.steps.length > 1) {
      const n = d.sample.recipe.steps.length - 1
      root.append(
        el('small', 'cd-order', 'Simulated input · ' + n + ' preparation ' + (n > 1 ? 'steps' : 'step')),
      )
    }
    const body = el('div', 'ci-body')
    controls(m, root, body)
    root.append(body)
    updateBody(m, body)
    if (root.isConnected) icons()
  }
  function show(bubble, m) {
    const root = el('div', 'cd-analysis ci-image')
    root.setAttribute('aria-label', 'Image preview')
    views.set(m, root)
    bubble.append(root)
    paint(m)
  }
  function sync() {
    for (const m of messages) {
      const d = m.image
      if (!d || !views.get(m)?.isConnected || d.pending) continue
      if (
        d.receipt
          ? !receiptCurrent(d)
          : d.stable !== stable(d) ||
            (d.stable && (key(d) !== d.key || (d.outcome && !matches(d, target(d)))))
      )
        paint(m)
    }
  }
  function launch(m, id) {
    const d = m.image
    if (d?.input && !d.receipt && d.id === id) return openReview(m)
    if (!d?.attachment) return ToolFinder.launch(id)
    const [prefix, code] = id.split(':')
    return openImageLab({
      input: d.attachment.input,
      command: prefix === 'effect' ? 'imageLayers' : prefix === 'image' ? 'op:' + code : code,
      effect: prefix === 'effect' ? code : null,
    })
  }
  // Keep the source and draft pixels out of the conversation. Revalidate the
  // selected image and page immediately before opening the placement dialog.
  const artPlans = new WeakMap()
  const artScope = () => JSON.stringify([activeDraft, Artboards.active(doc), saveIteration])
  const artChanged = 'The page or selection changed. Select the image and ask for a new annotation preview.'
  function artCurrent(m) {
    const state = artPlans.get(m)
    return (
      state &&
      messages.includes(m) &&
      state.scope === artScope() &&
      (state.object ? LabUI.selectedImage()?.id === state.object : true)
    )
  }
  function annotationRequest(prompt, last, skill) {
    if (skill && !['edit', 'image'].includes(skill)) return null
    const plan = AnnotationLayers.request(prompt, last?.annotationPlan)
    if (!plan) return null
    if (plan.error) return plan
    if (last?.annotationPlan) {
      if (artCurrent(last)) return { ...artPlans.get(last), plan }
      if (!AnnotationLayers.request(prompt)) return { error: artChanged }
    }
    const d = last?.image
    const draft = d?.input && d.outcome && !d.receipt && !d.pending && matches(d, target(d)) && stable(d)
    const t = draft ? target(d) : LabUI.selectedImage()
    if (!draft && !t?.imageLab)
      return {
        error: 'Select an unlocked Image Lab image with annotations, or preview a drawing in chat first.',
      }
    return { plan, scope: artScope(), object: t?.id, input: draft ? d.input : t.imageLab, draft: !!draft }
  }
  async function annotationAnswer(task, signal) {
    if (task.error) throw Error(task.error)
    const { plan, scope, object, input, draft } = task
    const t = object ? LabUI.selectedImage() : null
    let reason = ''
    if (!t) plan.copy = true
    else if (!plan.copy)
      try {
        AnnotationLayers.eligible(t)
      } catch (e) {
        reason = ' ' + e.message
        plan.copy = true
      }
    const { sources, recipe } = input
    const data = await LabUI.request(
      'image',
      {
        sources,
        recipe,
        separateAnnotations: plan.indices,
        returnPreview: false,
        includeRegions: false,
        thresholdPreview: false,
      },
      signal,
    )
    if (signal.aborted) return
    if (artScope() !== scope || (object && LabUI.selectedImage()?.id !== object)) throw Error(artChanged)
    const art = data.annotationLayers
    const rows = { ...doc }
    const placed = LabUI.placeImage(rows, data, {
      sources,
      recipe: AnnotationLayers.recipe(recipe, art),
      target: plan.copy ? null : t,
      iconName: t?.iconName,
    })
    const parts = AnnotationLayers.apply(rows, placed.id, art, { group: plan.group, indices: plan.indices })
    const m = {
      skill: 'image',
      source: 'On this device',
      localOnly: true,
      text: AnnotationLayers.summary(parts, plan) + reason,
      annotationPlan: plan,
    }
    artPlans.set(m, { scope, object, input, draft })
    return m
  }
  function annotationReview(m) {
    if (!artCurrent(m)) return toast(artChanged)
    const { input, object, draft } = artPlans.get(m)
    return openImageLab({
      target: object ? LabUI.selectedImage() : null,
      input: { ...input, review: draft },
      command: 'placeAnnotations',
      annotationOptions: m.annotationPlan,
    })
  }
  function forgetAnnotation(m) {
    artPlans.delete(m)
    delete m.annotationPlan
  }
  function openReview(m) {
    const d = m.image
    if (!d.input || !messages.includes(m) || d.pending || !stable(d) || !matches(d, target(d)))
      return toast('Preview again with the current source.')
    return openImageLab({
      target: target(d),
      input: { ...d.input, review: true },
      command: chosen(d).effect ? 'imageLayers' : null,
    })
  }

  async function accept(m, update = false) {
    const d = m.image,
      t = target(d)
    if (
      !messages.includes(m) ||
      d.pending ||
      !d.input ||
      d.receipt ||
      dialog.open ||
      drag ||
      !home.hidden ||
      $('#lab').open
    )
      return
    if (!stable(d) || !matches(d, t) || (update && !t)) {
      reset(m)
      d.error = 'Choose the image and preview the result again.'
      paint(m)
      return
    }
    const input = d.input,
      here = doc,
      revision = saveIteration
    const job = taskFor(m, 'Rendering full resolution…')
    const check = () => {
      if (
        !job.here() ||
        d.input !== input ||
        doc !== here ||
        revision !== saveIteration ||
        !stable(d) ||
        !matches(d, target(d)) ||
        dialog.open ||
        !home.hidden ||
        drag ||
        $('#lab').open
      )
        stale()
    }
    try {
      const data = await LabUI.request(
        'image',
        { ...input, export: 'png', includeRegions: false, thresholdPreview: false },
        job.signal,
      )
      check()
      const next = { ...doc }
      const example = input.sources.some((s) => s.sample)
      const name = String(data.images[data.image]?.name || 'Image').replace(
        /\.(?:png|jpe?g|bmp|tiff?|webp|gif|stk|lsm)$/i,
        '',
      )
      const image = LabUI.placeImage(next, data, { ...input, iconName: name, target: update ? t : null })
      if (update)
        await FigureMovie.refresh(t, image.imageLab, (payload) =>
          LabUI.request('image', payload, job.signal),
        )
      check()
      const ids = [image.id]
      if (update && Worksheets.dependents(next, image.id).length) {
        const refreshed = await Worksheets.imageUpdate(next, image.id, data, (p) =>
          LabUI.request('analyze', p, job.signal),
        )
        check()
        Object.assign(next, refreshed.doc)
      }
      const idx = Number(d.resultIndex?.slice(1))
      let caption = update ? 'Updated image' : t ? 'Added copy' : 'Added image'
      if (d.resultIndex?.startsWith('t')) {
        const entry = data.tables[idx]
        const worksheet = Worksheets.asSheet(
          entry,
          Worksheets.unique([...(next.sheets || []).map((s) => s.name), entry.name]).at(-1),
          id(),
          {
            imageResult: Worksheets.imageLink(image.id, data, idx),
            origin: 'Image Lab · ' + name,
            example,
          },
        )
        next.sheets = [...(next.sheets || []), worksheet]
        caption += ' · Linked to ' + worksheet.name
      } else if (d.resultIndex?.startsWith('p')) {
        const chart = ScienceData.chart({
          plot: data.plots[idx],
          imageResult: Worksheets.imageLink(image.id, data, idx, true),
        })
        const layer = engine.author.insertChart(next, chart)
        next.things = [...next.things, layer]
        ids.push(layer.id)
        if (!update && doc.things.length === 0)
          Object.assign(next, ScienceData.pairedPanels(next, image.id, layer.id))
        caption += ' · Linked graph'
      }
      check()
      const tool = chosen(d)
      const details = tool.fields
        .filter((f) => Object.hasOwn(d.values, f.key))
        .map((f) => f.label + ' ' + String(d.values[f.key]))
        .slice(0, 4)
      d.details = [tool.title, ...details, ...(d.beforeMeasurements ? ['Before measurements'] : [])].join(
        ' · ',
      )
      d.previous = update ? fingerprint(t) : null
      LabUI.accept(next, ids)
      d.applied = fingerprint(doc.things.find((o) => o.id === image.id))
      d.placed = image.id
      d.receipt = caption + ' · ' + name
      toast(caption)
    } catch (error) {
      if (job.here()) d.error = error.message
    } finally {
      job.finish()
    }
  }
  return {
    supported,
    attach,
    review,
    starter,
    prepare,
    show,
    preview,
    launch,
    cancel,
    sync,
    follow,
    continuePreview,
    annotationRequest,
    annotationAnswer,
    annotationReview,
    forgetAnnotation,
    measured,
    same,
  }
})()
