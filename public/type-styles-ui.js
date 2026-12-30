// Project styles are staged locally. Edits to the library, paragraph ranges
// and direct formatting are committed together when the user chooses Save.
const StyleBookUI = (() => {
  const M = TypeStyles,
    T = TypeLayout
  const names = {
    font: 'Font',
    fs: 'Size · px',
    color: 'Ink',
    highlight: 'Highlight',
    bold: 'Bold',
    italic: 'Italic',
    underline: 'Underline',
    strike: 'Strikethrough',
    case: 'Case',
    scale: 'Scale',
    tracking: 'Tracking',
    baseline: 'Baseline shift',
    align: 'Alignment',
    leading: 'Line spacing',
    left: 'Left inset',
    right: 'Right inset',
    indent: 'First line',
    before: 'Space before',
    paraGap: 'Space after',
    list: 'List style',
    first: 'Start number',
    drop: 'Drop cap lines',
    justify: 'Justify',
    together: 'Keep lines together',
    keep: 'Keep with next',
    widows: 'Min. final lines',
    orphans: 'Min. first lines',
  }
  const opts = (v, entries) =>
    entries
      .map(
        ([id, n]) =>
          '<option value="' +
          esc(id) +
          '"' +
          (String(v) === String(id) ? ' selected' : '') +
          '>' +
          esc(n) +
          '</option>',
      )
      .join('')
  const pretty = (k) =>
    ({
      start: 'Left',
      middle: 'Center',
      end: 'Right',
      smallCaps: 'Small caps',
      roman: 'Roman',
      number: 'Numbered',
      letter: 'Alphabetical',
    })[k] || k.charAt(0).toUpperCase() + k.slice(1)
  const btn = (cmd, icon, text = '', tip = text, disabled = false, cls = '') =>
    '<button type="button" class="border ' +
    cls +
    '" data-ts="' +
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
  const row = (...body) => '<div class="tsRow">' + body.join('') + '</div>'
  const hint = (text) => '<div class="tsHelp">' + esc(text) + '</div>'
  const select = (key, label, value, entries) =>
    '<label>' +
    esc(label) +
    '<select data-ts-key="' +
    key +
    '">' +
    opts(value, entries) +
    '</select></label>'
  const check = (key, label, on) =>
    '<label class="tsCheck"><input data-ts-key="' +
    key +
    '" type="checkbox"' +
    (on ? ' checked' : '') +
    '>' +
    esc(label) +
    '</label>'
  const detail = (id, name, body, open) =>
    '<details data-ts-section="' +
    id +
    '"' +
    (open ? ' open' : '') +
    '><summary>' +
    name +
    '</summary><div class="tsOptions">' +
    body +
    '</div></details>'
  const defaults = {
    ...T.defaults,
    bold: false,
    italic: false,
    underline: false,
    color: '#263447',
    highlight: '#ffec9d',
    left: 0,
    right: 0,
    before: 0,
    fs: 18,
    scale: 1,
    tracking: 0,
    align: 'start',
    leading: 1.25,
    keep: false,
    together: false,
    widows: 1,
    orphans: 1,
  }
  function open() {
    const initial = doc,
      selected = sel.slice(),
      here = Artboards.active(doc)
    const text = (o) => o.kind === 'text' && !o.locked && !o.hidden
    const onPage = () => draft.things.filter(text)
    const targets = () => onPage().filter((o) => selected.includes(o.id))
    const layers = () => (subject === '*' ? targets() : onPage().filter((o) => o.id === subject))
    const all = () => draft.typeStyles || []
    const data = () => all().find((v) => v.id === id)
    const effective = () => M.definitions(all()).resolve(id).values
    const layer = () => layers()[0]
    let draft = doc
    const starting = targets()[0] || onPage()[0]
    let subject = targets().length > 1 ? '*' : starting?.id || ''
    const apply = (d, action, opt = {}, ids = []) =>
      engine.author.edit(d, [{ op: 'textStyle', ids, options: { action, ...opt } }]).doc
    if (!all().length) draft = apply(draft, 'install')
    let id = M.refs(starting || {}).at(0)?.id || all()[0]?.id
    if (!data()) id = all()[0]?.id
    let start = 0,
      end = 0,
      thenNext = true,
      keepLocal = false,
      tryStyle = null
    const history = [],
      future = []
    const expanded = new Set(['type'])
    const old = () => ({ draft, id, subject })
    modal(
      'Project text styles',
      '<div class="tsBook"><section class="tsMenu"><div id="tsGroups"></div><div class="tsCollection">' +
        select('pack', 'Add a collection', '', [['', 'Choose collection…'], ...Object.entries(M.packs)]) +
        row(
          btn('new', 'plus', 'New style'),
          btn('import', 'import', '', 'Import styles'),
          btn('export', 'download', '', 'Export styles'),
          btn('prune', 'list-filter', '', 'Remove unused styles'),
        ) +
        '</div></section><section class="tsPage"><div id="tsTitle"></div><div id="tsPreview"></div><div id="tsRange"></div><div id="tsFoot"></div><div id="tsAlert" role="alert"></div></section><section class="tsSide" id="tsSide"></section></div>',
      'Save styles',
    )
    const root = $('#dialog .tsBook'),
      menu = $('#tsGroups'),
      range = $('#tsRange'),
      banner = $('#tsTitle'),
      preview = $('#tsPreview'),
      side = $('#tsSide'),
      error = $('#tsAlert'),
      foot = $('#tsFoot'),
      form = root.closest('form')
    const field = (k) => root.querySelector('[data-ts-key="' + k + '"]')
    const fail = (e) => {
      error.textContent = e.message.replace(/^Command \d+ · \w+ · /, '')
    }
    function applyEdit(action, options = {}, ids = [], choose, light = false) {
      const prior = old()
      const result = apply(draft, action, options, ids)
      history.push(prior)
      if (history.length > 20) history.shift()
      future.length = 0
      error.textContent = ''
      draft = result
      if (choose) {
        id = choose
        tryStyle = true
      }
      if (['apply', 'clear', 'detach', 'reset'].includes(action)) tryStyle = false
      if (!data()) id = all()[0]?.id
      if (light) {
        refresh()
        summary()
        return
      }
      render()
    }
    function undo(oldItems, newItems) {
      if (!oldItems.length) return
      newItems.push(old())
      ;({ draft, id, subject } = oldItems.pop())
      start = end = 0
      error.textContent = ''
      render()
    }
    function unique(v, kind) {
      const taken = (n) => all().some((s) => s.kind === kind && s.name.toLowerCase() === n.toLowerCase())
      let k = 1,
        n = v.slice(0, 77)
      while (taken(n)) n = v.slice(0, 74) + ' ' + ++k
      return n
    }
    function choice() {
      return layers().length === 1 && end > start ? { start, end } : {}
    }
    let inherited = {}
    function format(k) {
      const val = data()?.values[k]
      const value = effective()[k] ?? inherited[k] ?? defaults[k]
      const available = val != null
      const reset = btn(
        'clear.' + k,
        'rotate-ccw',
        '',
        'Inherit ' + names[k].toLowerCase(),
        !available,
        'tsReset',
      )
      let input
      if (M.flags.includes(k)) input = check('v.' + k, names[k], value)
      else if (M.choices[k])
        input = select(
          'v.' + k,
          names[k],
          value,
          k === 'font' ? Object.entries(T.fonts) : M.choices[k].map((p) => [p, pretty(p)]),
        )
      else {
        const rg = M.ranges[k]
        const extra = rg
          ? ' type="number" step="' +
            (['first', 'drop', 'widows', 'orphans'].includes(k) ? '1' : 'any') +
            '" min="' +
            rg[0] +
            '" max="' +
            rg[1] +
            '"'
          : ' type="color"'
        input =
          '<label>' +
          esc(names[k]) +
          '<input data-ts-key="v.' +
          k +
          '" value="' +
          esc(value) +
          '"' +
          extra +
          '></label>'
      }
      return '<div class="tsValue' + (available ? ' explicit' : '') + '">' + input + reset + '</div>'
    }
    function tabLine(v, i) {
      const k = 'tab.' + i + '.'
      return (
        '<div class="tsTabRow"><input type="number" min=".01" max="50000" step="any" aria-label="Tab position" data-ts-key="' +
        k +
        'at" value="' +
        v.at +
        '">' +
        '<select aria-label="Tab alignment" data-ts-key="' +
        k +
        'align">' +
        opts(
          v.align,
          ['left', 'center', 'right', 'decimal'].map((k) => [k, pretty(k)]),
        ) +
        '</select>' +
        '<select aria-label="Tab leader" data-ts-key="' +
        k +
        'leader">' +
        opts(
          v.leader,
          ['none', 'dots', 'dash', 'line'].map((k) => [k, pretty(k)]),
        ) +
        '</select>' +
        btn('removeTab.' + i, 'x', '', 'Remove tab') +
        (v.align === 'decimal'
          ? select(k + 'separator', 'Decimal', v.separator, [
              ['.', 'Period'],
              [',', 'Comma'],
            ])
          : '') +
        '</div>'
      )
    }
    function controls() {
      const v = data()
      if (!v) {
        side.innerHTML = hint('Add a collection or create a style.')
        return
      }
      const probe = layer()
      const linked = probe && M.refs(probe).find((r) => r.id === id)
      inherited = probe
        ? M.sample(probe, v.kind, linked?.start ?? Math.max(0, Math.min(start, probe.text.length - 1)))
        : {}
      const previous = side.scrollTop
      const peers = all()
        .filter((t) => t.kind === v.kind && t.id !== id)
        .map((t) => [t.id, t.name])
      const detailBox = (k, title, body) => detail(k, title, body, expanded.has(k))
      const pair = (a, b) => row(format(a), format(b))
      const basic =
        row(
          '<label>Name<input type="text" data-ts-key="name" maxlength="80" value="' +
            esc(v.name) +
            '"></label>',
          btn('delete', 'trash-2', '', 'Delete style and keep formatting'),
        ) +
        row(
          select('base', 'Based on', v.base || '', [['', 'No parent'], ...peers]),
          v.kind === 'paragraph'
            ? select('next', 'Next paragraph', v.next || '', [['', 'Same style'], ...peers])
            : '',
        ) +
        row(
          btn('copy', 'copy', 'Duplicate'),
          btn('derive', 'git-branch', 'Derive'),
          btn('sample', 'pipette', '', 'Update style to match the first selected character', !layer()),
        )
      const typ =
        pair('font', 'fs') +
        pair('color', 'highlight') +
        pair('bold', 'italic') +
        pair('underline', 'strike')
      let body = basic + detailBox('type', 'Type', typ)
      if (v.kind === 'paragraph') {
        body +=
          detailBox(
            'paragraph',
            'Paragraph',
            pair('align', 'leading') +
              pair('before', 'paraGap') +
              pair('left', 'right') +
              pair('indent', 'drop') +
              pair('list', 'first') +
              format('justify'),
          ) +
          detailBox(
            'lines',
            'Column breaks',
            format('keep') + format('together') + pair('orphans', 'widows'),
          )
        const tabs = effective().tabs || []
        body += detailBox(
          'tabs',
          'Tab stops',
          hint('Positions in pixels from the column edge. Press Tab between values in a text box.') +
            tabs.map(tabLine).join('') +
            row(
              btn('tab', 'plus', 'Add stop', 'Add stop', tabs.length >= 32),
              btn('clear.tabs', 'rotate-ccw', 'Inherit', 'Inherit stops', v.values.tabs == null),
            ),
        )
      }
      body +=
        detailBox('fine', 'Character spacing', pair('tracking', 'scale') + pair('case', 'baseline')) +
        hint('A purple dot marks this style’s settings. Reset a setting to inherit it.')
      side.innerHTML = body
      side.scrollTop = previous
      for (const el of side.querySelectorAll('details'))
        el.addEventListener('toggle', () =>
          el.open ? expanded.add(el.dataset.tsSection) : expanded.delete(el.dataset.tsSection),
        )
    }
    function summary() {
      const positions = menu.scrollTop
      const styles = M.inspect(draft)
      menu.innerHTML = M.kinds
        .map(
          (k) =>
            '<div class="tsGroup"><strong>' +
            pretty(k) +
            '</strong>' +
            btn('new.' + k, 'plus', '', 'New ' + k + ' style') +
            '</div>' +
            styles
              .filter((s) => s.kind === k)
              .map(
                (s) =>
                  '<button type="button" class="tsEntry' +
                  (id === s.id ? ' active' : '') +
                  '" data-ts-style="' +
                  s.id +
                  '" title="' +
                  esc(s.name) +
                  '"><i>' +
                  (k === 'paragraph' ? '¶' : 'A') +
                  '</i><span>' +
                  esc(s.name) +
                  '</span><small>' +
                  s.usage.length +
                  '</small></button>',
              )
              .join(''),
        )
        .join('')
      menu.scrollTop = positions
      const selected = menu.querySelector('.active')
      if (
        selected &&
        (selected.offsetTop < positions ||
          selected.offsetTop + selected.offsetHeight > positions + menu.clientHeight)
      )
        menu.scrollTop = selected.offsetTop - menu.clientHeight * 0.5
    }
    const formatRange = () =>
      end > start && layers().length === 1
        ? end - start + ' selected'
        : layers().length > 1
          ? layers().length + ' frames'
          : 'Full frame'
    function buttons() {
      const v = data()
      const locked = !v || !layer()
      foot.innerHTML =
        row(
          btn('apply', 'check', 'Use style', 'Apply to this selection', locked, 'tsUse'),
          btn('reset', 'eraser', '', 'Clear local overrides', locked),
          btn('detach', 'unlink', 'Detach', 'Keep this formatting without the style link', locked),
          btn('clear', 'remove-formatting', '', 'Remove this style', locked),
        ) +
        (v
          ? row(
              check('keepLocal', 'Keep local formatting', keepLocal),
              v.kind === 'paragraph' && v.next ? check('thenNext', 'Follow with next', thenNext) : '',
            )
          : '')
    }
    function targetsUI() {
      const choices = [
        ...(targets().length > 1 ? [['*', targets().length + ' selected frames']] : []),
        ...onPage().map((o) => [o.id, o.layerName || o.text.slice(0, 60)]),
      ]
      banner.innerHTML = row(
        select('subject', 'Apply to', subject, choices.length ? choices : [['', 'Example paragraph']]),
        btn('undo', 'undo-2', '', 'Undo style edit', !history.length),
        btn('redo', 'redo-2', '', 'Redo style edit', !future.length),
      )
      const o = layer()
      if (o) {
        range.innerHTML =
          '<div class="tsRangeHead"><label for="tsCopy">Select words or paragraphs</label><span id="tsCount">' +
          esc(formatRange()) +
          '</span></div><textarea spellcheck="false" aria-label="Choose a range to style" id="tsCopy" readonly rows="4">' +
          esc(o.text) +
          '</textarea>'
        const input = $('#tsCopy')
        input.setSelectionRange(start, end)
        input.onselect = () => {
          if (layers().length !== 1) return
          if (input.selectionStart === start && input.selectionEnd === end) return
          tryStyle = true
          start = input.selectionStart
          end = input.selectionEnd
          $('#tsCount').textContent = formatRange()
          refresh()
        }
      } else
        range.innerHTML = hint(
          'Create styles here, then select a text box to apply them. Project styles are also available in Text studio.',
        )
      buttons()
    }

    function refresh() {
      const v = data()
      const b = (k) => banner.querySelector('[data-ts="' + k + '"]')
      if (b('undo')) b('undo').disabled = !history.length
      if (b('redo')) b('redo').disabled = !future.length
      if (!v) {
        preview.innerHTML = hint('Select a style to preview.')
        return
      }
      const o = layer() || {
        id: 'sample',
        kind: 'text',
        x: 0,
        y: 0,
        w: 430,
        h: 200,
        text: 'Figure 1. Group comparison\nPoints show individual observations. The line marks the median.\nCohort A\t12.35\nControl\t0.5',
        align: 'start',
        fs: 21,
        rot: 0,
        color: '#334565',
        opacity: 1,
      }
      const p = structuredClone(o)
      const src = M.definitions(all())
      try {
        const compare = !layer() || (tryStyle ?? !M.refs(o).some((r) => r.id === id))
        if (compare) M.range(p, src, { id, thenNext, keepLocal, ...choice() })
        const t = T.layout(p)
        const w = Math.max(2, p.w),
          h = Math.max(2, p.h)
        const usage = M.inspect(draft).find((s) => s.id === id).usage
        const boards = new Set(usage.map((r) => r.board)).size
        const caption = usage.length
          ? usage.length +
            ' linked ' +
            (usage.length === 1 ? 'frame' : 'frames') +
            ' · ' +
            boards +
            ' ' +
            (boards === 1 ? 'artboard' : 'artboards')
          : 'No linked frames'
        preview.innerHTML =
          '<div class="tsMeta">' +
          (layer()
            ? row(
                btn('showCurrent', null, 'Current', 'Show current frame', false, !compare ? 'active' : ''),
                btn('tryStyle', null, 'Preview', 'Show selected style', false, compare ? 'active' : ''),
              )
            : '<strong>Example</strong>') +
          '<span>' +
          esc(caption) +
          '</span></div><div class="tsStage"><svg viewBox="0 0 ' +
          w +
          ' ' +
          h +
          '">' +
          (p.typeset ? T.draw(p, 'ts-preview') : drawTextBox(p)) +
          '</svg></div>' +
          (t.overflow
            ? '<span class="tsWarning">Text overflows this frame at the chosen size.</span>'
            : t.missing.length
              ? '<span class="tsWarning">Check the font for ' +
                esc(t.missing.slice(0, 8).join(' ')) +
                '.</span>'
              : '')
      } catch (e) {
        preview.innerHTML = hint(e.message)
      }
    }
    function render() {
      summary()
      controls()
      targetsUI()
      refresh()
      icons()
    }
    function updateTabs(i, k, v) {
      const tabs = structuredClone(effective().tabs || [])
      if (k === 'add') tabs.push({ at: (tabs.at(-1)?.at || 0) + 100 })
      else if (k === 'remove') tabs.splice(i, 1)
      else tabs[i][k] = v
      applyEdit('update', { id, values: { tabs } })
    }
    function make(kind) {
      const next = crypto.randomUUID()
      const style = {
        kind,
        name: unique(kind === 'character' ? 'Character style' : 'Paragraph style', kind),
        capture: !!layer(),
        id: next,
      }
      if (style.capture) style.start = Math.min(start, layer().text.length - 1)
      if (!style.capture)
        style.values = kind === 'paragraph' ? { font: 'inter', fs: 18, align: 'start' } : { bold: true }
      applyEdit('create', style, layer() ? [layer().id] : [], next)
      field('name').select()
    }
    function command(k) {
      const [key, what] = k.split('.')
      const ids = layers().map((o) => o.id)
      if (key === 'tryStyle' || key === 'showCurrent') {
        tryStyle = key === 'tryStyle'
        return refresh()
      }
      if (key === 'undo') return undo(history, future)
      if (key === 'redo') return undo(future, history)
      if (key === 'new') return make(what || data()?.kind || 'paragraph')
      if (key === 'prune') return applyEdit('prune')
      if (key === 'export') {
        if (!all().length) throw Error('Add styles to the library first.')
        return download(
          JSON.stringify({ version: 1, styles: all() }, null, 2),
          'application/json',
          'cellfolio-styles.json',
          doc.name,
        )
      }
      if (key === 'import') {
        return pickVector('.json,.cellfolio', async (file) => {
          try {
            if (file.size > 24 * 1024 * 1024) throw Error('Import a style collection under 24 MB.')
            const raw = JSON.parse(await file.text())
            if (!root.isConnected) return
            const styles = raw.styles || raw.typeStyles
            if (!Array.isArray(styles) || !styles.length)
              throw Error('Choose a project or a collection with saved text styles.')
            applyEdit('import', { styles })
          } catch (e) {
            fail(e)
          }
        })
      }
      if (!data()) return
      if (key === 'copy' || key === 'derive') {
        const next = crypto.randomUUID()
        const label = unique((key === 'derive' ? 'Based on ' : 'Copy of ') + data().name, data().kind)
        applyEdit('duplicate', { id, inherit: key === 'derive', newId: next, name: label }, [], next)
        field('name').select()
        return
      }
      if (key === 'delete') return applyEdit('delete', { id })
      if (key === 'clear' && what) return applyEdit('update', { id, values: { [what]: null } })
      if (key === 'sample')
        return applyEdit('sample', { id, start: Math.min(start, layer().text.length - 1), replace: true }, [
          layer().id,
        ])
      if (key === 'tab') return updateTabs(null, 'add')
      if (key === 'removeTab') return updateTabs(Number(what), 'remove')
      if (['apply', 'clear', 'detach', 'reset'].includes(key)) {
        applyEdit(key, { id, ...choice(), ...(key === 'apply' ? { thenNext, keepLocal } : {}) }, ids)
        error.textContent =
          {
            apply: 'Style applied',
            clear: 'Style removed',
            detach: 'Link removed',
            reset: 'Local overrides cleared',
          }[key] + ' · Save styles to keep this change.'
        error.classList.add('tsNotice')
      }
    }
    root.onclick = (e) => {
      const el = e.target.closest('button')
      if (!el) return
      error.classList.remove('tsNotice')
      error.textContent = ''
      try {
        if (el.dataset.tsStyle) {
          tryStyle = null
          id = el.dataset.tsStyle
          render()
        } else if (el.dataset.ts) command(el.dataset.ts)
      } catch (ex) {
        fail(ex)
      }
    }
    root.onchange = (e) => {
      const el = e.target,
        k = el.dataset.tsKey
      if (!k) return
      error.classList.remove('tsNotice')
      const z =
        el.type === 'checkbox'
          ? el.checked
          : el.type === 'number'
            ? el.value !== ''
              ? el.valueAsNumber
              : null
            : el.value
      try {
        if (k === 'subject') {
          subject = z
          tryStyle = null
          start = end = 0
          render()
        } else if (k === 'pack' && z) {
          const key = M.kit(z)[0].id
          el.value = ''
          applyEdit('install', { pack: z }, [], key)
        } else if (k === 'thenNext' || k === 'keepLocal') {
          if (k === 'thenNext') thenNext = z
          else keepLocal = z
          refresh()
        } else if (k.startsWith('v.')) {
          const name = k.slice(2)
          applyEdit('update', { id, values: { [name]: z } }, [], null, true)
          const box = el.closest('.tsValue')
          box.classList.toggle('explicit', z != null)
          box.querySelector('.tsReset').disabled = z == null
        } else if (k.startsWith('tab.')) {
          const [, i, name] = k.split('.')
          updateTabs(Number(i), name, z)
        } else if (['name', 'base', 'next'].includes(k))
          applyEdit('update', { id, [k]: z || null }, [], null, k === 'name')
      } catch (ex) {
        controls()
        icons()
        fail(ex)
      }
    }
    root.onkeydown = (e) => {
      if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
        e.preventDefault()
        e.target.blur()
      }
    }
    form.onsubmit = (e) => {
      e.preventDefault()
      try {
        if (doc !== initial || Artboards.active(doc) !== here)
          throw Error('The active page changed. Reopen Project text styles.')
        const result = engine.validate(draft)
        dialog.close()
        if (draft === initial) return
        snapshot()
        doc = result
        sel = selected
        finish()
        if (panel === 'layers' || panel === 'arrange') panelUI()
      } catch (ex) {
        fail(ex)
      }
    }
    render()
  }
  return { open }
})()
acts.textStyles = () => StyleBookUI.open()
