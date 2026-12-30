// Work on a private draft. Applying a change (including separating a diagram)
// is a single editor operation, so the regular Undo history remains concise.
const DiagramUI = (() => {
  const M = Diagrams
  const button = (cmd, icon, text = '', tip = text, disabled = false, cls = '') =>
    '<button class="border ' +
    cls +
    '" type="button" data-dg="' +
    esc(cmd) +
    '" title="' +
    esc(tip) +
    '" aria-label="' +
    esc(tip) +
    '"' +
    (disabled ? ' disabled' : '') +
    '>' +
    (icon ? ico(icon) : '') +
    esc(text) +
    '</button>'
  const options = (value, entries) =>
    Object.entries(entries)
      .map(
        ([v, n]) =>
          '<option value="' +
          esc(v) +
          '"' +
          (v === String(value) ? ' selected' : '') +
          '>' +
          esc(n) +
          '</option>',
      )
      .join('')
  const pretty = (k) => k.charAt(0).toUpperCase() + k.slice(1)
  const select = (key, label, value, entries) =>
    '<label>' +
    esc(label) +
    '<select data-dg-key="' +
    key +
    '">' +
    options(
      value,
      Array.isArray(entries) ? Object.fromEntries(entries.map((k) => [k, pretty(k)])) : entries,
    ) +
    '</select></label>'
  const input = (key, label, v, type = 'text', attrs = '') =>
    '<label>' +
    esc(label) +
    '<input data-dg-key="' +
    key +
    '" type="' +
    type +
    '" ' +
    attrs +
    ' value="' +
    esc(v) +
    '"></label>'
  const toggle = (key, label, v) =>
    '<label class="dgCheck"><input data-dg-key="' +
    key +
    '" type="checkbox"' +
    (v ? ' checked' : '') +
    '>' +
    esc(label) +
    '</label>'
  const row = (...body) => '<div class="dgRow">' + body.join('') + '</div>'
  const hint = (text) => '<div class="dgHint">' + esc(text) + '</div>'
  const colors = (key, label, value) => input(key, label, value, 'color')
  const keySelect = (entries) => Object.fromEntries(entries.map((k) => [k.id, k.title]))
  const lineSamples = [
    'Prepare images | Choose a collection',
    'Check quality | Review labels',
    'Compare | Summarize groups',
  ]
  const sampleGraphs = {
    List: lineSamples.join('\n'),
    Flowchart: 'flowchart LR\nA[Data] --> B{Complete?}\nB -->|Yes| C[Analyze]\nB -->|No| D[Flag gaps]',
    Milestones:
      'Question | Outline | Jan\nReview | Discuss | Feb\nDraft | Design figures | Apr\nPublication | Release | May',
    Ranges:
      'Scope | | | | | 0 | 2\nAnalysis | | | | | 1 | 6\nDesign | | | | | 4 | 7\nRelease | | | | | 8 | 8',
  }
  function open(source, preset) {
    if (source && (!source.diagram || source.locked)) return toast('Select an unlocked diagram first.')
    let s = source ? structuredClone(source.diagram) : M.preset(preset),
      at = 0,
      to = '',
      tab = 'Step'
    let w = source?.w,
      h = source?.h,
      query = '',
      outline = '',
      selectedPreset = preset || (!source ? M.catalog()[0].id : '')
    const history = [],
      future = []
    let lastKey = '',
      sequence = 0,
      drag = null,
      saving = false
    const origin = doc
    const fit = () => {
      const r = engine.author.frame(doc, {}, ...M.dimensions(s))
      w = Math.max(16, Math.round(r.w))
      h = Math.max(16, Math.round(r.h))
    }
    if (!w || !h) fit()
    modal(
      source ? 'Edit diagram' : 'Smart diagrams',
      '<div class="dg"><section class="dgBody"><div id="dgTop"></div><div id="dgCanvas"></div><div id="dgLine"></div><div id="dgStrip" aria-label="Diagram steps"></div><div id="dgHint"></div></section><section class="dgSide"><div id="dgTabs"></div><div id="dgEditor"></div><div id="dgError" role="alert"></div></section></div>',
      source ? 'Apply diagram' : 'Insert diagram',
    )
    const root = $('#dialog .dg'),
      form = root.closest('form'),
      submit = form.querySelector('button.primary')
    const canvas = $('#dgCanvas'),
      editor = $('#dgEditor'),
      strip = $('#dgStrip'),
      error = $('#dgError'),
      top = $('#dgTop')
    const node = () => s.steps[at]
    const fail = (e) => {
      error.textContent = e.message.replace(/^Command \d+ · \w+ · /, '')
      submit.disabled = true
    }
    const clean = () => {
      if (!Number.isFinite(w) || !Number.isFinite(h) || Math.min(w, h) < 1 || Math.max(w, h) > 50000)
        throw Error('Choose a width and height from 1 to 50,000 px.')
      return M.validate(s, byId)
    }
    const snap = () => structuredClone({ s, w, h, at, to, selectedPreset })
    const save = (k = '') => {
      if (!k || k !== lastKey) {
        history.push(snap())
        if (history.length > 60) history.shift()
      }
      lastKey = k
      future.length = 0
      syncButtons()
    }
    function restore(from, into) {
      if (!from.length) return
      into.push(snap())
      ;({ s, w, h, at, to, selectedPreset } = from.pop())
      lastKey = ''
      render()
    }
    function syncButtons() {
      const b = (k) => top.querySelector('[data-dg="' + k + '"]')
      if (b('undo')) b('undo').disabled = !history.length
      if (b('redo')) b('redo').disabled = !future.length
    }
    function change(action, options = {}, next = at) {
      const value = M.edit(s, { action, ...options }, byId)
      save()
      s = value
      at = Math.max(0, Math.min(next, s.steps.length - 1))
      to = ''
      query = ''
      render()
    }
    const load = async (box) => {
      await Promise.all(
        [...box.querySelectorAll('img[data-dg-icon]')].map(async (el) => {
          try {
            const v = await loadIcon(el.dataset.dgIcon)
            if (el.isConnected) el.src = v
          } catch {
            el.alt = 'Unavailable'
          }
        }),
      )
    }
    function draw() {
      const tick = ++sequence
      try {
        const diagram = clean()
        const result = M.layout({ w, h, diagram }, byId)
        error.textContent = ''
        submit.disabled = saving || tab === 'Paste'
        const selected = result.nodes.find((v) => v.id === node().id)
        const border = Math.max(w, h) / 600
        const stage = () => {
          if (tick !== sequence || !root.isConnected) return
          const frame =
            '<rect class="dgSelected" x="' +
            (selected.x - border * 3) +
            '" y="' +
            (selected.y - border * 3) +
            '" rx="' +
            border * 7 +
            '" width="' +
            (selected.w + 6 * border) +
            '" height="' +
            (selected.h + 6 * border) +
            '"/>'
          canvas.innerHTML =
            '<svg class="dgDiagram" viewBox="0 0 ' +
            w +
            ' ' +
            h +
            '" width="100%" height="100%">' +
            result.things.map((o) => svgThing(o, false)).join('') +
            frame +
            result.nodes
              .map(
                (u) =>
                  '<rect class="dgHit" data-dg-step="' +
                  u.id +
                  '" x="' +
                  u.x +
                  '" y="' +
                  u.y +
                  '" width="' +
                  u.w +
                  '" height="' +
                  u.h +
                  '"><title>' +
                  esc(u.title) +
                  '</title></rect>',
              )
              .join('') +
            '</svg>'
        }
        const ids = diagram.icons
          ? [...new Set(diagram.steps.map((v) => v.icon).filter((k) => k && !art[k]))]
          : []
        if (ids.length)
          Promise.all(ids.map((k) => loadIcon(k)))
            .then(stage)
            .catch((e) => {
              if (sequence === tick) fail(e)
            })
        else stage()
        $('#dgHint').innerHTML = result.warnings.length
          ? '<span class="dgWarn">' + esc(result.warnings.join(' ')) + '</span>'
          : 'Select a step to edit it. Drag steps to change their order.'
      } catch (e) {
        fail(e)
      }
    }
    function head() {
      top.innerHTML =
        '<div class="dgPicker"><select aria-label="Starting diagram" data-dg-key="preset">' +
        options(selectedPreset, {
          '': 'Choose example…',
          ...Object.fromEntries(M.catalog().map((v) => [v.id, v.name])),
        }) +
        '</select>' +
        button('paste', 'clipboard-paste', 'Paste steps') +
        '</div><div class="dgTools">' +
        button('undo', 'undo-2', '', 'Undo diagram edit', !history.length) +
        button('redo', 'redo-2', '', 'Redo diagram edit', !future.length) +
        '</div>'
      $('#dgLine').innerHTML =
        select('s.layout', 'Layout', s.layout, M.layouts) +
        input('w', 'W', +w.toFixed(2), 'number', 'min="1" max="50000" step="any"') +
        input('h', 'H', +h.toFixed(2), 'number', 'min="1" max="50000" step="any"') +
        button('swap', 'arrow-left-right', '', 'Swap width and height') +
        button('fit', 'maximize-2', '', 'Use suggested size')
    }
    function chips() {
      const left = strip.scrollLeft
      strip.innerHTML =
        s.steps
          .map(
            (v, i) =>
              '<button type="button" draggable="true" data-dg-step="' +
              v.id +
              '" title="' +
              esc(v.title) +
              '" class="dgChip' +
              (i === at ? ' active' : '') +
              '">' +
              ico('grip-vertical') +
              '<b style="background:' +
              (v.color || M.palettes[s.palette][i % M.palettes[s.palette].length]) +
              '"></b><span>' +
              esc((s.numbers ? s.first + i + '. ' : '') + v.title) +
              '</span></button>',
          )
          .join('') + button('add', 'plus', '', 'Add a step', s.steps.length >= 48)
      strip.scrollLeft = left
      const c = strip.querySelector('.active')
      if (c && (c.offsetLeft < left || c.offsetLeft + c.offsetWidth > left + strip.clientWidth))
        strip.scrollLeft = c.offsetLeft - (strip.clientWidth - c.offsetWidth) / 2
    }
    function stepTools() {
      const v = node(),
        key = 'v.'
      const info = row(
        button('previous', 'chevron-left', '', 'Previous step', at === 0),
        '<strong>Step ' + (at + 1) + ' of ' + s.steps.length + '</strong>',
        button('next', 'chevron-right', '', 'Next step', at === s.steps.length - 1),
        button('add', 'plus', '', 'Insert step after this one', s.steps.length === 48),
        button('copy', 'copy', '', 'Duplicate step', s.steps.length === 48),
        button('delete', 'trash-2', '', 'Delete step', s.steps.length === 1),
      )
      const thumb = v.icon ? '<img data-dg-icon="' + esc(v.icon) + '" alt="">' : ico('image-plus')
      const content =
        info +
        input(key + 'title', 'Title', v.title, 'text', 'maxlength="120" required') +
        (s.layout === 'schedule'
          ? row(
              input('v.start', 'Start', v.start ?? v.end ?? at, 'number', 'step="any"'),
              input('v.end', 'End', v.end ?? v.start ?? at + 1, 'number', 'step="any"'),
            )
          : '') +
        (s.layout === 'lanes'
          ? input('v.lane', 'Lane', v.lane || '', 'text', 'list="dgLanes" maxlength="60"') +
            '<datalist id="dgLanes">' +
            options(null, Object.fromEntries(s.steps.filter((t) => t.lane).map((t) => [t.lane, t.lane]))) +
            '</datalist>'
          : '') +
        '<label>Details<textarea data-dg-key="v.note" maxlength="320" rows="2" placeholder="Optional description">' +
        esc(v.note || '') +
        '</textarea></label>' +
        row(
          input('v.time', 'Time label', v.time || '', 'text', 'maxlength="48" placeholder="Week 1"'),
          ...(s.layout === 'schedule'
            ? []
            : [
                select('v.shape', 'Shape', v.shape || '', {
                  '': 'Default',
                  ...Object.fromEntries(M.choice.shape.map((k) => [k, pretty(k)])),
                }),
              ]),
        ) +
        '<div class="dgIcon">' +
        thumb +
        '<span>' +
        esc(v.icon ? nameOf(byId[v.icon]) : 'No icon') +
        '</span>' +
        button('find', 'search', 'Change', 'Search the icon library') +
        (v.icon ? button('clearIcon', 'x', '', 'Remove icon') : '') +
        '</div>' +
        row(
          colors(
            'v.color',
            'Step color',
            v.color || M.palettes[s.palette][at % M.palettes[s.palette].length],
          ),
          button('autoColor', 'palette', 'Use palette', 'Follow the diagram palette', !v.color),
        ) +
        row(
          button('left', 'arrow-left', 'Earlier', 'Move this step earlier', !at),
          button('right', 'arrow-right', 'Later', 'Move this step later', at === s.steps.length - 1),
        )
      return content
    }
    function iconTools() {
      return (
        row(button('back', 'chevron-left', 'Back'), '<strong>Icon for step ' + (at + 1) + '</strong>') +
        '<input aria-label="Find a diagram icon" type="search" data-dg-key="search" placeholder="Search Bio and ML icons" value="' +
        esc(query) +
        '"><div id="dgIcons"></div>'
      )
    }
    function search() {
      const results = query.trim()
        ? engine.search(query.trim(), 36)
        : [
            'ml_image',
            'ml_table',
            'ml_bars',
            'ml_document',
            'ml_tree',
            'ml_encoder',
            'ml_decoder',
            'ml_cnn',
            'ml_training',
            'b164',
            'b129',
            'b212',
            'b705',
            'tc',
            'cell7',
            'flat_macro',
            'b838',
            'b922',
          ].map((k) => ({ id: k, name: nameOf(byId[k]) }))
      $('#dgIcons').innerHTML = results.length
        ? results
            .map(
              (v) =>
                '<button class="border" type="button" data-dg-set="' +
                esc(v.id) +
                '" title="' +
                esc(v.name) +
                '"><img data-dg-icon="' +
                esc(v.id) +
                '" alt=""><span>' +
                esc(v.name) +
                '</span></button>',
            )
            .join('')
        : hint('Try another name or an icon ID.')
      load($('#dgIcons'))
    }

    function design() {
      const choice = (k, label) => select('s.' + k, label, s[k], M.choice[k])
      const num = (k, label) =>
        input('s.' + k, label, s[k], 'number', 'min="' + M.ranges[k][0] + '" max="' + M.ranges[k][1] + '"')
      const allowDirection = ['timeline', 'steps', 'flow', 'lanes', 'tree'].includes(s.layout)
      const allowGrid = ['grid', 'steps'].includes(s.layout)
      const allowBar = s.layout === 'schedule'
      const palette = Object.entries(M.palettes)
        .map(
          ([v, c]) =>
            '<button title="' +
            pretty(v) +
            '" aria-label="' +
            pretty(v) +
            '" class="dgSwatches' +
            (v === s.palette ? ' active' : '') +
            '" type="button" data-dg-palette="' +
            v +
            '">' +
            c.map((k) => '<i style="background:' + k + '"></i>').join('') +
            '<span>' +
            pretty(v) +
            '</span></button>',
        )
        .join('')
      return (
        input('s.title', 'Diagram title', s.title, 'text', 'maxlength="120" placeholder="Optional"') +
        row(choice('style', 'Cards'), choice('shape', 'Shape')) +
        '<div class="dgPalettes">' +
        palette +
        '</div>' +
        (allowBar
          ? row(
              input('s.unit', 'Axis label', s.unit, 'text', 'maxlength="24"'),
              num('ticks', 'Tick labels'),
            )
          : allowDirection || allowGrid
            ? row(
                allowDirection ? choice('direction', 'Direction') : '',
                allowGrid ? num('columns', 'Columns · 0 auto') : '',
              )
            : '') +
        row(num('size', 'Type %'), num('gap', 'Gaps %'), num('iconSize', 'Icons %')) +
        row(
          colors('s.ink', 'Type', s.ink),
          colors('s.paper', 'Paper', s.paper),
          colors('s.line', 'Lines', s.line),
        ) +
        '<div class="dgToggles">' +
        ['numbers', 'icons', 'notes', 'times'].map((k) => toggle('s.' + k, pretty(k), s[k])).join('') +
        '</div>' +
        (s.numbers ? num('first', 'Start numbering at') : '')
      )
    }
    function connections() {
      const v = node(),
        choices = s.steps.filter((o) => o.id !== v.id)
      if (s.layout === 'schedule')
        return hint(
          'Each range uses its start and end. Choose a different layout to show connections between steps.',
        )
      if (!choices.length) return hint('Add a second step to create a connection.')
      const list = M.links(s)
      if (!choices.some((o) => o.id === to))
        to = list.find((l) => l.from === v.id)?.to || s.steps[at + 1]?.id || choices[0].id
      const link = list.find((l) => l.from === v.id && l.to === to)
      const pairs = list
        .map((l) => {
          const title = (id) => s.steps.find((t) => t.id === id).title
          return (
            '<button type="button" class="dgPair' +
            (l === link ? ' active' : '') +
            '" data-dg-pair="' +
            l.from +
            ' ' +
            l.to +
            '"><span>' +
            esc(title(l.from)) +
            '</span>' +
            ico('arrow-right') +
            '<span>' +
            esc(title(l.to)) +
            '</span></button>'
          )
        })
        .join('')
      return (
        row(
          select('s.connector', 'All connectors', s.connector, M.choice.connector),
          select('s.tip', 'Arrowhead', s.tip, M.choice.tip),
        ) +
        row(select('from', 'From', v.id, keySelect(s.steps)), select('to', 'To', to, keySelect(choices))) +
        (link
          ? input('e.label', 'Label', link.label || '', 'text', 'maxlength="60"') +
            row(
              select(
                'e.mode',
                'Route',
                link.mode || 'auto',
                M.choice.connector.filter((t) => t !== 'none'),
              ),
              select('e.tip', 'Tip', link.tip || s.tip, M.choice.tip),
            ) +
            row(colors('e.color', 'Color', link.color || s.line), toggle('e.dashed', 'Dashed', link.dashed))
          : '') +
        row(
          link ? button('unlink', 'unlink', 'Remove') : button('link', 'link', 'Connect'),
          button(
            'automatic',
            'rotate-ccw',
            'Auto links',
            'Replace custom connections with automatic links',
            !s.links,
          ),
        ) +
        hint(
          s.links
            ? 'Custom links use step IDs and survive reordering.'
            : 'Editing a connection switches to custom links.',
        ) +
        '<div class="dgPairs">' +
        pairs +
        '</div>'
      )
    }
    function paste() {
      return (
        '<strong>Paste a list or flowchart</strong>' +
        hint(
          'Use one row per step. Optional columns in order are details, time label, lane, icon ID, start and end. Separate columns with a tab or |.',
        ) +
        '<label>Example<select data-dg-key="sample">' +
        options('', {
          '': 'Choose example…',
          ...Object.fromEntries(Object.keys(sampleGraphs).map((v) => [v, v])),
        }) +
        '</select></label>' +
        '<textarea data-dg-key="outline" aria-label="Diagram text" placeholder="Gather data → Review → Plot" rows="9" maxlength="26000">' +
        esc(outline) +
        '</textarea>' +
        hint('A → B and simple Mermaid flowcharts work too. Build replaces this draft. Undo restores it.') +
        row(button('build', 'workflow', 'Build diagram'), button('back', 'x', 'Cancel'))
      )
    }
    function render() {
      if (!root.isConnected) return
      head()
      chips()
      $('#dgTabs').innerHTML = ['Step', 'Style', 'Links']
        .map((k) => button('tab' + k, null, k, k, false, tab === k ? 'active' : ''))
        .join('')
      editor.innerHTML =
        tab === 'Step'
          ? stepTools()
          : tab === 'Style'
            ? design()
            : tab === 'Links'
              ? connections()
              : tab === 'Icons'
                ? iconTools()
                : paste()
      if (tab === 'Icons') {
        search()
        editor.querySelector('input').focus()
      } else if (tab === 'Paste') editor.querySelector('textarea').focus()
      else if (tab === 'Step') load(editor)
      if (tab !== 'Step' && tab !== 'Icons' && tab !== 'Paste')
        editor.scrollTop = Math.min(editor.scrollTop, editor.scrollHeight)
      else editor.scrollTop = 0
      draw()
      icons()
    }
    const go = (i) => {
      at = clamp(i, 0, s.steps.length - 1)
      lastKey = ''
      if (tab !== 'Links') tab = 'Step'
      query = ''
      to = ''
      render()
    }
    const clamp = (i, l, h) => Math.max(l, Math.min(i, h))
    const move = (i, j) => {
      if (i === j || i < 0 || j < 0 || j >= s.steps.length) return
      change('move', { step: s.steps[i].id, at: j }, j)
    }
    function update(el) {
      const k = el.dataset.dgKey
      if (!k) return
      const value =
        el.type === 'number'
          ? el.value === ''
            ? null
            : el.valueAsNumber
          : el.type === 'checkbox'
            ? el.checked
            : el.value
      if (k === 'search') {
        query = value
        search()
        return
      }
      if (k === 'outline') {
        outline = value
        return
      }
      if (k === 'sample') {
        if (value) {
          outline = sampleGraphs[value]
          render()
        }
        return
      }
      if (k === 'from') return go(s.steps.findIndex((v) => v.id === value))
      if (k === 'to') {
        to = value
        render()
        return
      }
      if (k === 'preset') {
        if (!value) return
        save()
        s = M.preset(value)
        selectedPreset = value
        if (!source) fit()
        tab = 'Step'
        go(0)
        return
      }
      save(k + '-' + at)
      if (k === 'w') w = value ?? 0
      else if (k === 'h') h = value ?? 0
      else {
        const [scope, name] = k.split('.')
        let target = scope === 'v' ? node() : s
        if (scope === 'e') {
          s.links ??= M.links(s)
          target = s.links.find((l) => l.from === node().id && l.to === to)
        }
        if ((value === '' || value == null) && !['title', 'unit'].includes(name)) delete target[name]
        else target[name] = value
        if (k === 's.layout') {
          if (!source) fit()
          s.columns = 0
          s.direction = 'auto'
        }
        if (['s.layout', 's.numbers', 's.palette', 's.connector', 's.tip'].includes(k)) return render()
        if (['v.title', 'v.color', 's.first'].includes(k)) {
          chips()
          icons()
        }
        if (scope === 'e' || k === 'v.color') {
          const b = editor.querySelector('[data-dg="' + (scope === 'e' ? 'automatic' : 'autoColor') + '"]')
          if (b) b.disabled = false
        }
      }
      draw()
    }
    const catchIt = (fn) => (e) => {
      try {
        fn(e)
      } catch (err) {
        fail(err)
      }
    }
    root.oninput = catchIt((e) => {
      const el = e.target
      if (el.tagName !== 'SELECT' && el.type !== 'checkbox') update(el)
    })
    root.onchange = catchIt((e) => {
      const el = e.target
      if (el.tagName === 'SELECT' || el.type === 'checkbox') update(el)
      lastKey = ''
    })
    root.onkeydown = (e) => {
      if (e.key === 'Enter' && e.target.dataset.dgKey === 'search') e.preventDefault()
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'z' &&
        !['INPUT', 'TEXTAREA'].includes(e.target.tagName)
      ) {
        e.preventDefault()
        if (e.shiftKey) restore(future, history)
        else restore(history, future)
      }
    }
    root.onclick = catchIt((e) => {
      const item = e.target.closest('button,[data-dg-step]')
      if (!item || saving) return
      const { dg: cmd, dgStep, dgPair, dgPalette, dgSet } = item.dataset
      const index = (k) => s.steps.findIndex((t) => t.id === k)
      if (dgStep) return go(index(dgStep))
      if (dgPair) {
        const [u, v] = dgPair.split(' ')
        at = index(u)
        to = v
        render()
        return
      }
      if (dgPalette) return change('update', { values: { palette: dgPalette } })
      if (dgSet || cmd === 'clearIcon' || cmd === 'autoColor') {
        tab = 'Step'
        return change('step', {
          step: node().id,
          values: cmd === 'autoColor' ? { color: null } : { icon: dgSet || null },
        })
      }
      if (cmd === 'previous') return go(at - 1)
      if (cmd === 'next') return go(at + 1)
      if (cmd === 'undo') return restore(history, future)
      if (cmd === 'redo') return restore(future, history)
      if (cmd === 'add' || cmd === 'copy') {
        tab = 'Step'
        const values =
          cmd === 'copy' ? { ...node(), id: M.nextId(s) } : { title: 'New step', lane: node().lane }
        change('add', { values, at: at + 1 }, at + 1)
        editor.querySelector('[data-dg-key="v.title"]').select()
        return
      }
      if (cmd === 'delete') return change('remove', { step: node().id })
      if (cmd === 'left' || cmd === 'right') return move(at, at + (cmd === 'left' ? -1 : 1))
      if (cmd === 'link' || cmd === 'unlink') {
        const dest = to
        change(cmd, { from: node().id, to })
        to = dest
      }
      if (cmd === 'automatic') return change('automatic')
      if (cmd === 'swap' || cmd === 'fit') {
        save()
        if (cmd === 'fit') fit()
        else [w, h] = [h, w]
      }
      if (cmd === 'find') tab = 'Icons'
      if (cmd?.startsWith('tab')) tab = cmd.slice(3)
      if (cmd === 'back') tab = 'Step'
      if (cmd === 'paste') tab = 'Paste'
      if (cmd === 'build') {
        const v = M.create({ outline }, byId)
        save()
        s = v
        if (!source) fit()
        selectedPreset = ''
        tab = 'Step'
        return go(0)
      }
      lastKey = ''
      render()
    })
    const itemAt = (e) => e.target.closest('[data-dg-step]')
    strip.ondragstart = (e) => {
      drag = itemAt(e)?.dataset.dgStep
      if (!drag) return
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/plain', drag)
    }
    root.ondragover = (e) => {
      if (drag && itemAt(e)) {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
      }
    }
    root.ondrop = catchIt((e) => {
      if (!drag || !itemAt(e)) return
      e.preventDefault()
      move(
        s.steps.findIndex((t) => t.id === drag),
        s.steps.findIndex((t) => t.id === itemAt(e).dataset.dgStep),
      )
      drag = null
    })
    root.ondragend = () => (drag = null)
    canvas.onpointerdown = (e) => {
      if (e.button !== 0 || !itemAt(e)) return
      const key = itemAt(e).dataset.dgStep
      const start = [e.clientX, e.clientY]
      const end = catchIt((t) => {
        const target = t.target.closest?.('[data-dg-step]')
        if (!target || !root.contains(target) || Math.hypot(t.clientX - start[0], t.clientY - start[1]) < 6)
          return
        move(
          s.steps.findIndex((v) => v.id === key),
          s.steps.findIndex((v) => v.id === target.dataset.dgStep),
        )
      })
      document.addEventListener('pointerup', end, { once: true })
    }
    form.onsubmit = async (e) => {
      e.preventDefault()
      if (saving || tab === 'Paste') return
      saving = submit.disabled = true
      try {
        const values = clean()
        const options = {
          action: source ? 'replace' : 'insert',
          values,
          w,
          h,
          ...(source ? { x: source.x + (source.w - w) / 2, y: source.y + (source.h - h) / 2 } : {}),
        }
        const r = engine.author.edit(doc, [{ op: 'diagram', ids: source ? [source.id] : [], options }])
        await loadDoc(r.doc)
        if (!root.isConnected || !dialog.open) return
        if (origin !== doc) throw Error('The active page changed. Reopen this diagram.')
        dialog.close()
        snapshot()
        doc = r.doc
        sel = r.selection
        mode = 'select'
        toolbar()
        finish()
        if (panel === 'layers' || panel === 'arrange') panelUI()
      } catch (e) {
        fail(e)
      } finally {
        saving = submit.disabled = false
      }
    }
    render()
  }
  return { open }
})()
acts.diagram = () => DiagramUI.open()
acts.editDiagram = () => DiagramUI.open(one())
acts.releaseDiagram = () => {
  try {
    const r = engine.author.edit(doc, [{ op: 'diagram', ids: sel, options: { action: 'release' } }])
    snapshot()
    doc = r.doc
    sel = r.selection
    finish()
    if (panel === 'layers') panelUI()
    toast('Separated into ' + sel.length + ' editable layers')
  } catch (e) {
    toast(e.message)
  }
}
