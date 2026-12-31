// Play one axis or create a panel grid. Only "Use" changes the image recipe.
function sequenceDialog(ui, { image, recipe, run, apply, place, name, axis, player = false }) {
  const { button: b, field: f, both, help, toggle, binary } = LabUI
  const allowed = [
    ['t', 'Time'],
    ['z', 'Z slices'],
    ['c', 'Channels'],
  ].filter(([k]) => image.shape[k] > 1)
  if (!allowed.length) throw Error('Choose an image with more than one channel, slice or time point.')
  const previous = recipe.presentation || {}
  const initial = axis || previous.axis
  let key = allowed.find(([k]) => k === initial)?.[0] || allowed[0][0]
  const sources = { ...previous }
  const defaultEnd = (k) => image.shape[k] - 1
  const defaults = (k) => ({
    axis: k,
    first: 0,
    last: defaultEnd(k),
    step: Math.ceil(image.shape[k] / (k === 'c' ? 239 : 120)),
    fps: 6,
    merge: true,
    mono: false,
    reverse: false,
    columns: 0,
    gap: 6,
    width: 0,
    labels: player ? 'none' : 'margin',
    background: '#ffffff',
    units: true,
    prefix: '',
    fontSize: Math.max(10, Math.min(96, Math.round(image.shape.x * 0.05))),
    repeat: true,
  })
  const config = { ...defaults(key), ...(previous.axis === key ? previous : {}) }
  if (player) config.labels = 'none'
  const state = {
    data: null,
    seq: 0,
    page: Math.min(image.display[key], config.last),
    playing: player,
    loading: false,
    timer: null,
    playTimer: null,
    previous: player ? 'margin' : 'none',
  }
  let mode = player ? 'player' : 'sheet'
  const attr = (k) => 'series.' + k
  const field = (k, title, type = 'number', opts = {}) => f(attr(k), title, config[k], type, opts)
  const check = (k, title) => field(k, title, 'check')
  const pick = (k, title, choices) => field(k, title, 'select', { choices })
  const input = (k, title, min, max) => field(k, title, 'number', { min, max, step: 1 })
  const direction = () =>
    '<div class="lab-row il-sequence-top">' +
    toggle(
      'seqMode:',
      [
        ['sheet', 'Panels', 'layout-grid'],
        ['player', 'Playback', 'play'],
      ],
      mode,
    ) +
    '<div class="spacer"></div><select aria-label="Sequence axis" data-bind="series.axis">' +
    LabUI.options(allowed, key) +
    '</select></div>'
  function range() {
    const n = image.shape[key]
    return (
      '<div class="il-sequence-range">' +
      ['first', 'last']
        .map((k, i) =>
          f(attr(k), i ? 'End' : 'Start', config[k] + 1, 'number', { min: 1, max: n, step: 1 }),
        )
        .join('') +
      input('step', 'Every', 1, n) +
      '</div>'
    )
  }
  function controls() {
    const layout = mode === 'sheet'
    const left = layout
      ? both(input('columns', 'Columns · 0 auto', 0, 100), input('gap', 'Gap (px)', 0, 256))
      : both(field('fps', 'Frames/s', 'number', { min: 0.1, max: 50 }), check('repeat', 'Loop'))
    return (
      direction() +
      range() +
      left +
      (key === 'c'
        ? both(check('merge', 'Add merge'), check('mono', 'Grayscale'))
        : both(check('units', 'Use units'), check('reverse', 'Reverse'))) +
      pick('labels', 'Labels', [
        ['margin', 'Above each panel'],
        ['overlay', 'Over the image'],
        ['none', 'Hide labels'],
      ]) +
      both(input('fontSize', 'Label size (px)', 6, 360), field('background', 'Page', 'color')) +
      '<details><summary>More options</summary><div>' +
      input('width', 'Panel width · 0 for original', 0, Math.min(8192, image.shape.x)) +
      field('prefix', 'Label prefix', 'text', { maxlength: 50 }) +
      (key === 'z' || key === 't'
        ? field(
            key === 'z' ? 'zOrigin' : 'timeOrigin',
            key === 'z' ? 'Z origin' : 'Time origin',
            'number',
            { min: -1e9, max: 1e9 },
          )
        : check('reverse', 'Reverse order')) +
      help(
        'Set image calibration under Display. Labels use the original slice or frame number when units are off.',
      ) +
      '</div></details>'
    )
  }
  ui.overlay(
    'Panels & playback',
    '<div class="il-sequence"><div class="il-sequence-main"><div class="il-sequence-screen"><img alt="Sequence preview" hidden><span role="status">Rendering preview…</span></div><div class="il-sequence-transport lab-row"></div><div class="il-sequence-info"></div></div><div class="il-sequence-settings">' +
      controls() +
      '</div></div><div class="il-sequence-download lab-row"></div>',
    'Use panel grid',
    async () => {
      if (state.loading || !state.data) return false
      const selected = mode === 'player' ? state.data.sequence.indices[state.page] : undefined
      if (selected === null)
        throw Error('Choose an individual channel to make it active, or use Panels to place the merge.')
      return apply({ ...config }, selected)
    },
    'check',
  )
  const layer = ui.query('#labOverlay'),
    root = layer.querySelector('.lab-pop')
  const q = (selector) => root.querySelector(selector)
  const screen = q('.il-sequence-screen'),
    imageTag = screen.querySelector('img'),
    notice = screen.querySelector('span')
  const slider = q('.il-sequence-transport'),
    info = q('.il-sequence-info'),
    settings = q('.il-sequence-settings')
  const accept = q('[type=submit]'),
    err = q('.lab-error')
  const open = () => ui.alive() && root.isConnected
  let req
  function labels() {
    const row = q('.il-sequence-download')
    row.innerHTML =
      '<select aria-label="Sequence export" data-bind="series.format">' +
      LabUI.options(
        mode === 'sheet'
          ? [['sheet', 'Panel grid · PNG']]
          : [
              ['apng', 'Animated PNG'],
              ['webp', 'Animated WebP'],
              ['gif', 'GIF · 256 colors'],
              ['frames', 'PNG sequence · ZIP'],
            ],
      ) +
      '</select>' +
      b('seriesExport', 'download', 'Save file', 'Export without changing the image', 'border') +
      '<div class="spacer"></div>' +
      (mode==='player'&&place?b('seriesPlace','film','Play in figure','Add the sequence to your figure with graphs and labels','border'):'') +
      (recipe.presentation ? b('seriesRemove', 'x', 'Remove grid', 'Return to a single image') : '')
    accept.innerHTML = ico('check') + (mode === 'sheet' ? 'Use panel grid' : 'Use this frame')
    icons()
  }
  function status() {
    const s = state.data?.sequence
    if (!s) return
    if (mode === 'player') {
      const k = state.page
      imageTag.src = s.frames[k]
      slider.querySelector('input').value = k
      slider.querySelector('output').value = k + 1 + ' / ' + s.frames.length
      info.textContent = s.labels[k] + ' · ' + config.fps + ' fps'
      accept.disabled = s.indices[k] == null
    } else {
      imageTag.src = state.data.preview
      info.textContent = s.columns + ' × ' + s.rows + ' panels · ' + s.size.join(' × ') + ' px'
    }
  }
  function step() {
    clearTimeout(state.playTimer)
    if (!open() || !state.playing || mode !== 'player' || !state.data || state.loading) return
    state.playTimer = setTimeout(() => {
      if (!open() || !state.playing || !state.data) return
      const length = state.data.sequence.frames.length
      if (!config.repeat && state.page + 1 >= length) return pause(true)
      state.page = (state.page + 1) % length
      status()
      step()
    }, 1000 / config.fps)
  }
  function pause(stop) {
    clearTimeout(state.playTimer)
    state.playing = !stop
    const btn = slider.querySelector('button')
    if (!btn) return
    btn.innerHTML = ico(stop ? 'play' : 'pause')
    btn.title = stop ? 'Play' : 'Pause'
    btn.setAttribute('aria-label', btn.title)
    icons()
    if (!stop) {
      if (state.page + 1 === state.data.sequence.frames.length) {
        state.page = 0
        status()
      }
      step()
    }
  }
  function loading(active) {
    state.loading = active
    accept.disabled = active || !state.data
    q('[data-cmd=seriesExport]').disabled = active || !state.data
  }
  function refresh(delay = 140) {
    clearTimeout(state.timer)
    clearTimeout(state.playTimer)
    const n = ++state.seq
    if (req) req.abort()
    req = new AbortController()
    err.textContent = ''
    loading(true)
    notice.hidden = false
    notice.textContent = 'Rendering preview…'
    slider.hidden = true
    info.textContent = ''
    state.data = null
    state.timer = setTimeout(async () => {
      if (!open()) return
      try {
        const data = await run(
          {
            export: mode,
            sequence: { ...config },
            maxSide: mode === 'sheet' ? 1260 : 820,
            returnPreview: false,
            includeRegions: false,
          },
          req.signal,
        )
        if (!open() || n !== state.seq) return
        state.data = data
        notice.hidden = true
        imageTag.hidden = false
        if (mode === 'player') {
          slider.hidden = false
          const length = data.sequence.frames.length
          state.page = Math.max(0, Math.min(length - 1, state.page))
          slider.innerHTML =
            b('seqPlay', 'play', '', 'Play') +
            '<input type="range" min="0" max="' +
            (length - 1) +
            '" step="1" aria-label="Playback position"><output></output>'
          slider.querySelector('input').oninput = (e) => {
            pause(true)
            state.page = +e.target.value
            status()
          }
        }
        loading(false)
        status()
        if (mode === 'player') pause(!state.playing)
      } catch (e) {
        if (!open() || n !== state.seq) return
        loading(false)
        err.textContent = e.message
        imageTag.hidden = true
        notice.textContent = 'Check the sequence settings'
      }
    }, delay)
  }
  function change(e) {
    const target = e.target
    e.stopPropagation()
    const bind = target.dataset.bind
    if (!bind || !bind.startsWith('series.')) return
    const k = bind.split('.')[1]
    if (k === 'format') return
    let value =
      target.type === 'checkbox'
        ? target.checked
        : target.type === 'number'
          ? Number(target.value)
          : target.value
    if (k === 'first' || k === 'last') value -= 1
    if (k === 'axis') {
      key = value
      const next = defaults(key)
      Object.assign(config, { axis: key, first: 0, last: next.last, step: next.step })
      if (sources.axis === key) Object.assign(config, sources)
      state.page = 0
      settings.innerHTML = controls()
      icons()
    } else if (config[k] === value) return
    else config[k] = value
    if ((k === 'fps' || k === 'repeat') && state.data && !state.loading) {
      if (config.fps >= 0.1 && config.fps <= 50) {
        status()
        step()
      }
      return
    }
    refresh()
  }
  for (const name of ['change', 'input']) root.addEventListener(name, change)
  root.addEventListener('keydown', (e) => {
    if (
      e.key === ' ' &&
      mode === 'player' &&
      state.data &&
      !e.target.matches('input,button,select,textarea')
    ) {
      e.preventDefault()
      pause(state.playing)
    }
  })
  root.addEventListener('click', async (e) => {
    const button = e.target.closest('[data-cmd]')
    if (!button || button.dataset.cmd === 'dismiss') return
    e.stopPropagation()
    const [cmd, arg] = button.dataset.cmd.split(':')
    if (cmd === 'seqMode' && mode !== arg) {
      const prev = config.labels
      config.labels = state.previous
      state.previous = prev
      mode = arg
      state.playing = mode === 'player'
      state.page = 0
      labels()
      settings.innerHTML = controls()
      icons()
      refresh(0)
    }
    if (cmd === 'seqPlay' && state.data) pause(state.playing)
    if(cmd==='seriesPlace'&&place&&!state.loading&&state.data){
      pause(true)
      button.disabled=true
      err.textContent=''
      try{
        const {axis,first,last,step,merge,mono,units,labels,prefix,timeOrigin,zOrigin,fontSize,background}=config
        const options=Object.fromEntries(Object.entries({axis,first,last,step,merge,mono,units,labels:labels==='margin'?'overlay':labels,prefix,timeOrigin,zOrigin,fontSize,...(labels!=='none'?{background}:{})}).filter(([,v])=>v!=null))
        await place(options,config.fps,config.reverse)
      }catch(error){if(open())err.textContent=error.message}
      finally{if(open())button.disabled=false}
    }
    if (cmd === 'seriesRemove') {
      try {
        if ((await apply(null)) !== false && open()) ui.dismiss()
      } catch (e) {
        err.textContent = e.message
      }
    }
    if (cmd === 'seriesExport') {
      pause(true)
      const format = q('[data-bind="series.format"]').value
      const version = state.seq
      try {
        err.textContent = ''
        loading(true)
        notice.textContent = 'Preparing file…'
        notice.hidden = false
        const data = await run(
          { export: format, sequence: { ...config }, returnPreview: false, includeRegions: false },
          req.signal,
        )
        if (!open() || version !== state.seq) return
        if (format === 'sheet') binary(data.preview.split(',')[1], 'image/png', 'png', name + ' panels')
        else binary(data.file.bytes, data.file.type, data.file.ext, name + ' sequence')
      } catch (e) {
        if (version === state.seq) err.textContent = e.message
      } finally {
        if (open() && version === state.seq) {
          loading(false)
          notice.hidden = true
          status()
        }
      }
    }
  })
  // Dismissing a preview must stop timers and cancel work in the private worker.
  const alive = new MutationObserver(() => {
    if (!open()) {
      clearTimeout(state.timer)
      clearTimeout(state.playTimer)
      alive.disconnect()
      req?.abort()
    }
  })
  alive.observe(ui.root, { childList: true, subtree: true })
  labels()
  refresh(0)
}
