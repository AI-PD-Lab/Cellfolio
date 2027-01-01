// Work on the step list only. The artboard and all linked data remain live.
// Apply writes once to history, Cancel discards the entire review.
const StoryUI = (() => {
  const S = Storyboard,
    G = createGeometry(),
    iconify = (root) => lucide.createIcons({ root })
  const button = (key, icon, title, cls = '', small = false) =>
    `<button type="button" class="${cls}" data-st="${key}" title="${esc(title)}" aria-label="${esc(title)}">${icon ? ico(icon) : ''}${small ? '' : esc(title)}</button>`
  const tool = (key, icon, title) => button(key, icon, title, 'stIcon', true)
  const line = (...children) => '<div class="stLine">' + children.join('') + '</div>'
  const field = (key, label, value, attributes = 'maxlength="100"') =>
    `<label>${label}<input data-field="${key}" value="${esc(String(value))}" ${attributes}></label>`
  const number = (key, label, v, min, max, step = 1) =>
    field(key, label, Math.round(v * 1000) / 1000, `type="number" step="${step}" min="${min}" max="${max}"`)
  const select = (key, label, options, value) =>
    `<label>${label}<select data-field="${key}">${Object.entries(options)
      .map(([k, v]) => `<option value="${k}"${k === String(value) ? ' selected' : ''}>${esc(v)}</option>`)
      .join('')}</select></label>`
  const check = (key, label, v) =>
    `<label class="stCheck"><input data-field="${key}" type="checkbox" ${v ? 'checked' : ''} />${label}</label>`
  const tip = (s) => '<p class="stHint">' + esc(s) + '</p>'
  const sec = (ms) => (ms / 1000).toFixed(2).replace(/0$/, '') + ' s'
  const anim = { cut: 'Cut', fade: 'Fade', rise: 'Rise', slide: 'Slide', zoom: 'Zoom', draw: 'Draw' }
  const formats = {
    mp4: 'MP4 video',
    gif: 'GIF',
    apng: 'Animated PNG',
    webp: 'Animated WebP',
    pdf: 'PDF · one page per step',
    pptx: 'PPTX · one slide per step',
    zip: 'ZIP · SVG and PNG files',
  }
  const help = {
    mp4: 'H.264 video without audio. Set looping in your video player.',
    gif: 'For slides, chat and the web. Uses a shared palette of up to 256 colors.',
    apng: 'Keeps full color and transparency. Static viewers show the first step.',
    webp: 'Lossless color and optional transparency for compatible viewers.',
    pdf: 'Use the settled steps as printable pages. The original worksheet stays in your project.',
    pptx: 'A click-through deck. Compatible text, shapes and graphs stay editable.',
    zip: 'Get a vector and a bitmap for each step, plus artwork credits.',
  }
  const name = (o) => o.layerName || o.chart?.style?.title || engine.author.layerInfo(o).name || o.kind
  function open(options = {}) {
    if ($('#storyEditor')) return
    const base = doc,
      start = activeDraft,
      revision = saveIteration
    const insert = options.insert
    const d = Artboards.page(insert?.doc || doc)
    const sourceThings = d.things
    const objects = S.content(d)
    if (!objects.length) return toast('Add some visible artwork to this page first.')
    const byId = new Map(objects.map((o) => [o.id, o]))
    const selected = (options.ids ?? insert?.selection ?? sel).map((id) => byId.get(id)).filter(Boolean)
    const guides = S.path.choices(objects, selected)
    let auto = {
      guideKey: 'g0',
      start: 0,
      end: 100,
      facing: 'fixed',
      showGuide: true,
      motionTime: 2,
      mode: 'reveal',
      order: 'smart',
      scope: selected.length >= 2 ? 'selection' : 'page',
      count: 0,
      append: false,
      ...options.auto,
    }
    const guideLayer = () => guides[Number(auto.guideKey.slice(1))]
    const chosen = () => (auto.scope === 'selection' ? selected : [])
    let steps = d.storyboard,
      plan,
      at = 0,
      time = 0,
      tab = options.export ? 'export' : 'step',
      picks = new Set(),
      lastPick = '',
      lastFrame,
      work,
      drag,
      playing = false,
      player = false,
      animationId
    let activeTab = 'step',
      initial = steps,
      range = ''
    const back = [],
      ahead = []
    const state = () => ({ steps, at, things: d.things, picks: [...picks] })
    const list = () => steps || []
    const step = () => list()[at]
    const animated = () => list().length > 1 || !!(list()[0]?.movie || list()[0]?.turntable)
    const page = () => ({ ...d, storyboard: steps })
    const getAuto = () => {
      const { mode, order, count } = auto
      if (mode === 'path')
        return S.auto(page(), selected, {
          mode,
          append: auto.append,
          guide: guideLayer()?.id,
          start: auto.start / 100,
          end: auto.end / 100,
          showGuide: auto.showGuide,
          facing: auto.facing,
          transitionMs: Math.round(auto.motionTime * 1000),
        })
      return S.auto(page(), chosen(), { mode, order, append: auto.append, ...(count ? { count } : {}) })
    }
    try {
      if (options.steps) steps = S.validate(options.steps, d.things)
      else if (options.turntable) {
        const selectedObjects = selected.filter(Turntable.source)
        if (!selectedObjects.length) return toast('Select an editable 3D drawing first.')
        const existing = steps?.findIndex(
          (s) => s.turntable && selectedObjects.every((o) => s.turntable.objects.includes(o.id)),
        )
        if (existing >= 0) at = existing
        else {
          if (initial) back.push(state())
          const draft = page()
          S.edit(draft, [], { action: 'turntable', turntable: TurntableUI.defaultEntry(selected) })
          steps = draft.storyboard
          at = steps.length - 1
        }
        tab = 'turntable'
      } else if (options.motion) {
        if (!selected.length || !guides.length)
          return toast('Select the artwork to move and an unlinked curve, line or brush stroke.')
        auto.mode = 'path'
        auto.scope = 'selection'
        auto.append = Boolean(initial)
        tab = 'auto'
      } else if (options.fromSelection) {
        if (!selected.length) return toast('Select visible artwork to animate first.')
        if (initial) back.push(state())
        auto.scope = 'selection'
        auto.mode = selected.every((o) => o.chart && S.drawable(o)) ? 'draw' : 'enter'
        auto.append = Boolean(initial)
        steps = getAuto()
        at = steps.length - 1
      } else if (!steps) steps = getAuto()
      if (options.step) at = S.stepIndex(steps, options.step)
    } catch (e) {
      return toast(e.message)
    }
    const root = document.createElement('dialog')
    root.id = 'storyEditor'
    root.setAttribute('aria-label', 'Figure steps')
    const q = (s) => root.querySelector(s),
      fieldNode = (k) => q('[data-field="' + k + '"]'),
      btn = (k) => q('[data-st="' + k + '"]')
    const out = {
      format: Object.hasOwn(formats, options.format)
        ? options.format
        : list().some((s) => s.movie || s.turntable)
          ? 'mp4'
          : animated()
            ? 'gif'
            : 'pdf',
      width: Math.min(1000, Math.round(d.w)),
      fps: 12,
      videoQuality: 'standard',
      videoFrame: 'page',
      videoFit: 'fit',
      videoPosition: 50,
      repeat: true,
      transparent: false,
      editableCharts: true,
    }
    root.innerHTML = `<div class="stBar stTop">
      ${ico('clapperboard')}<h2>Figure steps</h2><span class="clip stFile">${esc(d.name)}</span><div class="spacer"></div>
      ${tool('undo', 'undo-2', 'Undo step change')}${tool('redo', 'redo-2', 'Redo step change')}<i class="stDivider"></i>
      ${button('present', 'presentation', 'Present', 'border')}${button('export', 'download', 'Export', 'border')}${button('apply', 'check', insert ? 'Insert with steps' : 'Apply steps', 'primary')}${tool('close', 'x', 'Close without applying')}
    </div>
    <div class="stBody"><section class="stWorkspace">
      <div class="stStage"><div class="stPaper" id="stPaper"></div></div>
      <div class="stBar stPlayer">
       ${tool('start', 'skip-back', 'First step')}${tool('prev', 'chevron-left', 'Previous step')}${tool('play', 'play', 'Play from here')}${tool('next', 'chevron-right', 'Next step')}
       <span id="stIndex"></span><input id="stSeek" aria-label="Playback position" type="range" min="0" step="1" value="0">
       <span id="stTime"></span>${tool('exit', 'minimize-2', 'Exit presentation')}
      </div>
      <div class="stFilm">
       <div class="stBar stActions"><b id="stCount"></b>${button('auto', 'wand-sparkles', 'Auto steps', 'stAuto')}
       <div class="spacer"></div>${tool('earlier', 'arrow-left', 'Move earlier')}${tool('later', 'arrow-right', 'Move later')}<i class="stDivider"></i>
       ${tool('duplicate', 'copy-plus', 'Duplicate this step')}${tool('remove', 'trash-2', 'Delete this step')}${button('add', 'plus', 'Add step', 'border')}</div>
       <div id="stStrip" role="listbox" aria-label="Presentation steps"></div>
      </div>
    </section>
    <div class="stSide" role="region" aria-label="Step properties"><div class="stTabs">${button('step', 'sliders-horizontal', 'Step')}${button('layers', 'layers', 'Layers')}</div>
    <div id="stOptions"></div></div></div>
    <div class="stBar stFoot"><span role="status" id="stStatus"></span><div class="spacer"></div>${button('cancelWork', 'square', 'Stop export', 'border')}${button('clear', 'trash-2', 'Clear steps')}${button('cancel', 'x', 'Cancel', 'border')}</div>`
    document.body.append(root)
    const paper = q('#stPaper'),
      strip = q('#stStrip'),
      side = q('#stOptions'),
      seek = q('#stSeek')
    const spin = TurntableUI.create({
      line,
      button,
      number,
      field,
      check,
      select,
      tip,
      label: name,
      read: () => ({ step: step(), layers: objects, current: plan.steps[at] }),
      accept: (t, holdMs) => {
        const candidate = page()
        S.edit(candidate, [], { action: 'turntable', step: at + 1, turntable: t, holdMs })
        S.frame(candidate, at, 1, 0)
        S.frame(candidate, at, 1, t.frames - 1)
        set(candidate.storyboard)
      },
    })
    function status(text = '', problem = false) {
      q('#stStatus').textContent =
        text ||
        (tab === 'turntable' && step()?.turntable
          ? 'Drag the playback slider to check each view. Your saved drawings stay in place.'
          : steps
            ? 'Drag artwork to change its position in this step. Your drawing stays in place.'
            : 'No steps. Add a step or use Auto steps.')
      q('#stStatus').classList.toggle('stError', problem)
    }
    function fail(e) {
      status(String(e?.message || e), true)
    }
    function restore(stack, to) {
      if (!stack.length) return
      to.push(state())
      const s = stack.pop()
      steps = s.steps
      if (s.things) d.things = s.things
      at = s.at
      picks = new Set(s.picks)
      refresh()
    }
    function set(next, index = at, previous = state(), note = '', preserveInputs = false) {
      back.push(previous)
      if (back.length > 35) back.shift()
      ahead.length = 0
      steps = next
      at = Math.max(0, Math.min(index, list().length - 1))
      refresh(note, preserveInputs)
    }
    function edit(action, options = {}, ids = [], index = at, preserveInputs = false) {
      const candidate = page()
      try {
        const single = !options.all && !['add', 'clear', 'build'].includes(action)
        S.edit(candidate, ids.map((k) => byId.get(k)).filter(Boolean), {
          action,
          ...(single ? { step: at + 1 } : {}),
          ...options,
        })
        set(candidate.storyboard, index, state(), '', preserveInputs)
      } catch (e) {
        fail(e)
        form()
      }
    }
    function save() {
      if (doc !== base || activeDraft !== start || saveIteration !== revision)
        return status('The active figure changed. Reopen Figure steps.', true)
      try {
        const safe = steps && S.validate(steps, d.things)
        if (insert && !safe) return status('Create a step before inserting an animated draft.', true)
        if (insert || steps !== initial || d.things !== sourceThings)
          change(() => {
            if (insert) {
              doc = insert.doc
              sel = insert.selection.slice()
            }
            if (d.things !== sourceThings) doc.things = d.things
            if (safe) doc.storyboard = safe
            else delete doc.storyboard
          })
        root.close()
        options.applied?.(safe)
        toast(
          insert
            ? 'Draft and steps inserted. Undo removes both.'
            : safe
              ? 'Figure steps applied. Undo restores the previous version.'
              : 'Steps cleared.',
        )
      } catch (e) {
        fail(e)
      }
    }

    const previewView = () =>
      tab === 'export' && out.format === 'mp4' && !player ? S.videoView(d, out) : null
    function fit() {
      const w = paper.parentElement.clientWidth - (player ? 8 : 54),
        h = paper.parentElement.clientHeight - (player ? 8 : 54)
      const viewport = previewView()
      const pw = viewport?.width ?? d.w,
        ph = viewport?.height ?? d.h
      const scale = Math.max(0.002, Math.min(w / pw, h / ph))
      paper.style.width = pw * scale + 'px'
      paper.style.height = ph * scale + 'px'
      paper.classList.toggle('stFramed', !!viewport)
    }
    const resize = new ResizeObserver(() => {
      fit()
      if (onPath()) selection()
    })
    resize.observe(paper.parentElement)
    const draws = new Map()
    const release = (node) => {
      const url = draws.get(node)
      if (url) URL.revokeObjectURL(url)
      draws.delete(node)
      node.removeAttribute('src')
    }
    const thumbs = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target: img } of entries) {
          if (!img.isConnected || !isIntersecting) {
            release(img)
            continue
          }
          const i = +img.dataset.thumb
          if (!list()[i] || draws.has(img)) continue
          let source
          try {
            source = svgDoc(S.frame(page(), i))
          } catch (e) {
            img.alt = 'Check step ' + (i + 1)
            fail(e)
            continue
          }
          const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }))
          draws.set(img, url)
          img.src = url
        }
      },
      { root: strip, rootMargin: '140px' },
    )
    function disposeThumbs() {
      thumbs.disconnect()
      for (const n of draws.keys()) release(n)
    }
    // A changed caption or duration must leave the visible image URLs and
    // click targets intact. Only rebuild a frame when its artwork changed.
    const film = new WeakMap()
    function drawStrip() {
      const current = list()
      if (!current.length) {
        disposeThumbs()
        strip.innerHTML = tip('Add one step or choose Auto steps to begin.')
        return
      }
      strip.querySelector('.stHint')?.remove()
      for (let i = 0; i < current.length; i++) {
        const s = current[i]
        let node = strip.children[i]
        if (!node) {
          node = document.createElement('button')
          node.type = 'button'
          node.className = 'stThumb'
          node.draggable = true
          node.dataset.go = i
          node.setAttribute('role', 'option')
          node.innerHTML =
            '<span class="stMini"><img alt=""><b></b></span><span class="stMeta"><span class="clip"></span><small></small></span>'
          node.querySelector('b').textContent = i + 1
          node.querySelector('img').dataset.thumb = i
          strip.append(node)
        }
        node.title = s.name
        node.setAttribute('aria-selected', i === at ? 'true' : 'false')
        node.querySelector('.clip').textContent = s.name
        node.querySelector('small').textContent = (s.movie || s.turntable ? '▶ ' : '') + sec(s.holdMs)
        const img = node.querySelector('img')
        const before = film.get(img)
        if (
          !before ||
          s.movie ||
          s.turntable ||
          before.movie ||
          before.turntable ||
          before.layers.length !== s.layers.length ||
          s.layers.some((id, j) => before.layers[j] !== id) ||
          JSON.stringify(before.poses) !== JSON.stringify(s.poses)
        ) {
          thumbs.unobserve(img)
          release(img)
          thumbs.observe(img)
        }
        film.set(img, s)
      }
      while (strip.children.length > current.length) {
        const btn = strip.lastElementChild,
          img = btn.querySelector('img')
        thumbs.unobserve(img)
        release(img)
        btn.remove()
      }
    }
    const onPath = () => tab === 'auto' && auto.mode === 'path' && !player && !playing
    function showPath() {
      const o = guideLayer()
      if (!S.path.usable(o)) return
      const trace = S.path.segment(o, auto.start / 100, auto.end / 100)
      if (!trace?.length) return
      const coord = (pt) => pt.x + ',' + pt.y
      const size = d.w / Math.max(1, paper.clientWidth)
      const marker = (
        which,
        pt,
        color,
        text,
        offset,
      ) => `<g data-marker="${which}" transform="translate(${pt.x},${pt.y}) scale(${size})">
        <circle r="6.5" fill="${color}" stroke="#fff" stroke-width="2"/>
        <rect x="-20" y="${offset - 10}" width="40" height="20" rx="6" fill="${color}"/>
        <text x="0" y="${offset + 4}" text-anchor="middle" fill="#fff" font-size="11.5" font-weight="650">${text}</text>
        </g>`
      const a = trace[0],
        b = trace.at(-1),
        near = Math.hypot(a.x - b.x, a.y - b.y) < 48 * size
      const dir = a.y < 34 * size ? 21 : -21
      paper.insertAdjacentHTML(
        'beforeend',
        `<svg class="stMotion" aria-hidden="true" viewBox="0 0 ${d.w} ${d.h}">
        <polyline points="${trace.map(coord).join(' ')}" fill="none" stroke="white" stroke-width="4" vector-effect="non-scaling-stroke" />
        <polyline points="${trace.map(coord).join(' ')}" fill="none" stroke="#6747d7" stroke-width="2.5" stroke-dasharray="6 3" vector-effect="non-scaling-stroke" />
        ${marker('start', a, '#126c6a', 'Start', dir)}
        ${marker('end', b, '#5d3ec8', 'End', near ? -dir : b.y < 34 * size ? 21 : -21)}
      </svg>`,
      )
    }
    function selection() {
      paper.querySelectorAll('.stOutline,.stMotion').forEach((n) => n.remove())
      if (onPath()) return showPath()
      if (!lastFrame || playing || player || tab !== 'layers') return
      for (const o of lastFrame.things) {
        if (!picks.has(o.id) || !S.visible(o)) continue
        const b = G.bounds(o)
        const box = document.createElement('span')
        box.className = 'stOutline'
        Object.assign(box.style, {
          left: (b.x / d.w) * 100 + '%',
          top: (b.y / d.h) * 100 + '%',
          width: (b.w / d.w) * 100 + '%',
          height: (b.h / d.h) * 100 + '%',
        })
        paper.append(box)
      }
    }
    function draw(frame) {
      lastFrame = frame
      const viewport = previewView()
      paper.innerHTML = viewport ? viewport.wrap(svgDoc(frame)) : miniSvg(frame)
      selection()
    }
    function controls(j) {
      const n = list().length
      q('#stIndex').textContent = (n ? j + 1 : 0) + ' / ' + n
      q('#stTime').textContent = sec(time) + ' / ' + sec(plan.durationMs)
      seek.value = time
      for (const k of ['prev', 'start', 'earlier']) btn(k).disabled = j === 0 || !n
      for (const k of ['next', 'later']) btn(k).disabled = j + 1 >= n
      const active = strip.children[j]
      if (n && active?.getAttribute('aria-selected') !== 'true') {
        strip.querySelector('[aria-selected=true]')?.setAttribute('aria-selected', 'false')
        active.setAttribute('aria-selected', 'true')
        if (!player) active.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
    }
    function renderStep() {
      time = plan.steps[at]?.atMs || 0
      try {
        draw(step() ? S.frame(page(), at, 1, step().movie || step().turntable ? 0 : undefined) : d)
      } catch (e) {
        draw(d)
        fail(e)
      }
      controls(at)
    }
    function playingIcon() {
      const el = btn('play')
      el.title = playing ? 'Pause' : 'Play from here'
      el.setAttribute('aria-label', el.title)
      el.innerHTML = ico(playing ? 'pause' : 'play')
      iconify(el)
      root.classList.toggle('stPlaying', playing)
    }
    function pause() {
      if (!playing) return
      playing = false
      cancelAnimationFrame(animationId)
      playingIcon()
      form()
      selection()
    }
    function seekTo(t) {
      if (!plan.steps.length) return
      const previous = at
      time = Math.max(0, Math.min(plan.durationMs, Math.round(t)))
      at = plan.steps.findIndex((s) => s.endMs > time)
      if (at === -1) at = list().length - 1
      const s = plan.steps[at]
      const plane = S.planeAt(s, time)
      const key = s.movie || s.turntable ? s.id + ':' + plane : s.id
      if (time < s.atMs || previous !== at || lastFrame?.name !== s.name || range !== key) {
        draw(S.frame(page(), at, time < s.atMs ? (time - s.startMs) / (s.atMs - s.startMs) : 1, plane))
        range = time < s.atMs ? '' : key
      }
      controls(at)
    }
    function play(until = plan.durationMs) {
      if (playing) return pause()
      if (!step()) return
      if (time >= plan.durationMs) time = 0
      const startTime = time,
        first = performance.now() - time
      playing = true
      playingIcon()
      selection()
      range = ''
      function next(now) {
        if (!playing || !root.open) return
        try {
          seekTo(Math.min(Math.max(now - first, startTime), until))
        } catch (e) {
          pause()
          fail(e)
          return
        }
        if (time >= until) return pause()
        animationId = requestAnimationFrame(next)
      }
      animationId = requestAnimationFrame(next)
    }
    function go(i) {
      if (!list()[i]) return
      const point = plan.steps[i]
      const animate =
        player &&
        i === at + 1 &&
        point.atMs > point.startMs &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches
      pause()
      range = ''
      // Keep layer controls open when comparing the same object between steps.
      if (tab === 'layers' && !player) {
        const keep = new Set(list()[i].layers)
        for (const id of picks) if (!keep.has(id)) picks.delete(id)
      } else picks.clear()
      if (animate) {
        try {
          seekTo(point.startMs)
          play(point.atMs)
        } catch (e) {
          fail(e)
        }
      } else {
        at = i
        renderStep()
        form()
      }
    }
    function setPlayer(on) {
      pause()
      player = on
      root.classList.toggle('stPresent', player)
      if (player) {
        go(0)
        btn('play').focus()
        const area = q('.stWorkspace')
        if (area.requestFullscreen) area.requestFullscreen().catch(() => {})
      } else {
        if (document.fullscreenElement === q('.stWorkspace')) document.exitFullscreen().catch(() => {})
        renderStep()
        btn('present').focus()
      }
      fit()
    }
    function refresh(note = '', preserveInputs = false) {
      pause()
      range = ''
      plan = S.info(page())
      q('#stCount').textContent = list().length + (list().length === 1 ? ' step' : ' steps')
      seek.max = Math.max(1, plan.durationMs)
      btn('undo').disabled = !back.length
      btn('redo').disabled = !ahead.length
      btn('clear').hidden = !steps
      for (const key of ['duplicate', 'add']) btn(key).disabled = list().length >= S.maxSteps
      for (const key of ['duplicate', 'remove', 'play', 'present', 'export', 'layers'])
        if (!steps) btn(key).disabled = true
        else if (key !== 'duplicate') btn(key).disabled = false
      seek.disabled = !steps
      btn('cancelWork').hidden = !work
      if (!steps) tab = 'auto'
      if (!step()?.layers.some((id) => picks.has(id))) picks.clear()
      drawStrip()
      status(note)
      renderStep()
      strip.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      if (!preserveInputs) form()
    }

    function stepForm(s) {
      const current = plan.steps[at],
        playback = current.movie || current.turntable
      return `<div class="stSub">Step ${at + 1} of ${list().length}</div>
        ${field('name', 'Name', s.name)}
        ${number('hold', playback ? 'Play for (s)' : 'Hold for (s)', s.holdMs / 1000, playback ? Math.max(0.05, playback.count * 0.02) : 0.05, 60, playback ? 0.001 : 0.05)}
        ${!insert && d.things.some(MovieUI.canUse) ? line(button('movie', 'film', s.movie ? 'Edit playback' : 'Play image stack', 'border'), s.movie ? tool('stopMovie', 'square', 'Stop playback in this step') : '') : ''}
        ${s.movie ? tip(current.movie.count + ' frames · ' + current.movie.from + ' → ' + current.movie.to + ' · ' + current.movie.graphs.length + ' linked graphs') : ''}
        ${objects.some(Turntable.source) ? line(button('turntable', 'rotate-3d', s.turntable ? 'Edit 3D turntable' : '3D turntable', 'border'), s.turntable ? tool('stopTurntable', 'square', 'Stop 3D playback') : '') : ''}
        ${s.turntable ? tip(s.turntable.frames + ' frames · ' + current.turntable.from + ' → ' + current.turntable.to) : ''}
        <h3>Transition in</h3>
        <div class="stMoves">${Object.entries(anim)
          .map(([v, n], i) =>
            button(
              'fx-' + v,
              ['scissors', 'blend', 'move-up', 'move-left', 'zoom-in', 'pen-line'][i],
              n,
              s.transition === v ? 'active' : '',
            ),
          )
          .join('')}</div>
        ${s.transition === 'cut' ? '' : line(number('duration', 'Duration (s)', s.transitionMs / 1000, 0, 5, 0.05), select('ease', 'Speed', { smooth: 'Smooth', linear: 'Linear', in: 'Ease in', out: 'Ease out', sine: 'Sine' }, s.ease))}
        ${s.transition === 'slide' ? line(number('direction', 'Direction (°)', s.direction ?? 180, -360, 360, 1), number('travel', 'Travel (px)', s.travel || 0, 0, 50000, 1)) + tip('Move right at 0°, down at 90°, left at 180° or up at 270°. Travel of 0 sets the distance automatically.') : ''}
        ${s.transition === 'draw' ? tip('New brush strokes, lines and graph marks draw in order. Other artwork fades in.') : ''}
        ${at === 0 ? tip('The first step opens immediately. Its transition plays if you move it later.') : ''}
        ${line(button('preview', 'play', 'Preview', 'border'), button('timing', 'copy-check', 'Apply to all', 'border'))}
        <h3>Artwork</h3>
        ${button('layersOpen', 'layers', current.shown + ' of ' + objects.length + ' layers shown', 'border wide')}
        ${tip(current.omitted ? current.omitted + ' hidden layers stay hidden during playback.' : plan.unused.length ? plan.unused.length + ' page layers are unused. Include them under Layers.' : 'Click the preview to move an object or adjust its size for this step.')}
        ${selected.length ? button('addSelection', 'plus', 'Include selection', 'border wide') : ''}
       `
    }
    const facings = { fixed: 'Keep upright', forward: 'Follow path', reverse: 'Face backwards' }
    function motionForm() {
      const guide = guideLayer()
      const followers = selected.filter((o) => o !== guide)
      const options = Object.fromEntries(
        guides.map((o, i) => [
          'g' + i,
          i + 1 + ' · ' + name(o) + (selected.includes(o) ? ' (selected)' : ''),
        ]),
      )
      const err = !S.path.usable(guide)
        ? 'Choose one continuous line, shape or brush stroke.'
        : auto.start === auto.end
          ? 'Move one marker so Start and End differ.'
          : followers.some(S.connected)
            ? 'Deselect linked connectors. These follow the moving objects automatically.'
            : ''
      return `${select('guideKey', 'Motion path', options, auto.guideKey)}
        ${line(number('start', 'Start (%)', auto.start, 0, 100, 0.1), number('end', 'End (%)', auto.end, 0, 100, 0.1))}
        ${line(number('motionTime', 'Duration (s)', auto.motionTime, 0.05, 5, 0.05), select('facing', 'Orientation', facings, auto.facing))}
        ${check('showGuide', 'Show path in playback', auto.showGuide)}
        ${err ? '<p class="stError">' + esc(err) + '</p>' : tip((followers.length === 1 ? name(followers[0]) : followers.length + ' selected layers') + ' will move. Drag the Start or End handle along the curve to change the distance.')}`
    }
    function waypoint(s, ids) {
      if (!ids.length) return ''
      const tracked = ids.map((id) => s.poses?.find((p) => p.layer === id)?.track)
      const t = tracked[0]
      if (!t || tracked.some((p) => p?.guide !== t.guide)) return ''
      const guide = byId.get(t.guide)
      if (!S.path.usable(guide))
        return tip('The original path is unavailable. Edit or unhide it on the page to resume motion.')
      return `<h3 class="clip">${esc(name(guide))}</h3>
        ${line(number('pathAt', 'On path (%)', 100 * t.at, 0, 100, 0.1), select('pathFace', 'Orientation', facings, t.facing))}
        ${button('unfollow', 'unlink', 'Detach in this step', 'border wide')}`
    }
    function adjustPath(k, v) {
      const ids = new Set(poseIds(true))
      const next = list().map((s) =>
        s !== step()
          ? s
          : {
              ...s,
              poses: (s.poses || []).map((p) => {
                if (!ids.has(p.layer) || !p.track) return p
                const delta = k === 'pathAt' ? { at: v / 100 } : { facing: v }
                return { ...p, track: { ...p.track, ...delta } }
              }),
            },
      )
      set(S.validate(next, d.things), at, state(), '', true)
    }
    function autoForm() {
      const canMove = chosen().length && guides.length
      if (!canMove && auto.mode === 'path') auto.mode = 'reveal'
      const following = auto.mode === 'path'
      const traceable = (chosen().length ? chosen() : objects).filter(S.drawable)
      if (!traceable.length && auto.mode === 'draw') auto.mode = 'reveal'
      const tracing = auto.mode === 'draw'
      const together = auto.mode === 'enter' || auto.mode === 'exit'
      if (!steps) auto.append = false
      const maximum =
        following || tracing || together ? 2 : S.auto(d, chosen(), { order: auto.order }).length
      const total = auto.count || maximum
      const overflow = auto.append && list().length + total > S.maxSteps
      return `<div class="stSub">Auto steps</div>
       ${select('scope', 'Start with', { page: 'Entire artboard', ...(selected.length ? { selection: 'Selected layers · ' + selected.length } : {}) }, auto.scope)}
       ${select('mode', 'Display', { reveal: 'Reveal in sequence', isolate: 'One group at a time', focus: 'Highlight each group', ...(canMove ? { path: 'Move along path' } : {}), enter: 'Appear together', exit: 'Disappear together', ...(traceable.length ? { draw: 'Draw strokes and graphs' } : {}) }, auto.mode)}
       ${following ? motionForm() : together ? tip('Selected layers move together. Other artwork stays in place. Choose the transition on the second step.') : tracing ? tip('Two steps draw ' + traceable.length + ' ' + (traceable.length === 1 ? 'layer' : 'layers') + '. Paths keep their shape. Graph axes stay in place.') : select('order', 'Order', { smart: 'Smart · captions together', reading: 'Rows, then columns', horizontal: 'Left to right', vertical: 'Top to bottom', stack: 'Bottom layer first', layers: 'Every layer', ...(selected.length && auto.scope === 'selection' ? { selection: 'Selection order', first: 'Selection first, then page' } : {}) }, auto.order)}
       ${tracing || together || following ? '' : select('count', 'Number of steps', Object.fromEntries([['auto', 'Automatic · ' + maximum], ...Array.from({ length: Math.max(0, maximum - 1) }, (_, i) => ['n' + (i + 1), String(i + 1)])]), auto.count && auto.count < maximum ? 'n' + auto.count : 'auto')}
       ${steps ? check('append', 'Keep current steps', auto.append) : ''}
       ${overflow ? '<p class="stError">Keep up to 60 steps. Choose fewer steps to add.</p>' : tip(steps ? (auto.append ? 'Starts a new sequence after step ' + list().length + '.' : 'Replaces the current steps in the preview. Undo any time before applying.') : 'Review and adjust each step before you apply.')}
       ${button('build', 'wand-sparkles', (auto.append ? 'Append ' : 'Build ') + total + ' ' + (total === 1 ? 'step' : 'steps'), 'primary wide')}
       ${steps ? button('stepBack', 'arrow-left', 'Back to step', 'wide') : ''}`
    }
    function layerForm(s) {
      const included = new Set(s.layers),
        filter = lastPick.trim().toLowerCase()
      const active = [...picks].filter((k) => included.has(k))
      const movable = active.filter((k) => !S.connected(byId.get(k)))
      const primary = movable[0] ?? active[0]
      const o = byId.get(primary)
      const p = { ...S.neutral, ...s.poses?.find((p) => p.layer === primary) }
      const rows = objects
        .slice()
        .reverse()
        .filter((o) => !filter || name(o).toLowerCase().includes(filter) || o.kind.includes(filter))
      const row = (o) => {
        const show = included.has(o.id),
          selected = picks.has(o.id)
        const label = esc(name(o))
        return `<div class="stLayer${selected ? ' active' : ''}${show ? '' : ' stOmit'}">
       <button data-choose="${o.id}" aria-pressed="${selected}" title="${label}">${ico({ text: 'type', image: 'image', icon: 'shapes', chart: 'chart-line', arrow: 'move-up-right', ellipse: 'circle', rect: 'square' }[o.kind] || 'box')}<span class="clip">${label}</span></button>
       <button data-eye="${o.id}" title="${show ? 'Hide' : 'Show'} in this step" aria-label="${show ? 'Hide' : 'Show'} ${label} in this step">${ico(show ? 'eye' : 'eye-off')}</button></div>`
      }
      return `<div class="stSub">${esc(s.name)}</div>
       ${line(button('includeAll', 'eye', 'All', 'border'), button('only', 'scan', 'Only selected', 'border'))}
       <input class="stFilter" data-field="search" aria-label="Filter layers" placeholder="Find a layer…" value="${esc(lastPick)}">
       <div id="stLayers">${rows.map(row).join('') || tip('No matching layers.')}</div>
       ${picks.size ? line(button('include', 'eye', 'Show', 'border'), button('exclude', 'eye-off', 'Hide', 'border')) : ''}
       ${
         !o
           ? tip(
               'Select a layer to edit its position here. Use Shift, Option/Alt or ⌘/Ctrl to select more than one. The eye controls visibility for this step.',
             )
           : `<h3 class="clip" title="${esc(name(o))}">${active.length > 1 ? active.length + ' layers' : esc(name(o))}</h3>
          ${
            movable.length
              ? line(
                  number('dx', 'Move X (px)', p.dx, -50000, 50000, 0.1),
                  number('dy', 'Move Y (px)', p.dy, -50000, 50000, 0.1),
                ) +
                line(
                  number('scale', 'Scale (%)', 100 * p.scale, 5, 1000, 1),
                  number('angle', 'Rotate (°)', p.angle, -1080, 1080, 0.5),
                )
              : tip('Move the linked objects to position this connector.')
          }
          ${waypoint(s, movable)}
          ${number('opacity', 'Opacity (%)', 100 * p.opacity, 0, 100)}
          ${active.every((k) => S.drawable(byId.get(k))) ? number('drawTo', 'Drawn length (%)', p.drawTo * 100, 0, 100, 1) + tip(o.chart ? 'Reveal marks along the X axis. This crops the drawing, leaving the full dataset in the project.' : 'Reveal the path from the start without trimming the original.') : ''}
          ${button('reset', 'rotate-ccw', 'Reset for this step', 'border wide')}
         `
       }`
    }
    function videoControls() {
      const viewport = previewView()
      const aspect = select(
        'videoFrame',
        'Frame',
        {
          page: 'Match artboard',
          wide: 'Widescreen · 16∶9',
          classic: 'Classic · 4∶3',
          square: 'Square · 1∶1',
          portrait: 'Portrait · 9∶16',
        },
        out.videoFrame,
      )
      if (!viewport) return aspect
      const crop = out.videoFit === 'crop'
      const fit = select('videoFit', 'Artwork', { fit: 'Fit all', crop: 'Fill and crop' }, out.videoFit)
      const position = viewport.axis
        ? `<label class="stVideoRange"><span>${viewport.axis === 'x' ? 'Left' : 'Top'}<strong>${crop ? 'Crop' : 'Placement'}</strong>${viewport.axis === 'x' ? 'Right' : 'Bottom'}</span><input type="range" min="0" max="100" step="1" value="${out.videoPosition}" aria-label="Frame position" data-field="videoPosition"/></label>`
        : ''
      return (
        aspect +
        fit +
        position +
        (crop && viewport.axis
          ? tip('Check all steps for cropped labels or data. The artboard stays intact.')
          : '')
      )
    }
    function exportForm() {
      const animating = S.formats.includes(out.format)
      let details = '',
        problem = ''
      if (animating)
        try {
          const { encodedWidth, encodedHeight, list } = S.limits(page(), out)
          details =
            encodedWidth +
            ' × ' +
            encodedHeight +
            ' px · ' +
            list.length +
            ' frames · ' +
            sec(plan.durationMs)
        } catch (e) {
          problem = e.message
        }
      return `<div class="stSub">Export ${list().length} ${list().length === 1 ? 'step' : 'steps'}</div>
       ${select('format', 'File type', formats, out.format)}
       ${tip(help[out.format])}
       ${out.format === 'mp4' ? videoControls() : ''}
       ${
         animating
           ? line(
               number('width', 'Width (px)', out.width, 32, 4096),
               number('fps', 'Frames/s', out.fps, 1, 30),
             ) +
             (out.format === 'mp4'
               ? select(
                   'videoQuality',
                   'Video quality',
                   { compact: 'Smaller file', standard: 'Standard', high: 'High detail' },
                   out.videoQuality,
                 )
               : check('repeat', 'Repeat animation', out.repeat) +
                 (out.format !== 'gif'
                   ? check('transparent', 'Transparent background', out.transparent)
                   : '')) +
             tip('Frame rate controls transition smoothness. Each hold uses a single frame.') +
             (problem ? `<p class="stError">${esc(problem)}</p>` : `<span class="stSub">${details}</span>`)
           : out.format === 'pptx'
             ? check('editableCharts', 'Use editable charts', out.editableCharts) +
               tip('Editable charts include the numbers behind each series.')
             : ''
       }
       ${button('download', 'download', 'Export ' + ({ apng: 'APNG' }[out.format] || out.format.toUpperCase()), 'primary wide')}
       ${tip('Export uses the preview. Choose Apply steps to keep it in your project.')}
       ${button('stepBack', 'arrow-left', 'Back to step', 'wide')}`
    }
    function form() {
      if (!step()) tab = 'auto'
      if (tab === 'turntable' && !step()?.turntable) tab = 'step'
      const old = side.scrollTop,
        top = q('#stLayers')?.scrollTop || 0
      for (const k of ['step', 'layers', 'export', 'auto'])
        btn(k).classList.toggle('active', tab === k || (k === 'step' && tab === 'turntable'))
      side.innerHTML =
        tab === 'auto'
          ? autoForm()
          : tab === 'layers'
            ? layerForm(step())
            : tab === 'export'
              ? exportForm()
              : tab === 'turntable'
                ? spin.fields()
                : stepForm(step())
      if (tab === activeTab) side.scrollTop = old
      else side.scrollTop = 0
      if (tab === 'export' || activeTab === 'export') {
        fit()
        if (lastFrame) draw(lastFrame)
      }
      activeTab = tab
      if (q('#stLayers')) q('#stLayers').scrollTop = top
      btn('apply').disabled = onPath() || (!steps && !initial)
      if (btn('build')) btn('build').disabled = !!side.querySelector('.stError')
      if (btn('only')) btn('only').disabled = !picks.size
      if (btn('download')) btn('download').disabled = !!side.querySelector('.stError')
      if (btn('timing')) btn('timing').disabled = list().length < 2
      if (btn('preview')) btn('preview').disabled = !animated()
      iconify(side)
      selection()
    }

    function pick(id, additive) {
      lastPick = ''
      if (!additive) picks.clear()
      if (id) picks.has(id) ? picks.delete(id) : picks.add(id)
      tab = 'layers'
      form()
      q('#stLayers .active')?.scrollIntoView({ block: 'nearest' })
    }
    function poseIds(moving) {
      return [...picks].filter((k) => step().layers.includes(k) && (!moving || !S.connected(byId.get(k))))
    }
    function poseDelta(targets, dx, dy) {
      const old = step(),
        map = new Map((old.poses || []).map((p) => [p.layer, p]))
      for (const id of targets) {
        const p = map.get(id) || { layer: id }
        map.set(id, { ...p, dx: (p.dx || 0) + dx, dy: (p.dy || 0) + dy })
      }
      return S.validate(
        list().map((s) => (s === old ? { ...s, poses: [...map.values()] } : s)),
        d.things,
      )
    }
    function shiftBy(dx, dy) {
      const targets = poseIds(true)
      if (!targets.length) return
      set(poseDelta(targets, dx, dy))
    }
    const modified = (e) => e.metaKey || e.ctrlKey || e.shiftKey || e.altKey
    function point(e) {
      const box = paper.getBoundingClientRect()
      return [((e.clientX - box.x) * d.w) / box.width, ((e.clientY - box.y) * d.h) / box.height]
    }
    paper.onpointerdown = (e) => {
      if (e.button !== 0 || work) return
      if (onPath()) {
        const marker = e.target.closest('[data-marker]')?.dataset.marker
        if (!marker) return
        e.preventDefault()
        drag = { marker, id: e.pointerId, initial: auto[marker] }
        paper.setPointerCapture(e.pointerId)
        return
      }
      if (!step()) return
      if (player) {
        go(Math.min(at + 1, list().length - 1))
        return
      }
      if (playing) {
        pause()
        return
      }
      if (previewView()) return
      const [x, y] = point(e)
      const hit = lastFrame.things
        .slice()
        .reverse()
        .find((o) => {
          if (!S.visible(o)) return false
          const b = G.bounds(o)
          return x >= b.x - 2 && x <= b.x + b.w + 2 && y >= b.y - 2 && y <= b.y + b.h + 2
        })
      if (!hit) {
        pick(null, false)
        return
      }
      if (tab !== 'layers' || modified(e) || !picks.has(hit.id)) pick(hit.id, modified(e))
      if (!picks.has(hit.id)) return
      const targets = poseIds(true)
      if (!targets.length) return
      e.preventDefault()
      paper.setPointerCapture(e.pointerId)
      drag = { x, y, targets, id: e.pointerId }
    }
    paper.onpointermove = (e) => {
      if (!drag || drag.id !== e.pointerId) return
      const [x, y] = point(e)
      if (drag.marker) {
        const at = S.path.project(guideLayer(), x, y)
        if (at != null) {
          auto[drag.marker] = Math.round(at * 1000) / 10
          fieldNode(drag.marker).value = auto[drag.marker]
          selection()
        }
        return
      }
      let dx = Math.round(x - drag.x),
        dy = Math.round(y - drag.y)
      if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0)
      if (!drag.next && Math.hypot(dx, dy) < 2) return
      try {
        drag.next = poseDelta(drag.targets, dx, dy)
        draw(S.frame({ ...d, storyboard: drag.next }, at, 1, S.planeAt(plan.steps[at], time)))
        status('Move ' + dx + ' px across · ' + dy + ' px down in this step')
      } catch (e) {
        fail(e)
      }
    }
    paper.onpointerup = (e) => {
      if (!drag || drag.id !== e.pointerId) return
      if (drag.marker) {
        drag = null
        form()
        return
      }
      const { next } = drag
      drag = null
      if (next) set(next)
    }
    paper.onlostpointercapture = paper.onpointercancel = () => {
      if (drag) {
        if (drag.marker) {
          auto[drag.marker] = drag.initial
          form()
        }
        drag = null
        renderStep()
      }
    }
    let from
    strip.ondragstart = (e) => {
      const node = e.target.closest('[data-go]')
      if (!node || work || playing) {
        e.preventDefault()
        return
      }
      from = Number(node.dataset.go)
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/plain', node.getAttribute('title'))
    }
    strip.ondragover = (e) => {
      if (from == null) return
      e.preventDefault()
      strip.querySelector('.stTarget')?.classList.remove('stTarget')
      e.target.closest('[data-go]')?.classList.add('stTarget')
    }
    strip.ondragend = () => {
      from = null
      strip.querySelector('.stTarget')?.classList.remove('stTarget')
    }
    strip.ondrop = (e) => {
      e.preventDefault()
      const node = e.target.closest('[data-go]')
      if (node && from != null) {
        const i = +node.dataset.go
        if (i !== from) edit('reorder', { step: from + 1, at: i }, [], i)
      }
      strip.ondragend()
    }
    side.onfocusin = () => {
      if (playing) pause()
    }
    side.oninput = (e) => {
      if (e.target.dataset.field === 'videoPosition') {
        out.videoPosition = e.target.valueAsNumber
        if (lastFrame) draw(lastFrame)
        return
      }
      if (e.target.dataset.field === 'search') {
        const caret = e.target.selectionStart
        lastPick = e.target.value
        form()
        fieldNode('search').focus()
        fieldNode('search').setSelectionRange(caret, caret)
      }
    }
    side.onchange = (e) => {
      const el = e.target,
        k = el.dataset.field
      if (!k || k === 'search' || k === 'videoPosition') return
      pause()
      const v = el.type === 'checkbox' ? el.checked : el.type === 'number' ? el.valueAsNumber : el.value
      try {
        if (el.type === 'number' && (!Number.isFinite(v) || v < +el.min || v > +el.max))
          throw Error('Use a number from ' + el.min + ' to ' + el.max + '.')
        if (tab === 'turntable' && k.startsWith('spin-')) return spin.change(k, v)
        if (tab === 'export') {
          if ((k === 'width' || k === 'fps') && !Number.isInteger(v)) throw Error('Use a whole number.')
          out[k] = v
          if (k === 'videoFrame') {
            out.videoPosition = 50
            if (v === 'page') out.videoFit = 'fit'
            const suggested = {
              wide: 1280,
              classic: 1024,
              square: 1080,
              portrait: 720,
              page: Math.min(1000, Math.round(d.w)),
            }[v]
            out.width = suggested
            try {
              out.width = Math.min(suggested, S.limits(page(), { ...out, width: undefined }).recommended)
            } catch {
              // The export panel explains when the frame count is too high.
            }
          }
          if (k === 'format' && (v === 'gif' || v === 'mp4')) out.transparent = false
          form()
          return
        }
        if (tab === 'auto') {
          auto[k] = k === 'count' ? (v === 'auto' ? 0 : Number(v.slice(1))) : v
          if (k === 'order' || k === 'scope' || k === 'mode') auto.count = 0
          if (k === 'scope' && v === 'page' && ['selection', 'first'].includes(auto.order))
            auto.order = 'smart'
          form()
          return
        }
        if (k === 'pathAt' || k === 'pathFace') return adjustPath(k, v)
        if (S.poseFields.includes(k)) {
          edit(
            'pose',
            { [k]: ['scale', 'opacity', 'drawTo'].includes(k) ? v / 100 : v },
            poseIds(!['opacity', 'drawTo'].includes(k)),
            at,
            true,
          )
        } else {
          const opts =
            k === 'hold'
              ? { holdMs: Math.round(1000 * v) }
              : k === 'duration'
                ? { transitionMs: Math.round(1000 * v) }
                : { [k]: v }
          edit('update', opts, [], at, true)
          if (k === 'name') el.value = step().name
        }
      } catch (e) {
        fail(e)
        form()
      }
    }
    seek.oninput = () => {
      pause()
      range = ''
      try {
        seekTo(+seek.value)
        form()
      } catch (e) {
        fail(e)
      }
    }
    async function publish() {
      if (work) return
      const controller = new AbortController()
      work = controller
      pause()
      const format = out.format
      const disabled = [...root.querySelectorAll('button:enabled,input:enabled,select:enabled')].filter(
        (n) => n !== btn('cancelWork'),
      )
      disabled.forEach((n) => (n.disabled = true))
      btn('cancelWork').hidden = false
      function progress(i, n) {
        if (controller.signal.aborted) throw Error('Export stopped.')
        status(
          i === n ? 'Encoding ' + format.toUpperCase() + '…' : 'Preparing ' + (i + 1) + ' of ' + n + '…',
        )
      }
      try {
        status('Preparing export…')
        if (S.formats.includes(format)) {
          const result = await S.render(
            page(),
            format === 'mp4' ? { ...out, repeat: false } : { ...out, videoQuality: undefined },
            async (p, opts) => {
              const c = await artBitmap(p, opts.width, opts.transparent)
              return { width: c.width, height: c.height, bytes: c.toDataURL('image/png').split(',')[1] }
            },
            (input) => LabUI.request('figure_playback', input, controller.signal),
            progress,
          )
          if (controller.signal.aborted) return
          const file = result.file
          LabUI.binary(file.bytes, file.type, file.ext, d.name)
          status('Exported ' + result.frames + ' frames · ' + sec(result.durationMs))
        } else {
          const press = await publication()
          const result = await press.publish(page(), {
            format,
            storyboard: true,
            progress,
            ...(format === 'pptx' ? { editableCharts: out.editableCharts } : {}),
            ...(format === 'zip' ? { assets: 'both' } : {}),
          })
          if (controller.signal.aborted) return
          download(result.data, result.mimeType, format, d.name)
          status(
            'Exported ' +
              result.report.pages +
              ' steps' +
              (result.report.chartPictures
                ? ' · ' + result.report.chartPictures + ' graphs saved as pictures'
                : ''),
          )
        }
      } catch (e) {
        if (!controller.signal.aborted) fail(e)
      } finally {
        if (controller.signal.aborted) status('Export stopped.')
        work = null
        btn('cancelWork').hidden = true
        disabled.forEach((n) => (n.disabled = false))
      }
    }

    root.onclick = (e) => {
      const node = e.target.closest('button')
      if (!node || node.disabled) return
      const { st: k, choose, eye, go: index } = node.dataset
      if (work) {
        if (k === 'cancelWork') work.abort()
        return
      }
      if (index != null) return go(+index)
      if (k === 'play') return play()
      if (k === 'exit') return setPlayer(false)
      if (!k && !choose && !eye) return
      pause()
      if (choose) return pick(choose, modified(e))
      if (eye) return edit(step().layers.includes(eye) ? 'exclude' : 'include', {}, [eye])
      try {
        if (k === 'apply') save()
        if (k === 'cancel' || k === 'close') root.close()
        if (k === 'present') setPlayer(true)
        if (k === 'undo') restore(back, ahead)
        if (k === 'redo') restore(ahead, back)
        if (k === 'start') go(0)
        if (k === 'prev') go(at - 1)
        if (k === 'next') go(at + 1)
        if (k === 'stopMovie') return edit('stopMovie')
        if (k === 'stopTurntable') {
          tab = 'step'
          return edit('stopTurntable')
        }
        if (k?.startsWith('spin-')) return spin.change(k)
        if (k === 'turntable') {
          if (step()?.turntable) {
            tab = 'turntable'
            form()
            return
          }
          const pinned = picks.size ? objects.filter((o) => picks.has(o.id)) : selected
          const targets = pinned.some(Turntable.source)
            ? pinned
            : [
                objects.find((o) => step().layers.includes(o.id) && Turntable.source(o)) ||
                  objects.find(Turntable.source),
              ]
          const turn = TurntableUI.defaultEntry(targets, plan.steps[at]?.movie?.count)
          const candidate = page()
          S.edit(candidate, [], { action: 'turntable', step: at + 1, turntable: turn })
          S.frame(candidate, at, 1, 0)
          S.frame(candidate, at, 1, turn.frames - 1)
          out.format = 'mp4'
          tab = 'turntable'
          set(candidate.storyboard)
          return
        }
        if (k === 'movie') {
          return MovieUI.open({
            page: page(),
            step: step().id,
            selection: picks.size ? [...picks] : selected.map((o) => o.id),
            alive: () => root.open,
            apply: (result) => {
              const previous = state()
              d.things = result.page.things
              if (result.step) out.format = 'mp4'
              set(
                result.page.storyboard,
                result.index ?? at,
                previous,
                result.step
                  ? 'Playback ready. Apply steps to save.'
                  : 'Stored frames removed in this preview.',
              )
            },
          })
        }
        if (k === 'preview') {
          const i = at === 0 && !step()?.movie && !step()?.turntable ? 1 : at
          const s = plan.steps[i]
          if (!s) return
          time = Math.max(0, s.startMs - 350)
          range = ''
          play(s.movie || s.turntable ? s.endMs : Math.min(plan.durationMs, s.atMs + 700))
        }
        if (['auto', 'step', 'layers', 'export', 'layersOpen', 'stepBack'].includes(k)) {
          if (!step() && k !== 'auto') return
          tab = k === 'layersOpen' ? 'layers' : k === 'stepBack' ? 'step' : k
          if (tab === 'export' && !animated()) out.format = 'pdf'
          form()
          status(tab === 'export' ? 'Export uses your current preview.' : undefined)
        }
        if (k === 'build') {
          const next = getAuto()
          tab = 'step'
          if (auto.mode === 'path') {
            const previous = state()
            picks = new Set(selected.filter((o) => o !== guideLayer()).map((o) => o.id))
            set(
              next,
              next.length - 1,
              previous,
              'Choose Preview to watch the movement. Edit the position along the path under Layers.',
            )
          } else set(next, auto.append ? list().length : 0)
        }
        if (k === 'unfollow') edit('pose', { track: null }, poseIds(true))
        if (k === 'add') edit('add', { at: steps ? at + 1 : 0 }, [], steps ? at + 1 : 0)
        if (k === 'remove') edit('remove')
        if (k === 'duplicate') edit('duplicate', {}, [], at + 1)
        if (k === 'clear') edit('clear')
        if (k === 'earlier' || k === 'later') {
          const i = at + (k === 'earlier' ? -1 : 1)
          edit('reorder', { at: i }, [], i)
        }
        if (k.startsWith('fx-')) edit('update', { transition: k.slice(3) })
        if (k === 'timing') {
          const { holdMs, transition, transitionMs, ease, direction, travel } = step()
          edit('update', {
            all: true,
            holdMs,
            transition,
            transitionMs,
            ease,
            direction: direction ?? null,
            travel: travel || 0,
          })
          status('Timing and transition applied to all steps.')
        }
        if (k === 'includeAll')
          edit(
            'include',
            {},
            objects.map((o) => o.id),
          )
        if (k === 'addSelection')
          edit(
            'include',
            {},
            selected.map((o) => o.id),
          )
        if (['only', 'include', 'exclude', 'reset'].includes(k))
          edit(k, {}, k === 'reset' ? poseIds(false) : [...picks])
        if (k === 'download') publish()
      } catch (e) {
        fail(e)
      }
    }
    root.onkeydown = (e) => {
      e.stopPropagation()
      if (work) return
      if (e.target.matches('input:not([type="range"]),input[data-field="videoPosition"],select')) {
        if (e.key === 'Enter') {
          e.preventDefault()
          e.target.blur()
        }
        return
      }
      if (e.key === 'Escape') return
      const key = e.key.toLowerCase()
      const modifier = e.ctrlKey || e.metaKey
      if (modifier && key === 'z' && !player) {
        e.preventDefault()
        return e.shiftKey ? restore(ahead, back) : restore(back, ahead)
      }
      if (e.key === ' ' && !e.target.matches('button:focus:not([data-st=play])')) {
        e.preventDefault()
        return play()
      }
      if (e.target === seek) return
      if (!player && !playing && tab === 'layers' && step() && picks.size && e.key.startsWith('Arrow')) {
        const shift = e.shiftKey ? 10 : 1
        const delta = {
          ArrowLeft: [-shift, 0],
          ArrowRight: [shift, 0],
          ArrowUp: [0, -shift],
          ArrowDown: [0, shift],
        }[e.key]
        if (delta) {
          e.preventDefault()
          try {
            shiftBy(...delta)
          } catch (e) {
            fail(e)
          }
          return
        }
      }
      if (['ArrowRight', 'ArrowLeft', 'Home', 'End', 'PageDown', 'PageUp'].includes(e.key)) {
        e.preventDefault()
        go(
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? list().length - 1
              : at + (['ArrowRight', 'PageDown'].includes(e.key) ? 1 : -1),
        )
      }
    }
    root.oncancel = (e) => {
      if (work || player || playing) {
        e.preventDefault()
        if (work) work.abort()
        else if (player) setPlayer(false)
        else pause()
      }
    }
    const exitFull = () => {
      if (!document.fullscreenElement && player) setPlayer(false)
    }
    document.addEventListener('fullscreenchange', exitFull)
    root.onclose = () => {
      work?.abort()
      cancelAnimationFrame(animationId)
      resize.disconnect()
      disposeThumbs()
      document.removeEventListener('fullscreenchange', exitFull)
      root.remove()
    }
    root.showModal()
    iconify(root)
    fit()
    refresh(
      insert
        ? insert.info.note + ' Insert with steps adds the drawing and animation together.'
        : options.motion
          ? 'Choose a path and drag the handles. Build the steps to preview your motion.'
          : options.fromSelection
            ? initial
              ? 'Two proposed steps follow your existing sequence. Undo or Cancel keeps the original steps.'
              : 'Two proposed steps. Choose a transition or use Preview to try it.'
            : initial && !options.steps
              ? ''
              : list().length + ' proposed steps. Review the sequence, then apply to keep it.',
    )
    if (options.present) {
      setPlayer(true)
      if (options.autoplay) play()
    }
  }
  return { open }
})()
acts.figureSteps = () => StoryUI.open()
acts.turntable = () => StoryUI.open({ turntable: true })
acts.animateSelection = () => StoryUI.open({ fromSelection: true })
acts.followPath = () => StoryUI.open({ motion: true })
