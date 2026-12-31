// An example always becomes a separate tab with an independent draft.
// Only the bundled index may supply file names, board IDs or layer IDs.
const ExampleUI = (() => {
  const S = ExampleShelf
  let opening = false
  const el = (type, cls, text) => {
    const node = document.createElement(type)
    node.className = cls
    if (text) node.textContent = text
    return node
  }
  const action = (cls, label, run) => {
    const b = el('button', cls, label)
    b.type = 'button'
    b.onclick = () => run(b)
    return b
  }
  const style = () => JSON.stringify(engine.styleOptions()) !== JSON.stringify(blockSettings)
  const model = (item) =>
    item.id.startsWith('ml/') && style() && engine.templates.find((t) => t.ml && t.id === item.id.slice(3))
  function browse(query = '') {
    homeMode = 'templates'
    searchFigures = query.slice(0, 300)
    exampleGroup = ''
    return showHome()
  }
  async function fetchCopy(id) {
    const file = '/examples/' + id + '.cellfolio'
    if (!S.file(file)) throw Error('This example is unavailable.')
    const response = await fetch(file)
    if (!response.ok) throw Error('This example is missing. Check the installation and try again.')
    return response.json()
  }
  async function open(item, match, button) {
    if (opening || drag || dialog.open || chatBusy) return
    const token = homeRun,
      before = activeDraft,
      tab = id()
    const fromChat = !!button.closest('#chatPane')
    opening = true
    button.disabled = true
    button.setAttribute('aria-busy', 'true')
    try {
      const t = model(item)
      const { doc: next, source } = await S.open(
        engine,
        { example: item.id, method: match?.method },
        t ? async () => engine.fromTemplate(t.id, undefined, blockSettings) : fetchCopy,
      )
      if (token !== homeRun || before !== activeDraft || !button.isConnected || dialog.open || drag) return
      const contents = button.closest('dialog')
      if (contents?.open) contents.close()
      if (!(await replaceDoc(next, tab)) || activeDraft !== tab) return
      if (source.object) {
        setSelection([source.object])
        toast(source.methodTitle + ' · Page ' + source.page + ' · Editable copy')
      } else toast('Opened a copy of “' + source.title + '”')
      if (fromChat) {
        const name = source.methodTitle || source.title
        const tip = source.method
          ? 'Double-click the selected result to inspect the inputs and settings. The data are simulated.'
          : source.help
        messages.push({ text: 'Opened “' + name + '” in a new draft. ' + tip, source: 'On this device' })
        refreshChat()
      }
      return true
    } catch (e) {
      if (token === homeRun) toast(e.message || 'This example could not be opened.')
    } finally {
      button.disabled = false
      button.removeAttribute('aria-busy')
      opening = false
    }
  }
  function gallery(node, query, selected, change) {
    const results = S.search(engine, { query: query.slice(0, 300), limit: 100 }).items
    const output = selected ? results.filter((r) => r.group === selected) : results
    const bar = el('div', 'ex-groups')
    bar.setAttribute('role', 'group')
    bar.setAttribute('aria-label', 'Example collections')
    for (const [key, label] of [['', 'All'], ...Object.entries(S.groups)]) {
      const count = key ? results.filter((r) => r.group === key).length : results.length
      const button = action('ex-filter', label, () => change(key))
      button.dataset.group = key
      button.append(el('span', '', String(count)))
      button.setAttribute('aria-pressed', String(selected === key))
      if (key && !count && key !== selected) button.disabled = true
      bar.append(button)
    }
    const note = el('div', 'ex-note')
    note.setAttribute('role', 'status')
    note.append(
      el('strong', '', output.length + (output.length === 1 ? ' example' : ' examples')),
      el(
        'span',
        '',
        query
          ? 'Open a copy or go straight to a matching page.'
          : 'Each opens as a new, editable copy. Search by figure, graph, test or image tool.',
      ),
    )
    node.replaceChildren(bar, note)
    return output
  }
  function empty(grid, reset) {
    const box = el('div', 'galleryEmpty')
    box.innerHTML = ico('search')
    box.append(
      el('strong', '', 'No examples in this collection'),
      el('span', '', 'Try a method name, like “Violin plot” or “Gaussian blur”.'),
      action('border', 'Show all examples', reset),
    )
    grid.append(box)
  }
  const previews = new WeakMap()
  async function resultPreview(item, entry) {
    // Match the exact chart or image. Keep only the thumbnail for the lifetime
    // of the message, never a second copy of the workbook in the chat history.
    const book = await fetchCopy(item.id)
    const page = Artboards.records(book)[entry.page - 1]
    const o = page.things.find((o) => o.id === entry.object)
    if (!o || !['image', 'chart'].includes(o.kind)) throw Error('Preview unavailable.')
    const svg = svgDoc({ w: o.w, h: o.h, things: [{ ...o, x: 0, y: 0 }] })
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  }
  function thumb(item, entry) {
    const box = el('span', 'thumb')
    if (item.kind === 'template' || model(item)) {
      const t = model(item) || item
      const d = engine.fromTemplate(t.id, undefined, blockSettings)
      loadDoc(d)
        .then(() => {
          if (box.isConnected) box.innerHTML = miniSvg(d)
        })
        .catch(() => {
          box.textContent = 'Preview unavailable'
        })
      return box
    }
    const img = el('img', '')
    img.alt = ''
    img.loading = 'lazy'
    img.decoding = 'async'
    const fallback = () => {
      img.onerror = () => {
        box.textContent = 'Preview unavailable'
      }
      img.src = '/examples/' + item.id + '.png'
    }
    if (entry) {
      if (!previews.has(entry)) previews.set(entry, resultPreview(item, entry))
      img.onerror = fallback
      previews
        .get(entry)
        .then((src) => {
          if (img.isConnected) img.src = src
        })
        .catch(fallback)
    } else fallback()
    box.append(img)
    return box
  }
  function hit(item, entry) {
    const b = action('ex-hit', '', (btn) => open(item, entry, btn))
    b.dataset.method = entry.method
    b.title = 'Open a copy of ' + item.title + ' on page ' + entry.page + ' · ' + entry.method
    b.append(el('span', '', entry.title), el('small', '', 'p. ' + entry.page))
    return b
  }
  function contents(item, trigger) {
    const d = el('dialog', 'ex-index')
    d.setAttribute('aria-labelledby', 'ex-title')
    const header = el('div', 'ex-index-top')
    const title = el('h2', '', item.title)
    title.id = 'ex-title'
    const close = action('', '', () => d.close())
    close.setAttribute('aria-label', 'Close contents')
    close.innerHTML = ico('x')
    header.append(title, close)
    const find = el('input', '')
    find.type = 'search'
    find.maxLength = 300
    find.placeholder = 'Search ' + item.methods + ' methods'
    find.setAttribute('aria-label', 'Find a method in ' + item.title)
    const list = el('div', 'ex-index-list scroll')
    const footer = el('div', 'ex-index-footer')
    const count = el('span', '')
    count.setAttribute('role', 'status')
    footer.append(
      count,
      action('border', 'Open first page', (b) => open(item, null, b)),
    )
    function paint() {
      const result = S.search(engine, { id: item.id, query: find.value })
      const rows = result.items[0]?.entries || []
      const section = new DocumentFragment()
      let page
      for (const row of rows.slice().sort((a, b) => a.page - b.page)) {
        if (row.page !== page) {
          page = row.page
          const label = result.items[0].boards[page - 1].title
          section.append(el('h3', '', label))
        }
        section.append(hit(item, row))
      }
      if (!rows.length) section.append(el('p', '', 'No matching methods. Try another name.'))
      count.textContent = rows.length + (rows.length === 1 ? ' method' : ' methods')
      list.replaceChildren(section)
      list.scrollTop = 0
    }
    find.oninput = paint
    find.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        list.querySelector('.ex-hit')?.click()
      }
    }
    d.addEventListener('keydown', (e) => e.stopPropagation())
    d.onclose = () => {
      d.remove()
      if (trigger.isConnected) trigger.focus({ preventScroll: true })
    }
    d.append(header, find, list, footer)
    home.append(d)
    paint()
    icons()
    d.showModal()
    find.focus()
  }
  function card(item, template) {
    const t = model(item) || (item.kind === 'template' && item)
    if (t) {
      const card = template(t)
      card.dataset.example = item.id
      card.title = item.help
      return card
    }
    const wrap = el('div', 'ex-wrap')
    const b = action('figureCard ex-card', '', (btn) => open(item, null, btn))
    b.dataset.example = item.id
    b.setAttribute('aria-label', 'Open ' + item.title)
    b.title = item.help
    const label = el('div', 'cardLabel')
    label.append(
      el('strong', '', item.title),
      el('span', '', S.groups[item.group] + (item.pages > 1 ? ' · ' + item.pages + ' pages' : '')),
    )
    b.append(thumb(item, item.matches?.[0]), label)
    wrap.append(b)
    if (item.methods) {
      for (const entry of item.matches || []) wrap.append(hit(item, entry))
      const index = action('ex-contents', '', (trigger) => contents(item, trigger))
      index.dataset.index = item.id
      index.innerHTML = ico('list') + 'Browse ' + item.methods + ' methods'
      wrap.append(index)
    }
    return wrap
  }
  function chat(bubble, message) {
    for (const item of message.examples) {
      const entry = item.matches?.[0]
      const b = action('ex-chat border', '', (btn) => open(item, entry, btn))
      b.dataset.example = item.id
      if (entry) b.dataset.method = entry.method
      const text = el('span', '')
      text.append(
        el('b', '', entry?.title || item.title),
        el(
          'small',
          '',
          entry
            ? item.title + ' · p. ' + entry.page
            : item.pages > 1
              ? item.pages + ' pages'
              : S.groups[item.group],
        ),
        el('strong', '', 'Open copy'),
      )
      b.title = item.help
      b.append(thumb(item, entry), text)
      bubble.append(b)
      for (const other of item.matches?.slice(1, 3) || []) bubble.append(hit(item, other))
    }
    const label = message.exampleQuery ? 'See matches in Templates' : 'Browse all examples'
    bubble.append(action('chatGuide', label, () => browse(message.exampleQuery)))
  }
  function worked(bubble, method) {
    const item = S.search(engine, { method, limit: 1 }).items[0]
    const entry = item?.matches?.[0]
    if (!entry) return
    const b = action('chatGuide ex-worked', 'Open worked example', (btn) => open(item, entry, btn))
    b.dataset.method = entry.method
    b.title = entry.title + ' · ' + item.title + ' · p. ' + entry.page
    b.setAttribute('aria-label', 'Open worked example of ' + entry.title)
    bubble.append(b)
  }
  async function byId(id,button){
    const item=S.search(engine,{id}).items.find(entry=>entry.id===id)
    if(!item)throw Error('Choose an example from Templates.')
    return open(item,null,button)
  }
  return { browse, gallery, empty, card, chat, worked, byId }
})()
