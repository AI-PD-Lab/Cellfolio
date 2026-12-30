// Stage page placements together. The original project is untouched until
// the user approves the collection of artboards shown in this dialog.
const MasterUI = (() => {
  const M = MasterPages,
    B = Artboards
  const button = (k, icon, label, off = false, iconOnly = false) =>
    '<button type="button" class="border" data-master-cmd="' +
    k +
    '" title="' +
    esc(label) +
    '" aria-label="' +
    esc(label) +
    '" ' +
    (off ? ' disabled' : '') +
    '>' +
    ico(icon) +
    (iconOnly ? '' : esc(label)) +
    '</button>'
  const pick = (k, label, value, entries) =>
    '<label>' +
    label +
    '<select data-master="' +
    k +
    '">' +
    entries
      .map(
        ([key, n]) =>
          '<option value="' +
          esc(key) +
          '"' +
          (key === value ? ' selected' : '') +
          '>' +
          esc(n) +
          '</option>',
      )
      .join('') +
    '</select></label>'
  function open(initial, desiredLayer) {
    const original = B.active(doc),
      selection = sel.slice()
    let draft = structuredClone(doc),
      tick = 0,
      dirty = false,
      allSettings = false
    const masters = () => draft.masters || []
    const pages = () => B.records(draft)
    const page = (id) => pages().find((p) => p.id === id)
    const master = () => masters().find((m) => m.id === id)
    const slot = () => master()?.targets.find((t) => t.board === focus)
    const targets = () => pages().filter((p) => !masters().some((m) => m.board === p.id))
    const sources = () =>
      pages().filter(
        (p) => p.things.length && !masters().some((m) => m.targets.some((t) => t.board === p.id)),
      )
    let id =
      initial ||
      masters().find((m) => m.board === original || m.targets.some((t) => t.board === original))?.id ||
      masters()[0]?.id
    let focus = original
    let board = original
    let name = 'Layout ' + (masters().length + 1)
    if (!id && !sources().length) return toast('Add the artwork to share, then open Master layouts.')
    modal(
      'Master layouts',
      '<div class="modelStudio mpEditor"><section class="mpMain"><div class="mpPanel" id="mpTitle"></div><div id="mpCanvas"></div><div class="mpPanel" id="mpInfo"></div><div id="mpBoards"></div></section><section id="mpSide"><div id="mpControls"></div><p id="mpError" role="alert"></p></section></div>',
      'Apply layouts',
    )
    const root = $('#dialog .mpEditor'),
      form = root.closest('form'),
      submit = form.querySelector('button.primary')
    const controls = $('#mpControls'),
      canvas = $('#mpCanvas'),
      error = $('#mpError'),
      boards = $('#mpBoards')
    const get = (k) => root.querySelector('[data-master="' + k + '"]')
    const problem = (e) => {
      error.textContent = e.message.replace(/^Command \d+ · \w+ · /, '')
    }
    const run = (commands) => {
      const r = engine.author.edit(draft, commands)
      draft = r.doc
      dirty = true
      return r
    }
    const change = (action, options = {}, ids = []) =>
      run([{ op: 'master', options: { action, id, ...options }, ids }])
    const target = (action, extra = {}) => change(action, { boards: [focus], ...extra })
    const activate = (bid) => {
      draft = B.choose(draft, bid)
    }
    function commit(go = false) {
      if (!dirty && !go) {
        dialog.close()
        return
      }
      const destination = go && master() ? master().board : page(original) ? original : B.active(draft)
      const result = engine.validate(B.choose(draft, destination))
      dialog.close()
      applyBoard(
        result,
        go ? [] : selection.filter((k) => result.things.some((o) => o.id === k && !o.locked)),
      )
    }
    function sourceView() {
      const list = sources()
      if (!list.some((p) => p.id === board)) board = list[0]?.id
      focus = board || original
      const selected = board === original && selection.length
      return (
        '<div class="mpSection">' +
        pick(
          'board',
          'Source artboard',
          board,
          list.map((p) => [p.id, p.name]),
        ) +
        '<label>Layout name<input data-master="name" maxlength="80" value="' +
        esc(name) +
        '"></label>' +
        pick('scope', 'Shared artwork', selected ? 'selection' : 'whole', [
          ['whole', 'Whole artboard'],
          ...(selected ? [['selection', selection.length + ' selected layers']] : []),
        ]) +
        '<p class="sub">A whole-artboard layout also shares new layers you add later. Keep the source page in your project to edit it.</p>' +
        button('create', 'plus', 'Create layout', !list.length) +
        '</div>'
      )
    }
    function placement() {
      const t = slot(),
        m = master()
      if (!m || m.board === focus) return ''
      const p = page(m.board)
      const name = page(focus)?.name
      if (!t)
        return (
          '<div class="mpSection"><b>' +
          esc(name) +
          '</b>' +
          button('apply', 'copy-plus', 'Apply here') +
          '</div>'
        )
      const v = t.settings
      const axis = (k, label) =>
        '<label>' +
        label +
        ' (px)<input type="number" step="any" min="-10000" max="10000" data-mp-opt="' +
        k +
        '" value="' +
        v[k] +
        '"></label>'
      const layers = M.sources(p, m)
      return (
        '<div class="mpSection"><div class="mpPanel"><b>' +
        esc(name) +
        '</b>' +
        button(
          t.settings.hidden ? 'show' : 'hide',
          t.settings.hidden ? 'eye-off' : 'eye',
          t.settings.hidden ? 'Show on this page' : 'Hide on this page',
          false,
          true,
        ) +
        '</div>' +
        '<div class="mpPair">' +
        pick('fit', 'Scaling', v.fit, Object.entries(M.fits)) +
        pick('place', 'Order', v.place, [
          ['back', 'Behind artwork'],
          ['front', 'In front'],
        ]) +
        '</div>' +
        '<div class="mpPin"><div class="mpAnchor" role="group" aria-label="Anchor">' +
        Object.entries(M.anchors)
          .map(
            ([k, n]) =>
              '<button type="button" data-master-anchor="' +
              k +
              '" title="' +
              esc(n) +
              '" aria-label="' +
              esc(n) +
              '" aria-pressed="' +
              (v.anchor === k) +
              '"><span></span></button>',
          )
          .join('') +
        '</div>' +
        axis('dx', 'X') +
        axis('dy', 'Y') +
        '</div>' +
        (m.targets.length > 1
          ? '<label class="saveLook"><input type="checkbox" data-master="all" ' +
            (allSettings ? 'checked' : '') +
            '>Change placement on all linked pages</label>'
          : '') +
        '<details id="mpMembers" ' +
        (desiredLayer ? 'open' : '') +
        '><summary>Visible here · ' +
        (layers.length - t.muted.length) +
        ' of ' +
        layers.length +
        '</summary><div>' +
        layers
          .slice()
          .reverse()
          .map(
            (o) =>
              '<label class="saveLook"><input type="checkbox" data-mp-member="' +
              esc(o.id) +
              '" ' +
              (t.muted.includes(o.id) ? '' : 'checked') +
              '>' +
              esc(layerCaption(o).slice(0, 49)) +
              '</label>',
          )
          .join('') +
        '</div></details>' +
        '<div class="mpPair">' +
        button('detach', 'unlink', 'Keep a copy') +
        button('remove', 'trash-2', 'Remove here') +
        '</div>' +
        '<p class="sub">Keep a copy unlocks these layers and ends updates on this page. Remove here deletes only this placement.</p></div>'
      )
    }
    async function renderArt(p) {
      const seq = ++tick
      canvas.innerHTML = ''
      try {
        await loadDoc(p)
        if (!root.isConnected || seq !== tick) return
        const scale = Math.min((canvas.clientWidth - 26) / p.w, (canvas.clientHeight - 26) / p.h)
        canvas.innerHTML = svgDoc(p, false)
        const svg = canvas.querySelector('svg')
        svg.style.width = p.w * scale + 'px'
        svg.style.height = p.h * scale + 'px'
      } catch (e) {
        if (root.isConnected && seq === tick) problem(e)
      }
    }
    function render() {
      error.textContent = ''
      const m = master(),
        list = targets()
      if (m && (!page(focus) || (focus !== m.board && !list.some((p) => p.id === focus)))) focus = m.board
      let description = ''
      if (m) {
        const src = page(m.board),
          count = M.sources(src, m).length
        description =
          '<div class="mpSection"><div class="mpPanel"><b>Source</b>' +
          button('edit', 'pencil', 'Edit source') +
          '</div><div class="mpSource">' +
          esc(src.name) +
          ' · ' +
          count +
          (m.ids ? ' selected' : ' layers') +
          '</div>' +
          '<div class="mpPanel"><label>Layout name<input data-master="rename" maxlength="80" value="' +
          esc(m.name) +
          '"></label>' +
          button('delete', 'trash-2', 'Delete layout, keep independent copies', false, true) +
          '</div>' +
          (m.board === original
            ? '<div class="mpPair">' +
              button('whole', 'layers', 'Whole page', !m.ids) +
              button('selected', 'scan', 'Use selection', !selection.length) +
              '</div>'
            : '') +
          '</div>' +
          placement()
        if (focus === m.board)
          description +=
            '<p class="sub">Choose a destination below the preview. Edit the source to update all linked instances. A page number field uses each destination’s own number.</p>'
      } else description = sourceView()
      controls.innerHTML =
        '<div class="mpPanel">' +
        pick('master', 'Master layout', id || '', [
          ...masters().map((r) => [r.id, r.name]),
          ['', '+ New layout'],
        ]) +
        button('new', 'plus', 'New layout', !m, true) +
        '</div>' +
        description
      const p = page(focus) || pages()[0]
      const source = focus === (m?.board || board)
      $('#mpTitle').innerHTML =
        '<b>' +
        esc(p.name) +
        '</b><span>' +
        p.w +
        ' × ' +
        p.h +
        ' px</span><strong>' +
        (source ? 'Source' : slot() ? 'Linked' : 'Not linked') +
        '</strong>'
      $('#mpInfo').innerHTML =
        '<b>' +
        (m
          ? m.targets.length + ' linked ' + (m.targets.length === 1 ? 'artboard' : 'artboards')
          : 'Preview') +
        '</b>' +
        (m
          ? '<div>' +
            button('all', 'layers', 'Apply to all', !list.length) +
            button('add', 'file-plus-2', 'New artboard') +
            '</div>'
          : '')
      const boardButton = (q, status, icon) =>
        '<button type="button" data-mp-board="' +
        esc(q.id) +
        '" aria-pressed="' +
        (q.id === focus) +
        '" title="' +
        esc(q.name) +
        '">' +
        ico(icon) +
        '<span>' +
        esc(q.name) +
        '</span><small>' +
        status +
        '</small></button>'
      boards.innerHTML = m
        ? boardButton(page(m.board), 'Source', 'component') +
          list
            .map((q) => {
              const t = m.targets.find((v) => v.board === q.id)
              return boardButton(
                q,
                !t ? 'Available' : t.settings.hidden ? 'Hidden' : 'Linked',
                !t ? 'square' : t.settings.hidden ? 'eye-off' : 'link',
              )
            })
            .join('')
        : ''
      submit.disabled = !dirty
      icons()
      if (desiredLayer)
        root.querySelector('[data-mp-member="' + desiredLayer + '"]')?.scrollIntoView({ block: 'nearest' })
      requestAnimationFrame(() => {
        if (root.isConnected) renderArt(p)
      })
    }
    function option(values) {
      change('apply', { boards: allSettings ? master().targets.map((v) => v.board) : [focus], values })
    }
    root.onchange = (e) => {
      const el = e.target,
        k = el.dataset.master
      error.textContent = ''
      try {
        if (k === 'master') {
          id = el.value
          focus = master()?.board || original
          board = original
          allSettings = false
          name = 'Layout ' + (masters().length + 1)
          desiredLayer = null
        } else if (k === 'name') {
          name = el.value
          return
        } else if (k === 'scope') return
        else if (k === 'board') {
          board = el.value
        } else if (k === 'rename') {
          change('rename', { name: el.value })
          get('master').selectedOptions[0].textContent = master().name
          submit.disabled = false
          return
        } else if (k === 'fit' || k === 'place') option({ [k]: el.value })
        else if (k === 'all') {
          allSettings = el.checked
          return
        } else if (el.dataset.mpOpt) option({ [el.dataset.mpOpt]: el.value !== '' ? Number(el.value) : 0 })
        else if (el.dataset.mpMember) {
          desiredLayer = el.dataset.mpMember
          target(el.checked ? 'restore' : 'omit', { layers: [desiredLayer] })
        } else return
        render()
      } catch (e) {
        problem(e)
      }
    }
    root.onclick = (e) => {
      const el = e.target.closest('button')
      if (!el) return
      const k = el.dataset.masterCmd
      error.textContent = ''
      try {
        if (el.dataset.mpBoard) {
          focus = el.dataset.mpBoard
          desiredLayer = null
        } else if (el.dataset.masterAnchor) option({ anchor: el.dataset.masterAnchor })
        else if (k === 'new') {
          id = ''
          board = original
          name = 'Layout ' + (masters().length + 1)
          desiredLayer = null
        } else if (k === 'create') {
          activate(board)
          const whole = get('scope').value === 'whole'
          id = crypto.randomUUID()
          try {
            change('create', { name: get('name').value, whole }, whole ? [] : selection)
          } catch (e) {
            id = ''
            throw e
          }
          focus = targets()[0]?.id || board
        } else if (k === 'edit') return commit(true)
        else if (k === 'delete') {
          change('delete')
          id = masters()[0]?.id || ''
          focus = master()?.board || original
          if (!id) board = original
        } else if (k === 'apply') target('apply')
        else if (k === 'all') {
          const list = targets().map((v) => v.id)
          change('apply', { boards: list, values: slot()?.settings || M.defaults })
          focus = list.includes(focus) ? focus : list[0]
        } else if (k === 'whole' || k === 'selected') {
          activate(master().board)
          change('redefine', { whole: k === 'whole' }, k === 'whole' ? [] : selection)
        } else if (k === 'add') {
          const board = master().board
          const newId = crypto.randomUUID()
          run([
            { op: 'artboard', ids: [], options: { action: 'new', board, id: newId } },
            {
              op: 'master',
              ids: [],
              options: { action: 'apply', id, boards: [newId], values: slot()?.settings || M.defaults },
            },
          ])
          focus = newId
        } else if (['hide', 'show', 'detach', 'remove'].includes(k)) target(k)
        else return
        render()
      } catch (e) {
        problem(e)
      }
    }
    form.onsubmit = (e) => {
      e.preventDefault()
      try {
        commit()
      } catch (e) {
        problem(e)
      }
    }
    render()
  }
  return { open }
})()
acts.masters = () => MasterUI.open()
