// Page numbering, cross-references and an offline presentation view.
// All changes live in a private draft until Apply, then undo as a single edit.
const PublicationUI = (() => {
  const P = Publication,
    B = Artboards,
    G = createGeometry()
  const tabs = {
    section: ['book-open', 'Sections'],
    running: ['panel-bottom', 'Headers & footers'],
    mark: ['bookmark', 'Headings'],
    link: ['link', 'Links & references'],
    contents: ['list-ordered', 'Contents'],
  }
  const formats = {
    labelPage: 'Label and page',
    label: 'Label only',
    title: 'Title only',
    page: 'Page number',
    titlePage: 'Title and page',
    labelTitle: 'Label and title',
  }
  const button = (act, icon, text, cls = '', small = false) =>
    `<button type="button" class="${cls}" data-bk="${act}" aria-label="${esc(text)}" title="${esc(text)}">${icon ? ico(icon) : ''}${small ? '' : esc(text)}</button>`
  const option = (value, label, current) =>
    `<option value="${esc(String(value))}"${String(value) === String(current) ? ' selected' : ''}>${esc(String(label))}</option>`
  const select = (k, label, options, chosen) =>
    `<label>${label}<select id="bk${k}">${(Array.isArray(options) ? options : Object.entries(options)).map(([key, title]) => option(key, title, chosen)).join('')}</select></label>`
  const field = (k, label, v = '', attr = 'maxlength="100"') =>
    `<label>${label}<input id="bk${k}" value="${esc(String(v ?? ''))}" ${attr}></label>`
  const num = (k, label, v, min = 0, max = 5000, step = 1) =>
    field(k, label, v, `type="number" step="${step}" min="${min}" max="${max}"`)
  const color = (k, label, v) => field(k, label, v, 'type="color"')
  const check = (k, label, v) =>
    `<label class="bkCheck"><input id="bk${k}" type="checkbox" ${v ? 'checked' : ''}>${label}</label>`
  const line = (...fields) => '<div class="bkLine">' + fields.join('') + '</div>'
  const tip = (s) => '<p class="bkNote">' + esc(s) + '</p>'
  const pages = (book) => [...book.boards.values()].map((p) => [p.id, p.ordinal + '  ·  ' + p.name])
  const boxStyle = ({ x, y, w, h }, p) =>
    `left:${(100 * x) / p.w}%;top:${(100 * y) / p.h}%;width:${(100 * w) / p.w}%;height:${(100 * h) / p.h}%`
  const round = (v) => Math.round(v * 10) / 10
  const iconify = (root) => lucide.createIcons({ root })
  const isRef = (o) =>
    o?.field?.mode === 'text' && /@(caption|page|ref|folio|number|artboard):/.test(o.field.pattern)
  function dialog(id, name, content) {
    const el = document.createElement('dialog')
    el.id = id
    el.setAttribute('aria-label', name)
    el.innerHTML = content
    document.body.append(el)
    el.onclose = () => el.remove()
    el.onkeydown = (e) => e.stopPropagation()
    return el
  }
  function sheet(el, p, extra = '') {
    el.style.setProperty('--bk-ratio', p.w / p.h)
    el.innerHTML = miniSvg(p) + extra
  }
  const errorMessage = (e) => String(e?.message || e).replace(/^Command \d+ · publication · /, '')
  function open(requested = 'section') {
    const base = doc,
      start = activeDraft
    let draft = base,
      tab = requested,
      layer = sel.length === 1 ? sel[0] : '',
      touched = false,
      changes = 0,
      preview = 0,
      version = 0
    let running = (sel.length === 1 && one()?.running) || 'footer',
      range = 'all',
      newList = false,
      linkType = '',
      destType = '',
      destPage = '',
      candidate
    const root = dialog(
      'bookStudio',
      'Pages and references',
      `
   <div class="bkHead">${ico('book-open')}<h2>Pages &amp; references</h2><span class="bkFile"></span><div class="spacer"></div>
     ${button('present', 'presentation', 'Present', 'border')}${button('close', 'x', 'Close', '', true)}</div>
   <div class="bkShell"><div class="bkAside">
    <div class="bkRow"><strong>Pages</strong><div class="spacer"></div>${button('page', 'plus', 'New artboard after this page', '', true)}</div>
    <div id="bkPages"></div></div>
    <div class="bkStage">
     <div id="bkTabs">${Object.entries(tabs)
       .map(([v, [i, n]]) => button('tab-' + v, i, n))
       .join('')}</div>
     <div class="bkStageView"><div class="bkBounds"><div id="bkSheet" class="bkPaper"></div></div></div>
     <div class="bkRow bkDetails">${button('prev', 'chevron-left', 'Previous page', '', true)}<span id="bkLegend"></span>${button('next', 'chevron-right', 'Next page', '', true)}</div>
    </div>
    <div class="bkOptions">
      <div id="bkForm"></div>
      <div class="bkAction"><p id="bkHint"></p><div class="bkRow">${button('clear', 'trash-2', 'Remove', 'border')}${button('set', 'check', 'Use settings', 'bkUse')}</div></div>
    </div>
   </div>
   <div class="bkFoot"><span id="bkStatus" role="status"></span><div class="spacer"></div>
    ${button('reset', 'undo-2', 'Revert all')}${button('cancel', '', 'Cancel', 'border')}${button('apply', '', 'Apply to figure', 'primary')}</div>`,
    )
    const q = (s) => root.querySelector(s),
      f = (k) => q('#bk' + k),
      btn = (k) => q('[data-bk="' + k + '"]')
    const val = (k) => f(k)?.value,
      checked = (k) => f(k)?.checked,
      numVal = (k) => f(k)?.valueAsNumber
    const book = () => P.index(draft),
      active = () => B.active(draft),
      source = () => draft.things.find((o) => o.id === layer)
    const chooseLayer = (o, options) =>
      select(
        'Source',
        'Source layer',
        options.map((v) => [v.id, engine.author.layerInfo(v).name]),
        o?.id,
      )
    const notify = (s = '', error = false) => {
      f('Status').textContent =
        s ||
        (touched
          ? 'Previewing changes'
          : changes
            ? changes + ' ' + (changes === 1 ? 'change' : 'changes') + ' ready to apply'
            : 'Changes stay here until you apply them.')
      f('Status').classList.toggle('bkError', error)
      btn('apply').disabled = error || !(touched || changes)
      btn('reset').disabled = !(touched || changes)
    }
    q('.bkFile').textContent = base.name
    function pageList(d) {
      const b = P.index(d),
        curr = B.active(d)
      const top = f('Pages').scrollTop
      f('Pages').innerHTML = [...b.boards.values()]
        .map(
          (p) => `
    <button data-page="${p.id}" aria-current="${curr === p.id}" title="${esc(p.name)}">
     <span>${p.ordinal}</span><div><strong>${esc(p.name)}</strong>${p.section ? '<small>' + esc(p.section) + '</small>' : ''}</div>
     <b>${esc(p.folio || '–')}</b></button>`,
        )
        .join('')
      f('Pages').scrollTop = top
      const info = b.boards.get(curr)
      f('Legend').textContent =
        info.name +
        '   ·   ' +
        info.ordinal +
        ' / ' +
        b.boards.size +
        (info.section ? '   ·   ' + info.section : '') +
        (info.folio ? '   ·   p. ' + info.folio : '   ·   Unnumbered')
      btn('prev').disabled = info.ordinal === 1
      btn('next').disabled = info.ordinal === b.boards.size
      btn('page').disabled = b.boards.size >= 64
    }
    async function render(d, id = layer) {
      const n = ++version,
        p = B.page(d)
      pageList(d)
      try {
        await loadDoc(p)
        if (!root.open || n !== version) return
        const o = p.things.find((v) => v.id === id)
        const outlined = o && !o.folioHidden && ['mark', 'link', 'contents'].includes(tab)
        const box = outlined ? `<span class="bkOutline" style="${boxStyle(G.bounds(o), p)}"></span>` : ''
        sheet(f('Sheet'), p, box)
        f('Sheet').classList.toggle('bkPicking', ['mark', 'link', 'contents'].includes(tab))
      } catch (e) {
        if (n === version) notify('Could not preview this page. ' + errorMessage(e), true)
      }
    }
    function sectionForm(b) {
      const p = b.boards.get(active()),
        s = draft.section || b.sections.find((x) => x.id === p.group)
      return (
        field(
          'Name',
          'Section name',
          draft.section?.name || '',
          'maxlength="100" placeholder="Supplement"',
        ) +
        select('Format', 'Printed numbers', P.formats, s.format) +
        field('Prefix', 'Number prefix', s.prefix, 'maxlength="20" placeholder="S"') +
        check('Restart', 'Restart numbering', draft.section?.start != null) +
        num('Start', 'First number', draft.section?.start ?? 1, 1, 9999) +
        tip(
          'This section starts here and continues to the next section. Unnumbered pages hide running headers and footers.',
        )
      )
    }
    function runningForm() {
      const o = draft.things.find((v) => v.running === running)
      const pattern = o?.field.pattern ?? (running === 'header' ? '{{@section}}' : '{{@folio}}')
      const samples = [
        ['{{@folio}}', 'Page number'],
        ['{{@section}}', 'Section name'],
        ['{{@heading}}', 'Heading'],
        ['{{@project}}', 'Project'],
        ['{{@artboard}}', 'Page title'],
        ['{{@pages}}', 'Total pages'],
        ['{{@sectionPage}}', 'Position'],
        ['{{@sectionPages}}', 'Section pages'],
      ]
      return (
        select('Position', 'Placement', { header: 'Header', footer: 'Footer' }, running) +
        select(
          'Range',
          'Apply to',
          {
            all: 'All pages',
            section: 'This section',
            one: 'This page',
            odd: 'Right-hand pages',
            even: 'Left-hand pages',
          },
          range,
        ) +
        field('Pattern', 'Running text', pattern, 'maxlength="500"') +
        '<div class="bkTags">' +
        samples
          .map(([tag, title]) => `<button data-insert="${tag}" title="Insert ${title}">${title}</button>`)
          .join('') +
        '</div>' +
        select(
          'Align',
          'Alignment',
          { outer: 'Outside edge', inner: 'Inside edge', start: 'Left', middle: 'Center', end: 'Right' },
          o?.runningAlign || 'outer',
        ) +
        line(
          num('Size', 'Type size', o?.fs || 16, 1, 400, 0.5),
          num('Margin', 'Inset', o ? Math.max(0, round(o.x)) : 24, 0, 2500, 0.5),
          color('Color', 'Ink', o?.color || '#45536b'),
        ) +
        tip(
          'Replace the text or insert a field at the cursor. Outer and inner alignments alternate across the spread.',
        )
      )
    }
    function markForm(o) {
      const h = o.heading
      const def =
        o.chart || o.kind === 'image' || o.kind === 'icon'
          ? 'figure'
          : o.equation
            ? 'equation'
            : o.table
              ? 'table'
              : 'title'
      return (
        select('Role', 'Role', P.roles, h?.role || def) +
        field(
          'Label',
          'Display title',
          h?.label || '',
          `maxlength="180" placeholder="${esc(P.caption({ ...o, heading: undefined }).slice(0, 60))}"`,
        ) +
        line(
          num('Level', 'Level', h?.level ?? 1, 1, 4),
          num('Order', 'Reading order', h?.order ?? '', 0, 50000),
        ) +
        tip(
          'Leave the title empty to use the layer name or text. Entries follow their position from top to bottom unless you set a reading order.',
        ) +
        tip(
          'Level 1 headings set the running heading. Figure, table, equation and note labels are numbered separately.',
        )
      )
    }
    function linkForm(b, o) {
      const prior = o?.hyperlink
      const canReplace = o && isRef(o)
      const modes = {
        ...(o ? { link: 'Link this layer' } : {}),
        reference: 'Insert cross-reference',
        ...(canReplace ? { replace: 'Edit cross-reference' } : {}),
      }
      if (!modes[linkType]) linkType = canReplace ? 'replace' : o ? 'link' : 'reference'
      const ref = linkType !== 'link'
      const kinds = ref ? { board: 'Artboard', layer: 'Layer' } : P.destinations
      if (!kinds[destType])
        destType = kinds[prior?.kind] ? prior.kind : b.headings.length ? 'layer' : 'board'
      const priorId = destType === prior?.kind ? prior.target : ''
      let s = select('Mode', 'Action', modes, linkType) + select('Kind', 'Destination', kinds, destType)
      if (destType === 'board')
        s += select(
          'Target',
          'Artboard',
          pages(b),
          priorId || pages(b).find(([key]) => key !== active())?.[0],
        )
      else if (destType === 'layer') {
        const entries = [...b.layers.values()].filter((v) => v.id !== o?.id || linkType === 'reference')
        if (!b.boards.has(destPage))
          destPage =
            b.layers.get(priorId)?.board ||
            b.headings.find((v) => v.id !== o?.id)?.board ||
            entries[0]?.board ||
            active()
        const choices = entries.filter((v) => v.board === destPage).sort((a, b) => +!!b.role - +!!a.role)
        s +=
          select('Dest', 'Artboard', pages(b), destPage) +
          select(
            'Target',
            'Destination layer',
            choices.map((v) => [v.id, (v.role ? P.roles[v.role] + ' · ' : '') + v.title]),
            priorId,
          )
        if (!choices.length) s += tip('Select an artboard with another visible layer.')
      } else
        s += field(
          'Target',
          kinds[destType],
          priorId,
          `maxlength="2000" placeholder="${{ web: 'https://example.org/', email: 'name@example.org', doi: '10.1000/example' }[destType]}"`,
        )
      if (ref) {
        let style = 'labelPage',
          prefix = '',
          suffix = ''
        const available = Object.entries(formats).filter(
          ([id]) => id !== 'labelTitle' || destType === 'layer',
        )
        if (linkType === 'replace' && priorId && P.target(b, prior)) {
          for (const [key] of available.sort((a, b) => b[0].length - a[0].length)) {
            const pattern = P.reference(b, prior, key),
              pos = o.field.pattern.indexOf(pattern)
            if (pos < 0) continue
            style = key
            prefix = o.field.pattern.slice(0, pos).trim()
            suffix = o.field.pattern.slice(pos + pattern.length).trim()
            break
          }
        }
        s +=
          select('Style', 'Show', available, style) +
          line(field('Prefix', 'Text before', prefix), field('Suffix', 'Text after', suffix)) +
          line(
            num('Size', 'Type size', linkType === 'replace' ? o.fs : 22, 1, 400, 0.5),
            color('Color', 'Ink', linkType === 'replace' ? o.color : '#5745b3'),
          ) +
          tip(
            'The text follows the destination. Move the new reference anywhere on the page after applying.',
          )
      } else
        s += tip(
          'Links work in Present. Include links when exporting PDF or PowerPoint. External addresses can be copied without leaving Cellfolio.',
        )
      return s
    }

    function contentsForm(o, lists) {
      const c = o?.contents || P.contents(),
        e = round(draft.w * 0.12),
        y = round(draft.h * 0.12)
      return (
        select(
          'ListID',
          'Frame',
          [
            ['', 'New contents frame'],
            ...lists.map((v) => [v.id, v.contents.title || P.collections[v.contents.list]]),
          ],
          o?.id || '',
        ) +
        select('List', 'List of', P.collections, c.list) +
        field('Title', 'Frame title', c.title, 'maxlength="120"') +
        line(num('Cols', 'Columns', c.columns, 1, 4), num('Level', 'Max level', c.level, 1, 4)) +
        line(
          num('Size', 'Type size', c.size, 1, 400, 0.5),
          num('Leading', 'Spacing', c.leading, 1.1, 4, 0.1),
        ) +
        line(color('Color', 'Text', c.color), color('Accent', 'Numbers', c.accent)) +
        check('Leaders', 'Dotted leaders', c.leaders) +
        check('Numbers', 'Numbered labels', c.numbers) +
        check('Self', 'Include this page', c.self) +
        check('Local', 'This section only', c.sectionOnly) +
        '<details><summary>Frame and range</summary>' +
        line(
          num('Left', 'Left', o ? round(o.x) : e, -50000, 50000, 0.1),
          num('Top', 'Top', o ? round(o.y) : y, -50000, 50000, 0.1),
        ) +
        line(
          num('Width', 'Width', o ? round(o.w) : draft.w - 2 * e, 1, 50000, 0.1),
          num('Height', 'Height', o ? round(o.h) : draft.h - 2 * y, 1, 50000, 0.1),
        ) +
        line(num('First', 'First entry', 1 + c.offset, 1, 12001), num('Limit', 'Limit', c.limit, 1, 300)) +
        tip('To continue a list in a second frame, set the first entry to the next number.') +
        '</details>'
      )
    }
    function options() {
      return draft.things
        .filter((o) => !o.running && !o.contents && !o.locked && P.visible(o))
        .slice()
        .reverse()
    }
    function updateForm() {
      clearTimeout(preview)
      touched = false
      candidate = null
      const b = book(),
        layers = options(),
        frames = draft.things.filter((v) => v.contents && !v.locked)
      let o = source(),
        s = '',
        clear = false,
        setLabel = 'Use settings',
        canSet = true
      for (const k of Object.keys(tabs)) btn('tab-' + k).setAttribute('aria-pressed', String(tab === k))
      if (tab === 'section') {
        s = sectionForm(b)
        clear = !!draft.section
        setLabel = draft.section ? 'Update section' : 'Start section'
      } else if (tab === 'running') {
        s = runningForm()
        clear = B.items(draft).some((v) => v.running === running)
        setLabel = running === 'header' ? 'Set header' : 'Set footer'
      } else if (tab === 'contents') {
        o = newList ? null : frames.includes(o) ? o : frames[0]
        layer = o?.id || ''
        s = contentsForm(o, frames)
        setLabel = o ? 'Update contents' : 'Add contents'
        clear = !!o
      } else {
        if (!layers.includes(o)) o = layers.find((v) => v.heading) || layers[0]
        layer = o?.id || ''
        if (o) s = chooseLayer(o, layers)
        if (tab === 'mark') {
          s += o
            ? markForm(o)
            : tip(
                'Choose a page with unlocked artwork. You can mark any layer, including a text label, table, chart or image.',
              )
          clear = !!o?.heading
          canSet = !!o
          setLabel = o?.heading ? 'Update label' : 'Mark layer'
        } else {
          s += linkForm(b, o)
          clear = !!o?.hyperlink && linkType !== 'reference'
          setLabel =
            linkType === 'link'
              ? 'Set link'
              : linkType === 'replace'
                ? 'Update reference'
                : 'Insert reference'
        }
      }
      const form = f('Form')
      form.innerHTML = `<h3>${tabs[tab][1]}</h3>` + s
      if (f('Start')) f('Start').disabled = !checked('Restart')
      btn('clear').hidden = !clear
      btn('clear').title =
        tab === 'running'
          ? 'Remove this running line in the selected range'
          : tab === 'contents'
            ? 'Remove the selected frame'
            : tab === 'link'
              ? 'Remove the hyperlink'
              : 'Remove this setting'
      btn('set').disabled = !canSet
      btn('set').textContent = setLabel
      f('Hint').textContent = hint(draft, o)
      form.scrollTop = 0
      notify()
      render(draft)
    }
    function resetChoice() {
      destType = ''
      destPage = ''
      linkType = ''
      newList = false
    }
    function hint(d, o) {
      if (tab === 'contents') {
        if (!o?.contents) return 'Start with Artboards or mark a layer as a heading.'
        const a = P.layout(o),
          issue = P.listIssues(o)[0]
        return a.shown + ' of ' + a.total + ' entries' + (issue ? ' · ' + issue[2] : '')
      }
      if (tab === 'section') {
        const p = P.index(d).boards.get(B.active(d))
        return (p.section || 'No section name') + ' · ' + p.position + ' of ' + p.length + ' pages'
      }
      if (tab === 'running') {
        const count = B.items(d).filter((v) => v.running === running && !v.folioHidden).length
        return count + ' visible ' + (running === 'header' ? 'header' : 'footer') + (count === 1 ? '' : 's')
      }
      if (!o) return ''
      if (o.linkIssue || o.fieldError) return o.linkIssue || o.fieldError
      if (tab === 'mark' && o.heading) {
        const h = P.index(d).layers.get(o.id)
        return h?.number ? h.label + ' · ' + h.title : h?.title || ''
      }
      if (tab === 'link' && isRef(o)) return o.text
      if (tab === 'link' && o.hyperlink) {
        const p = P.target(P.index(d), o.hyperlink)
        return 'Linked to ' + (p?.title || p?.name || o.hyperlink.target)
      }
      return 'Click artwork in the preview to select it.'
    }
    function command(clear = false) {
      const options = { action: tab }
      let ids = []
      if (tab === 'section') {
        options.values = {
          name: val('Name'),
          format: val('Format'),
          prefix: val('Prefix'),
          ...(checked('Restart') ? { start: numVal('Start') } : {}),
        }
      } else if (tab === 'running') {
        const b = book(),
          group = b.boards.get(active()).group
        options.boards = [...b.boards.values()]
          .filter(
            (p) =>
              range === 'all' ||
              (range === 'one'
                ? p.id === active()
                : range === 'section'
                  ? p.group === group
                  : p.ordinal % 2 === (range === 'odd' ? 1 : 0)),
          )
          .map((p) => p.id)
        options.values = {
          position: running,
          pattern: val('Pattern'),
          align: val('Align'),
          size: numVal('Size'),
          margin: numVal('Margin'),
          color: val('Color'),
        }
        if (clear) options.values = { position: running }
      } else if (tab === 'mark') {
        ids = [layer]
        options.values = {
          role: val('Role'),
          label: val('Label').trim(),
          level: numVal('Level'),
          ...(val('Order') ? { order: numVal('Order') } : {}),
        }
      } else if (tab === 'link') {
        if (linkType !== 'reference') ids = [layer]
        options.values = { kind: destType, target: val('Target') }
        if (!clear && linkType !== 'link') {
          Object.assign(options, {
            action: 'reference',
            format: val('Style'),
            prefix: val('Prefix').trim(),
            suffix: val('Suffix').trim(),
            size: numVal('Size'),
            color: val('Color'),
            replace: linkType === 'replace',
          })
        }
      } else if (tab === 'contents') {
        if (val('ListID')) ids = [val('ListID')]
        if (clear) return { op: 'delete', ids }
        Object.assign(options, {
          x: numVal('Left'),
          y: numVal('Top'),
          w: numVal('Width'),
          h: numVal('Height'),
        })
        options.values = {
          list: val('List'),
          title: val('Title'),
          columns: numVal('Cols'),
          size: numVal('Size'),
          leading: numVal('Leading'),
          level: numVal('Level'),
          offset: numVal('First') - 1,
          limit: numVal('Limit'),
          color: val('Color'),
          accent: val('Accent'),
          leaders: checked('Leaders'),
          sectionOnly: checked('Local'),
          self: checked('Self'),
          numbers: checked('Numbers'),
        }
      }
      if (clear) {
        options.clear = true
        if (tab !== 'running') delete options.values
      }
      return { op: 'publication', ids, options }
    }
    function compute(clear = false) {
      clearTimeout(preview)
      try {
        const cmd = command(clear)
        candidate = engine.author.edit(draft, [cmd])
        const d = candidate.doc,
          id = candidate.selection[0] || layer
        const o = d.things.find((v) => v.id === id)
        if (o?.fieldError && ['reference', 'running'].includes(cmd.options?.action))
          throw Error(o.fieldError)
        f('Hint').textContent = hint(d, o)
        notify()
        render(d, id)
        return true
      } catch (e) {
        candidate = null
        notify(errorMessage(e), true)
        return false
      }
    }
    function stage(force = false, clear = false) {
      if (!force && !touched) return true
      if (!compute(clear)) return false
      draft = candidate.doc
      changes++
      if (tab === 'contents' || (tab === 'link' && linkType === 'reference')) {
        layer = candidate.selection[0] || ''
        resetChoice()
      }
      touched = false
      return true
    }
    function switchPage(id) {
      if (!id || !stage()) return
      draft = B.choose(draft, id)
      layer = ''
      resetChoice()
      updateForm()
      f('Pages').querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' })
    }
    function editSetting() {
      touched = true
      candidate = null
      clearTimeout(preview)
      preview = setTimeout(() => compute(), 100)
      notify()
    }
    function input(e) {
      const id = e.target.id
      if (!id?.startsWith('bk')) return
      if (['bkSource', 'bkPosition', 'bkListID'].includes(id)) {
        const choice = e.target.value
        if (id === 'bkListID') e.target.value = layer
        if (!stage()) {
          e.target.value = id === 'bkListID' ? layer : id === 'bkPosition' ? running : layer
          return
        }
        resetChoice()
        if (id === 'bkPosition') running = choice
        else {
          layer = choice
          newList = !choice
        }
        updateForm()
        return
      }
      if (['bkMode', 'bkKind', 'bkDest'].includes(id)) {
        if (id === 'bkMode') linkType = val('Mode')
        if (id === 'bkKind') {
          destType = val('Kind')
          destPage = ''
        }
        if (id === 'bkDest') destPage = val('Dest')
        updateForm()
        if (val('Target')) editSetting()
        return
      }
      if (id === 'bkRange') range = val('Range')
      if (id === 'bkRestart') f('Start').disabled = !checked('Restart')
      if (id === 'bkList' && ['Contents', ...Object.values(P.collections)].includes(val('Title')))
        f('Title').value = val('List') === 'titles' ? 'Contents' : P.collections[val('List')]
      editSetting()
    }
    f('Form').addEventListener('input', input)
    root.onclick = (e) => {
      const button = e.target.closest('button'),
        a = button?.dataset.bk
      if (button?.dataset.page) return switchPage(button.dataset.page)
      if (button?.dataset.insert) {
        const input = f('Pattern')
        input.setRangeText(button.dataset.insert, input.selectionStart, input.selectionEnd, 'end')
        input.focus()
        editSetting()
        return
      }
      if (e.target.closest('#bkSheet') && ['mark', 'link', 'contents'].includes(tab)) {
        const rect = f('Sheet').getBoundingClientRect()
        const x = (draft.w * (e.clientX - rect.x)) / rect.width,
          y = (draft.h * (e.clientY - rect.y)) / rect.height
        const found = (
          tab === 'contents' ? draft.things.filter((v) => v.contents && !v.locked) : options()
        ).find((o) => {
          const b = G.bounds(o)
          return x >= b.x - 2 && x <= b.x + b.w + 2 && y >= b.y - 2 && y <= b.y + b.h + 2
        })
        if (found && found.id !== layer && stage()) {
          layer = found.id
          resetChoice()
          updateForm()
        }
        return
      }
      if (!a) return
      if (a === 'cancel' || a === 'close') return root.close()
      if (a === 'reset') {
        draft = base
        layer = sel.length === 1 ? sel[0] : ''
        changes = 0
        resetChoice()
        updateForm()
        return
      }
      if (a === 'set' || a === 'clear') {
        if (stage(true, a === 'clear')) updateForm()
        return
      }
      if (a === 'present') {
        if (touched && !compute()) return
        return present(touched ? candidate.doc : draft)
      }
      if (a === 'prev' || a === 'next') {
        const p = book().boards.get(active())
        return switchPage(B.records(draft)[p.ordinal + (a === 'next' ? 0 : -2)]?.id)
      }
      if (!stage()) return
      if (a === 'apply') {
        if (doc !== base || activeDraft !== start)
          return notify('The figure changed. Reopen Pages & references.', true)
        root.close()
        applyBoard(draft, layer && draft.things.some((o) => o.id === layer) ? [layer] : [])
      } else if (a === 'page') {
        try {
          draft = engine.author.edit(draft, [{ op: 'artboard', options: { action: 'new' } }]).doc
          changes++
          switchPage(B.active(draft))
        } catch (e) {
          notify(errorMessage(e), true)
        }
      } else if (a.startsWith('tab-')) {
        tab = a.slice(4)
        resetChoice()
        updateForm()
      }
    }
    root.addEventListener('close', () => {
      clearTimeout(preview)
      version++
    })
    root.showModal()
    iconify(root)
    updateForm()
    f('Pages').querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' })
  }

  function present(d = doc) {
    const b = P.index(d),
      boards = [...b.boards.values()]
    const ids = boards.map((p) => p.id),
      pages = ids.map((k) => B.page(d, k))
    const nav = P.navigation(pages, ids)
    let i = ids.indexOf(B.active(d)),
      serial = 0
    const history = []
    const root = dialog(
      'bookReader',
      'Present figure',
      `<div class="bkReaderInner">
      <div class="bkHead">
       ${button('browse', 'list', 'Browse pages', '', true)}${button('back', 'undo-2', 'Back to previous view', '', true)}
       <strong id="readerTitle"></strong><div class="spacer"></div>
       ${button('links', 'link', 'Show clickable areas', '', true)}
       ${button('full', 'maximize', 'Full screen', '', true)}
       ${button('close', 'x', 'Close presentation', '', true)}
      </div>
      <div class="bkReading">
       <div id="readerIndex" hidden></div>
       <div class="bkStageView"><div class="bkBounds"><div id="readerSheet" class="bkPaper"></div></div></div>
      </div>
      <div class="bkRow bkReaderFoot">${button('first', 'chevrons-left', 'First page', '', true)}${button('prev', 'chevron-left', 'Previous page', '', true)}
       <select id="readerPage" aria-label="Page">${boards.map((p) => option(p.ordinal - 1, p.ordinal + '  ·  ' + p.name, i)).join('')}</select>
       ${button('next', 'chevron-right', 'Next page', '', true)}${button('last', 'chevrons-right', 'Last page', '', true)}
      </div>
      <div id="readerAddress" hidden>
       <div class="bkRow"><strong>External address</strong><div class="spacer"></div>${button('hide', 'x', 'Close address', '', true)}</div>
       <p>Copy this address if you need it. Cellfolio has not opened it.</p>
       <div class="bkRow"><input id="readerURL" aria-label="External address" readonly>${button('copy', 'copy', 'Copy', 'primary')}</div>
      </div>
    </div>`,
    )
    const q = (s) => root.querySelector(s),
      btn = (k) => q('[data-bk="' + k + '"]'),
      frame = q('#readerSheet')
    q('#readerIndex').innerHTML = nav.sheets
      .map(
        (p, j) =>
          `<button data-index="${j}">${j + 1} · ${esc(p.title)}</button>` +
          p.bookmarks
            .map((o, k) =>
              o.title === p.title
                ? ''
                : `<button class="bkMark" style="padding-left:${10 + 13 * o.level}px" data-index="${j}" data-mark="${k}">${esc(o.title)}</button>`,
            )
            .join(''),
      )
      .join('')
    async function show(next, anchor, remember = true) {
      if (!Number.isInteger(next) || !pages[next]) return
      if (remember && next !== i) {
        history.push(i)
        if (history.length > 300) history.shift()
      }
      i = next
      const n = ++serial,
        p = pages[i],
        v = boards[i],
        row = nav.sheets[i]
      q('#readerAddress').hidden = true
      q('#readerPage').value = i
      q('#readerTitle').textContent = [
        d.name,
        v.section !== p.name && v.section !== d.name ? v.section : '',
        p.name !== d.name ? p.name : '',
        v.folio ? 'p. ' + v.folio : '',
      ]
        .filter(Boolean)
        .join('    /    ')
      btn('prev').disabled = btn('first').disabled = !i
      btn('next').disabled = btn('last').disabled = i === pages.length - 1
      btn('back').disabled = !history.length
      btn('links').disabled = !row.links.length
      for (const el of q('#readerIndex').querySelectorAll('[data-index]:not([data-mark])'))
        el.setAttribute('aria-current', String(+el.dataset.index === i))
      frame.replaceChildren()
      try {
        await loadDoc(p)
        if (!root.open || serial !== n) return
        const links = row.links
          .map(
            (link, k) =>
              `<button data-jump="${k}" aria-label="${esc(link.title)}" title="${esc(link.title)}" style="${boxStyle(link.bounds, p)}"></button>`,
          )
          .join('')
        const pulse = anchor?.layer ? `<span class="bkOutline" style="${boxStyle(anchor, p)}"></span>` : ''
        sheet(frame, p, links + pulse)
      } catch (e) {
        if (serial === n) frame.textContent = 'Cannot display this page. ' + errorMessage(e)
      }
    }
    function close() {
      if (document.fullscreenElement === q('.bkReaderInner')) document.exitFullscreen().catch(() => {})
      root.close()
    }
    q('#readerPage').onchange = (e) => show(+e.target.value)
    root.onkeydown = (e) => {
      e.stopPropagation()
      if (e.key === 'Escape') {
        if (!q('#readerAddress').hidden) {
          e.preventDefault()
          q('#readerAddress').hidden = true
        }
        return
      }
      if (
        e.target.matches('input,select') ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        !q('#readerAddress').hidden
      )
        return
      if (
        ['ArrowRight', 'ArrowDown', 'PageDown'].includes(e.key) ||
        (e.key === ' ' && !e.target.matches('button'))
      )
        show(i + 1)
      else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) show(i - 1)
      else if (e.key === 'Home') show(0)
      else if (e.key === 'End') show(pages.length - 1)
      else if (e.key === 'Backspace' && history.length) show(history.pop(), null, false)
      else if (e.key === 'f') btn('full').click()
      else return
      e.preventDefault()
    }
    root.onclick = async (e) => {
      const node = e.target.closest('button')
      if (!node) {
        if (!q('#readerAddress').hidden && !e.target.closest('#readerAddress'))
          q('#readerAddress').hidden = true
        return
      }
      const { bk, index, mark, jump } = node.dataset
      if (index != null) return show(+index, nav.sheets[index].bookmarks[mark])
      if (jump != null) {
        const link = nav.sheets[i].links[jump]
        if (link.dest) return show(link.dest.page, link.dest)
        q('#readerURL').value = link.url
        q('#readerAddress').hidden = false
        btn('copy').lastChild.textContent = 'Copy'
        q('#readerURL').select()
        return
      }
      if (bk === 'close') close()
      else if (bk === 'prev') show(i - 1)
      else if (bk === 'next') show(i + 1)
      else if (bk === 'first') show(0)
      else if (bk === 'last') show(pages.length - 1)
      else if (bk === 'back') show(history.pop(), null, false)
      else if (bk === 'browse') {
        q('#readerIndex').hidden = !q('#readerIndex').hidden
        node.setAttribute('aria-pressed', String(!q('#readerIndex').hidden))
      } else if (bk === 'links') {
        node.setAttribute('aria-pressed', String(frame.classList.toggle('bkReveal')))
      } else if (bk === 'full') {
        try {
          if (document.fullscreenElement) await document.exitFullscreen()
          else await q('.bkReaderInner').requestFullscreen()
        } catch {
          node.hidden = true
        }
      } else if (bk === 'hide') q('#readerAddress').hidden = true
      else if (bk === 'copy') {
        try {
          await navigator.clipboard.writeText(q('#readerURL').value)
          node.lastChild.textContent = 'Copied'
        } catch {
          q('#readerURL').select()
        }
      }
    }
    root.showModal()
    iconify(root)
    if (!document.fullscreenEnabled) btn('full').hidden = true
    show(i)
  }
  return { open, present }
})()
acts.publication = () => PublicationUI.open()
acts.headings = () => PublicationUI.open('mark')
acts.hyperlink = () => PublicationUI.open('link')
acts.pageContents = () => PublicationUI.open('contents')
acts.runningText = () => PublicationUI.open('running')
acts.presentFigure = () => PublicationUI.present()
