// The same dialog works on a saved stack, a pending Image Lab result or the
// temporary page in Figure steps. Only Apply returns the complete new page.
const MovieUI = (() => {
  const M = FigureMovie,
    S = Storyboard
  const text = (v) => esc(String(v ?? ''))
  const icons = (root) => lucide.createIcons({ root })
  const label = (o) => o.layerName || o.chart?.style?.title || engine.author.layerInfo(o).name || o.kind
  const button = (k, icon, title, cls = '', small = false) =>
    `<button type="button" class="${cls}" data-mv="${k}" aria-label="${text(title)}" title="${text(title)}">${icon ? ico(icon) : ''}${small ? '' : text(title)}</button>`
  const pick = (k, title, choices, v) =>
    `<label class="mvField">${text(title)}<select data-mf="${k}">${Object.entries(choices)
      .map(
        ([id, name]) =>
          `<option value="${text(id)}" ${String(v) === id ? 'selected' : ''}>${text(name)}</option>`,
      )
      .join('')}</select></label>`
  const field = (k, title, v, attrs) =>
    `<label class="mvField">${text(title)}<input data-mf="${k}" value="${text(v)}" ${attrs || 'maxlength="100"'}></label>`
  const num = (k, title, v, lo, hi, step = 1) =>
    field(k, title, v, `type="number" step="${step}" min="${lo}" max="${hi}"`)
  const toggle = (k, title, v) =>
    `<label class="mvCheck"><input data-mf="${k}" type="checkbox" ${v ? 'checked' : ''}>${text(title)}</label>`
  const row = (...values) => `<div class="mvRow">${values.join('')}</div>`
  const hint = (s) => `<p class="mvNote">${text(s)}</p>`
  const sec = (t) => Number((t / 1000).toFixed(3)) + ' s'
  const canUse = (o) => M.source(o) && !o.locked
  function open(options = {}) {
    if ($('#movieStudio')) return
    const base = doc,
      iteration = saveIteration,
      start = activeDraft
    const page = options.page || doc
    const visible = S.content(page)
    const byId = new Map(visible.map((o) => [o.id, o]))
    const choices = visible.filter(canUse),
      graphs = visible.filter(M.graph),
      texts = visible.filter(M.caption)
    const picked = options.selection || sel
    const steps = page.storyboard || []
    let source =
      picked.map((id) => choices.find((o) => o.id === id)).find(Boolean) ||
      choices.find((o) => o.imageLab.movie) ||
      choices[0]
    const root = document.createElement('dialog')
    root.id = 'movieStudio'
    root.setAttribute('aria-labelledby', 'mvTitle')
    const q = (s) => root.querySelector(s),
      btn = (k) => q('[data-mv="' + k + '"]'),
      control = (k) => q('[data-mf="' + k + '"]')
    const active = () => root.open && root.isConnected
    root.innerHTML = `<div class="mvHead">
     <div class="mvBadge">${ico('film')}</div><div><h2 id="mvTitle">Play in figure</h2><p class="mvNote clip">${text(page.name)}</p></div>
     <div class="spacer"></div><div id="mvTarget"></div>${button('close', 'x', 'Close without saving', 'mvIcon', true)}</div>
     <div class="mvLayout"><div class="mvSide" id="mvSource"></div>
       <section class="mvView">
         <div class="mvTop"><span id="mvPosition">Image sequence</span><span id="mvTiming"></span></div>
         <div id="mvCanvas"><div id="mvPaper"></div><p role="status" id="mvNotice"></p></div>
         <div class="mvPlaybar">
          ${button('prev', 'skip-back', 'Previous frame', 'mvIcon', true)}
          ${button('play', 'play', 'Play', 'mvIcon mvAction', true)}
          ${button('next', 'skip-forward', 'Next frame', 'mvIcon', true)}
          <input type="range" min="0" max="1" step="1" value="0" aria-label="Frame" id="mvSlide">
          <span id="mvCount"></span>${button('loop', 'repeat-2', 'Repeat preview', 'mvIcon', true)}
         </div><div id="mvStrip" aria-label="Image frames"></div>
       </section>
       <div class="mvSide" id="mvLinks"></div></div>
     <div class="mvFoot">
       <div id="mvStatus" role="status"></div>
       ${button('cancel', '', 'Cancel')}${button('apply', 'check', 'Add step', 'primary')}</div>`
    document.body.append(root)
    const paper = q('#mvPaper'),
      slide = q('#mvSlide'),
      notice = q('#mvNotice'),
      foot = q('#mvStatus')
    const stackCache = new Map(),
      lengths = new Map()
    let task,
      serial = 0,
      frameId,
      loop = true,
      playing = false,
      timer,
      at = 0,
      review,
      shape,
      axis,
      cfg,
      parameters,
      target = null,
      rate = 6,
      stamp = '',
      changeAll = false,
      committing = false,
      timing
    const stop = () => {
      cancelAnimationFrame(frameId)
      if (!playing) return
      playing = false
      btn('play').innerHTML = ico('play')
      btn('play').setAttribute('aria-label', (btn('play').title = 'Play'))
      icons(btn('play'))
    }
    function message(s = '', error = false) {
      foot.textContent = s
      foot.classList.toggle('mvError', error)
    }
    function busy(title) {
      stop()
      btn('apply').disabled = true
      for (const k of ['prev', 'next', 'play', 'loop']) btn(k).disabled = true
      slide.disabled = true
      notice.textContent = title
      notice.hidden = false
      paper.hidden = true
      q('#mvStrip').replaceChildren()
      q('#mvCount').textContent = ''
      q('#mvPosition').textContent = 'Image sequence'
      q('#mvTiming').textContent = ''
      review = null
    }
    function interrupt() {
      serial++
      clearTimeout(timer)
      task?.abort()
      stop()
    }
    function fail(e) {
      if (!active()) return
      busy('Adjust the settings to preview playback.')
      message(e.message || String(e), true)
    }
    function check() {
      if (
        doc !== base ||
        iteration !== saveIteration ||
        activeDraft !== start ||
        !active() ||
        options.alive?.() === false
      )
        throw Error('This page has changed. Close the preview and open it again.')
    }
    const selected = (k) => new Set(parameters[k])
    const list = (key, items) => {
      const ids = selected(key)
      return `<div class="mvList">${items
        .map((o) => {
          const title = label(o)
          const sub =
            key === 'graphs'
              ? o.chart.style?.xTitle || o.chart.plot.x || 'X'
              : key === 'images'
                ? o.imageLab.sources[0].name || 'Stack'
                : key === 'captions' && o.text !== title
                  ? String(o.text || '').slice(0, 100)
                  : ''
          return `<label title="${text(title)}"><input type="checkbox" data-ml="${key}" value="${text(o.id)}" ${ids.has(o.id) ? 'checked' : ''}><span><b>${text(title)}</b>${sub ? `<small>${key === 'graphs' ? 'X · ' : ''}${text(sub)}</small>` : ''}</span></label>`
        })
        .join('')}</div>`
    }
    function chooseStep(k, proposal) {
      target = k ? steps.find((s) => s.id === k) : null
      const step = proposal ? proposal.page.storyboard[proposal.index] : target
      const m = step?.movie
      if (proposal) {
        for (const o of proposal.page.things) {
          if (!m.images.includes(o.id)) continue
          const movie = o.imageLab.movie
          stackCache.set(o.id, { key: JSON.stringify(M.settings(movie.config)), movie })
        }
      }
      source = choices.find((o) => o.id === m?.images[0]) || source
      parameters = {
        images: [
          source.id,
          ...choices.filter((o) => o !== source && picked.includes(o.id)).map((o) => o.id),
        ],
        graphs: graphs.filter((o) => picked.includes(o.id)).map((o) => o.id),
        captions: M.selectedCaptions(texts, picked),
        reverse: !!options.reverse,
        mode: 'line',
        color: M.accent,
        link: 'value',
        scale: 1,
        offset: 0,
        ...m,
      }
      if (!parameters.images.includes(source.id)) parameters.images = [source.id]
      const playing = m && M.details(m, proposal?.page.things || page.things)
      const actual = playing ? Number(((1000 * playing.count) / step.holdMs).toFixed(5)) : 6
      rate = options.proposal && !proposal ? actual : (options.fps ?? actual)
      timing = playing
        ? {
            rate: actual,
            holdMs: step.holdMs,
            startFrame: m.startFrame,
            endFrame: m.endFrame,
            config: playing.clip.config,
            id: source.id,
          }
        : null
      stamp = step?.name || ''
      changeAll = false
      at = proposal ? (options.at ?? 0) : 0
      const destinations = Object.fromEntries([
        ['', 'Add new step'],
        ...steps.map((s, i) => [s.id, 'Step ' + (i + 1) + ' · ' + s.name]),
      ])
      q('#mvTarget').innerHTML = pick('target', 'Destination', destinations, target?.id || '')
      btn('apply').innerHTML =
        ico('check') + (options.fromLab ? 'Place and animate' : target ? 'Update step' : 'Add step')
      icons(btn('apply'))
      inspect()
    }
    function configure(which, seed) {
      if (stamp === '' || Object.values(M.axes).some((label) => stamp === label + ' sequence'))
        stamp = M.axes[which] + ' sequence'
      axis = which
      const n = shape[axis]
      const preferred = seed && seed.axis === axis ? seed : null
      cfg = {
        axis,
        first: 0,
        last: n - 1,
        step: Math.ceil(n / 120),
        labels: 'none',
        units: true,
        ...preferred,
      }
      if (!preferred) {
        delete parameters.startFrame
        delete parameters.endFrame
      }
      drawSource()
      drawLinks()
      refresh()
    }
    function drawSource() {
      const side = q('#mvSource'),
        y = side.scrollTop
      const existing = source.imageLab.movie
      const expanded = !!side.querySelector('[data-range][open]')
      const available =
        shape &&
        Object.fromEntries(
          Object.entries(M.axes)
            .filter(([a]) => shape[a] > 1)
            .map(([a, label]) => [a, label + ' · ' + shape[a]]),
        )
      const enabled = shape && Object.keys(available).length
      const extra = choices.filter((o) => o.id !== source.id)
      const linked = steps.some((s) => s.id !== target?.id && s.movie?.images.includes(source.id))
      side.innerHTML = `<h3>${ico('layers')}Image stack</h3>
      ${pick('source', 'Image', Object.fromEntries(choices.map((o, i) => [o.id, i + 1 + ' · ' + label(o)])), source.id)}
      ${
        enabled
          ? `${pick('axis', 'Play through', available, axis)}
      ${row(num('first', 'From', cfg.first + 1, 1, shape[axis]), num('last', 'To', cfg.last + 1, 1, shape[axis]), num('step', 'Every', cfg.step, 1, 4096))}
      ${axis === 'c' ? toggle('merge', 'Finish with a merged image', cfg.merge) + toggle('mono', 'Grayscale channels', cfg.mono) : toggle('units', 'Use calibrated positions', cfg.units)}
      ${toggle('labels', 'Show label on image', cfg.labels === 'overlay')}
      <h3>${ico('timer')}Playback</h3>
      ${field('title', 'Step name', stamp, 'maxlength="100" placeholder="' + text(M.axes[axis]) + '"')}
      ${num('fps', 'Frames per second', rate, 0.1, 50, 'any')}
      ${toggle('reverse', 'Play backwards', parameters.reverse)}
      <details data-range class="mvDetails" ${expanded ? 'open' : ''}><summary>Range and labels</summary>
      ${hint('Trim this step within the sampled frames. Other steps keep their range.')}
      ${row(num('startFrame', 'Start frame', parameters.startFrame ?? 1, 1, 239), num('endFrame', 'End frame', parameters.endFrame ?? '', 2, 240))}
      ${axis === 'c' ? '' : num(axis === 't' ? 'timeOrigin' : 'zOrigin', axis === 't' ? 'Time origin' : 'Depth origin', cfg[axis === 't' ? 'timeOrigin' : 'zOrigin'] ?? 0, -1e9, 1e9, 'any')}
      ${field('prefix', 'Label prefix', cfg.prefix || '', 'maxlength="50"')}
      ${cfg.labels === 'overlay' ? num('fontSize', 'Label size (px)', cfg.fontSize ?? Math.max(10, Math.min(96, Math.round(shape.x * 0.05))), 6, 360) + toggle('badge', 'Solid label background', !!cfg.background) + (cfg.background ? field('background', 'Label background', cfg.background, 'type="color"') : '') : ''}
      </details>
      ${extra.length ? `<details class="mvDetails" ${parameters.images.length > 1 ? 'open' : ''}><summary>Other stacks (${extra.length})</summary>${hint('Choose stacks with matching planes and units.')}${list('images', extra)}</details>` : ''}
      ${linked ? toggle('changeAll', 'Update range on other steps too', changeAll) : ''}`
          : shape
            ? hint('Choose an image with more than one time point, slice or channel.')
            : ''
      }
      ${existing ? button('discard', 'trash-2', 'Remove stored frames', 'mvDiscard') : ''}`
      side.scrollTop = y
      icons(side)
    }
    function drawLinks() {
      const side = q('#mvLinks'),
        y = side.scrollTop
      const attached = parameters.graphs.length
      const explain =
        parameters.link === 'relative'
          ? 'Follows the width of each plot, independent of the recorded values.'
          : parameters.link === 'index'
            ? 'Uses the original plane numbers, starting at one.'
            : 'Uses the stack coordinates. Check that the units match the graph.'
      side.innerHTML = `<h3>${ico('chart-no-axes-combined')}Follow a graph</h3>
      ${graphs.length ? list('graphs', graphs) : hint('Add a line or scatter graph with a numeric X axis to show a moving marker.')}
      ${
        attached
          ? `${pick('link', 'Match to X', M.links, parameters.link)}${hint(explain)}
       ${row(pick('mode', 'Display', M.modes, parameters.mode), parameters.mode !== 'reveal' ? field('color', 'Marker', parameters.color, 'type="color"') : null)}
       ${
         parameters.link === 'relative'
           ? ''
           : `<details class="mvDetails" ${parameters.scale !== 1 || parameters.offset !== 0 ? 'open' : ''}><summary>Convert X values</summary>
        ${hint('Multiply the position, then add an offset.')}
        ${row(num('scale', 'Multiply by', parameters.scale, 1e-12, 1e12, 'any'), num('offset', 'Add', parameters.offset, -1e12, 1e12, 'any'))}</details>`
       }`
          : ''
      }
      <h3>${ico('type')}Live caption</h3>
      ${texts.length ? list('captions', texts) : ''}
      ${hint(texts.length ? 'Choose up to eight text layers. Playback updates these labels. Add {value}, {unit}, {label} or {index} to customize the text.' : 'Add a text box for a live timestamp or use Show label on image.')}
      <div id="mvDetails"></div>`
      side.scrollTop = y
      icons(side)
    }

    const read = (payload, signal) => LabUI.request('image', payload, signal)
    async function inspect() {
      interrupt()
      const id = serial
      task = new AbortController()
      shape = null
      busy('Reading image dimensions…')
      message()
      drawSource()
      drawLinks()
      try {
        if (!lengths.has(source.id)) {
          const { sources, recipe } = source.imageLab
          const data = await read(
            { sources, recipe, returnPreview: false, includeRegions: false },
            task.signal,
          )
          if (!active() || id !== serial) return
          lengths.set(source.id, data.images[data.image].shape)
        }
        shape = lengths.get(source.id)
        const seed =
          (timing?.id === source.id ? timing.config : null) ||
          options.sequence ||
          source.imageLab.movie?.config
        const first = Object.keys(M.axes).find((k) => shape[k] > 1)
        if (!first) {
          drawSource()
          throw Error('This image has a single plane. Choose another stack.')
        }
        configure(shape[seed?.axis] > 1 ? seed.axis : first, seed)
      } catch (e) {
        if (serial === id) fail(e)
      }
    }
    function script() {
      const settings = M.settings(cfg)
      const stored = timing?.id === source.id ? timing.config : source.imageLab.movie?.config
      const expanded = (v) =>
        JSON.stringify(
          M.settings({ first: 0, last: shape[axis] - 1, merge: false, mono: false, units: true, ...v }),
        )
      const sequence =
        stored && stored.axis === axis && expanded(stored) === expanded(settings) ? stored : settings
      const data = { ...parameters, sequence, changeAll, fps: rate }
      if (target) data.step = target.id
      if (stamp.trim()) data.name = stamp.trim()
      if (
        timing?.id === source.id &&
        rate === timing.rate &&
        parameters.startFrame === timing.startFrame &&
        parameters.endFrame === timing.endFrame &&
        sequence === timing.config
      ) {
        delete data.fps
        data.holdMs = timing.holdMs
      }
      return data
    }
    async function cache(image, config, request) {
      const key = JSON.stringify(config)
      if (stackCache.get(image.id)?.key === key) return stackCache.get(image.id).movie
      const id = serial
      const movie = await M.render(image.imageLab, config, request)
      if (serial === id && active()) stackCache.set(image.id, { key, movie })
      return movie
    }
    const frameNumber = (n) => {
      const m = review.step.movie
      const start = (m.startFrame ?? 1) - 1
      return start + (m.reverse ? m.count - 1 - n : n)
    }
    function render(n) {
      if (!review) return
      const { step, index, clips } = review
      at = Math.max(0, Math.min(step.movie.count - 1, n))
      const k = frameNumber(at)
      const f = S.frame(review.page, index, 1, at)
      paper.innerHTML = miniSvg(f)
      slide.value = at
      q('#mvCount').textContent = at + 1 + ' / ' + step.movie.count
      q('#mvPosition').textContent = clips[0].labels[k] || 'Frame ' + (at + 1)
      const current = f.things.find((o) => o.frameCursor)?.frameCursor
      const value =
        current?.fraction != null
          ? Math.round(current.fraction * 100) + '%'
          : Number.isFinite(current?.x)
            ? Number(current.x.toPrecision(6))
            : ''
      q('#mvTiming').textContent =
        (value !== '' ? 'X = ' + value + '   ·   ' : '') +
        sec(Math.round((at / step.movie.count) * (step.endMs - step.atMs))) +
        ' / ' +
        sec(step.endMs - step.atMs)
      btn('prev').disabled = at === 0
      btn('next').disabled = at === step.movie.count - 1
      q('#mvStrip')
        .querySelectorAll('button')
        .forEach((el) => el.setAttribute('aria-pressed', String(Number(el.dataset.mplane) === at)))
    }
    function togglePlay() {
      if (playing) return stop()
      if (!review) return
      const { step } = review
      const span = step.endMs - step.atMs
      if (at === step.movie.count - 1) at = 0
      const first = performance.now() - Math.round((at * span) / step.movie.count)
      playing = true
      render(at)
      btn('play').innerHTML = ico('pause')
      btn('play').setAttribute('aria-label', (btn('play').title = 'Pause'))
      icons(btn('play'))
      function move(now) {
        if (!playing || !active()) return
        const position = Math.max(0, now - first)
        if (position >= span && !loop) {
          render(step.movie.count - 1)
          stop()
          return
        }
        const n = S.planeAt(step, step.atMs + (position % span))
        if (n !== at) render(n)
        frameId = requestAnimationFrame(move)
      }
      frameId = requestAnimationFrame(move)
    }
    function present() {
      const { step, clips } = review
      const m = step.movie,
        n = m.count
      const movie = review.page.things.find((o) => o.id === m.images[0]).imageLab.movie
      notice.hidden = true
      paper.hidden = false
      btn('apply').disabled = false
      for (const k of ['play', 'loop']) btn(k).disabled = false
      slide.max = n - 1
      slide.disabled = false
      const tiles = Math.min(n, 7)
      const strip = q('#mvStrip')
      strip.innerHTML = Array.from({ length: tiles }, (_, i) => {
        const plane = Math.round((i * (n - 1)) / (tiles - 1))
        const j = frameNumber(plane)
        return `<button type="button" data-mplane="${plane}" title="${text(movie.labels[j])}"><img alt="" src="${movie.frames[j]}"><span>${text(movie.labels[j])}</span></button>`
      }).join('')
      q('#mvDetails').innerHTML =
        `<h4>${n} frames · ${sec(step.endMs - step.atMs)}</h4><p>${text(m.from)} → ${text(m.to)}</p>${hint(clips[0].size.join(' × ') + ' px per image. The original measurements stay unchanged.')}`
      render(at)
      message(
        'Previewing ' +
          m.images.length +
          ' stack' +
          (m.images.length === 1 ? '' : 's') +
          (m.graphs.length
            ? ' with ' + m.graphs.length + ' linked graph' + (m.graphs.length === 1 ? '' : 's')
            : '') +
          '.',
      )
    }
    function refresh(delay = 0) {
      interrupt()
      if (!shape || !axis) return
      const id = serial
      busy('Preparing image frames…')
      message('Rendering locally…')
      timer = setTimeout(async () => {
        task = new AbortController()
        const signal = task.signal
        try {
          const next = await M.prepare(page, script(), (p) => read(p, signal), cache)
          if (id !== serial || !active()) return
          check()
          review = next
          present()
        } catch (e) {
          if (id === serial) fail(e)
        }
      }, delay)
    }
    function apply(result) {
      if (committing || !result) return
      check()
      stop()
      if (options.apply) options.apply(result)
      else LabUI.accept(result.page, parameters.images)
      committing = true
      root.close()
      if (!options.apply)
        toast(
          result.step
            ? 'Playback saved. Use Figure steps to present or export.'
            : 'Stored frames removed. The original image is unchanged.',
        )
    }
    root.onchange = (e) => {
      const el = e.target,
        k = el.dataset.mf,
        l = el.dataset.ml
      if (!(k || l)) return
      try {
        const v =
          el.type === 'checkbox'
            ? el.checked
            : el.type === 'number'
              ? el.value === ''
                ? null
                : el.valueAsNumber
              : el.value
        if (l) {
          const ids = selected(l)
          if (el.checked) ids.add(el.value)
          else ids.delete(el.value)
          parameters[l] = [...ids]
          if (l === 'graphs' && (el.checked ? ids.size === 1 : !ids.size)) drawLinks()
        } else if (k === 'target') return chooseStep(v)
        else if (k === 'source') {
          source = byId.get(v)
          parameters.images = [v]
          changeAll = false
          delete parameters.startFrame
          delete parameters.endFrame
          return inspect()
        } else if (k === 'axis') return configure(v, source.imageLab.movie?.config)
        else if (k === 'title') stamp = v
        else if (k === 'fps') rate = v
        else if (k === 'changeAll') changeAll = v
        else if (k === 'badge') {
          if (v) cfg.background = '#10131b'
          else delete cfg.background
          drawSource()
        } else if (M.trackFields.includes(k)) {
          if (v == null && ['startFrame', 'endFrame'].includes(k)) delete parameters[k]
          else parameters[k] = v
          if (k === 'mode' || k === 'link') drawLinks()
        } else {
          if (k === 'first' || k === 'last') cfg[k] = v - 1
          else if (k === 'labels') cfg.labels = v ? 'overlay' : 'none'
          else cfg[k] = v
          if (k === 'labels') drawSource()
          if (['first', 'last', 'step', 'merge'].includes(k)) {
            at = 0
            delete parameters.startFrame
            delete parameters.endFrame
            if (control('startFrame')) control('startFrame').value = 1
            if (control('endFrame')) control('endFrame').value = ''
          }
        }
        refresh(30)
      } catch (e) {
        fail(e)
      }
    }
    slide.oninput = () => {
      stop()
      render(+slide.value)
    }
    root.onclick = async (e) => {
      const click = e.target.closest('button')
      if (!click || click.disabled) return
      const k = click.dataset.mv
      try {
        if (k === 'close' || k === 'cancel') return root.close()
        if (k === 'lab') {
          root.close()
          return acts.imageLab()
        }
        if (k === 'example') {
          if (await ExampleUI.byId('follow-motion', click)) StoryUI.open()
          return
        }
        if (k === 'apply') return apply(review)
        if (k === 'play') return togglePlay()
        if (k === 'loop') {
          loop = !loop
          btn('loop').setAttribute('aria-pressed', String(loop))
          return
        }
        if (k === 'discard') {
          stop()
          click.outerHTML = `<div class="mvDrop">${hint('Remove this stack’s stored frames from all steps? The image stays editable.')}${row(button('keep', '', 'Keep', 'border'), button('remove', '', 'Remove', 'border'))}</div>`
          return
        }
        if (k === 'keep') return drawSource()
        if (k === 'remove') {
          interrupt()
          const next = await M.prepare(page, { images: [source.id], remove: true })
          return apply(next)
        }
        if (click.dataset.mplane != null || k === 'next' || k === 'prev') {
          stop()
          render(click.dataset.mplane != null ? Number(click.dataset.mplane) : at + (k === 'next' ? 1 : -1))
        }
      } catch (e) {
        message(e.message || String(e), true)
      }
    }
    root.onkeydown = (e) => {
      e.stopPropagation()
      if (!review || /^(INPUT|SELECT|BUTTON|TEXTAREA)$/.test(e.target.tagName)) return
      if (e.key === ' ') {
        e.preventDefault()
        togglePlay()
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        stop()
        render(at + (e.key === 'ArrowLeft' ? -1 : 1))
      }
    }
    root.onclose = () => {
      interrupt()
      stackCache.clear()
      options.closed?.(committing)
      root.remove()
    }
    if (!source) {
      q('.mvLayout').classList.add('mvEmpty')
      q('.mvLayout').innerHTML = `<div>${ico('layers')}<h3>Start with an editable image stack</h3>
       <p>Open a time series, Z stack or multichannel image in Image Lab. Choose Playback, then Play in figure. Keep the original with the image so you can edit it later.</p>
       ${row(button('lab', 'scan-line', 'Open Image Lab', 'primary'), button('example', 'gallery-horizontal', 'Try an example', 'border'))}</div>`
      btn('apply').hidden = true
      icons(root)
      root.showModal()
      return
    }
    icons(root)
    root.showModal()
    btn('loop').setAttribute('aria-pressed', 'true')
    const initial = options.proposal
      ? options.step
      : (options.step ?? steps.find((step) => step.movie?.images.includes(source.id))?.id)
    chooseStep(initial, options.proposal)
  }
  return { open, canUse }
})()
acts.playImage = () => MovieUI.open()
