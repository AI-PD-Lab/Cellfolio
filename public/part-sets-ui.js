// Named selections and marquee editing in the layer page of Edit icon.
const PartSetsUI = (() => {
  function create(ctx) {
    const { el, svg, overlay, parts, list, loc, fit, select, refresh, sets, selection } = ctx
    const saved = () => sets().map((s) => ({ label: s.name, members: s.slots, saved: true }))
    const same = (a, b) => {
      if (a.length !== b.length) return false
      const s = new Set(b)
      return a.every((i) => s.has(i))
    }
    const match = () => {
      const sel = selection()
      return sets().find((s) => same(s.slots, sel))
    }
    const tool = (name, glyph, title) =>
      '<button type="button" data-pe-tool="' +
      name +
      '" title="' +
      title +
      '" aria-label="' +
      title +
      '">' +
      ico(glyph) +
      '</button>'
    const tools = document.createElement('div')
    tools.className = 'peSelectors'
    tools.innerHTML =
      tool('group', 'mouse-pointer-2', 'Select groups') +
      tool('part', 'pointer', 'Select individual parts') +
      tool('marquee', 'box-select', 'Drag to select parts') +
      tool('hand', 'hand', 'Pan view') +
      tool('solo', 'focus', 'Preview selection alone')
    const row = el.querySelector('.peMiddle .peRow')
    row.insertBefore(tools, row.lastElementChild)
    const form = document.createElement('div')
    form.id = 'peSetArea'
    form.innerHTML =
      '<button type="button" id="peSetShow" class="border">' +
      ico('bookmark-plus') +
      '<span>Save selection</span></button><div id="peSetForm" hidden><label>Part set<select id="peSetList" aria-label="Manage part sets"></select></label><input id="peSetName" type="text" placeholder="Set name" aria-label="Part set name" maxlength="70"><div class="peRow"><button type="button" class="border" id="peSetCommit">Save</button><button type="button" class="border" id="peSetReplace" title="Update this set with the current selection">Update</button><button type="button" id="peSetDrop" aria-label="Forget part set" title="Forget set and keep artwork">' +
      ico('trash-2') +
      '</button><button type="button" id="peSetCancel" aria-label="Close part sets">' +
      ico('x') +
      '</button></div><p id="peSetNote" role="status"></p></div>'
    list.before(form)
    lucide.createIcons({ root: form })
    lucide.createIcons({ root: tools })
    const t = (name) => tools.querySelector('[data-pe-tool="' + name + '"]')
    const f = (id) => form.querySelector('#peSet' + id)
    const on = () => !f('Form').hidden
    const tips = {
      part: 'Click a single shape. Use Shift, Command, Control or Option to select several.',
      marquee: 'Drag right to enclose parts. Drag left to include anything the box touches.',
      hand: 'Drag to pan. Use the scroll wheel or trackpad to zoom.',
    }
    const label = (name) => (f('Note').textContent = name)
    function data() {
      const i = +f('List').value
      return i < 0 ? null : sets()[i]
    }
    function sync() {
      const s = data()
      f('Name').value = s?.name || ''
      f('Commit').textContent = s ? 'Rename' : 'Save'
      f('Drop').hidden = f('Replace').hidden = !s
      hint()
    }
    function hint() {
      const s = data()
      const n = selection().length
      f('Commit').disabled = !s && !n
      f('Replace').disabled = !n || (!!s && same(selection(), s.slots))
      label(
        s
          ? 'Update replaces the ' + s.slots.length + ' saved parts with the current ' + n + '.'
          : n
            ? n + ' selected. Saved with this icon.'
            : 'Select one or more parts.',
      )
    }
    function toggle(open) {
      f('Form').hidden = open !== true
      f('Show').hidden = open
      if (!open) return
      const current = match()
      f('List').innerHTML =
        '<option value="-1">New selection…</option>' +
        sets()
          .map((s, i) => '<option value="' + i + '">' + esc(s.name) + '</option>')
          .join('')
      f('List').value = String(sets().indexOf(current))
      sync()
      f('Name').focus()
      f('Name').select()
    }
    function save(action) {
      try {
        const s = data()
        const newName = f('Name').value
        if (action === 'commit') action = s ? 'rename' : 'save'
        const next = PartSets.modify(
          sets(),
          { action, name: s?.name || newName, newName, slots: selection() },
          parts.length,
        )
        ctx.setSets(next)
        toggle(false)
        $('#peSearch').value = ''
        refresh(true)
      } catch (e) {
        label(e.message)
      }
    }
    f('Cancel').onclick = () => toggle(false)
    f('Show').onclick = () => toggle(true)
    f('List').onchange = sync
    f('Replace').onclick = () => save('replace')
    f('Commit').onclick = () => save('commit')
    f('Drop').onclick = () => save('remove')
    form.onkeydown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        toggle(false)
      } else if (e.key === 'Enter' && e.target === f('Name')) {
        e.preventDefault()
        save('commit')
      }
    }
    let mode = 'group',
      solo = false,
      gesture = null,
      held = false
    const hintRect = document.createElementNS(svg.namespaceURI, 'rect')
    const marquee = document.createElementNS(svg.namespaceURI, 'rect')
    for (const n of [hintRect, marquee]) {
      n.setAttribute('pointer-events', 'none')
      n.setAttribute('vector-effect', 'non-scaling-stroke')
      n.setAttribute('stroke-width', '1.5')
      n.setAttribute('stroke', n === marquee ? '#6545DA' : '#229994')
      n.setAttribute('fill', n === marquee ? '#6545DA' : 'none')
      n.setAttribute('fill-opacity', '0.06')
      n.setAttribute('stroke-dasharray', '4 3')
    }
    function box(n, a, b) {
      n.setAttribute('x', Math.min(a.x, b.x))
      n.setAttribute('y', Math.min(a.y, b.y))
      n.setAttribute('width', Math.abs(a.x - b.x))
      n.setAttribute('height', Math.abs(a.y - b.y))
      overlay.append(n)
    }
    const cursor = () => {
      svg.style.cursor = ctx.colors()
        ? 'crosshair'
        : held || mode === 'hand'
          ? 'grab'
          : mode === 'marquee'
            ? 'crosshair'
            : 'default'
    }
    const range = () => {
      svg.removeAttribute('data-pe-solo')
      if (solo && !ctx.colors()) {
        const use = new Set(selection())
        if (!use.size) {
          solo = false
          return
        }
        svg.setAttribute('data-pe-solo', '')
        for (const a of parts) a.n.toggleAttribute('data-pe-muted', !use.has(a.i))
      }
    }
    const style = document.createElementNS(svg.namespaceURI, 'style')
    style.textContent =
      'svg[data-pe-solo] [data-slot][data-pe-muted]{visibility:hidden!important;pointer-events:none!important}'
    svg.append(style)
    function update() {
      f('Show').disabled = !sets().length && !selection().length
      f('Show').querySelector('span').textContent = match()
        ? 'Manage selection'
        : selection().length
          ? 'Save selection'
          : 'Manage sets'
      if (on()) hint()
      cursor()
      if (!ctx.colors()) {
        if (tips[mode] && (!selection().length || ctx.visible())) $('#peHint').textContent = tips[mode]
        if (solo && selection().length)
          $('#peHint').textContent =
            'Showing only the selection. Click Focus again or press Escape to see all parts.'
      }
      range()
      t('solo').disabled = !selection().length
      for (const b of tools.querySelectorAll('button')) {
        const name = b.dataset.peTool
        b.setAttribute('aria-pressed', String(name === 'solo' ? solo : name === mode))
      }
    }
    function setTool(name) {
      if (name === 'solo') solo = !solo
      else mode = name
      if (mode === 'part') ctx.expand()
      refresh()
    }
    tools.onclick = (e) => {
      const key = e.target.closest('button')?.dataset.peTool
      if (key) setTool(key)
    }
    list.onmouseover = (e) => {
      const row = e.target.closest('.peLayer')
      if (!row) return
      const item = ctx.row(+row.dataset.row)
      if (!item || item.members.length > 800) return
      const v = ctx.bounds(item.members)
      if (!v) return
      const g = 3 / Math.abs(svg.getScreenCTM().a)
      box(hintRect, { x: v.x - g, y: v.y - g }, { x: v.x + v.w + g, y: v.y + v.h + g })
    }
    list.onmouseout = () => hintRect.remove()
    function cancel() {
      marquee.remove()
      const g = gesture
      gesture = null
      if (g && svg.hasPointerCapture(g.id)) svg.releasePointerCapture(g.id)
      cursor()
    }
    function capture(name, fn) {
      svg.addEventListener(
        name,
        (e) => {
          if (!fn(e)) return
          e.stopImmediatePropagation()
          e.preventDefault()
        },
        true,
      )
    }
    capture('pointerdown', (e) => {
      if (ctx.colors() || e.button !== 0) return false
      if (!held && mode !== 'marquee' && mode !== 'hand') return false
      if (gesture) return true
      const hand = held || mode === 'hand'
      gesture = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        a: loc(e),
        hand,
        start: ctx.center(),
        multi: e.shiftKey || e.altKey || e.ctrlKey || e.metaKey,
      }
      svg.setPointerCapture(e.pointerId)
      if (hand) svg.style.cursor = 'grabbing'
      return true
    })
    capture('pointermove', (e) => {
      if (!gesture || gesture.id !== e.pointerId) return false
      const { x, y, start, a, hand } = gesture
      if (hand) {
        const scale = svg.getScreenCTM().a
        ctx.setCenter([start[0] - (e.clientX - x) / scale, start[1] - (e.clientY - y) / scale])
        fit()
      } else box(marquee, a, loc(e))
      return true
    })
    capture('pointerup', (e) => {
      const g = gesture
      if (!g || g.id !== e.pointerId) return false
      cancel()
      if (!g.hand) {
        const left = Math.min(g.x, e.clientX),
          top = Math.min(g.y, e.clientY),
          right = Math.max(g.x, e.clientX),
          bottom = Math.max(g.y, e.clientY)
        let pick = []
        if (right - left < 3 && bottom - top < 3) {
          const hit = svg.getRootNode().elementFromPoint(e.clientX, e.clientY)?.closest('[data-slot]')
          if (hit) pick = [+hit.dataset.slot]
        } else {
          const contain = e.clientX >= g.x
          for (const a of parts) {
            if (ctx.hidden(a.i) || (solo && a.n.hasAttribute('data-pe-muted'))) continue
            const r = a.n.getBoundingClientRect()
            if (!r.width && !r.height) continue
            const good = contain
              ? r.left >= left && r.right <= right && r.top >= top && r.bottom <= bottom
              : r.right >= left && r.left <= right && r.bottom >= top && r.top <= bottom
            if (good) pick.push(a.i)
          }
        }
        ctx.expand()
        select(pick, g.multi, true)
      }
      return true
    })
    capture('pointercancel', (e) => {
      if (!gesture || gesture.id !== e.pointerId) return false
      cancel()
      return true
    })
    const formRoot = el.closest('form')
    formRoot.addEventListener('keydown', (e) => {
      if (ctx.colors() || e.target.matches('input,textarea,select')) return
      if (e.key === 'Escape' && (gesture || on() || solo || mode !== 'group')) {
        e.preventDefault()
        if (gesture) cancel()
        else if (on()) toggle(false)
        else if (solo) setTool('solo')
        else setTool('group')
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'g') {
        e.preventDefault()
        toggle(true)
      } else if (e.code === 'Space' && e.target.closest('button') == null) {
        e.preventDefault()
        held = true
        cursor()
      }
    })
    formRoot.addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        held = false
        cursor()
      }
    })
    function direct(i) {
      if (mode !== 'group') return null
      return saved()
        .filter((s) => s.members.includes(i))
        .sort((a, b) => a.members.length - b.members.length)[0]
    }
    return {
      get single() {
        return mode === 'part'
      },
      saved,
      direct,
      update,
      close: () => toggle(false),
    }
  }
  return { create }
})()
