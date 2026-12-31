// Plan a set on a copy of the active artboard. Commit as one undo step.
const PlotGroupsUI = (() => {
  const G = PlotGroups
  const usable = (o) => !o.locked && !o.hidden && (G.eligible(o) || !!o.plotGroup)
  const name = (o) => o.layerName || o.chart.title || 'Untitled graph'
  const choices = (pairs, value) =>
    pairs
      .map(
        ([k, v]) =>
          `<option value="${esc(String(k))}" ${String(k) === String(value) ? 'selected' : ''}>${esc(v)}</option>`,
      )
      .join('')
  const btn = (k, s, i, disabled = false) =>
    `<button type="button" class="border" data-mg="${k}" aria-label="${esc(s)}" title="${esc(s)}" ${disabled ? 'disabled' : ''}>${ico(i)}</button>`
  const select = (k, s, pairs, value) =>
    `<label>${s}<select data-mgf="${k}">${choices(pairs, value)}</select></label>`
  const num = (k, s, v, lo = 0, hi = 2000) =>
    `<label>${s}<input type="number" step="${k === 'columns' ? 1 : 'any'}" data-mgf="${k}" min="${lo}" max="${hi}" value="${v}"></label>`
  function open() {
    const initial = doc
    const list = doc.things.filter(usable)
    const byId = new Map(list.map((o) => [o.id, o]))
    const selected = sel.map((id) => byId.get(id)).filter(Boolean)
    const group =
      selected.length && selected.every((o) => o.plotGroup?.id === selected[0].plotGroup?.id)
        ? selected[0].plotGroup
        : null
    if (list.length < 2 && !group)
      return toast('Place two unlocked graphs with X and Y axes on this artboard first.')
    const related = group ? list.filter((o) => o.plotGroup?.id === group.id) : []
    let items = (
      related.length > 1 ? related : selected.length > 1 ? selected : [...new Set([...selected, ...list])]
    ).slice(0, G.cap)
    if (related.length > 1) items.sort((a, b) => a.y - b.y || a.x - b.x)
    const lead = items.find((o) => o.plotGroup?.reference) || items[0]
    const range = [
      ['none', 'Independent'],
      ['union', 'Full range'],
      ['reference', 'Use reference'],
    ]
    const ratio = [
      ['reference', 'Reference graph'],
      ['landscape', 'Landscape'],
      ['classic', '4 ∶ 3'],
      ['square', 'Square'],
      ['wide', 'Wide'],
      ['portrait', 'Portrait'],
      ['strip', 'Strip'],
    ]
    const layout = group ? 'keep' : items.length === 2 ? 'row' : 'grid'
    const free = items.length === doc.things.filter((o) => !o.hidden).length
    const area = free ? 'page' : 'selection'
    modal(
      'Match graphs',
      `<div id="mgRoot">
      <section class="mg-main">
        <div class="mg-head"><strong id="mgCount"></strong><span>${esc(doc.name)}</span></div>
        <div id="mgPreview"></div>
        <div id="mgSummary"></div>
        <div class="mg-head"><strong>Graph order</strong><small>Use the arrows to change the order</small></div>
        <div id="mgMembers"></div>
      </section>
      <section class="mg-panel">
        <h3>Plot areas</h3>
        <label class="mg-check"><input type="checkbox" data-mgf="align" ${group?.align === false ? '' : 'checked'}>Align plot edges</label>
        <div class="mg-pair">
          ${select('x', 'X range', range, group?.x || 'none')}
          ${select('y', 'Y range', range, group?.y || 'none')}
        </div>
        <small>Full range spans all individual axes. Shared ranges update with the data. Check that the units match.</small>
        <label>Reference graph<select id="mgLead" data-mgf="reference"></select></label>
        ${select(
          'copy',
          'Copy appearance once',
          [
            ['none', 'Keep each style'],
            ['chart', 'Graph style'],
            ['series', 'Graph and series styles'],
          ],
          'none',
        )}
        <h3>Layout</h3>
        ${select(
          'layout',
          'Arrange',
          [
            ['keep', 'Keep positions and sizes'],
            ['row', 'Single row'],
            ['column', 'Single column'],
            ['grid', 'Grid'],
          ],
          layout,
        )}
        <div id="mgPlacement">
          <div class="mg-pair">
            ${select(
              'area',
              'Fit to',
              [
                ['page', 'Artboard'],
                ['selection', 'Selection'],
              ],
              area,
            )}
            ${select('ratio', 'Shape', ratio, 'reference')}
          </div>
          <div class="mg-pair">
            ${num('margin', 'Margin (px)', free ? 24 : 0)}
            ${num('gap', 'Gap (px)', 18)}
          </div>
          ${num('columns', 'Columns', Math.ceil(Math.sqrt(items.length)), 1, 24)}
          <small>Spacing applies once. Moving one graph later leaves the others in place.</small>
        </div>
        <button type="button" id="mgDetach" data-mg="detach" class="border">${ico('unlink')}Unlink selected graphs</button>
      </section>
      <div id="mgMessage" role="status"></div>
    </div>`,
      'Apply to graphs',
    )
    const root = $('#mgRoot'),
      q = (sel) => root.querySelector(sel)
    const form = root.closest('form'),
      submit = form.querySelector('button.primary')
    const control = (k) => q('[data-mgf="' + k + '"]')
    const fail = (e) => {
      q('#mgMessage').textContent = e.message.replace(/^Command \d+ · \w+ · /, '')
      q('#mgMessage').classList.add('mg-error')
      submit.disabled = true
    }
    const ids = () => items.map((o) => o.id)
    function values() {
      return Object.fromEntries(
        [...root.querySelectorAll('[data-mgf]')]
          .filter((e) => !e.disabled)
          .map((e) => [
            e.dataset.mgf,
            e.type === 'checkbox' ? e.checked : e.type === 'number' ? e.valueAsNumber : e.value,
          ]),
      )
    }
    function renderList(first) {
      const leader = first?.id ?? q('#mgLead').value
      const previous = q('#mgMembers').scrollTop
      const picked = new Set(items)
      const ordered = items.concat(list.filter((o) => !picked.has(o)))
      q('#mgMembers').innerHTML = ordered
        .map((o, i) => {
          const on = picked.has(o)
          return `<article data-mgid="${esc(o.id)}">
          <label><input type="checkbox" ${on ? 'checked' : ''} ${!on && items.length >= G.cap ? 'disabled' : ''}>
          <span>${on ? i + 1 : '–'}</span><b title="${esc(name(o))}">${esc(name(o))}</b></label>
          ${o.plotGroup ? ico('link-2') : ''}
          ${on ? btn('up', 'Move earlier', 'arrow-up', i === 0) + btn('down', 'Move later', 'arrow-down', i === items.length - 1) : ''}
        </article>`
        })
        .join('')
      q('#mgMembers').scrollTop = previous
      q('#mgLead').innerHTML = choices(
        items.map((o, i) => [o.id, i + 1 + ' · ' + name(o)]),
        leader,
      )
      q('#mgCount').textContent = items.length + ' selected'
      q('#mgDetach').hidden = !items.length || items.some((o) => !o.plotGroup)
      icons()
    }
    let frame = 0
    function preview() {
      const keep = control('layout').value === 'keep'
      q('#mgPlacement').hidden = keep
      control('columns').parentElement.hidden = control('layout').value !== 'grid'
      for (const field of q('#mgPlacement').querySelectorAll('input,select'))
        field.disabled = keep || (field === control('columns') && control('layout').value !== 'grid')
      submit.disabled = true
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (!root.isConnected || !dialog.open) return
        try {
          const draft = { ...doc, things: doc.things.map((o) => ({ ...o })) }
          const map = new Map(draft.things.map((o) => [o.id, o]))
          const targets = ids().map((id) => map.get(id))
          const a = values()
          G.apply(draft, targets, a)
          const changes = targets.some((o) => o.chart?.groupView?.narrowed?.length)
          q('#mgPreview').innerHTML = miniSvg(draft)
          const info = targets[0],
            audit = {}
          ScientificDrawing.render(info.chart, null, audit)
          const [l, t, r, b] = audit.axes.frame
          const [w, h] = ScienceData.sizes(info.chart)
          const uneven = targets.some(
            (o) =>
              Math.abs(o.w / w - info.w / w) > 0.001 ||
              Math.abs(o.h / ScienceData.sizes(o.chart)[1] - info.h / h) > 0.001 ||
              ScienceData.sizes(o.chart)[0] !== w,
          )
          const size =
            Math.round(((r - l) * info.w) / w) + ' × ' + Math.round(((b - t) * info.h) / h) + ' px'
          q('#mgSummary').textContent = a.align
            ? uneven
              ? 'Plot edges match proportionally. Choose a grid for equal sizes.'
              : 'Plot area · ' + size
            : 'Individual plot areas'
          q('#mgMessage').textContent = changes
            ? 'The reference range is narrower than one or more original axes. Check for clipped observations.'
            : items.some((o) => o.plotGroup && o.plotGroup.id !== group?.id)
              ? 'Selected graphs will leave their previous matching sets.'
              : ''
          q('#mgMessage').classList.remove('mg-error')
          submit.disabled = false
        } catch (e) {
          q('#mgSummary').textContent = ''
          fail(e)
        }
      })
    }
    function commit(detach) {
      try {
        if (doc !== initial) throw Error('The active page changed. Reopen graph matching.')
        const result = engine.author.edit(doc, [
          { op: 'matchGraphs', ids: ids(), options: detach ? { action: 'detach' } : values() },
        ])
        dialog.close()
        snapshot()
        doc = result.doc
        sel = result.selection
        mode = 'select'
        toolbar()
        finish()
      } catch (e) {
        fail(e)
      }
    }
    root.onclick = (e) => {
      const node = e.target.closest('[data-mg]')
      if (!node || node.disabled) return
      const k = node.dataset.mg
      if (k === 'detach') return commit(true)
      const member = byId.get(node.closest('[data-mgid]').dataset.mgid)
      const i = items.indexOf(member),
        j = i + (k === 'up' ? -1 : 1)
      if (i < 0 || j < 0 || j >= items.length) return
      const tmp = items[j]
      items[j] = items[i]
      items[i] = tmp
      renderList()
      preview()
    }
    root.oninput = (e) => {
      if (e.target.matches('[data-mgid] input')) {
        const member = byId.get(e.target.closest('[data-mgid]').dataset.mgid)
        items = e.target.checked ? [...items, member] : items.filter((o) => o !== member)
        renderList()
      }
      preview()
    }
    form.onsubmit = (e) => {
      e.preventDefault()
      if (!submit.disabled) commit(false)
    }
    renderList(lead)
    preview()
  }
  return { open, usable }
})()
acts.matchGraphs = () => PlotGroupsUI.open()
