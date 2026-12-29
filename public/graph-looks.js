// Chart formatting is independent of study data and calculation settings.
// Only visual fields are kept in the user's local collection.
const GraphLooks = (() => {
  const storage = 'cellfolio.plotLooks.1'
  function saved() {
    try {
      const data = JSON.parse(localStorage.getItem(storage) || '[]')
      if (!Array.isArray(data)) return []
      return data
        .slice(0, 40)
        .filter((v) => v && typeof v.name === 'string' && v.style && typeof v.style === 'object')
        .map((v) => ({ name: v.name.slice(0, 60), style: ScienceData.sharedStyle(v.style) }))
    } catch {
      return []
    }
  }
  function persist(records) {
    try {
      localStorage.setItem(storage, JSON.stringify(records))
    } catch {
      throw Error('Local style storage is full or unavailable. You can still copy styles between graphs.')
    }
  }
  function open(ui, chart, sources, apply) {
    const base = chart.style
    const list = saved()
    const { overlay } = ui
    const { looks, paints } = ScienceData
    const current = { name: 'Current', style: base }
    const builtIn = Object.entries(looks).map(([preset, details]) => ({ preset, ...details }))
    const byId = new Map()
    let active = 'current',
      previewStyle = base
    const swatches = (v) => {
      const s = v.style,
        colors = paints[s.palette || (s.theme === 'mono' ? 'slate' : 'orchard')] || paints.orchard
      return (
        '<span class="look-chips">' +
        colors
          .slice(0, 5)
          .map((hex, i) => '<i style="background:' + (s.tones?.[i]?.color || hex) + '"></i>')
          .join('') +
        '</span>'
      )
    }
    function entry(v, id) {
      byId.set(id, v)
      return (
        '<button type="button" class="look-tile" data-look="' +
        id +
        '" aria-pressed="' +
        (active === id) +
        '" title="' +
        esc(v.name) +
        '">' +
        swatches(v) +
        '<span>' +
        esc(v.name) +
        '</span></button>'
      )
    }
    function group(title, values, prefix) {
      if (!values.length) return ''
      return '<h4>' + title + '</h4>' + values.map((v, i) => entry(v, prefix + i)).join('')
    }
    overlay(
      'Graph styles',
      '<div class="look-split"><div class="look-list"></div><div class="look-main"><div class="look-preview"></div>' +
        '<div class="look-caption"></div>' +
        '<label class="lab-check"><input id="lookMarks" type="checkbox" checked>Copy series colors and symbols</label>' +
        '<label class="lab-check"><input id="lookAxes" type="checkbox">Match axis and color limits</label>' +
        '<div class="look-save"><input id="lookName" aria-label="Style name" maxlength="60" placeholder="Name this style"><button class="border" type="button" id="lookSave">' +
        ico('bookmark-plus') +
        'Save</button><button type="button" id="lookRemove" hidden>Delete</button></div>' +
        '<div class="look-note" role="status">Saved on this device. Data, labels and worksheets stay separate.</div></div></div>',
      'Apply style',
      () => {
        if (!previewStyle) throw Error('Choose a valid style to apply.')
        apply(previewStyle)
      },
      'palette',
    )
    const root = ui.root.querySelector('#labOverlay')
    const q = (sel) => root.querySelector(sel)
    const nav = q('.look-list')
    const status = q('.look-note')
    const hint = q('.lab-error')
    function navigation() {
      byId.clear()
      nav.innerHTML =
        entry(current, 'current') +
        group('Saved styles', list, 'saved') +
        group('Cellfolio', builtIn, 'preset') +
        group('In this figure', sources, 'graph')
    }
    function render() {
      const item = byId.get(active)
      const from = active.startsWith('graph'),
        custom = active.startsWith('saved')
      for (const b of nav.querySelectorAll('button'))
        b.setAttribute('aria-pressed', String(b.dataset.look === active))
      q('#lookMarks').parentElement.hidden = !(custom || from)
      q('#lookAxes').parentElement.hidden = !from
      q('#lookRemove').hidden = !custom
      q('#lookRemove').textContent = 'Delete'
      q('.look-caption').textContent = item.name
      hint.textContent = ''
      try {
        const style = item.preset
          ? ScienceData.applyLook(base, item.preset)
          : active === 'current'
            ? base
            : ScienceData.matchStyle(base, item.style, {
                copySeries: q('#lookMarks').checked,
                copyScales: from && q('#lookAxes').checked,
              })
        const next = ScienceData.chart({ ...chart, style })
        q('.look-preview').innerHTML = ScientificDrawing.svg(next)
        previewStyle = next.style
      } catch (e) {
        hint.textContent = e.message
        previewStyle = null
        q('.look-preview').textContent = 'This style needs different limits or more space.'
      }
      q('[type="submit"]').disabled = !previewStyle
    }
    nav.onclick = (e) => {
      const id = e.target.closest('button[data-look]')?.dataset.look
      if (!id) return
      active = id
      render()
    }
    q('#lookMarks').onchange = q('#lookAxes').onchange = render
    q('#lookSave').onclick = () => {
      try {
        const field = q('#lookName'),
          name = field.value.trim()
        if (!name) {
          field.focus()
          throw Error('Name the style first.')
        }
        if (!previewStyle) throw Error('Choose a valid style.')
        if (list.length >= 40) throw Error('Delete a style to make room. You can save up to 40.')
        if (list.some((v) => v.name.toLowerCase() === name.toLowerCase()))
          throw Error('Choose a new name for this style.')
        const record = { name, style: ScienceData.sharedStyle(previewStyle) }
        persist([record, ...list])
        list.unshift(record)
        field.value = ''
        active = 'saved0'
        navigation()
        render()
        nav.scrollTop = 0
        status.textContent = 'Saved “' + name + '” on this device.'
      } catch (e) {
        hint.textContent = e.message
      }
    }
    q('#lookName').onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        q('#lookSave').click()
      }
    }
    q('#lookRemove').onclick = () => {
      if (!active.startsWith('saved')) return
      if (q('#lookRemove').textContent === 'Delete') {
        q('#lookRemove').textContent = 'Delete style?'
        return
      }
      const i = +active.slice(5)
      try {
        persist(list.filter((_, index) => index !== i))
      } catch (e) {
        hint.textContent = e.message
        return
      }
      const item = list.splice(i, 1)[0]
      active = 'current'
      navigation()
      render()
      status.textContent = 'Deleted “' + item.name + '”. Existing plots are unchanged.'
    }
    navigation()
    render()
    nav.querySelector('button').focus()
    icons()
  }
  return { open }
})()
