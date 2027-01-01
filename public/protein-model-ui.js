// Compare drawings in the same frame and decide which models the icon keeps.
const ProteinModelUI = (() => {
  const P = ProteinArt,
    M = P.models
  function create({ source, read, accept, redraw, select, button, color, range, q, form, schedule }) {
    const available = source?.models || M.ids(source)
    const many = available.length > 1
    let draft
    function fields() {
      const { drawing: d, view: v } = read(),
        ids = M.ids(d)
      const active = d.model,
        stored = ids.length > 1
      const compare = M.style(v.compare)
      const shown = ids.filter(
        (n) => n !== active && !compare.overrides?.some((o) => o.model === n && o.hidden),
      )
      const terms = stored ? ids : available
      const step =
        button('models:prev', '', false, ico('chevron-left')) +
        button('models:next', '', false, ico('chevron-right'))
      const headline =
        '<div class="prModelTitle"><span>Foreground</span><strong>' +
        (stored ? ids.length + ' kept' : available.length + ' available') +
        '</strong></div>'
      const activeRow =
        '<div class="prModelSwitch">' +
        select(
          'models:current',
          '',
          Object.fromEntries(terms.map((m) => [m, 'Model ' + m])),
          String(active),
        ) +
        step +
        '</div>'
      const suggested = stored ? ids : M.suggest(available, active)
      const choose =
        '<div class="prModelSelect"><label>Models to keep<input type="text" maxlength="256" data-pr-field="models:list" value="' +
        esc(draft ?? M.compact(suggested)) +
        '" aria-label="Models to keep" autocomplete="off"></label>' +
        button('models:apply', stored ? 'Update' : 'Compare') +
        '</div>'
      const help =
        '<p class="prModelNote">' +
        (stored
          ? 'The frame includes all kept models. Hiding a line preserves its model.'
          : 'Enter model numbers or ranges, including the foreground. Choose up to 24 models with matching paths.') +
        '</p>'
      if (!stored) return headline + activeRow + choose + help
      let html = headline + activeRow + select('models:mode', 'Comparison lines', M.modes, compare.mode)
      html +=
        '<div class="prModelMatch"><label class="prToggle"><input type="checkbox" data-pr-field="models:match"' +
        (compare.match ? ' checked' : '') +
        '>Color foreground by model</label>'
      if (compare.match)
        html +=
          '<input type="color" aria-label="Foreground color for model ' +
          active +
          '" value="' +
          M.color({ ...compare, mode: 'palette' }, active, ids, P.palettes[v.palette]) +
          '" data-pr-field="models:ink:' +
          active +
          '">'
      html += '</div>'
      if (compare.mode !== 'off') {
        html +=
          '<div class="prModelPair">' +
          select('models:stroke', 'Line style', M.strokes, compare.stroke) +
          (compare.mode === 'one'
            ? color('models:color', 'Default color', compare.color)
            : select(
                'models:palette',
                'Palette',
                Object.fromEntries(
                  Object.keys(P.palettes).map((k) => [k, k[0].toUpperCase() + k.slice(1)]),
                ),
                v.palette,
              )) +
          '</div>'
        html +=
          range('models:width', 'Line width', compare.width, 0.2, 8, 0.05, '') +
          '<div class="prModelTitle"><span>Other models</span><strong>' +
          shown.length +
          ' shown</strong></div><div class="prModelList">'
        for (const n of ids) {
          const foreground = n === active
          const c = M.color(compare, n, ids, P.palettes[v.palette])
          const hidden = compare.overrides?.some((t) => t.model === n && t.hidden)
          html +=
            '<div class="prModelRow" data-model="' +
            n +
            '">' +
            button('models:front:' + n, 'Model ' + n, foreground) +
            (foreground
              ? '<strong>Foreground</strong>'
              : '<input type="color" aria-label="Line color for model ' +
                n +
                '" value="' +
                c +
                '" data-pr-field="models:ink:' +
                n +
                '"><button type="button" class="prModelEye" data-pr="models:eye:' +
                n +
                '" title="' +
                (hidden ? 'Show' : 'Hide') +
                ' model ' +
                n +
                '" aria-label="' +
                (hidden ? 'Show' : 'Hide') +
                ' model ' +
                n +
                '" aria-pressed="' +
                !hidden +
                '">' +
                ico(hidden ? 'eye-off' : 'eye') +
                '</button>') +
            '</div>'
        }
        html +=
          '</div><div class="prActions">' +
          button('models:restore', 'Show all') +
          button('models:defaults', 'Reset colors') +
          '</div>'
      }
      return (
        html +
        choose +
        help +
        '<div class="prActions">' +
        button('models:only', 'Keep only model ' + active) +
        '</div>'
      )
    }
    function update() {
      for (const [name, label] of [
        ['prev', 'Previous model'],
        ['next', 'Next model'],
      ]) {
        const node = form.querySelector('[data-pr="models:' + name + '"]')
        node.title = label
        node.setAttribute('aria-label', label)
      }
      const node = form.querySelector('[data-pr-field="models:current"]')
      node.setAttribute('aria-label', 'Foreground model')
      const out = document.getElementById('prOut-models:width')
      if (out) out.value = M.style(read().view.compare).width.toFixed(2)
      icons()
    }
    function change(next, selection) {
      const { drawing } = read()
      if (selection == null && !drawing.frames && source.frames) selection = [next]
      accept(next, selection)
      draft = undefined
      redraw()
    }
    function modify(fn, live = false) {
      const { view, drawing } = read()
      const m = M.style(view.compare, drawing)
      fn(m)
      view.compare = M.style(m, drawing)
      if (live) schedule()
      else redraw()
    }
    const edit = (m, model, fn) => {
      const row = m.overrides?.find((t) => t.model === model) || { model }
      fn(row)
      m.overrides = (m.overrides || []).filter((t) => t.model !== model)
      if (row.hidden || row.color) m.overrides.push(row)
    }
    function input(el) {
      const [, key, arg] = el.dataset.prField.split(':'),
        v = el.value
      if (key === 'list') {
        draft = v
        return
      }
      if (key === 'current') return change(+v)
      if (key === 'match') return modify((m) => (m.match = el.checked))
      if (key === 'palette') {
        read().view.palette = v
        return redraw()
      }
      if (key === 'width') {
        modify((m) => (m.width = +v), true)
        document.getElementById('prOut-models:width').value = (+v).toFixed(2)
      } else if (key === 'ink') modify((m) => edit(m, +arg, (t) => (t.color = v)), true)
      else if (key === 'color') {
        modify((m) => (m.color = v), true)
        for (const swatch of form.querySelectorAll('[data-pr-field^="models:ink:"]')) {
          const model = +swatch.dataset.prField.split(':')[2]
          if (model === read().drawing.model) continue
          if (!read().view.compare.overrides?.some((t) => t.model === model && t.color)) swatch.value = v
        }
      } else if (key === 'mode' || key === 'stroke') modify((m) => (m[key] = v))
    }
    function action(cmd) {
      const [, key, arg] = cmd.split(':'),
        { drawing: d } = read()
      const terms = d.frames ? M.ids(d) : available
      if (key === 'front') return change(+arg)
      if (key === 'prev' || key === 'next') {
        const i = terms.indexOf(d.model)
        return change(terms[(i + (key === 'next' ? 1 : -1) + terms.length) % terms.length])
      }
      if (key === 'only') return change(d.model, [d.model])
      if (key === 'apply') {
        const text = form.querySelector('[data-pr-field="models:list"]').value
        return change(d.model, M.selection(text, available, d.model))
      }
      if (key === 'restore' || key === 'defaults')
        return modify((m) => {
          if (key === 'defaults') m.color = M.style().color
          for (const o of m.overrides || []) delete o[key === 'restore' ? 'hidden' : 'color']
          m.overrides = m.overrides?.filter((t) => t.hidden || t.color)
        })
      if (key === 'eye') return modify((m) => edit(m, +arg, (t) => (t.hidden = !t.hidden)))
    }
    return {
      many,
      fields,
      update,
      action,
      input,
      applyDraft() {
        if (draft == null) return
        const { drawing } = read()
        change(drawing.model, M.selection(draft, available, drawing.model))
      },
      reset() {
        draft = undefined
      },
    }
  }
  return { create }
})()
