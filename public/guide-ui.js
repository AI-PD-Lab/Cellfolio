// Open the real editor actions. Tutorials never run a chain of actions or
// alter a selection just to satisfy a prerequisite.
const GuideUI = (() => {
  const B = GuideBook
  const key = 'cellfolio.guide.1'
  const mac = /mac|iphone|ipad/i.test(navigator.platform)
  const fmt = (k) =>
    mac ? k.replaceAll('Mod', '⌘').replaceAll('Alt', 'Option') : k.replaceAll('Mod', 'Ctrl')
  const tabs = {
    read: ['book-open', 'Guide'],
    shortcuts: ['keyboard', 'Shortcuts'],
    installed: ['boxes', 'Installed tools'],
  }
  function saved() {
    try {
      const { topic, stars } = JSON.parse(localStorage.getItem(key))
      return {
        topic: B.topics.find((t) => t.id === topic)?.id || 'first',
        stars: new Set(
          B.topics.filter((t) => Array.isArray(stars) && stars.includes(t.id)).map((t) => t.id),
        ),
      }
    } catch {
      return { topic: 'first', stars: new Set() }
    }
  }
  async function inventory() {
    const response = await fetch('/api/info')
    if (!response.ok) throw Error('Cellfolio could not read the app version and tool list.')
    const { version, science, tools, commands, projects } = await response.json()
    const info = { version, projects, tools, commands, icons: assets.length, science }
    if (science) {
      const [ping, data, images] = await Promise.allSettled([
        LabUI.request('ping'),
        LabUI.catalog('catalog'),
        LabUI.catalog('image_catalog'),
      ])
      info.engine = ping.value?.version || null
      info.methods = data.value?.methods.map(({ id, title, section }) => ({ id, title, section })) || null
      const im = images.value
      info.images =
        im?.commands.map(({ id, shortId, name, category, source, unavailable }) => ({
          id,
          shortId,
          name,
          category,
          source,
          available: !unavailable,
        })) || null
      info.effects = im?.layers?.effects.map(({ id, name, section }) => ({ id, name, section })) || null
      info.lumen = im?.version || null
      info.classic = im?.fiji?.available ? im.fiji.version : null
    }
    return info
  }
  function open(page = 'read', initialTopic) {
    if ($('dialog[open]') || typeSession || drag) return
    popup.hidden = true
    const prefs = saved(),
      dialog = document.createElement('dialog')
    if (B.topics.some((t) => t.id === initialTopic)) prefs.topic = initialTopic
    let mode = Object.hasOwn(tabs, page) ? page : 'read',
      pinned = false,
      info,
      inventoryError = '',
      ready = false,
      loading = false
    const query = (s) => dialog.querySelector(s)
    const all = (s) => [...dialog.querySelectorAll(s)]
    function storePrefs() {
      try {
        localStorage.setItem(key, JSON.stringify({ topic: prefs.topic, stars: [...prefs.stars] }))
      } catch {}
    }
    function choose(id) {
      if (!id) return
      prefs.topic = id
      storePrefs()
      render(true)
      query('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' })
    }
    dialog.id = 'cfGuide'
    dialog.setAttribute('aria-label', 'Cellfolio guide')
    dialog.innerHTML =
      '<div class="cg-bar">' +
      '<div class="cg-tabs">' +
      Object.entries(tabs)
        .map(([k, [i, n]]) => '<button data-cg-page="' + k + '">' + ico(i) + esc(n) + '</button>')
        .join('') +
      '</div>' +
      '<button data-cg="finder" title="Find a tool" aria-label="Find a tool">' +
      ico('search') +
      '<span>Find a tool</span></button>' +
      '<button data-cg="close" title="Close" aria-label="Close guide">' +
      ico('x') +
      '</button></div>' +
      '<div class="cg-body"><div class="cg-panel"><div class="cg-filters"><label>' +
      ico('search') +
      '<input id="cg-search" type="search" autocomplete="off" maxlength="160" spellcheck="false"></label><button data-cg="pins" title="Show saved topics" aria-label="Show saved topics">' +
      ico('star') +
      '</button></div>' +
      '<div role="navigation" aria-label="Guide topics" class="cg-nav"></div><div class="cg-count" role="status"></div></div>' +
      '<article class="cg-content" tabindex="0" aria-label="Guide content"></article></div>'
    document.body.append(dialog)
    const field = query('#cg-search'),
      nav = query('.cg-nav'),
      article = query('.cg-content'),
      status = query('.cg-count')
    const filterText = () => field.value.trim().toLowerCase()
    const matches = (s) =>
      filterText()
        .split(/\s+/)
        .every((v) => s.toLowerCase().includes(v))
    function groups() {
      return B.filter(field.value).filter((t) => !pinned || prefs.stars.has(t.id))
    }
    function head(i, label, note, side = '') {
      return (
        '<div class="cg-top"><span class="cg-symbol">' +
        ico(i) +
        '</span><div><h2>' +
        esc(label) +
        '</h2><p>' +
        esc(note) +
        '</p></div>' +
        side +
        '</div>'
      )
    }
    function missing(label, note) {
      return (
        '<div class="cg-empty">' +
        head('search', label, note) +
        '<button class="border" data-cg="reset">Clear filters</button></div>'
      )
    }
    const action = (id, optional = false) => {
      if (!id) return ''
      const r = ToolFinder.inspect(id)
      const reason = r ? r.blocked : ready ? 'Unavailable in this edition' : 'Checking tools…'
      if (!r && optional && ready) return ''
      return (
        '<div class="cg-launch"><button data-cg-go="' +
        esc(id) +
        '"' +
        (reason ? ' disabled' : '') +
        '>' +
        esc(r?.title || (id.startsWith('lab:') ? 'Image Lab' : 'Local tool')) +
        (reason ? '' : ico('arrow-up-right')) +
        '</button>' +
        (reason ? '<small>' + esc(reason) + '</small>' : '') +
        '</div>'
      )
    }
    function topics(reset) {
      const rows = groups()
      const t = rows.find((t) => t.id === prefs.topic) || rows[0]
      const index = rows.indexOf(t)
      const selected = t?.id
      const y = nav.scrollTop
      nav.innerHTML = Object.entries(B.groups)
        .map(([k, group]) => {
          const list = rows.filter((t) => t.group === k)
          if (!list.length) return ''
          return (
            '<h3>' +
            esc(group) +
            '</h3>' +
            list
              .map(
                (v) =>
                  '<button data-cg-topic="' +
                  v.id +
                  '"' +
                  (v === t ? ' aria-current="page"' : '') +
                  '>' +
                  ico(v.icon) +
                  '<span>' +
                  esc(v.title) +
                  '</span>' +
                  (prefs.stars.has(v.id) ? '<span class="cg-star">' + ico('star') + '</span>' : '') +
                  '</button>',
              )
              .join('')
          )
        })
        .join('')
      nav.scrollTop = reset ? y : 0
      status.textContent =
        rows.length + (rows.length === 1 ? ' topic' : ' topics') + (pinned ? ' saved' : '')
      if (!t)
        return missing(
          pinned ? 'No saved topics here' : 'No matching topics',
          pinned
            ? 'Use the star beside a title to save a guide on this device.'
            : 'Try a shorter search or use Find a tool to search the whole editor.',
        )
      const starred = prefs.stars.has(selected)
      const save = starred ? 'Remove from saved topics' : 'Save topic'
      const more = t.more.map((k) => action(k, true)).join('')
      const next = (n, icon, label) =>
        rows[n]
          ? '<button title="' +
            esc(rows[n].title) +
            '" data-cg-topic="' +
            rows[n].id +
            '">' +
            (n < index ? ico(icon) + label : label + ico(icon)) +
            '</button>'
          : '<span></span>'
      return (
        '<div class="cg-kicker">' +
        esc(B.groups[t.group]) +
        '</div>' +
        head(
          t.icon,
          t.title,
          t.summary,
          '<button data-cg="star" aria-label="' +
            save +
            '" title="' +
            save +
            '" aria-pressed="' +
            starred +
            '">' +
            ico('star') +
            '</button>',
        ) +
        '<ol>' +
        t.steps
          .map(
            (s) =>
              '<li><div><strong>' +
              esc(s.name) +
              '</strong><p>' +
              esc(s.detail) +
              '</p>' +
              action(s.tool) +
              '</div></li>',
          )
          .join('') +
        '</ol>' +
        (t.note ? '<div class="cg-note">' + ico('info') + '<p>' + esc(t.note) + '</p></div>' : '') +
        (more ? '<h3>Related tools</h3><div class="cg-more">' + more + '</div>' : '') +
        '<div class="cg-foot">' +
        next(index - 1, 'chevron-left', 'Previous') +
        '<span>' +
        (index + 1) +
        ' of ' +
        rows.length +
        '</span>' +
        next(index + 1, 'chevron-right', 'Next') +
        '</div>'
      )
    }
    function shortcuts() {
      const custom = ToolFinder.assigned().map(([id, k]) => [
        'Your shortcuts',
        ToolFinder.inspect(id)?.title || 'Saved tool',
        k,
      ])
      const items = [...custom, ...B.shortcuts].filter(([a, k, v]) =>
        matches(a + ' ' + k + ' ' + v + ' ' + fmt(v)),
      )
      status.textContent = items.length + ' keyboard and pointer shortcuts'
      return (
        head(
          'keyboard',
          'Keyboard and pointer shortcuts',
          'These shortcuts apply on the canvas. Open Find a tool to assign a letter or Shift and a letter to a favorite tool.',
        ) +
        (items.length
          ? [...new Set(items.map((x) => x[0]))]
              .map(
                (g) =>
                  '<h3>' +
                  esc(g) +
                  '</h3><div class="cg-keys">' +
                  items
                    .filter((x) => x[0] === g)
                    .map(
                      ([, label, k]) =>
                        '<div><span>' + esc(label) + '</span><kbd>' + esc(fmt(k)) + '</kbd></div>',
                    )
                    .join('') +
                  '</div>',
              )
              .join('')
          : missing('No matching shortcuts', 'Search by action or key.'))
      )
    }
    function installed() {
      const intro = head(
        'boxes',
        info ? 'Cellfolio ' + info.version : 'Installed tools',
        'Check the tools available in this copy of Cellfolio. The exported list contains tool names, IDs and versions. It excludes your projects and connection details.',
      )
      if (!info)
        return (
          intro +
          (inventoryError
            ? '<p role="alert">' +
              esc(inventoryError) +
              '</p><button class="border" data-cg="retry">Try again</button>'
            : '<p role="status">Reading the local tool list…</p>')
        )
      const row = (n, s) => '<div><b>' + esc(String(n ?? '—')) + '</b><span>' + esc(s) + '</span></div>'
      const sum =
        row(info.icons.toLocaleString(), 'Icons') +
        row(info.tools.length, 'MCP tools') +
        row(info.commands.length, 'Editor commands') +
        (info.science
          ? row(info.methods?.length, 'Data methods') +
            row(info.images?.length, 'Image tools') +
            row(info.effects?.length, 'Layer effects')
          : '')
      const statusText = info.science
        ? [
            info.engine ? 'Science ' + info.engine : 'Science offline',
            info.lumen ? 'Image Lab built in' : 'Images offline',
            info.classic ? 'Built-in filters ' + info.classic : '',
          ].join(' · ')
        : 'For local statistics and Image Lab, open the desktop science edition.'
      const sets = [
        ['MCP tools', info.tools.map((id) => [id])],
        ['Editor commands', info.commands.map((id) => [id, 'edit_figure'])],
        ['Data methods', info.methods?.map((v) => [v.title, v.section, v.id, 'data:' + v.id])],
        [
          'Image tools',
          info.images?.map((v) => [
            v.name,
            v.category + ' · ' + v.source + (!v.available ? ' · unavailable' : ''),
            v.shortId || v.id,
            v.available ? 'image:' + v.id : null,
          ]),
        ],
        ['Layer effects', info.effects?.map((v) => [v.name, v.section, v.id, 'effect:' + v.id])],
      ]
      const list = sets
        .map(([name, items]) => {
          const found = items?.filter(([title, n, id]) =>
            matches([name, title, n, id].filter(Boolean).join(' ')),
          )
          if (!found?.length) return ''
          return (
            '<details' +
            (filterText() ? ' open' : '') +
            '><summary>' +
            esc(name) +
            '<span>' +
            found.length +
            '</span></summary>' +
            found
              .map(
                ([title, n, id, link]) =>
                  '<div class="cg-item"><div><strong>' +
                  esc(title) +
                  '</strong>' +
                  (n ? '<small>' + esc(n) + '</small>' : '') +
                  '</div>' +
                  (link
                    ? '<button data-cg-go="' +
                      esc(link) +
                      '" title="Open ' +
                      esc(title) +
                      '" aria-label="Open ' +
                      esc(title) +
                      '">' +
                      esc(id) +
                      ico('arrow-up-right') +
                      '</button>'
                    : '') +
                  '</div>',
              )
              .join('') +
            '</details>'
          )
        })
        .join('')
      return (
        intro +
        '<div class="cg-numbers">' +
        sum +
        '</div><div class="cg-runtime"><p>' +
        esc(statusText) +
        '</p><button class="border" data-cg="export">' +
        ico('download') +
        'Export list</button></div>' +
        (info.science && (!info.images || !info.methods || !info.effects)
          ? '<button class="border" data-cg="retry">Retry local tools</button>'
          : '') +
        (list || missing('No matching tools', 'Search the list by tool name, category or ID.'))
      )
    }
    function render(reset = false) {
      if (!dialog.open) return
      const read = mode === 'read',
        y = article.scrollTop
      dialog.dataset.view = mode
      nav.hidden = !read
      status.hidden = !read
      query('[data-cg=pins]').hidden = !read
      query('[data-cg=pins]').setAttribute('aria-pressed', String(pinned))
      for (const b of all('[data-cg-page]'))
        b.setAttribute('aria-pressed', String(mode === b.dataset.cgPage))
      field.placeholder = read
        ? 'Search the guide'
        : mode === 'installed'
          ? 'Search tools or IDs'
          : 'Search shortcuts'
      field.setAttribute('aria-label', field.placeholder)
      article.innerHTML = read ? topics(reset) : mode === 'shortcuts' ? shortcuts() : installed()
      article.scrollTop = reset ? 0 : y
      icons()
    }
    async function load() {
      if (mode === 'installed' && !info && !loading) {
        loading = true
        try {
          info = await inventory()
        } catch (e) {
          inventoryError = e.message
        }
        loading = false
        if (mode === 'installed') render()
      }
    }
    function leave() {
      dialog.close()
      dialog.remove()
      if (!home.hidden) closeHome()
    }
    dialog.addEventListener('click', async (e) => {
      const b = e.target.closest('button')
      if (!b || b.disabled) return
      const { cg, cgPage, cgTopic, cgGo } = b.dataset
      if (cgPage) {
        mode = cgPage
        field.value = ''
        render(true)
        load()
        field.focus()
        return
      }
      if (cgTopic) return choose(cgTopic)
      if (cgGo) {
        leave()
        return ToolFinder.launch(cgGo)
      }
      if (cg === 'close') return dialog.close()
      if (cg === 'finder') {
        leave()
        return ToolFinder.open()
      }
      if (cg === 'pins') {
        pinned = !pinned
        article.scrollTop = 0
      }
      if (cg === 'star') {
        const id = query('[aria-current=page]')?.dataset.cgTopic
        if (!id) return
        if (prefs.stars.has(id)) prefs.stars.delete(id)
        else prefs.stars.add(id)
        prefs.topic = id
        storePrefs()
      }
      if (cg === 'reset') {
        field.value = ''
        pinned = false
      }
      if (cg === 'retry') {
        info = null
        inventoryError = ''
        load()
      }
      if (cg === 'export' && info)
        return download(
          JSON.stringify(
            {
              ...info,
              images: info.images?.map(({ id, shortId, ...row }) => ({ ...row, id: shortId || id })),
            },
            null,
            2,
          ),
          'application/json',
          'json',
          'Cellfolio ' + info.version + ' tools',
        )
      render(!['star', 'pins'].includes(cg))
    })
    dialog.addEventListener('keydown', (e) => {
      if (e.target !== field || mode !== 'read') return
      const rows = groups()
      const i = rows.findIndex((t) => t.id === query('[aria-current=page]')?.dataset.cgTopic)
      if (i < 0) return
      if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault()
        choose(rows[(i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length].id)
      } else if (e.key === 'Enter') {
        e.preventDefault()
        choose(rows[i].id)
        article.focus()
      }
    })
    field.oninput = () => {
      render()
      article.scrollTop = 0
    }
    dialog.addEventListener('close', () => dialog.remove(), { once: true })
    dialog.showModal()
    field.focus()
    render(true)
    query('[aria-current=page]')?.scrollIntoView({ block: 'nearest' })
    load()
    ToolFinder.guideTools()
      .catch(() => {})
      .finally(() => {
        ready = true
        if (mode !== 'installed') render()
      })
  }
  return { open, inventory }
})()
acts.help = () => GuideUI.open()
acts.shortcuts = () => GuideUI.open('shortcuts')
acts.installed = () => GuideUI.open('installed')
