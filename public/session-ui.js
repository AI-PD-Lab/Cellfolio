// An open session is private to this dialog. The style editor receives one
// drawing and any chosen states. Closing the picker discards the original bytes.
const SessionUI = (() => {
  const supports = (file) => /\.(pse|pze|psw|pzw|cxs)(\.gz)?$/i.test(file?.name || '')
  function open(file) {
    if (file.size > 32 * 1024 * 1024 || !file.size) return toast('Choose a saved session up to 32 MB.')
    if (dialog.open) dialog.close()
    const primary = file.name.replace(/\.gz$/i, '').split('.').pop().toUpperCase()
    modal(
      'Open ' + primary + ' session',
      `
    <div class="ss-main">
      <section>
        <div class="ss-heading"><strong>Drawings</strong><span id="ssTotal"></span></div>
        <label id="ssSearch" hidden>${ico('search')}<input type="search" aria-label="Find a session object" placeholder="Find an object…" maxlength="120"></label>
        <div id="ssItems" role="group" aria-label="Session objects"></div>
        <div class="ss-settings">
          <label id="ssState" hidden>State <select id="ssChoice"></select></label>
          <div id="ssModels" hidden><label class="prToggle"><input type="checkbox" id="ssMultiple">Keep several states</label>
          <div id="ssRange" hidden><label>States to keep<input type="text" id="ssKeep" maxlength="256" placeholder="1–3, 5" autocomplete="off"></label></div></div>
          <label class="prToggle"><input type="checkbox" id="ssView" checked disabled>Use saved camera angle</label>
          <label class="prToggle"><input type="checkbox" id="ssColors" disabled>Use saved chain colors</label>
        </div>
      </section>
      <section>
        <div class="ss-heading"><strong id="ssTitle">${esc(file.name)}</strong><span id="ssType">${esc(primary)}</span></div>
        <div id="ssPreview" aria-label="Selected protein preview" role="img"></div>
        <div id="ssMessage" role="status">Reading locally…</div>
      </section>
    </div>
    <div class="ss-bottom"><p>Select a backbone drawing. In the next step you can edit chains and colors, then choose which extra components to keep.</p>
    <button type="button" class="border" id="ssBack">Other file</button><button type="submit" class="primary" id="ssStyle" disabled>Style drawing ${ico('arrow-right')}</button></div>`,
    )
    const form = dialog.querySelector('form'),
      el = (id) => form.querySelector('#ss' + id)
    const toggle = el('View'),
      colors = el('Colors'),
      choice = el('Choice'),
      multiple = el('Multiple'),
      keep = el('Keep'),
      list = el('Items'),
      preview = el('Preview'),
      submit = el('Style'),
      search = el('Search').querySelector('input')
    let info,
      source,
      current,
      worker,
      timeout,
      pending,
      stopped = false,
      ticket = 0
    const alive = () => dialog.open && form.isConnected && !stopped
    const close = () => {
      if (stopped) return
      stopped = true
      clearTimeout(pending)
      clearTimeout(timeout)
      worker?.terminate()
      observer.disconnect()
    }
    const observer = new MutationObserver(() => {
      if (!alive()) close()
    })
    observer.observe(dialog, { childList: true, attributes: true, attributeFilter: ['open'] })
    function message(s, bad = false) {
      el('Message').textContent = s
      el('Message').classList.toggle('ss-error', !!bad)
    }
    function loading(s) {
      source = null
      submit.disabled = true
      colors.disabled = true
      message(s)
      preview.innerHTML = '<span class="ss-loader"></span>'
    }
    function problem(s) {
      source = null
      submit.disabled = true
      preview.innerHTML = ''
      message(s, true)
    }
    function request(options, transfer = []) {
      clearTimeout(timeout)
      timeout = setTimeout(() => {
        if (!alive()) return
        problem('This session took too long to open. Choose a smaller file.')
        close()
      }, 15000)
      worker.postMessage({ ...options, ticket: ++ticket }, transfer)
    }
    function buttons() {
      const term = search.value.trim().toLowerCase()
      const rows = info.items.filter((v) => (v.name + ' ' + v.kind).toLowerCase().includes(term))
      list.innerHTML =
        rows
          .map((v) => {
            const label =
              v.kind === 'selection'
                ? 'Selection'
                : v.kind === 'combined'
                  ? 'Combined view'
                  : v.visible
                    ? 'Object ' + (v.index - Number(info.items[0].kind === 'combined'))
                    : 'Hidden object ' + (v.index - Number(info.items[0].kind === 'combined'))
            return `<button type="button" data-ss="${v.index}" aria-pressed="${v === current}" title="${esc(v.name)}">
                ${ico(v.kind === 'selection' ? 'scan' : v.kind === 'combined' ? 'layers' : 'waypoints')}
                <span><strong>${esc(v.name)}</strong><small>${label} · ${v.states.length} state${v.states.length === 1 ? '' : 's'}</small></span>
                ${ico('check')}</button>`
          })
          .join('') || '<p class="ss-empty">No matching objects</p>'
      el('Total').textContent = String(rows.length)
      icons()
    }
    function draw() {
      if (!source) return
      try {
        const keys = []
        let n = 0
        for (const c of source.chains) {
          if (n + c.points.length > ProteinArt.maxSites || keys.length >= ProteinArt.maxChains) continue
          n += c.points.length
          keys.push(c.key)
        }
        const art = ProteinArt.sketch(source, keys)
        const view = ProteinArt.sessionStyle(source, art, !colors.disabled && colors.checked)
        if (art.frames) view.compare = { mode: 'one' }
        const trace = ProteinArt.project(art, view, false)
        preview.innerHTML = ProteinUI.svg(trace)
        const text =
          source.chains.length +
          ' chain' +
          (source.chains.length === 1 ? '' : 's') +
          ' · ' +
          source.count.toLocaleString('en-US') +
          ' positions' +
          (art.frames ? ' · ' + (art.frames.length + 1) + ' states kept' : '') +
          (source.components?.length ? ' · ' + source.components.length + ' extra groups in Ligands' : '')
        message(
          text +
            (n < source.count ? ' · Only the first chains that fit are shown.' : '') +
            (info.notes.length ? ' · ' + info.notes.join(' ') : ''),
        )
        submit.disabled = false
      } catch (e) {
        problem(e.message)
      }
    }
    function model() {
      if (!current || !alive()) return
      clearTimeout(pending)
      clearTimeout(timeout)
      ticket++
      let models
      try {
        if (multiple.checked)
          models = ProteinArt.models.selection(keep.value, current.states, Number(choice.value))
      } catch (e) {
        problem(e.message)
        return
      }
      loading('Preparing this view…')
      request({ item: current.index, model: Number(choice.value), view: toggle.checked, models })
    }
    function choose(index) {
      current = info.items[index - 1]
      if (!current) return
      for (const node of list.querySelectorAll('[data-ss]'))
        node.setAttribute('aria-pressed', String(Number(node.dataset.ss) === index))
      list.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
      el('Title').textContent = current.name
      el('Title').title = current.name
      el('State').hidden = current.states.length < 2
      el('Models').hidden = current.states.length < 2
      multiple.checked = false
      el('Range').hidden = true
      keep.value = ProteinArt.models.compact(ProteinArt.models.suggest(current.states, current.states[0]))
      choice.innerHTML = current.states.map((v) => '<option value="' + v + '">' + v + '</option>').join('')
      model()
    }
    list.onclick = (e) => {
      const button = e.target.closest('[data-ss]')
      if (button && alive()) choose(Number(button.dataset.ss))
    }
    el('Back').onclick = () => {
      close()
      dialog.close()
      acts.proteinIcon()
    }
    toggle.onchange = model
    choice.onchange = () => {
      if (!multiple.checked)
        keep.value = ProteinArt.models.compact(
          ProteinArt.models.suggest(current.states, Number(choice.value)),
        )
      model()
    }
    multiple.onchange = () => {
      el('Range').hidden = !multiple.checked
      model()
    }
    keep.oninput = () => {
      clearTimeout(pending)
      clearTimeout(timeout)
      ticket++
      loading('Checking states…')
      pending = setTimeout(model, 320)
    }
    keep.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        model()
      }
    }
    colors.onchange = draw
    search.oninput = buttons
    search.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        list.querySelector('[data-ss]')?.click()
      }
    }
    form.onsubmit = (e) => {
      e.preventDefault()
      if (!alive() || submit.disabled || !source) return
      const name = source.name.replace(/\.(cif|pdb|mmcif)(\.gz)?$/i, '')
      try {
        ProteinUI.open({ name, session: source, keepColors: !colors.disabled && colors.checked })
        close()
      } catch (e) {
        problem(e.message)
      }
    }
    loading('Reading locally…')
    async function begin() {
      try {
        const bytes = await file.arrayBuffer()
        if (!alive()) return
        worker = new Worker(new URL('session-worker.js', location.href))
        worker.onerror = () => {
          if (!alive()) return
          problem('This file could not be opened safely. Try another session.')
          close()
        }
        worker.onmessage = ({ data }) => {
          if (!alive() || data.ticket !== ticket) return
          clearTimeout(timeout)
          if (data.error) {
            problem(data.error)
            if (!info) close()
            return
          }
          if (data.info) {
            info = data.info
            toggle.disabled = !info.view
            toggle.checked = info.view
            el('Search').hidden = info.items.length < 5
            buttons()
            choose(info.initial)
          } else {
            source = data.data
            colors.disabled = !source.chains.some((c) => c.color)
            if (colors.disabled) colors.checked = false
            const label = colors.disabled
              ? 'No uniform saved chain colors available'
              : 'Use a single saved color for each chain when available'
            colors.parentElement.title = label
            draw()
          }
        }
        request({ name: file.name, bytes }, [bytes])
      } catch (e) {
        if (alive()) {
          problem(e.message || 'The file could not be opened.')
          close()
        }
      }
    }
    begin()
  }
  return { supports, open }
})()
