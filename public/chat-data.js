// Results stay in the local message state. The history passed to an optional
// conversation provider never includes messages composed with local attachments.
const ChatData = (() => {
  const B = AssistantData
  const localTasks = new Set()
  const panels = new WeakMap()
  const node = (tag, cls, value) => {
    const n = document.createElement(tag)
    n.className = cls
    if (value != null) n.textContent = String(value)
    return n
  }
  function button(cls, label, action) {
    const b = node('button', cls, label)
    b.type = 'button'
    b.onclick = action
    return b
  }
  function pick(cls, label, entries, value, run) {
    const field = node('label', cls)
    field.append(node('span', '', label))
    const select = node('select', '')
    select.setAttribute('aria-label', label)
    for (const [k, v, disabled] of entries) {
      const o = new Option(v, String(k))
      o.disabled = !!disabled
      select.add(o)
    }
    select.value = String(value ?? '')
    select.onchange = () => run(select.value)
    field.append(select)
    return field
  }
  const sheetFor = (m) => m.data.sample || (doc.sheets || []).find((t) => t.id === m.sheetId)
  const descriptor = (m, t) =>
    [activeDraft, Artboards.active(doc), m.data.id, t.id, t.revision, t.rows.length, ...t.headers].join(
      '\u0000',
    )
  function plan(m, t) {
    const d = m.data
    return B.plan(d.catalog, d.id, t, d.assignment, m.labOptions?.['data:' + d.id], d.manual)
  }
  function clear(m) {
    const d = m.data
    d.pending?.abort()
    localTasks.delete(m)
    d.pending = null
    d.input = null
    d.result = d.error = d.stamp = d.receipt = d.output = null
  }
  function cancel() {
    for (const entry of localTasks) {
      const d = entry.data
      d.pending?.abort()
      d.pending = null
      d.error = 'Preview stopped. Check the inputs and try again.'
    }
    localTasks.clear()
  }
  function changeSheet(m, key) {
    clear(m)
    m.sheetId = key
    m.data.sample =
      m.data.attachment?.id === key
        ? m.data.attachment
        : (!doc.sheets?.some((s) => s.id === key) &&
            m.data.measurements?.sheets.find((t) => t.id === key)) ||
          null
    m.data.manual = undefined
    m.data.missing = false
    m.data.multiple = false
    paint(m)
  }
  function options(m, id) {
    const t = m.data && sheetFor(m)
    if (t && id === 'data:' + m.data.id) {
      const params = plan(m, t)
      if (!params.issue) return params.options
    }
    return m.labOptions?.[id]
  }
  function launch(m, id) {
    const d = m.data
    if (d?.missing || d?.multiple) return toast('Choose a worksheet before opening this result.')
    const initialOptions = options(m, id)
    if (d?.sample && id.startsWith('data:')) {
      const t = d.sample
      return openDataLab({
        method: id.slice(5),
        initialOptions,
        table: { ...Worksheets.contents(t), name: t.name },
        origin: t.origin || '',
        initialExample: !!t.example,
      })
    }
    return ToolFinder.launch(id, { sheetId: m.sheetId, options: initialOptions })
  }
  async function prepare(m, assignment, attachment, measurement) {
    const catalog = await LabUI.catalog('catalog')
    const choices = m.actions
      .map((k) => catalog.methods.find((method) => k === 'data:' + method.id))
      .filter(Boolean)
    if (!choices.length) return
    const attached = attachment?.sheet
    if ((attached || measurement) && choices.every((o) => o.settingsOnly)) return
    const measurements = measurement?.measurements
    const sheets = measurements?.sheets || (attached ? [attached] : doc.sheets || [])
    const requested = B.lookup(sheets, assignment)
    const selected = sheets.find((t) => t.id === m.sheetId)
    const matching =
      assignment.fields && !selected && !assignment.sheetName && sheets.length > 1
        ? sheets.filter((t) => B.requested(t, assignment)?.length)
        : []
    const index = measurements ? ImageSequence.tableIndex(sheets, assignment, measurement.index) : null
    const multiple = measurements ? index < 0 : matching.length > 1
    const active = measurements
      ? sheets[index]
      : requested || (!assignment.sheetName && !multiple && (selected || matching[0] || sheets[0]))
    m.sheetId = active?.id
    const suggested =
      attachment?.choice?.method === choices[0].id && !assignment.fields && attachment.choice.options
    if (suggested) {
      const { columns, ...style } = suggested
      const key = 'data:' + choices[0].id
      m.labOptions = { ...m.labOptions, [key]: { ...style, ...m.labOptions?.[key] } }
    }
    m.data = {
      attachment: attached,
      sample: (attached || measurements) && active,
      measurements,
      manual: suggested?.columns,
      id: choices[0].id,
      choices,
      catalog,
      assignment,
      missing: !!(assignment.sheetName && !requested),
      multiple,
    }
    if (active && choices.length === 1 && (assignment.fields || suggested?.columns)) {
      const params = plan(m, active)
      // Only run a compact named request automatically. Larger analyses
      // and questions without named variables start with input review.
      if (
        !params.issue &&
        params.rows <= 10000 &&
        params.columns.length <= 12 &&
        /^(?:xy|hist|raincloud|violin|boxplot|dotplot|paired|welch|student|anova|describe|correlation|linear|meanbar|bars|heatmap|pie|scatter3d|density_plot)$/.test(
          params.id,
        )
      )
        return true
    }
    return false
  }
  function quickSettings(m, t, params, box) {
    const d = m.data
    const spec = d.catalog.methods.find((method) => method.id === d.id)
    const keys = (spec?.controls || []).filter((key) =>
      [
        'mark',
        'error',
        'confidence',
        'showData',
        'bins',
        'binMode',
        'barMode',
        'donut',
        'alternative',
        'correlation',
      ].includes(key),
    )
    if (!keys.length) return
    const id = 'data:' + d.id
    const panel = node('details', 'cd-settings')
    const body = node('div', 'cd-fields')
    panel.open = d.expandedInputs === true
    panel.ontoggle = () => {
      if (panel.isConnected) d.expandedInputs = panel.open
    }
    const names = []
    for (const key of keys) {
      const def = d.catalog.controls[key]
      const v = params.options[key] ?? def.default
      const update = (next) => {
        if (v === next) return
        d.expandedInputs = true
        if (!params.issue) d.manual = params.options.columns
        m.labOptions = { ...m.labOptions, [id]: { ...m.labOptions?.[id], [key]: next } }
        clear(m)
        paint(m)
      }
      if (def.type === 'select' || def.type === 'check') {
        const choices =
          def.type === 'check'
            ? [
                [true, 'Yes'],
                [false, 'No'],
              ]
            : def.choices
        if (def.type !== 'check') names.push(choices.find(([k]) => k === v)?.[1])
        body.append(
          pick('cd-param', def.label, choices, v, (x) => update(def.type === 'check' ? x === 'true' : x)),
        )
      } else if (def.type === 'number') {
        const f = key === 'confidence' ? 100 : 1
        const title = key === 'confidence' ? 'Confidence (%)' : def.label
        const label = node('label', 'cd-param')
        const input = node('input', '')
        input.type = 'number'
        input.step = String(def.step || 'any')
        input.min = String(def.min * f)
        input.max = String(def.max * f)
        input.required = true
        input.setAttribute('aria-label', title)
        input.value = String(Number((v * f).toPrecision(9)))
        names.push(key === 'bins' ? (v === 0 ? 'Auto bins' : v + ' bins') : input.value + '%')
        input.onchange = () => {
          if (!input.checkValidity()) {
            input.reportValidity()
            input.value = String(Number((v * f).toPrecision(9)))
            return
          }
          update(Number(input.value) / f)
        }
        input.onkeydown = (e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            e.stopPropagation()
            input.blur()
          }
        }
        label.append(node('span', '', title), input)
        body.append(label)
      }
    }
    const label = names.filter(Boolean).join(' · ')
    panel.append(node('summary', '', label || 'Graph settings'), body)
    box.append(panel)
  }
  function inputs(m, t, params, box) {
    const d = m.data
    const cols = params.options.columns
    const group = node('div', 'cd-cols')
    function set(next) {
      clear(m)
      d.manual = next
      paint(m)
    }
    const add = (slot) => {
      const { has, index, remove, name } = slot
      const entries = t.headers.map((value, i) => [
        i,
        Worksheets.column(i) + ' · ' + value,
        !has && cols.includes(i),
      ])
      if (!has || remove) entries.unshift(['', !has ? 'Choose…' : 'Remove'])
      const label = params.id === 'paired' ? (index === 0 ? 'First' : 'Second') : name
      const input = pick('cd-slot', label, entries, has ? cols[index] : '', (v) => {
        try {
          set(VariableUI.assign(slot, v, cols))
        } catch (error) {
          d.error = error.message
          paint(m)
        }
      })
      input.title = has ? t.headers[cols[index]] : name
      group.append(input)
    }
    const head = node('div', 'cd-rows')
    head.append(
      node(
        'span',
        '',
        (t.example ? 'Simulated · ' : '') +
          params.rows.toLocaleString('en-US') +
          (params.rows === 1 ? ' row' : ' rows'),
      ),
    )
    if (
      cols.length &&
      cols.length <= 16 &&
      t.headers.length <= 120 &&
      (!params.slots.length || cols.length > 2)
    ) {
      const all = cols.length === params.max && params.max === t.headers.length
      head.append(button('cd-link', all ? 'Clear' : 'Reset', () => set(all ? [] : undefined)))
    }
    box.append(head)
    if (cols.length > 16 || t.headers.length > 120) {
      const current = node('details', 'cd-many')
      current.append(node('summary', '', cols.length + ' columns selected'))
      const label = node('div', 'cd-cols')
      for (const row of params.columns) label.append(node('span', '', row.role + ' · ' + row.heading))
      current.append(label)
      box.append(
        current,
        node('small', 'cd-order', 'Open Data Lab to search the full list and edit inputs.'),
      )
    } else if (params.slots.length) {
      for (const row of params.slots.filter((r) => r.enabled)) add(row)
    } else {
      for (const [k, i] of cols.entries())
        add({
          name: cols.length === 1 ? 'Column' : 'Column ' + (k + 1),
          index: k,
          has: true,
          remove: cols.length > params.min,
          enabled: true,
        })
      if (cols.length < params.max)
        add({ name: 'Add column', index: cols.length, has: false, remove: false, enabled: true })
    }
    if (group.childElementCount > 4) {
      const details = node('details', 'cd-many')
      details.open = !!d.expanded
      details.ontoggle = () => {
        d.expanded = details.open
      }
      details.append(node('summary', '', cols.length + ' columns selected'), group)
      box.append(details)
    } else box.append(group)
    if (!params.explicit && cols.length > 0 && params.id !== 'paired')
      box.append(node('small', 'cd-order', 'Suggested columns · Check their order.'))
    if (params.id === 'paired' && cols.length === 2)
      box.append(
        node(
          'small',
          'cd-order',
          'Each row is one pair. Difference = ' + t.headers[cols[0]] + ' − ' + t.headers[cols[1]] + '.',
        ),
      )
    quickSettings(m, t, params, box)
    if (params.issue) box.append(node('small', 'cd-warn', params.issue))
  }
  const short = (v) =>
    v == null
      ? '—'
      : typeof v === 'number' && Number.isFinite(v)
        ? String(Number(v.toPrecision(5)))
        : String(v)
  function table(t) {
    const frame = node('div', 'cd-table')
    frame.tabIndex = 0
    frame.setAttribute('role', 'region')
    frame.setAttribute('aria-label', t.name + ' · preview')
    const sheet = node('table', '')
    const caption = node('caption', '', t.name)
    sheet.append(caption)
    const head = node('thead', ''),
      body = node('tbody', '')
    const row = (root, list, heading = false) => {
      const r = node('tr', '')
      for (const [i, v] of list.entries()) {
        const th = heading || (t.rows.length === 1 && i === 0)
        const cell = node(th ? 'th' : 'td', '', short(v))
        if (th) cell.scope = heading ? 'col' : 'row'
        cell.title = String(v ?? '')
        r.append(cell)
      }
      root.append(r)
    }
    if (t.rows.length === 1) {
      for (const [i, label] of t.headers.entries()) row(body, [label, t.rows[0][i]])
    } else {
      row(head, t.headers.slice(0, 20), true)
      for (const values of t.rows.slice(0, 40)) row(body, values.slice(0, 20))
      sheet.append(head)
    }
    sheet.append(body)
    frame.append(sheet)
    if (t.rows.length > 40 || (t.headers.length > 20 && t.rows.length !== 1))
      frame.append(
        node(
          'small',
          'cd-order',
          'Excerpt · ' +
            t.rows.length +
            ' rows × ' +
            t.headers.length +
            ' columns. Open Data Lab to see all values.',
        ),
      )
    return frame
  }
  function makeChart(m, t, params) {
    const { result, output } = m.data
    return ScienceData.linked(t, result, output.index, output.kind, params.options)
  }
  function render(m, t, params, box) {
    const d = m.data,
      r = d.result
    const data = B.outputs(r, m.skill)
    const list = data.items
    const selected = list.findIndex((x) => x.kind === d.output.kind && x.index === d.output.index)
    if (list.length > 1)
      box.append(
        pick(
          'cd-output',
          'Result',
          list.map((o, i) => [i, (o.kind === 'plot' ? 'Graph · ' : 'Table · ') + o.title]),
          selected,
          (index) => {
            d.output = list[+index]
            d.error = null
            paint(m)
          },
        ),
      )
    let chart
    try {
      chart = makeChart(m, t, params)
      if (chart.plot) {
        box.append(ChatPlot.picture(chart))
      } else box.append(table(r.tables[d.output.index]))
    } catch (error) {
      box.append(node('small', 'cd-warn', error.message))
      return
    }
    if (r.notes?.length) {
      const notes = node('details', 'cd-notes')
      notes.open = r.notes.some((n) =>
        /incomplete|omitted|missing observations|unstable|small samples|may be unreliable|failed|did not converge|invalid|singular|ignored/i.test(
          n,
        ),
      )
      notes.append(
        node(
          'summary',
          '',
          r.notes.length === 1 ? 'Calculation note' : 'Calculation notes · ' + r.notes.length,
        ),
      )
      for (const n of r.notes) notes.append(node('p', '', n))
      box.append(notes)
    }
    const row = node('div', 'cd-buttons')
    const label =
      'Insert ' +
      (ChatMeasurements.fresh(d.measurements, t) ? 'image + ' : '') +
      (chart.plot ? 'graph' : 'table')
    const insert = button('primary cd-insert', label, () => accept(m))
    const repeat = button('border cd-refresh', '', () => preview(m))
    repeat.innerHTML = ico('refresh-cw')
    repeat.title = 'Recalculate'
    repeat.setAttribute('aria-label', repeat.title)
    row.append(insert, repeat)
    if (list.length > 1 && !ChatMeasurements.fresh(d.measurements, t))
      row.append(
        button('border cd-page', 'Arrange results', () => {
          const current = sheetFor(m)
          if (
            !current ||
            d.stamp !== descriptor(m, current) ||
            d.input !== JSON.stringify(Worksheets.contents(current))
          )
            return toast('Check the worksheet and preview the results again.')
          openDataLab({
            method: d.id,
            initialOptions: params.options,
            view: 'graph',
            arrange: { current: d.output },
            ...(d.sample
              ? {
                  table: { ...Worksheets.contents(t), name: t.name },
                  origin: t.origin || '',
                  initialExample: !!t.example,
                }
              : { sheetId: t.id }),
          })
        }),
      )
    box.append(row)
    if (chart.plot) box.append(ChatPlot.tip(m, chart))
    if (box.isConnected) icons()
  }
  function paint(m) {
    const box = panels.get(m)
    if (!box) return
    const d = m.data
    box.replaceChildren()
    const method = d.choices.find((row) => row.id === d.id)
    if (d.choices.length > 1)
      box.append(
        pick(
          'cd-method',
          'Method',
          d.choices.map((o) => [o.id, o.title]),
          d.id,
          (id) => {
            clear(m)
            d.id = id
            d.manual = undefined
            if (!d.attachment && !d.measurements) d.sample = null
            paint(m)
          },
        ),
      )
    const sheets = doc.sheets || []
    // Undo of an insertion also removes its new worksheet. The local input
    // is still available in this message. Redo must reuse the restored sheet.
    if (d.sample && sheets.some((s) => s.id === d.sample.id)) d.origin = d.sample
    if (d.origin && d.origin.id === m.sheetId) {
      d.sample = sheets.some((s) => s.id === d.origin.id) ? null : d.origin
      if (!d.origin.example && !d.measurements) d.attachment = d.sample
    }
    const t = sheetFor(m)
    d.sheets = doc.sheets && new WeakRef(doc.sheets)
    if (d.receipt && doc.things.some((o) => o.id === d.placed)) {
      box.append(node('span', 'cd-receipt', d.receipt))
      if (d.result && d.result.plots.length + d.result.tables.length > 1)
        box.append(
          button('border cd-more', 'Choose another result', () => {
            d.receipt = null
            const options = B.outputs(d.result, m.skill).items
            d.output =
              options.find((o) => o.kind !== d.output.kind) ||
              options.find((o) => o.index !== d.output.index) ||
              options[0]
            paint(m)
          }),
        )
      return
    }
    d.receipt = null
    if ((sheets.length || d.attachment || d.measurements) && !method.settingsOnly) {
      const entries = sheets.map((s) => [s.id, s.name])
      if (d.measurements) {
        entries.unshift(
          ...d.measurements.sheets
            .filter((x) => !sheets.some((s) => s.id === x.id))
            .map((x) => [
              x.id,
              'Image · ' + x.name + ' · ' + x.rows.length + (x.rows.length === 1 ? ' row' : ' rows'),
            ]),
        )
      } else if (d.attachment) entries.unshift([d.attachment.id, 'Attached · ' + d.attachment.name])
      else if (d.sample) entries.unshift([d.sample.id, 'Example · ' + method.title])
      if (!t) entries.unshift(['', 'Choose a worksheet', true])
      const field = pick('chatWorksheet', 'Worksheet', entries, t?.id, (v) => changeSheet(m, v))
      field.querySelector('select').setAttribute('aria-label', 'Worksheet for this request')
      box.append(field)
    }
    if (d.pending) {
      box.setAttribute('aria-busy', 'true')
      box.append(
        button('border cd-cancel', 'Stop preview', () => {
          clear(m)
          paint(m)
        }),
      )
      return
    }
    box.removeAttribute('aria-busy')
    d.sourceReady = !ChatMeasurements.fresh(d.measurements, t) || ChatMeasurements.ready(d.measurements)
    if (!d.sourceReady) {
      box.append(
        node('small', 'cd-warn', 'The source image or selection changed. Reselect it or measure again.'),
      )
      return
    }
    ChatMeasurements.note(d.measurements, t, box)
    if (d.multiple) {
      box.append(
        node(
          'small',
          'cd-warn',
          d.measurements
            ? 'Choose which image measurement table to use.'
            : 'Several worksheets have these headings. Choose the source.',
        ),
      )
    } else if (d.missing) {
      box.append(
        node(
          'small',
          'cd-warn',
          'No single worksheet matches “' + d.assignment.sheetName + '”. Choose the source.',
        ),
      )
    } else if (method.settingsOnly) {
      box.append(node('small', 'cd-order', 'Open Data Lab to choose the design and settings.'))
    } else if (t) {
      if (d.result && d.stamp !== descriptor(m, t)) {
        clear(m)
        d.manual = undefined
        d.error = 'The worksheet or page changed. Check the columns and preview again.'
      }
      const params = plan(m, t)
      inputs(m, t, params, box)
      if (!params.issue && d.result && d.output) render(m, t, params, box)
      else if (!params.issue) box.append(button('primary cd-preview', 'Preview here', () => preview(m)))
    } else if (!sheets.length && !m.sheetId) {
      box.append(node('small', 'cd-order', 'No worksheet yet. You can try the method with simulated data.'))
      box.append(button('border cd-preview', 'Preview sample here', () => preview(m, true)))
    } else box.append(node('small', 'cd-warn', 'The worksheet is unavailable. Choose a new source.'))
    if (d.error) box.append(node('small', 'cd-warn', d.error))
  }
  async function preview(m, sample = false) {
    if (!messages.includes(m)) return
    const d = m.data
    clear(m)
    const draft = activeDraft,
      board = Artboards.active(doc)
    const task = new AbortController()
    d.pending = task
    localTasks.add(m)
    paint(m)
    const active = () =>
      d.pending === task &&
      !task.signal.aborted &&
      draft === activeDraft &&
      messages.includes(m) &&
      board === Artboards.active(doc)
    try {
      const method = d.choices.find((x) => x.id === d.id)
      if (sample) {
        const raw = await LabUI.request('sample', { method: d.id }, task.signal)
        if (!active()) return
        d.sample = Worksheets.asSheet(raw, method.title, id(), {
          example: true,
          origin: 'Synthetic example',
        })
        d.manual = undefined
      }
      const t = sheetFor(m)
      if (!t) throw Error('Choose a worksheet.')
      const params = plan(m, t)
      if (params.issue) return
      const stamp = descriptor(m, t)
      const table = Worksheets.contents(t)
      const inputText = JSON.stringify(table)
      const result = await LabUI.request(
        'analyze',
        { method: d.id, table, options: params.options },
        task.signal,
      )
      if (!active()) return
      if (
        !sheetFor(m) ||
        descriptor(m, sheetFor(m)) !== stamp ||
        JSON.stringify(Worksheets.contents(sheetFor(m))) !== inputText
      )
        throw Error('The worksheet changed. Check the inputs and preview again.')
      const first = B.outputs(result, m.skill).first
      if (!first) throw Error('Use Data Lab to inspect this result.')
      d.result = result
      d.output = first
      d.stamp = stamp
      d.input = inputText
      for (const old of messages.filter((msg) => msg !== m && msg.data?.result).slice(0, -3)) {
        const line = old.data.receipt
        clear(old)
        old.data.receipt = line
        paint(old)
      }
    } catch (e) {
      if (active()) d.error = e.message
    } finally {
      if (d.pending === task) {
        localTasks.delete(m)
        d.pending = null
        paint(m)
        const box = panels.get(m)
        if (box?.isConnected && messages.at(-1) === m && panel === 'assistant') {
          const log = $('#messages')
          if (log) log.scrollTop = log.scrollHeight
          icons()
        }
      }
    }
  }
  function accept(m) {
    const d = m.data,
      t = sheetFor(m)
    if (!messages.includes(m) || d.receipt || d.pending || !d.result || drag || dialog.open || !home.hidden)
      return
    try {
      if (!t || d.stamp !== descriptor(m, t) || JSON.stringify(Worksheets.contents(t)) !== d.input) {
        if (!t || d.stamp !== descriptor(m, t)) d.manual = undefined
        clear(m)
        throw Error('The worksheet or page changed. Preview the result again.')
      }
      const params = plan(m, t)
      if (params.issue) throw Error(params.issue)
      const chart = makeChart(m, t, params)
      ScientificDrawing.render(chart)
      const { next, obj, ids, attached } = ChatMeasurements.place(d.measurements, t, chart)
      const name =
        (attached ? 'Image + ' : '') + (chart.plot ? 'Graph' : 'Table') + ' added · Linked to ' + t.name
      d.receipt = name
      d.placed = obj.id
      try {
        LabUI.accept(next, ids)
      } catch (e) {
        d.receipt = null
        throw e
      }
      if (d.sample) {
        d.origin = d.sample
        if (d.attachment === d.sample) d.attachment = null
        d.sample = null
        m.sheetId = t.id
      }
      paint(m)
      toast(name)
    } catch (e) {
      d.error = e.message
      paint(m)
    }
  }
  function show(bubble, m) {
    const root = node('div', 'cd-analysis')
    root.setAttribute('aria-label', 'Local analysis')
    panels.set(m, root)
    bubble.append(root)
    paint(m)
  }
  function sync() {
    for (const m of messages) {
      const d = m.data
      if (!d || d.pending || !panels.get(m)?.isConnected) continue
      const t = sheetFor(m)
      if (
        d.sheets?.deref() !== doc.sheets ||
        (ChatMeasurements.fresh(d.measurements, t) &&
          d.sourceReady !== ChatMeasurements.ready(d.measurements)) ||
        (d.receipt
          ? !doc.things.some((o) => o.id === d.placed)
          : d.result && (!t || d.stamp !== descriptor(m, t)))
      )
        paint(m)
    }
  }
  function draft(m) {
    const t = sheetFor(m),
      d = m.data
    if (
      !t ||
      !d.result ||
      d.pending ||
      d.receipt ||
      d.output?.kind !== 'plot' ||
      d.stamp !== descriptor(m, t) ||
      d.input !== JSON.stringify(Worksheets.contents(t))
    )
      throw Error('The worksheet or page changed. Preview the graph again.')
    const params = plan(m, t)
    if (params.issue) throw Error(params.issue)
    return {
      chart: makeChart(m, t, params),
      sheet: t,
      sample: d.sample,
      measurements: ChatMeasurements.tracks(d.measurements, d.sample) ? d.measurements : null,
    }
  }
  return { prepare, show, preview, options, cancel, sync, launch, table, draft }
})()
