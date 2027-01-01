// Result edits stay in the image recipe. The public controls use row 1 for
// the first value, even for an imported recording with zero-based row indices.
const ImageTables = (() => {
  const primary = 'Measurements'
  const applies = (op) => op === 'results.edit' || op === 'results.calculate'
  const needs = {
    'Set number': ['column', 'row', 'value'],
    'Set text': ['column', 'row', 'label'],
    'Set column': ['column', 'values'],
    'Rename column': ['column', 'target'],
    'Delete column': ['column'],
    'Delete rows': ['row', 'last'],
    'Sort ascending': ['column'],
    'Sort descending': ['column'],
    'Copy plot data': ['target'],
    'Copy table': ['target'],
    'Rename table': ['target'],
    'Create or reset': [],
    Clear: [],
  }
  const existing = ['Sort ascending', 'Sort descending', 'Delete column', 'Rename column']
  function show(step, key) {
    if (step.op !== 'results.edit') return true
    if (key === 'row' && step.params?.action === 'Copy plot data') return true
    if (key === 'table' || key === 'action') return true
    return (needs[step.params?.action || 'Set number'] || []).includes(key)
  }
  function name(p) {
    return p?.table === 'Results' ? primary : p?.table || primary
  }
  function index(step, result, after = false) {
    if (!applies(step?.op)) return -1
    const p = step.params || {}
    if (!after && p.action === 'Copy plot data')
      return p.row >= 1 && p.row <= result?.plotTables ? p.row - 1 : -1
    const key =
      after && ['Copy table', 'Copy plot data', 'Rename table'].includes(p.action) ? p.target : name(p)
    return result?.tables?.findIndex((t, i) => i >= (result.plotTables || 0) && t.name === key) ?? -1
  }
  function available(label, used) {
    let out = label
    for (let i = 2; used.includes(out); i++) out = label.slice(0, 104) + ' ' + i
    return out
  }
  function numeric(t) {
    if (!t?.headers?.length) return []
    const example = t.rows.slice(0, 200)
    return t.headers.filter((h, i) => example.some((r) => Number.isFinite(r[i])))
  }
  const ref = (s) => 'col(' + JSON.stringify(s) + ')'
  const recipes = {
    center: ['Center', 'Centered', (x) => x + ' - mean(' + x + ')'],
    percent: ['% of maximum', 'Percent of max', (x) => '100 * ' + x + ' / highest(' + x + ')'],
    running: ['Running mean', 'Running mean', (x) => 'running_mean(' + x + ')'],
    change: ['Step change', 'Change', (x) => 'diff(' + x + ')'],
    zscore: ['Z score', 'Z score', (x) => 'zscore(' + x + ')'],
    rank: ['Rank', 'Rank', (x) => 'rank(' + x + ')'],
  }
  function suggest(t, choice = 'center', col = null) {
    const inputs = numeric(t)
    const source = col || inputs.find((v) => v === 'Mean') || inputs[0] || 'Mean'
    const [_, label, fn] = recipes[choice]
    return { formula: fn(ref(source)), column: available(label, t?.headers || []) }
  }
  function sources(result) {
    const choices = (result?.tables || []).slice(result?.plotTables || 0).map((t) => t.name)
    const names = [...new Set([...choices, ...(result?.emptyTables || []), primary])]
    return names
  }
  function normalize(step, op, result, mode = '') {
    const p = step.params
    const tables = result?.tables || []
    let t = tables[index(step, result)]
    if (mode === 'change') {
      if (p.action === 'Create or reset') p.table = available('Summary', sources(result))
      else if (p.action === 'Copy plot data') {
        p.row = 1
        p.table = tables[0]?.name || ''
      } else if (!sources(result).includes(name(p))) {
        p.table = sources(result)[0]
        t = tables[index(step, result)]
      }
    }
    for (const k of Object.keys(p)) if (!show(step, k)) delete p[k]
    for (const field of op.params)
      if (show(step, field.name) && p[field.name] == null) p[field.name] = field.default
    if (step.op === 'results.calculate') {
      if (mode === 'start' || mode === 'table') Object.assign(p, suggest(t))
      return
    }
    if (existing.includes(p.action) && t?.headers.length && !t.headers.includes(p.column))
      p.column = t.headers.includes('Mean') ? 'Mean' : t.headers[0]
    if (p.action === 'Delete rows') p.last = Math.max(p.row || 1, p.last || 1)
    if (
      (mode === 'start' || mode === 'change') &&
      ['Rename table', 'Copy table', 'Copy plot data'].includes(p.action)
    )
      p.target = available('Summary', sources(result))
  }
  function start(step, op, result, selected, cell) {
    const p = step.params
    const graph = selected < (result.plotTables || 0)
    const t = graph ? result.tables[result.plotTables] : result.tables[selected] || result.tables[0]
    p.table = t?.name || sources(result)[0]
    if (step.op === 'results.edit') {
      if (graph) {
        p.action = 'Copy plot data'
        p.row = selected + 1
        p.table = result.tables[selected].name
      } else if (cell && t) {
        const [row, col] = cell
        const v = t.rows[row]?.[col]
        const numeric = typeof v === 'number'
        p.action = numeric ? 'Set number' : 'Set text'
        p.row = row + 1
        p.column = t.headers[col]
        if (numeric) p.value = v
        else p.label = String(v ?? '')
      } else {
        p.action = t || result.emptyTables?.length ? 'Set text' : 'Create or reset'
        if (t) {
          p.column = available('Sample', t.headers)
          p.label = 'Sample 1'
        } else if (!result.emptyTables?.length) p.table = 'Summary'
      }
    }
    normalize(step, op, result, 'start')
  }
  function control(step, field, result) {
    if (!applies(step.op)) return ''
    const p = step.params
    const tabs = result?.tables || []
    const t = tabs[index(step, result)]
    const pick = (k, label, options) => LabUI.field('arg.' + k, label, p[k], 'select', { choices: options })
    if (p.action === 'Copy plot data') {
      if (field.name === 'row') return '<span hidden></span>'
      if (field.name === 'table')
        return LabUI.field('arg.row', 'Plot data', p.row, 'select', {
          choices: tabs.slice(0, result.plotTables || 0).map((v, i) => [i + 1, i + 1 + ' · ' + v.name]),
        })
    }
    if (field.name === 'action') {
      const options = field.choices.filter(
        (v) => v === p.action || v !== 'Copy plot data' || result?.plotTables,
      )
      return pick('action', field.label, options)
    }
    if (field.name === 'table' && p.action !== 'Create or reset') {
      const names = sources(result)
      if (!names.includes(p.table)) names.unshift(p.table)
      return pick('table', 'Table', names)
    }
    if (field.name === 'column' && existing.includes(p.action) && t?.headers.length) {
      const heads = t.headers.includes(p.column) ? t.headers : [p.column, ...t.headers]
      return pick('column', 'Column', heads)
    }
    if (field.name === 'row' && p.action === 'Delete rows') {
      return LabUI.field('arg.row', 'First row', p.row, 'number', { min: 1, max: 100000, step: 1 })
    }
    return ''
  }
  function widget(step, result) {
    if (!applies(step.op)) return ''
    const p = step.params
    const t = result?.tables?.[index(step, result)]
    const help = (text, warn = false) =>
      '<p class="lab-help' + (warn ? ' lab-warning' : '') + '">' + esc(text) + '</p>'
    if (p.action === 'Create or reset')
      return help(
        'A table with the same name will be cleared for this recipe. Use a new name to keep the current results.',
        true,
      )
    if (p.action === 'Copy plot data')
      return help(
        'Copies the original plot values on each replay. Later edits to the copy leave the plot intact.',
      )
    if (
      !t &&
      !(result?.emptyTables || []).includes(name(p)) &&
      !['Set number', 'Set text', 'Set column'].includes(p.action)
    )
      return help('Measure a region or choose an existing results table first.')
    if (['Delete column', 'Delete rows', 'Clear'].includes(p.action))
      return help(
        'This step removes results during replay. Disable it in Steps to restore those results. You can also copy the table before editing.',
        true,
      )
    if (['Rename column', 'Rename table'].includes(p.action))
      return help('Check later steps and links that refer to the current name.')
    if (['Sort ascending', 'Sort descending'].includes(p.action))
      return help(
        'Moves entire rows. Blank values appear last. Later references to row numbers use the new order.',
      )
    if (p.action === 'Copy table') return help('Every replay refreshes this copy from the original table.')
    const formula = step.op === 'results.calculate'
    const chips =
      '<div class="it-chips" role="group" aria-label="Available columns">' +
      (t?.headers || [])
        .map(
          (v, i) => `<button type="button" class="border" data-cmd="resultColumn:${i}">${esc(v)}</button>`,
        )
        .join('') +
      '</div>'
    if (!formula)
      return (
        help('Pick a column to edit or type a new name. Double-click a result to target a cell.') +
        chips +
        help(
          'This stores the entered value on every replay. Use Calculate a results column for a value that depends on the data.',
        )
      )
    const inputs = numeric(t)
    const source = inputs.includes('Mean') ? 'Mean' : inputs[0]
    const buttons = Object.entries(recipes)
      .map(
        ([k, [v]]) =>
          `<button type="button" class="border" data-cmd="resultPreset:${k}">${esc(v)}</button>`,
      )
      .join('')
    return (
      help('Insert a column at the cursor. The formula runs again on each image.') +
      chips +
      (inputs.length
        ? '<div class="it-calc">' +
          LabUI.field('formulaColumn', 'Quick calculation on', source, 'select', { choices: inputs }) +
          '<div class="it-chips">' +
          buttons +
          '</div></div>'
        : '')
    )
  }
  function insert(input, step, result, i) {
    const header = result.tables[index(step, result)]?.headers[i]
    if (!input || !header) return
    input.focus()
    if (step.op === 'results.edit') input.value = header
    else input.setRangeText(ref(header), input.selectionStart, input.selectionEnd, 'end')
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }
  function preset(step, result, key, source) {
    if (!Object.hasOwn(recipes, key)) return
    const t = result?.tables?.[index(step, result)]
    Object.assign(step.params, suggest(t, key, source))
  }

  // Treat quoted names as data. For short prompts only recognize the built-in
  // headings and one explicit arithmetic operation. The lab accepts full formulas.
  function request(raw, previous = null) {
    const q = String(raw || '')
      .trim()
      .replace(/[.!?]+$/, '')
      .replace(/^(?:(?:now|then|also|next|please|and|can you|could you|would you)[, ]+)+/i, '')
      .replace(/[“”]/g, '"')
      .replace(/(^| )['‘]([^'’"]{1,120})['’](?= |$)/g, '$1"$2"')
      .replace(/ +/g, ' ')
    if (
      !q ||
      q.length > 720 ||
      /[\r\n]|\b(?:not|don['’]t|never|unless|except|avoid|should|how|why|which|what|where|explain|instead of|delete|remove|reset|clear)\b/i.test(
        q,
      )
    )
      return null
    const mk = (code, values, replace = false) => ({
      ...(replace ? { replace: true } : {}),
      step: { id: 'image:results.' + code, values },
    })
    if (previous?.id === 'image:results.calculate') {
      const revise =
        /^(?:(?:name|call|rename) (?:it|the (?:new )?column)|use (?:the )?column name) (?:to )?"([^"]{1,120})"$/i.exec(
          q,
        )
      if (revise) return mk('calculate', { ...previous.values, column: revise[1] }, true)
    }
    const known = [
      'Mean',
      'Area',
      'Label',
      'Min',
      'Max',
      'StdDev',
      'Median',
      'Mode',
      'Bounds',
      'Slice',
      'Frame',
      'Channel',
      'Region',
      'Ch',
      'Count',
      'Low',
      'High',
      'Sum',
      'X',
      'Y',
      'Z',
      'Time',
      'Sample',
      'Length',
      'Index',
      'Rank',
      'Change',
      'Centered',
    ]
    const heading = (v) => {
      const quoted = /^"([^"\n]{1,120})"$/.exec(v)
      if (quoted) return quoted[1]
      const h = known.find((k) => k.toLowerCase() === v.toLowerCase())
      if (h) return h
      const m = /^(mean|area|stddev|min|max)(\d{1,4})$/i.exec(v)
      return m ? heading(m[1]) + m[2] : null
    }
    const order = (v) => (v?.toLowerCase().startsWith('desc') ? 'Sort descending' : 'Sort ascending')
    if (
      previous?.id === 'image:results.edit' &&
      ['Sort ascending', 'Sort descending'].includes(previous.values?.action)
    ) {
      const flip = /^(?:use |sort |switch to )?(ascending|descending)(?: order)?$/i.exec(q)
      if (flip) return mk('edit', { ...previous.values, action: order(flip[1]) }, true)
    }
    if (!/\b(?:measurements?|results?|table)\b/i.test(q)) return null
    let m = q.match(
      /^sort (?:the )?(?:measurements?|results?(?: table)?|table "([^"]{1,120})") by (.+?)(?: (?:in )?(ascending|descending)(?: order)?)?$/i,
    )
    if (m) {
      const column = heading(m[2])
      return column ? mk('edit', { action: order(m[3]), table: m[1] || primary, column }) : null
    }
    m = q.match(
      /^label (?:the )?(?:result|measurement)(?: row)? #?([1-9]\d{0,4}) (?:as |with )?"([^"]{1,120})"$/i,
    )
    if (m) return mk('edit', { action: 'Set text', column: 'Label', row: +m[1], label: m[2] })
    m = q.match(
      /^copy (?:the )?(?:measurements?|results?(?: table)?|table "([^"]{1,120})") (?:to|as|into) (?:a )?(?:new )?(?:table )?"([^"]{1,120})"$/i,
    )
    if (m) return mk('edit', { action: 'Copy table', table: m[1] || primary, target: m[2] })
    m = q.match(/^rename (?:the )?(?:results?|measurements?) column (.+?) to "([^"]{1,120})"$/i)
    if (m) {
      const column = heading(m[1])
      return column ? mk('edit', { action: 'Rename column', column, target: m[2] }) : null
    }
    m = q.match(
      /^(?:add|calculate|create) (?:a )?(?:results?|measurements?) column "([^"]{1,120})" (?:=|as) ("[^"]+"|[\w]+) *([-+*×/÷]) *("[^"]+"|[\w]+)(?: in table "([^"]{1,120})")?$/i,
    )
    if (m) {
      const x = heading(m[2]),
        y = heading(m[4])
      if (x && y)
        return mk('calculate', {
          table: m[5] || primary,
          column: m[1],
          formula: ref(x) + ' ' + m[3].replace('×', '*').replace('÷', '/') + ' ' + ref(y),
        })
      return null
    }
    m =
      q.match(/^(center|rank) (?:the )?(.+?) (?:measurements?|results?)$/i) ||
      q.match(
        /^(?:calculate |add |use |show )?(?:the )?(running mean|step change|z[- ]?score|rank|percent of maximum) (?:of |for )?(.+?) in (?:the )?(?:measurements|results|table "([^"]{1,120})")$/i,
      )
    if (!m) return null
    const choice = {
      center: 'center',
      'running mean': 'running',
      'step change': 'change',
      zscore: 'zscore',
      rank: 'rank',
      'percent of maximum': 'percent',
    }[m[1].toLowerCase().replace(/^z[- ]/, 'z')]
    const col = heading(m[2])
    return col && choice ? mk('calculate', { table: m[3] || primary, ...suggest(null, choice, col) }) : null
  }
  function excerpt(table, step, height = 6, width = 12) {
    if (!applies(step?.op)) return AssistantData.excerpt(table, height, width)
    const p = step.params || {}
    const heading = p.action === 'Rename column' ? p.target : p.column
    const focus = table.headers.indexOf(heading)
    const start = /^Set (number|text)$/.test(p.action)
      ? Math.max(
          0,
          Math.min(table.rows.length - height, (p.row || table.rows.length) - 1 - Math.floor(height / 2)),
        )
      : 0
    const indices = table.headers.slice(0, width).map((_, i) => i)
    if (focus >= width) indices[indices.length - 1] = focus
    const excerpt = AssistantData.excerpt(
      {
        name: table.name,
        headers: indices.map((i) => table.headers[i]),
        rows: table.rows.slice(start, start + height).map((row) => indices.map((i) => row[i])),
      },
      height,
      width,
    )
    return {
      ...excerpt,
      rows: table.rows.length,
      columns: table.headers.length,
      ...(start ? { firstRow: start + 1 } : {}),
      ...(focus >= width ? { columnNumbers: indices.map((i) => i + 1) } : {}),
    }
  }
  function description(step) {
    const p = step.params || {}
    if (step.op === 'results.calculate') return 'Calculate · ' + (p.column || 'Centered')
    if (step.op !== 'results.edit') return ''
    const action = p.action || 'Set number'
    if (action === 'Delete rows') return 'Delete rows ' + (p.row || 1) + '–' + (p.last || 1)
    if (action === 'Create or reset') return 'Create · ' + name(p)
    if (action === 'Clear') return 'Clear · ' + name(p)
    if (/^Set (number|text)$/.test(action))
      return (p.column || 'Value') + ' · ' + (p.row === 0 ? 'Append' : 'Row ' + (p.row || 1))
    return action + ' · ' + (p.target || p.column || name(p))
  }
  return {
    applies,
    show,
    index,
    normalize,
    start,
    control,
    widget,
    insert,
    preset,
    request,
    excerpt,
    description,
  }
})()
