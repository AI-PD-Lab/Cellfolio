// The preview is read-only. Only Apply changes the layer stack.
const VectorArtworkUI = (() => {
  function show(action) {
    const expand = action === 'expand'
    const items = current(),
      o = items[0]
    if (expand && (items.length !== 1 || !o?.vector)) return toast('Select a vector drawing first.')
    if (!expand && (items.length < 2 || !items.every(Appearance.shape)))
      return toast('Select adjacent shapes or curves first.')
    const total = expand ? VectorArtwork.sourceRows(o.vector).length : items.length
    const options = expand ? o.partSets || [] : []
    const room = 1500 - doc.things.length + 1
    const count = expand ? Math.max(1, Math.min(total, room - 1, 240)) : total
    const startRange = expand && total > room
    const title = expand ? 'Expand to curves' : 'Combine as artwork'
    const range = `<label>Release<select id="va-pick">
      <option value="all">All ${total} ${total === 1 ? 'part' : 'parts'}</option>
      <option value="range"${startRange ? ' selected' : ''}>Part range</option>
      ${options.map((set, i) => `<option value="s${i}">${esc(set.name)}</option>`).join('')}
     </select></label>
     <div id="va-range">
       <label>First part<input type="number" id="va-first" value="1" min="1" max="${total}" required></label>
       <label>Last part<input type="number" id="va-last" value="${count}" min="1" max="${total}" required></label>
     </div>`
    const styled = expand && !!o.appearance
    const text = styled
      ? 'Selected parts are copied as curves with their own fills and strokes. The original keeps its effects and masks.'
      : expand
        ? 'Choose parts to edit as independent curves. Other paths keep their drawing order.'
        : 'Keep each color and curve editable in one layer. Rectangles and ellipses become paths.'
    if (dialog.open) dialog.close()
    modal(
      title,
      `<div class="va-controls"><div id="va-preview" aria-label="Preview of vector artwork"></div>
      <section><p>${text}</p>${expand ? range : `<label>Layer name<input id="va-name" maxlength="100" type="text" value="Vector artwork" required></label>`}
      <label id="va-check"><input id="va-keep" type="checkbox" ${styled ? 'checked disabled' : options.length ? 'checked' : ''}>Keep original${expand ? ' artwork' : ' layers'}</label>
      <small id="va-summary" role="status"></small>
      </section></div>
      <div class="va-footer"><span id="va-message" role="alert"></span><button type="submit" class="primary">${expand ? 'Expand' : 'Combine'}</button></div>`,
    )
    const q = (k) => document.getElementById('va-' + k)
    const form = q('preview').closest('form'),
      submit = form.querySelector('button.primary')
    const run = (options) => engine.author.edit(doc, [{ op: 'partSet', ids: sel, options }])
    const preview = (source) => {
      const v = source.vector,
        margin = 0.04 * Math.max(v.w, v.h)
      const raw = partMarkup(partSource(source), source.parts, true)
      q('preview').innerHTML = raw.replace(
        /viewBox="[^"]+"/,
        'viewBox="' + [-margin, -margin, v.w + margin * 2, v.h + margin * 2].join(' ') + '"',
      )
    }
    function prepare() {
      const keep = q('keep').checked
      const base = { action, keep }
      if (!expand) return { ...base, name: q('name').value.trim() }
      const value = q('pick').value
      if (value === 'all') return base
      if (value !== 'range') return { ...base, slots: options[+value.slice(1)].slots }
      const first = +q('first').value,
        last = +q('last').value
      if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || first > last || last > total)
        throw Error('Choose a range from 1 to ' + total + '.')
      return { ...base, slots: Array.from({ length: last - first + 1 }, (_, i) => first - 1 + i) }
    }
    function refresh() {
      submit.disabled = true
      q('message').textContent = ''
      q('summary').textContent = ''
      if (expand) {
        const active = q('pick').value === 'range'
        q('range').hidden = !active
        q('first').disabled = q('last').disabled = !active
      }
      try {
        const opt = prepare()
        if (!expand) {
          if (!q('preview').children.length)
            preview(
              run({ ...opt, keep: false }).doc.things.find(
                (t) => t.id === doc.things.find((t) => sel.includes(t.id)).id,
              ),
            )
          q('summary').textContent = total + ' shapes in one editable layer'
        } else {
          if (!q('preview').children.length) preview(o)
          const chosen = opt.slots ? new Set(opt.slots) : null
          let extra = 0,
            before = false
          if (chosen && !opt.keep)
            for (let i = 0; i < total; i++) {
              const on = !chosen.has(i)
              if (on && !before) extra++
              before = on
            }
          for (const el of q('preview').querySelectorAll('[data-slot]')) {
            const mute = chosen && !chosen.has(+el.dataset.slot)
            el.classList.toggle('va-muted', !!mute)
          }
          const amount = chosen?.size ?? total,
            size = doc.things.length + amount + extra - (opt.keep ? 0 : 1)
          q('summary').textContent =
            amount +
            ' ' +
            (amount === 1 ? 'curve' : 'curves') +
            ' · ' +
            size.toLocaleString() +
            ' layers after expanding'
          if (size > 1500) throw Error('Choose a smaller range to keep this page within 1,500 layers.')
          if (options.length && !opt.keep) throw Error('Keep the original to preserve its saved part sets.')
        }
        submit.disabled = false
      } catch (error) {
        q('message').textContent = error.message
      }
    }
    form.oninput = refresh
    form.onsubmit = (e) => {
      e.preventDefault()
      if (submit.disabled) return
      try {
        const result = run(prepare())
        dialog.close()
        change(() => {
          doc = result.doc
          sel = result.selection
        })
      } catch (error) {
        q('message').textContent = error.message
      }
    }
    refresh()
  }
  return { show }
})()
acts.expandArtwork = () => VectorArtworkUI.show('expand')
acts.combineArtwork = () => VectorArtworkUI.show('combine')
