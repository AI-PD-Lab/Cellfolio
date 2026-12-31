// Choice numbers keep their meaning as the user swaps the large preview.
// A choice changes the draft alone, never the active canvas.
const DraftDesigns = (() => {
  const states = new WeakMap()
  function state(m) {
    let s = states.get(m)
    if (!s || s.current !== m.plan) {
      const options = FigureDesign.options(m.plan)
      const list = FigureDesign.alternatives(m.plan)
      s = { index: 0, list, options, current: m.plan }
      states.set(m, s)
    }
    return s
  }
  function forRevision(m) {
    const s = states.get(m)
    return s && s.current === m.plan ? { ...m.plan, designSet: s.options } : m.plan
  }
  function pick(m, i) {
    const s = state(m)
    if (m.placed || !s.list[i] || chatBusy || !messages.includes(m)) return false
    const plan = { ...s.list[i].figure }
    if (m.plan.placement) plan.placement = m.plan.placement
    else delete plan.placement
    s.index = i
    m.plan = s.current = plan
    return true
  }
  function grid(m, el, index, choose, large) {
    const s = state(m)
    el.className = 'dd-grid'
    el.setAttribute('role', 'group')
    el.setAttribute('aria-label', 'Design options')
    const buttons = s.list.map(({ figure, label, number }, i) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.dataset.design = i + 1
      b.title = 'Option ' + number + ' · ' + label
      b.setAttribute('aria-label', b.title)
      const img = document.createElement('img')
      img.alt = ''
      const title = document.createElement('span')
      title.textContent = (large ? number + ' · ' : '') + label
      b.append(img, title)
      b.onclick = () => {
        if (choose(i) !== false) update(i)
      }
      el.append(b)
      renderChatDraft(img, figure)
      return b
    })
    function update(k) {
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === k)))
    }
    update(index)
  }
  function compare(m, changed) {
    if (chatBusy || m.placed) return
    const s = state(m)
    let selected = s.index
    modal(
      'Compare designs',
      '<div class="dd-compare"><p></p><div id="ddChoices"></div><div class="dd-footer"><span></span><button type="button" class="border" id="ddSheet">Open all three in a new tab</button><button type="button" class="primary" id="ddUse">Use design</button></div></div>',
    )
    dialog.querySelector('.dd-compare p').textContent = m.plan.name
    const stages = s.list.map((o) => engine.compose(o.figure))
    const across = stages[0].w / stages[0].h > 1.72
    dialog.querySelector('.dd-compare').classList.toggle('dd-wide', across)
    const update = (i) => {
      selected = i
      $('#ddUse').textContent = 'Use design ' + (i + 1)
      dialog.querySelector('.dd-footer span').textContent =
        s.list[i].label + ' · ' + m.plan.steps.length + ' objects'
    }
    grid(m, $('#ddChoices'), selected, update, true)
    update(selected)
    $('#ddUse').onclick = () => {
      if (!pick(m, selected)) return
      dialog.close()
      changed(selected)
    }
    $('#ddSheet').onclick = () => {
      const page = FigureDesign.sheet(engine, s.list[0].figure)
      dialog.close()
      replaceDoc(page)
    }
  }
  function strip(bubble, m, render) {
    const s = state(m)
    const head = document.createElement('div')
    head.className = 'dd-head'
    const title = document.createElement('span')
    title.setAttribute('aria-live', 'polite')
    const other = document.createElement('button')
    other.type = 'button'
    other.className = 'dd-open'
    other.innerHTML = ico('expand') + 'Compare'
    head.append(title, other)
    const el = document.createElement('div')
    bubble.append(head)
    const active = m === messages.at(-1)
    if (active) bubble.append(el)
    function mark(i) {
      title.textContent = 'Design ' + (i + 1) + ' of 3'
      Array.from(el.children).forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)))
    }
    function changed(i) {
      mark(i)
      render()
    }
    other.onclick = () => compare(m, changed)
    if (active)
      grid(m, el, s.index, (i) => {
        if (!pick(m, i)) return false
        changed(i)
      })
    mark(s.index)
  }
  return { strip, forRevision, compare }
})()
