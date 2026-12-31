// Files are local inputs, separate from the text of the request. An attachment
// belongs to this tab until it is removed or bound to a method in this chat.
let chatAttachment = null
const ChatFiles = (() => {
  const valid = () => !chatBusy && home.hidden && panel === 'assistant' && !dialog.open
  const name = (text) =>
    Worksheets.unique([...(doc.sheets || []).map((t) => t.name), text.slice(0, 110) || 'Pasted data']).at(
      -1,
    )
  function ready(sheet, options, choice) {
    chatAttachment = {
      type: 'data',
      sheet,
      options,
      choice,
      suggestions: PasteData.suggestions(sheet, AnalysisGuide.profile(sheet)),
    }
    chatRevision = -1
    if (choice) {
      chatSkill = choice.method === 'describe' ? 'stats' : 'plot'
      chatInput = 'data:' + choice.method
    } else if (!['plot', 'stats'].includes(chatSkill)) chatSkill = ''
    refreshChat()
    $('#prompt')?.focus()
  }
  function text(source, origin = '', options) {
    if (source.length > 16000000) throw Error('Choose a smaller table or use Data Lab.')
    const key = activeDraft
    const suggested = origin ? origin.replace(/\.[^.]+$/, '') : 'Pasted data'
    CanvasClipboard.show(source, {
      origin,
      name: options?.name || name(suggested),
      options,
      ready: (sheet, settings, choice) => {
        if (activeDraft !== key) throw Error('Open the original tab to attach the table.')
        ready(sheet, settings, choice)
      },
    })
  }
  function review(data) {
    if (!valid()) return
    if (data.type === 'image') return ChatImage.review(data)
    if (data.options) return text(data.options.text, data.sheet.origin, data.options)
    const sheet = data.sheet
    modal(
      'Attached worksheet',
      '<div class="cf-source-check"></div><button type="button" class="border" data-a="close">Done</button>',
    )
    $('.cf-source-check').append(info(sheet))
  }
  function info(t) {
    const box = document.createElement('div')
    const summary = document.createElement('strong')
    summary.textContent = t.name + ' · ' + t.rows.length + ' rows × ' + t.headers.length + ' columns'
    const frame = document.createElement('div')
    frame.className = 'cf-source-grid'
    frame.tabIndex = 0
    const table = document.createElement('table')
    for (const [index, row] of [t.headers, ...t.rows.slice(0, 20)].entries()) {
      const tr = document.createElement('tr')
      for (const value of row.slice(0, 40)) {
        const cell = document.createElement(index ? 'td' : 'th')
        cell.textContent = String(value ?? '').slice(0, 160)
        tr.append(cell)
      }
      table.append(tr)
    }
    frame.append(table)
    box.append(summary, frame)
    if (t.headers.length > 40 || t.rows.length > 20)
      box.append('Preview limited to 20 rows and 40 columns. The full worksheet will be used.')
    return box
  }
  async function workbook(file) {
    const key = activeDraft
    const format = file.name.split('.').pop().toLowerCase()
    const bytes = await LabUI.fileBytes(file)
    if (!valid() || key !== activeDraft) return
    modal(
      'Attach a worksheet',
      '<div class="cf-source-check"><p id="cf-source-file"></p><label>Worksheet<select id="cf-source-sheet"></select></label>' +
        '<div id="cf-source-preview"></div><p id="cf-source-status" role="status">Reading the workbook…</p>' +
        '<div class="row"><small>Values stay on this device.</small><div class="spacer"></div><button id="cf-source-use" class="primary" type="button" disabled>Attach to chat</button></div></div>',
    )
    const select = $('#cf-source-sheet'),
      box = $('#cf-source-preview'),
      status = $('#cf-source-status'),
      use = $('#cf-source-use')
    $('#cf-source-file').textContent = file.name
    let current, task
    const here = () => dialog.open && select.isConnected && activeDraft === key
    dialog.addEventListener('close', () => task?.abort(), { once: true })
    function get(params) {
      task?.abort()
      task = new AbortController()
      return LabUI.request('import', { format, bytes, ...params }, task.signal)
    }
    try {
      const meta = await get({ listOnly: true })
      if (!here()) return
      if (!meta.details?.length) throw Error('No worksheets found in this file.')
      for (const [i, sheet] of meta.details.entries())
        select.add(
          new Option(
            sheet.name + (sheet.hidden ? ' · Hidden' : '') + (sheet.result ? ' · Result' : ''),
            String(i),
          ),
        )
      select.selectedIndex = Math.max(
        0,
        meta.details.findIndex((t) => !t.hidden && !t.result && t.rows !== 0),
      )
      async function pick() {
        const index = select.selectedIndex
        status.textContent = 'Reading worksheet…'
        use.disabled = true
        box.replaceChildren()
        current = null
        const work = get({ indices: [index], skipEmpty: true })
        const token = task
        try {
          const data = await work
          if (!here() || token !== task) return
          const t = data.tables?.[0]
          if (!t?.rows.length) throw Error('Choose a worksheet with values.')
          const sheet = Worksheets.asSheet(t, name(t.name), id(), { origin: file.name.slice(0, 200) })
          box.append(info(sheet))
          status.textContent = [
            ...new Set([...(meta.notes || []), ...(data.notes || []), ...(t.notes || [])]),
          ].join(' ')
          use.disabled = false
          current = sheet
        } catch (e) {
          if (token === task && here()) status.textContent = e.message
        }
      }
      select.onchange = pick
      use.onclick = () => {
        if (!here() || !current) return
        dialog.close()
        ready(current)
      }
      await pick()
    } catch (error) {
      if (here()) status.textContent = error.message
    }
  }
  async function attach(file) {
    if (!file || !valid()) return
    const key = activeDraft
    try {
      if (ChatImage.supported.test(file.name)) return await ChatImage.attach(file)
      if (file.size > 36 * 1024 * 1024) throw Error('Choose a workbook up to 36 MiB.')
      if (WorkbookUI.formats.test(file.name)) return await workbook(file)
      if (!/\.(?:csv|tsv|txt)$/i.test(file.name))
        throw Error('Choose an image, a supported worksheet or a text table.')
      const source = await file.text()
      if (valid() && activeDraft === key) text(source, file.name.slice(0, 200))
    } catch (e) {
      if (key === activeDraft) toast(e.message)
    }
  }
  function starter(log) {
    if (chatAttachment.type === 'image') return ChatImage.starter(log)
    log.innerHTML =
      '<div class="chatStart">' +
      ico('sheet') +
      '<h2>Work with this worksheet</h2><p>Choose an example request or use the column headings in your own question.</p></div>'
    const compare = document.createElement('button')
    compare.className = 'border suggestion cg-starter'
    compare.type = 'button'
    compare.innerHTML =
      ico('panels-top-left') +
      '<span><b>Compare graphs</b><small>Explore columns and arrange a page</small></span>'
    compare.onclick = () => sendChat('What could I plot from this worksheet?', 'plot')
    log.append(compare)
    for (const choice of chatAttachment.suggestions.slice(0, 4)) {
      const b = document.createElement('button')
      b.className = 'border suggestion cf-suggest'
      b.type = 'button'
      b.title = choice.why
      b.innerHTML =
        ico(choice.method === 'describe' ? 'calculator' : 'chart-spline') +
        '<span><b></b><small></small></span>'
      b.querySelector('b').textContent = choice.title
      b.querySelector('small').textContent = choice.why
      b.onclick = () => {
        chatAttachment.choice = choice
        sendChat('data:' + choice.method, choice.method === 'describe' ? 'stats' : 'plot')
      }
      log.append(b)
    }
  }
  function bind(input) {
    const picker = $('#chatFile'),
      chip = $('#chatAttached'),
      composer = $('#composer'),
      pick = $('#chatAttach')
    pick.disabled = chatBusy
    pick.onclick = () => picker.click()
    picker.onchange = () => {
      const file = picker.files[0]
      picker.value = ''
      attach(file)
    }
    input.onpaste = (e) => {
      if (!valid()) return
      const contents = e.clipboardData
      if (!contents) return
      const source = contents.getData('text/plain')
      if (source && PasteData.likely(source)) {
        e.preventDefault()
        e.stopPropagation()
        try {
          text(source)
        } catch (error) {
          toast(error.message)
        }
      } else if (contents.files?.length) {
        e.preventDefault()
        e.stopPropagation()
        attach(contents.files[0])
      }
    }
    composer.ondragover = (e) => {
      if (valid() && e.dataTransfer.types.includes('Files')) {
        e.preventDefault()
        e.stopPropagation()
        e.dataTransfer.dropEffect = 'copy'
        composer.classList.add('cf-drag')
      }
    }
    composer.ondragleave = (e) => {
      if (!composer.contains(e.relatedTarget)) composer.classList.remove('cf-drag')
    }
    composer.ondrop = (e) => {
      composer.classList.remove('cf-drag')
      if (!e.dataTransfer.files.length) return
      e.preventDefault()
      e.stopPropagation()
      if (e.dataTransfer.files.length > 1) return toast('Attach one file at a time.')
      attach(e.dataTransfer.files[0])
    }
    if (!chatAttachment) return
    const data = chatAttachment
    const image = data.type === 'image'
    chip.hidden = false
    chip.innerHTML =
      '<button type="button" class="cf-file" aria-label="Review attached ' +
      (image ? 'image' : 'worksheet') +
      '">' +
      ico(image ? 'image' : 'sheet') +
      '<span><b class="clip"></b><small></small></span></button><button type="button" class="cf-detach" aria-label="Remove attachment">' +
      ico('x') +
      '</button>'
    const file = chip.querySelector('.cf-file')
    const name = image ? data.name : data.sheet.name
    file.title = 'Review ' + name
    file.querySelector('b').textContent = name
    file.querySelector('small').textContent = image
      ? data.info + ' · Local'
      : data.sheet.rows.length + ' rows × ' + data.sheet.headers.length + ' columns · Local'
    chip.querySelector('.cf-detach').onclick = () => {
      chatAttachment = null
      refreshChat()
      $('#prompt')?.focus()
    }
    file.onclick = () => review(data)
    for (const button of chip.querySelectorAll('button')) button.disabled = chatBusy
    input.placeholder = image ? 'Describe an image edit or measurement…' : 'Describe a graph or analysis…'
  }
  return { bind, attach, text, starter }
})()
