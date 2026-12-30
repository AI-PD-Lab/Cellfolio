// Join the two worksheet formula editors through one builder. Show the
// expression we are inserting, then let the usual live preview evaluate it.
const WindowFormulas = (() => {
  const measures = {
    MEAN: 'Mean',
    SUM: 'Total',
    MEDIAN: 'Median',
    COUNT: 'Count numbers',
    COUNTA: 'Count nonblank',
    MIN: 'Minimum',
    MAX: 'Maximum',
    STDEV: 'Standard deviation',
    STDERR: 'Standard error',
    VARIANCE: 'Variance',
    RANGEOF: 'Range',
    FIRSTVALUE: 'First nonblank',
    LASTVALUE: 'Last nonblank',
    PROP: '% of total',
    CHANGE: 'Change from first',
    CENTER: 'Center',
    ZSCORE: 'Standardize',
    RANK: 'Rank',
  }
  const scopes = {
    all: 'Whole group',
    before: 'Running from start',
    after: 'Through group end',
    near: 'Moving window',
  }
  const ops = {
    '==': 'equals',
    '!=': 'does not equal',
    '>': 'is above',
    '>=': 'is at least',
    '<': 'is below',
    '<=': 'is at most',
    present: 'is not blank',
    missing: 'is blank',
  }
  function builder(headers, id) {
    const { field, both, section, help } = LabUI
    const head = headers.map((h, i) => [Worksheets.column(i), Worksheets.column(i) + ' · ' + h])
    if (!head.length) return ''
    const val = head[Math.min(2, head.length - 1)][0],
      by = head.length > 1 ? head[0][0] : ''
    const f = (...args) => field(...args).replace(' data-bind=', ' data-window-key=')
    const menu = (k, label, v, a) =>
      f(k, label, v, 'select', { choices: Array.isArray(a) ? a : Object.entries(a) })
    const columns = (k, label, v, off) => menu(k, label, v, off ? [['', off], ...head] : head)
    const number = (k, title, v) => f(k, title, v, 'number', { min: 0, max: 100000, step: 1 })
    const group = (k, inside) => '<div data-window-row="' + k + '" hidden>' + inside + '</div>'
    return section(
      'Grouped & moving calculations',
      '<div class="fc-window" data-window-target="' +
        id +
        '">' +
        both(menu('metric', 'Calculation', 'MEAN', measures), columns('value', 'Values', val)) +
        both(columns('by', 'Group by', by, 'All rows'), columns('by2', 'And', '', 'No second key')) +
        both(
          columns('order', 'Order by', '', 'Row order'),
          menu('sort', 'Direction', 'ASC', { ASC: 'Ascending', DESC: 'Descending' }),
        ) +
        menu('frame', 'Rows to include', 'all', scopes) +
        group('near', both(number('before', 'Rows before', 1), number('after', 'Rows after', 1))) +
        columns('filter', 'Use rows where', '', 'No filter') +
        group(
          'test',
          both(
            menu('op', 'Condition', '==', ops),
            f('reference', 'Value', '0', 'text', { maxlength: 100 }),
          ) + f('text', 'Compare as text', false, 'check'),
        ) +
        '<output class="fc-code-preview">' +
        esc('MEAN(' + val + ')' + (by ? ' OVER ' + by : '')) +
        '</output>' +
        f('name', 'New column name', '', 'text', {
          maxlength: 100,
          placeholder: 'Use the calculation name',
        }) +
        '<div class="fc-actions"><button type="button" class="border" data-window-place="insert">' +
        ico('brackets') +
        'Insert here</button><button type="button" class="border" data-window-place="add">' +
        ico('plus') +
        'Add column</button></div>' +
        help('The results keep their original row order. A moving window counts only included rows.') +
        '</div>',
      false,
      'fcWindow' + id,
    )
  }
  function update(box) {
    const el = (k) => box.querySelector('[data-window-key="' + k + '"]')
    const v = (k) => el(k).value
    const key = v('metric'),
      value = v('value')
    const active = (k) => box.querySelector('[data-window-row="' + k + '"]')
    active('near').hidden = v('frame') !== 'near'
    active('test').hidden = !v('filter')
    const numeric = !['present', 'missing'].includes(v('op'))
    el('reference').disabled = el('text').disabled = !numeric
    const test = v('reference')
    const cond =
      v('op') === 'missing'
        ? 'isblank(' + v('filter') + ')'
        : v('op') === 'present'
          ? 'not isblank(' + v('filter') + ')'
          : v('filter') +
            ' ' +
            v('op') +
            ' ' +
            (el('text').checked || !test.trim() || !Number.isFinite(Number(test))
              ? JSON.stringify(test)
              : Number(test))
    const groups = [...new Set([v('by'), v('by2')].filter(Boolean))]
    const k = key === 'PROP' ? 'SUM' : key === 'CHANGE' ? 'FIRSTVALUE' : key
    const agg =
      k +
      '(' +
      value +
      ')' +
      (groups.length ? ' OVER ' + groups.join(', ') : '') +
      (v('filter') ? ' WHERE ' + cond : '') +
      (v('order') ? ' ORDER BY ' + v('order') + (v('sort') === 'DESC' ? ' DESC' : '') : '') +
      {
        all: '',
        before: ' ROWS UNBOUNDED PRECEDING',
        after: ' ROWS UNBOUNDED FOLLOWING',
        near: ' ROWS ' + v('before') + ' PRECEDING ' + v('after') + ' FOLLOWING',
      }[v('frame')]
    const code =
      key === 'PROP'
        ? '100 * ' + value + ' / (' + agg + ')'
        : key === 'CHANGE'
          ? value + ' - (' + agg + ')'
          : agg
    box.querySelector('output').textContent = code
    const valid =
      (!numeric || !v('filter') || !!test.trim() || el('text').checked) &&
      (v('frame') !== 'near' ||
        ['before', 'after'].every(
          (k) => v(k) !== '' && Number.isInteger(+v(k)) && +v(k) >= 0 && +v(k) <= 100000,
        ))
    for (const button of box.querySelectorAll('button')) button.disabled = !valid
    return { code, name: v('name').trim() || measures[key] + ' ' + value }
  }
  for (const event of ['change', 'input'])
    document.addEventListener(
      event,
      (e) => {
        if (e.target.dataset?.windowKey) update(e.target.closest('.fc-window'))
      },
      true,
    )
  document.addEventListener(
    'click',
    (e) => {
      const btn = e.target.closest?.('[data-window-place]')
      if (!btn) return
      const box = btn.closest('.fc-window')
      const input = document.getElementById(box.dataset.windowTarget)
      if (!input || btn.disabled) return
      const { code, name } = update(box)
      const add = btn.dataset.windowPlace === 'add'
      const before = input.value.trim()
      const text = add
        ? (before && before !== 'Result =' ? before + '\n' : '') + name + ' = ' + code
        : '(' + code + ')'
      const a = add ? 0 : input.selectionStart,
        b = add ? input.value.length : input.selectionEnd
      if (text.length + input.value.length - (b - a) > input.maxLength) {
        box.querySelector('output').textContent = 'Shorten the formula before adding more text.'
        return
      }
      input.setRangeText(text, a, b, 'end')
      input.focus()
      input.dispatchEvent(new Event(input.id === 'fcText' ? 'input' : 'change', { bubbles: true }))
    },
    true,
  )
  return { builder }
})()
