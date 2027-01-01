// Review rebuilt figures and distinguish them from stored results before placing.
const WorkbookReview = (() => {
  const P = WorkbookProjects
  const num = (n, s) => n + ' ' + (n === 1 ? s : s === 'analysis' ? 'analyses' : s + 's')
  const short = (n) => (Number.isFinite(n) ? Number(n.toPrecision(8)).toString() : '')
  const title = (s) =>
    String(s || '')
      .trim()
      .replaceAll('_', ' ')
      .toLowerCase()
      .replace(/^./, (z) => z.toUpperCase())
  const select = (k, label, options, initial) =>
    `<label class="wp-field"><span>${esc(label)}</span><select data-wp-field="${k}">${LabUI.options(options, initial)}</select></label>`
  const toggle = (k, label, on) =>
    `<label class="lab-check"><input type="checkbox" data-wp-field="${k}" ${on ? 'checked' : ''}>${esc(label)}</label>`
  function entry(p) {
    const count = [
      num(p.graphs.length, 'graph'),
      num(p.analyses.length, 'analysis'),
      num(p.layouts.length, 'layout'),
    ].join(' · ')
    return `<button type="button" class="wp-entry" id="wbRecover">${ico('panels-top-left')}<span><b>Rebuild figure</b><small>${esc(count)}</small></span>${ico('chevron-right')}</button>`
  }
  function open(ui, { initial, get, file, recovery, excluded, back }) {
    const { project: p, details } = initial
    const canUse = DataExplorer.canUsePage(recovery.original)
    const hasDrawing = p.graphs.some((g) => g.drawing?.labels || g.drawing?.axes)
    const hasGraphs = p.graphs.some((v) => !P.available(initial, v))
    const accepted = (l) =>
      l.graphs.length > 0 &&
      l.graphs.length <= 12 &&
      l.graphs.every((i) => i != null && !P.available(initial, p.graphs[i]))
    const first = p.layouts.findIndex(accepted)
    const available = p.graphs.findIndex((v) => !P.available(initial, v))
    const refits = new Set()
    const sets = {
      graphs: new Set(first >= 0 ? p.layouts[first].graphs : available >= 0 ? [available] : []),
      analyses: new Set(),
      records: new Set(),
      sheets: new Set(),
    }
    const labels = { graphs: 'Graphs', analyses: 'Recalculate', records: 'Saved results', sheets: 'Sheets' }
    const tabs = { graphs: p.graphs, analyses: p.analyses, records: p.analyses, sheets: details }
    const hasRecords = p.analyses.some((v) => v.records)
    const visible = Object.keys(tabs).filter((k) => tabs[k].length && (k !== 'records' || hasRecords))
    let active = hasGraphs ? 'graphs' : hasRecords ? 'records' : p.analyses.length ? 'analyses' : 'sheets'
    let timer,
      number = 0,
      preview = null,
      cache,
      stamp = '',
      tab = 'page',
      limit = 80
    const methods = (v) => v.proposal?.scope || title(v.kind)
    const marked = new Map()
    const pages = [
      ['', 'Custom selection'],
      ...p.layouts.map((l, i) => [
        String(i),
        l.title + (accepted(l) ? (l.drawing ? ' · positions' : '') : ' · incomplete'),
      ]),
    ]
    ui.overlay(
      'Rebuild figure',
      `<div id="wpReview">
      <section id="wpPicker">
       <div class="wp-row"><strong title="${esc(file.name)}">${esc(file.name)}</strong><button type="button" data-wp="back" class="wp-link">Import sheets</button></div>
       ${p.layouts.length ? select('layout', 'Original layout', pages, first >= 0 ? String(first) : '') : ''}
       <div class="wp-tabs" aria-label="Project contents">${visible.map((k) => `<button type="button" data-wp-tab="${k}">${labels[k]}<span></span></button>`).join('')}</div>
       <div class="wp-row"><input id="wpFind" type="search" placeholder="Find in this list…" aria-label="Find a project item"><button type="button" data-wp="clear" class="wp-link">Clear</button></div>
       <div id="wpHint"></div>
       <div id="wpList" class="lab-scroll"></div>
      </section>
      <section id="wpCentre">
       <div class="wp-row"><div class="wp-tabs"><button type="button" data-wp-view="page">Preview</button><button type="button" data-wp-view="compare">Check values</button><button type="button" data-wp-view="sources">Sources</button></div><span id="wpTotal"></span></div>
       <div id="wpPaper" aria-live="polite"></div>
       <div id="wpNotice" class="lab-scroll"></div>
      </section>
      <section class="lab-scroll" id="wpOptions">
       <strong>Appearance</strong>
       ${select(
         'destination',
         'Add to',
         [
           ...(canUse
             ? [
                 ['fit', 'Size page to panels'],
                 ['page', 'Keep page size'],
               ]
             : []),
           ['board', 'New artboard'],
         ],
         canUse ? 'fit' : 'board',
       )}
       ${select(
         'arrangement',
         'Arrange',
         [
           ['auto', p.layouts.some((l) => l.drawing) ? 'Prefer saved positions' : 'Automatic'],
           ['grid', 'Grid'],
           ['feature', 'Focus'],
           ['banner', 'Wide top'],
           ['row', 'Row'],
           ['stack', 'Stack'],
         ],
         'auto',
       )}
       ${select(
         'preset',
         'Style',
         Object.entries(ScienceData.looks).map(([k, v]) => [k, v.name]),
         'paper',
       )}
       ${select(
         'labels',
         'Panel letters',
         [
           ['lower', 'a b c'],
           ['upper', 'A B C'],
           ['numbers', '1 2 3'],
           ['none', 'None'],
         ],
         'lower',
       )}
       ${toggle('frames', 'Panel frames', false)}
       ${toggle('slices', 'Export areas', false)}
       ${
         hasDrawing
           ? `<strong>Original graph</strong>
       ${toggle('sourceLabels', 'Graph and axis titles', true)}
       ${toggle('sourceLegend', 'Legend names in order', false)}
       ${toggle('sourceType', 'Label sizes', false)}
       ${toggle('sourceRatio', 'Match plot proportions', false)}
       ${select(
         'sourceRanges',
         'Axis limits',
         [
           ['auto', 'Fit to data'],
           ['safe', 'Saved if all values fit'],
           ['saved', 'Fixed saved limits'],
         ],
         'auto',
       )}
       <small id="wpLimitInfo" hidden></small>`
           : ''
       }
       <strong>Measurements</strong>
       ${select(
         'mark',
         'XY drawing',
         [
           ['linepoints', 'Lines and points'],
           ['points', 'Points'],
           ['line', 'Line'],
           ['step', 'Steps'],
           ['smooth', 'Smooth'],
         ],
         'linepoints',
       )}
       ${select(
         'error',
         'Raw replicates',
         [
           ['sd', 'Mean ± SD'],
           ['sem', 'Mean ± SEM'],
           ['iqr', 'Median and IQR'],
           ['ci', 'Mean and CI'],
           ['none', 'Mean only'],
         ],
         'sd',
       )}
       ${toggle('points', 'Show observations', true)}
       ${toggle('excluded', 'Include excluded values', excluded)}
       ${
         p.analyses.length
           ? select(
               'output',
               'New calculations',
               [
                 ['both', 'Graph and table'],
                 ['graph', 'Graph only'],
                 ['table', 'Table only'],
               ],
               'both',
             )
           : ''
       }
      </section>
    </div>`,
      'Add to figure',
      async (layer) => {
        if (!preview || !layer.contains(root)) return false
        const ready = preview
        root.inert = true
        try {
          return await recovery.place(ready, () => root.isConnected)
        } finally {
          root.inert = false
        }
      },
      'layout-grid',
    )
    const root = ui.query('#wpReview'),
      q = (s) => root.querySelector(s),
      all = (s) => [...root.querySelectorAll(s)]
    const paper = q('#wpPaper'),
      info = q('#wpNotice'),
      submit = root.closest('form').querySelector('[type=submit]')
    const control = (k) => q('[data-wp-field="' + k + '"]')
    const field = (k) => (control(k)?.type === 'checkbox' ? control(k).checked : control(k)?.value)
    const refreshIcons = (el) => lucide.createIcons({ root: el })
    function updateChoices() {
      const scroll = q('#wpList'),
        old = scroll.scrollTop,
        filter = q('#wpFind').value.trim().toLowerCase()
      const source = tabs[active]
        .map((v, i) => [v, i])
        .filter(
          ([v]) =>
            (active !== 'records' || v.records) &&
            [
              v.title,
              v.name,
              v.kind,
              v.model,
              v.view,
              ...Object.values(v.drawing?.labels || {}).map((a) => a.text),
            ]
              .join(' ')
              .toLowerCase()
              .includes(filter),
        )
      q('#wpHint').textContent = {
        graphs: hasDrawing
          ? 'Select graphs. Check recovered labels and limits under Original graph.'
          : 'Choose data-linked graphs. Titles and links carry over. Layout and drawing styles are rebuilt.',
        analyses:
          'Select a method to run it here. Check its assumptions and compare the results before placing.',
        records: 'Keep saved settings and values as independent worksheets. These values stay fixed.',
        sheets: 'Sources for your selections are included. Add any other worksheets here.',
      }[active]
      scroll.innerHTML =
        source
          .slice(0, limit)
          .map(([v, i]) => {
            const title = v.title || v.name,
              selected = sets[active].has(i)
            let why = '',
              detail = ''
            if (active === 'graphs') {
              why = P.available(initial, v)
              const sources = v.inputs.map((m) => details[m.sheet])
              detail = sources
                .map((t) => (t?.result ? 'Saved · ' + (t.view || t.name) : t?.name))
                .join(' + ')
              if (v.drawing) {
                const summary = ['x', 'y']
                  .flatMap((axis) => {
                    const name = v.drawing.labels?.[axis]?.text,
                      range = v.drawing.axes?.[axis]
                    if (!name && !range) return []
                    return [
                      (name || axis.toUpperCase()) + (range ? ' ' + range.min + ' to ' + range.max : ''),
                    ]
                  })
                  .join(' · ')
                if (summary) detail = [detail, summary].filter(Boolean).join(' · ')
              }
            } else if (active === 'analyses') {
              why = P.available(initial, v, true)
              detail = methods(v)
            } else if (active === 'records')
              detail = [v.model || title, v.status && v.status !== 'VALID' ? v.status : 'Saved values']
                .filter(Boolean)
                .join(' · ')
            else
              detail = [
                v.view || v.kind,
                v.rows != null ? num(v.rows, 'row') : '',
                v.result ? 'Saved result' : null,
              ]
                .filter(Boolean)
                .join(' · ')
            const fit = active === 'graphs' ? P.linkedFit(initial, v) : null
            const row = `<label class="wp-item ${why ? 'wp-unlinked' : ''}"><input type="checkbox" data-wp-item="${i}" ${selected ? 'checked' : ''} ${why ? 'disabled' : ''}><span><b>${esc(title)}</b><small>${esc(why || detail)}</small></span></label>`
            if (fit == null) return row
            const events = p.analyses[fit].proposal?.method === 'survival'
            return `<div class="wp-refit">${row}<label class="lab-check"><input type="checkbox" data-wp-refit="${i}" ${refits.has(i) ? 'checked' : ''} ${selected ? '' : 'disabled'}>${events ? 'Recalculate from events' : 'Refit from measurements'}</label><small>${esc(events ? 'Kaplan–Meier' : p.analyses[fit].model || 'Separate curves')} · Check values before placing.</small></div>`
          })
          .join('') +
        (source.length > limit
          ? '<button type="button" class="border" data-wp="more">Show more</button>'
          : '')
      if (!source.length) scroll.textContent = 'No matches'
      scroll.scrollTop = old
      for (const btn of all('[data-wp-tab]')) {
        const key = btn.dataset.wpTab
        btn.setAttribute('aria-pressed', String(key === active))
        btn.querySelector('span').textContent = sets[key].size || ''
      }
    }
    function table(headers, rows) {
      return `<table><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(String(c ?? ''))}</td>`).join('')}</tr>`).join('')}</tbody></table>`
    }
    function recordView(v) {
      const rows = v.rows,
        heading = esc(v.name)
      return `<details><summary>${heading} · ${num(rows.length, 'row')}</summary>${table(
        v.headers.slice(0, 8),
        rows.slice(0, 60).map((r) => r.slice(0, 8)),
      )}${rows.length > 60 || v.headers.length > 8 ? '<p>Preview of the first 60 rows and eight columns. Open the sheet for all values.</p>' : ''}</details>`
    }
    function report() {
      for (const el of all('[data-wp-view]'))
        el.setAttribute('aria-pressed', String(el.dataset.wpView === tab))
      if (!preview) return
      if (tab === 'page' && preview.outputs.length) {
        paper.innerHTML = ''
        const img = new Image()
        img.alt = 'Preview of the rebuilt panels'
        img.src = preview.picture
        paper.append(img)
        return
      }
      if (tab === 'sources' || tab === 'page') {
        paper.innerHTML = `<div class="wp-doc lab-scroll"><h4>${num(preview.sheets.length, 'worksheet')}</h4>${preview.sheets.map(recordView).join('')}<h4>Import notes</h4>${preview.messages.map((n) => `<p>${esc(n)}</p>`).join('')}</div>`
        return
      }
      const results = preview.items.filter((item) => item.analysis != null)
      let html = results
        .map((item) => {
          const rows = item.checks.map((v) => [
            v.field,
            short(v.saved),
            short(v.calculated),
            v.agrees && v.difference === 0 ? '0' : v.difference.toExponential(3),
            v.agrees ? 'Agrees' : 'Review',
          ])
          const fields = item.options.columns.map(
            (i) => preview.sheets.find((s) => s.id === item.sheet)?.headers[i],
          )
          return `<section><h4>${esc(item.title)}</h4><p>${esc(item.scope)}</p><p><b>Input order</b> ${esc(fields.join(' · '))}</p>
         ${rows.length ? table(['Measure', 'Saved', 'Recalculated', 'Change', 'Check'], rows) : '<p>No matching full-precision values were found. Review the saved results separately.</p>'}
         ${item.notes.length ? `<details><summary>Method notes</summary>${item.notes.map((n) => `<p>${esc(n)}</p>`).join('')}</details>` : ''}</section>`
        })
        .join('')
      paper.innerHTML = `<div class="wp-doc lab-scroll">${html || '<p>Select an analysis under Recalculate to compare new values with the saved results.</p>'}${results.length ? '<p>Agrees means the absolute difference is at most 10⁻⁸ times the larger absolute value. Change is recalculated minus saved. Each check applies to that value alone. Displayed values are rounded.</p>' : ''}</div>`
    }

    function choice() {
      const layout = field('layout')
      const count = sets.graphs.size + sets.analyses.size * (field('output') === 'both' ? 2 : 1)
      return {
        layout: layout === '' || layout == null ? undefined : +layout,
        graphs: [...sets.graphs],
        refit: [...refits].filter((i) => sets.graphs.has(i)),
        analyses: [...sets.analyses],
        records: [...sets.records],
        sheets: [...sets.sheets],
        output: field('output') || 'both',
        sourceLayout: !!(
          field('arrangement') === 'auto' &&
          layout !== '' &&
          layout != null &&
          p.layouts[+layout]?.drawing &&
          !sets.analyses.size &&
          sets.graphs.size === p.layouts[+layout].graphs.length
        ),
        mark: field('mark'),
        points: field('points'),
        error: field('error'),
        ...(hasDrawing
          ? Object.fromEntries(
              ['sourceLabels', 'sourceRanges', 'sourceType', 'sourceLegend', 'sourceRatio'].map((key) => [
                key,
                field(key),
              ]),
            )
          : {}),
        arrange: {
          arrangement:
            field('arrangement') === 'auto' ? (count === 3 ? 'feature' : 'grid') : field('arrangement'),
          destination: field('destination'),
          labels: field('labels'),
          preset: field('preset'),
          slices: field('slices'),
          frames: field('frames'),
          gap: 24,
          margin: 34,
        },
      }
    }
    function schedule() {
      if (hasDrawing) {
        const note = q('#wpLimitInfo')
        note.hidden = field('sourceRanges') === 'auto' && !field('sourceLegend')
        note.textContent = [
          field('sourceRanges') === 'saved'
            ? 'Fixed limits may hide values. Check both axes.'
            : field('sourceRanges') === 'safe'
              ? 'Automatic limits are used if values fall outside the saved range.'
              : '',
          field('sourceLegend') ? 'Check the legend order against the source.' : '',
        ]
          .filter(Boolean)
          .join(' ')
      }
      const now = ++number,
        valid = () => now === number && root.isConnected && ui.alive()
      clearTimeout(timer)
      submit.disabled = true
      preview = null
      q('#wpTotal').textContent = ''
      info.textContent = ''
      info.classList.remove('warn')
      paper.textContent = 'Preparing preview…'
      report()
      timer = setTimeout(async () => {
        try {
          if (!valid()) return
          const selected = choice(),
            plan = P.plan(initial, selected)
          const read = { ...plan.request, includeExcluded: field('excluded') }
          const next = JSON.stringify(read)
          let value = cache
          if (next !== stamp) {
            value = await get(read)
            if (!valid()) return
            cache = value
            stamp = next
            marked.clear()
          }
          const calculate = (args) => {
            if (!valid()) throw Error('Choose a preview again.')
            // Cache only small calculations for the current worksheet selection.
            const key = JSON.stringify([args.method, args.options, args.table.headers])
            const seen = marked.get(key)
            if (
              seen &&
              seen.rows.length === args.table.rows.length &&
              args.table.rows.every((row, i) => row === seen.rows[i])
            )
              return seen.result
            const promise = recovery.calculate(args)
            if (args.table.rows.length < 10000 && marked.size < 20)
              marked.set(key, { rows: args.table.rows, result: promise })
            return promise
          }
          const v = await P.prepare(value, selected, calculate, file.name)
          if (!valid()) return
          const out = P.place(engine, recovery.original, v, true)
          const picture = v.outputs.length
            ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgDoc(out.doc))
            : ''
          preview = { ...v, picture, messages: [...value.notes, ...v.warnings, ...out.warnings] }
          const checks = v.items.flatMap((o) => o.checks || []),
            diff = checks.filter((o) => !o.agrees)
          const alert = v.items.some((o) => o.snapshot)
          const message = diff.length
            ? num(diff.length, 'value') + ' to review in Check values.'
            : checks.length
              ? num(checks.length, 'value') + ' checked against the saved results.'
              : ''
          const note = v.items.some((o) => o.refit)
            ? 'Recalculated curves follow their input values. Original results remain in separate sheets.'
            : alert
              ? 'Saved curves and result sheets stay fixed when the input measurements change.'
              : v.outputs.length
                ? 'Linked panels update with their source sheets.'
                : 'Saved records and tables remain separate from any new calculations.'
          const first =
            v.warnings.find((s) => /fixed range can hide values/i.test(s)) ||
            out.warnings[0] ||
            v.warnings.find((s) =>
              /fixed range|kept the worksheet names|automatic limits|excluded|marked|shortened/i.test(s),
            )
          const alertVisible = !!diff.length || /fixed range can hide values/i.test(first || '')
          info.classList.toggle('warn', alertVisible)
          info.innerHTML = `<span>${ico(alertVisible ? 'triangle-alert' : 'info')}</span><span>${esc([message, note, first].filter(Boolean).join(' '))} <button type="button" class="wp-link" data-wp-view="sources">See sources</button></span>`
          refreshIcons(info)
          q('#wpTotal').textContent = [
            v.outputs.length ? num(v.outputs.length, 'panel') : '',
            num(v.sheets.length, 'sheet'),
          ]
            .filter(Boolean)
            .join(' · ')
          report()
          submit.lastChild.textContent = v.outputs.length ? 'Add to figure' : 'Import sheets'
          submit.disabled = false
        } catch (e) {
          if (!valid()) return
          paper.textContent = e.message
          preview = null
          submit.disabled = true
        }
      }, 120)
    }
    q('#wpFind').oninput = () => {
      limit = 80
      updateChoices()
    }
    root.onclick = async (e) => {
      const btn = e.target.closest('button')
      if (!btn) return
      if (btn.hasAttribute('data-wp-tab')) {
        active = btn.dataset.wpTab
        q('#wpFind').value = ''
        q('#wpList').scrollTop = 0
        limit = 80
        updateChoices()
        return
      }
      if (btn.dataset.wpView) {
        tab = btn.dataset.wpView
        report()
        return
      }
      if (btn.dataset.wp === 'clear') {
        sets[active].clear()
        if (active === 'graphs') refits.clear()
        if (active === 'graphs' && control('layout')) control('layout').value = ''
        updateChoices()
        schedule()
      }
      if (btn.dataset.wp === 'more') {
        limit += 80
        updateChoices()
      }
      if (btn.dataset.wp === 'back') {
        ++number
        await ui.event(back)
      }
    }
    root.onchange = (e) => {
      const el = e.target
      if (el.hasAttribute('data-wp-refit')) {
        const i = +el.dataset.wpRefit
        if (sets.graphs.has(i) && el.checked) refits.add(i)
        else refits.delete(i)
      } else if (el.hasAttribute('data-wp-item')) {
        const i = +el.dataset.wpItem
        if (el.checked) sets[active].add(i)
        else sets[active].delete(i)
        if (active === 'graphs') {
          const cb = q('[data-wp-refit="' + i + '"]')
          if (cb) {
            cb.disabled = !el.checked
            if (!el.checked) {
              refits.delete(i)
              cb.checked = false
            }
          }
        }
        if (active === 'graphs' && control('layout')) control('layout').value = ''
        for (const btn of all('[data-wp-tab]'))
          btn.querySelector('span').textContent = sets[btn.dataset.wpTab].size || ''
      } else if (el.dataset.wpField === 'layout' && el.value !== '') {
        refits.clear()
        const layout = p.layouts[+el.value]
        sets.graphs = new Set(layout.graphs.filter((i) => i != null && !P.available(initial, p.graphs[i])))
        active = 'graphs'
        q('#wpFind').value = ''
        updateChoices()
      } else if (!el.dataset.wpField) return
      schedule()
    }
    updateChoices()
    schedule()
  }
  return { entry, open }
})()
