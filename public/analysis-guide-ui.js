// An explicit question leads to candidate tools, without inspecting outcomes.
const AnalysisGuideUI = (() => {
  const recent = new WeakMap()
  function open(ui, methods, initial, table, isSample, workflow, choose) {
    const paths = AnalysisGuide.paths
    const byID = new Map(methods.map((m) => [m.id, m]))
    const last = recent.get(ui)
    const start = last?.method === initial ? last : AnalysisGuide.locate(initial)
    let path = paths.find((g) => g.id === start?.goal) || paths[0],
      question = path.questions.find((b) => b.id === start?.question) || path.questions[0],
      key = question.methods.includes(initial) ? initial : question.methods[0]
    const profile = isSample ? null : AnalysisGuide.profile(table)
    const button = (type, id, label, icon = '') =>
      '<button type="button" data-ag="' +
      type +
      '" data-choice="' +
      esc(id) +
      '" aria-pressed="false">' +
      icon +
      '<span>' +
      esc(label) +
      '</span></button>'
    const heading = (i, title) => '<h4><b>' + i + '</b>' + esc(title) + '</h4>'
    const stats = profile
      ? esc(table.name || 'Worksheet') +
        '<span>' +
        profile.rows.toLocaleString() +
        ' rows · ' +
        profile.columns +
        ' columns' +
        (profile.complete < profile.rows
          ? ' · ' + (profile.rows - profile.complete).toLocaleString() + ' rows with blanks'
          : '') +
        '</span>'
      : 'Explore with synthetic data<span>Open an example, then replace it with your data.</span>'
    ui.overlay(
      'Choose a graph or analysis',
      '<div id="agWizard"><div class="ag-summary">' +
        ico(isSample ? 'flask-conical' : 'table-2') +
        '<div>' +
        stats +
        '</div></div>' +
        '<div class="ag-grid"><div>' +
        heading(1, 'Goal · ' + paths.length) +
        '<div class="ag-list" id="agPaths">' +
        paths.map((g) => button('goal', g.id, g.title, ico(g.icon))).join('') +
        '</div></div>' +
        '<div>' +
        heading(2, 'Question or design') +
        '<div class="ag-list" id="agQuestions"></div></div>' +
        '<div>' +
        heading(3, 'Method') +
        '<div class="ag-list" id="agMethods"></div></div></div>' +
        '<div class="ag-guide"><div id="agNote"></div><div id="agDetail" aria-live="polite"></div></div></div>',
      'Open settings',
      async () => {
        if (!byID.has(key)) throw Error('Choose a method.')
        recent.set(ui, { goal: path.id, question: question.id, method: key })
        await choose(key, !!example?.checked && !byID.get(key).settingsOnly)
      },
      'arrow-right',
    )
    const root = ui.query('#agWizard'),
      form = root.closest('form'),
      go = form.querySelector('button[type="submit"]'),
      q = (s) => root.querySelector(s)
    let example
    if (!isSample && !workflow) {
      const footer = go.parentElement
      footer.insertAdjacentHTML(
        'afterbegin',
        '<label class="lab-check ag-example"><input type="checkbox" id="agExample">Try synthetic data in a new sheet</label>',
      )
      example = form.querySelector('#agExample')
      example.onchange = detail
    }
    function mark(which, id) {
      for (const node of root.querySelectorAll('[data-ag="' + which + '"]'))
        node.setAttribute('aria-pressed', String(node.dataset.choice === id))
    }
    function section() {
      mark('goal', path.id)
      q('#agQuestions').innerHTML = path.questions.map((z) => button('question', z.id, z.label)).join('')
      q('#agQuestions').scrollTop = 0
      tools()
    }
    function tools() {
      mark('question', question.id)
      q('#agMethods').innerHTML = question.methods
        .map((k) => byID.get(k))
        .filter(Boolean)
        .map((m) => button('tool', m.id, m.title, methodThumb(m)))
        .join('')
      q('#agMethods').scrollTop = 0
      q('#agNote').innerHTML = '<b>Consider the design</b>' + esc(question.note)
      detail()
      icons()
    }
    function detail() {
      mark('tool', key)
      const m = byID.get(key)
      go.disabled = !m
      if (!m) {
        q('#agDetail').textContent = 'Choose a tool in the third column.'
        return
      }
      const useExample = isSample || example?.checked
      const status = AnalysisGuide.checklist(m, useExample ? null : profile)
      if (example) example.parentElement.hidden = !!m.settingsOnly
      q('#agDetail').innerHTML =
        '<b>' +
        esc(m.title) +
        '</b>' +
        esc(m.help) +
        '<span class="' +
        (status.status === 'short' ? 'ag-warning' : '') +
        '">' +
        esc(status.message) +
        '</span>'
      go.innerHTML =
        ico('arrow-right') +
        (m.settingsOnly ? 'Open settings' : useExample ? 'Open example' : 'Use worksheet')
      icons()
    }
    root.addEventListener('click', (e) => {
      const node = e.target.closest('button[data-ag]')
      if (!node) return
      const { ag, choice } = node.dataset
      if (ag === 'goal') {
        path = paths.find((g) => g.id === choice)
        question = path.questions[0]
        key = question.methods.find((k) => byID.has(k))
        section()
      } else if (ag === 'question') {
        question = path.questions.find((b) => b.id === choice)
        key = question.methods.find((k) => byID.has(k))
        tools()
      } else {
        key = choice
        detail()
      }
    })
    root.onkeydown = (e) => {
      if (!e.target.matches('[data-ag]')) return
      const col = e.target.closest('.ag-list')
      const buttons = Array.from(col.querySelectorAll('button'))
      const step = { ArrowUp: -1, ArrowDown: 1 }[e.key]
      let next
      if (step) next = buttons[(buttons.indexOf(e.target) + step + buttons.length) % buttons.length]
      if (e.key === 'Home') next = buttons[0]
      if (e.key === 'End') next = buttons.at(-1)
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const section =
          e.key === 'ArrowLeft' ? col.parentNode.previousElementSibling : col.parentNode.nextElementSibling
        next = section?.querySelector('[aria-pressed="true"]')
      }
      if (next) {
        e.preventDefault()
        next.focus()
        if (next.getAttribute('aria-pressed') !== 'true') next.click()
      }
    }
    section()
    for (const column of root.querySelectorAll('.ag-list')) {
      const cur = column.querySelector('[aria-pressed=true]')
      if (cur) column.scrollTop = Math.max(0, cur.offsetTop - column.offsetTop - 20)
    }
    q('#agPaths [aria-pressed=true]')?.focus({ preventScroll: true })
  }
  return { open }
})()
