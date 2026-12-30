// Compare live adjustments using one small contact sheet of the current view.
function imageEffectGallery(ui, { form, fx, request, select }) {
  const key = 'cellfolio.image.effects.v1'
  const pane = document.createElement('section')
  pane.className = 'px-gallery'
  pane.setAttribute('role', 'dialog')
  pane.setAttribute('aria-modal', 'true')
  pane.setAttribute('aria-label', 'Image adjustments')
  const q = (s) => pane.querySelector(s)
  const back = document.activeElement
  form.inert = true
  form.parentElement.append(pane)
  pane.innerHTML =
    '<header class="lab-row"><h3>Adjustments</h3><span data-fx-count class="lab-tag"></span><div class="spacer"></div><label class="lab-search">' +
    ico('search') +
    '<input type="search" placeholder="Find an adjustment…" aria-label="Search adjustments"></label><button type="button" class="border" data-fx-close aria-label="Back to image layers">' +
    ico('x') +
    '</button></header>' +
    '<div class="fx-work"><div class="lab-scroll fx-categories" role="group" aria-label="Adjustment groups"></div><div class="fx-content lab-scroll"><div class="fx-grid"></div></div></div>' +
    '<footer class="lab-row"><span role="status">Creating previews…</span><div class="spacer"></div><button type="button" class="border" data-fx-close>Back to layers</button></footer>'
  const content = q('.fx-content'),
    grid = q('.fx-grid'),
    menu = q('.fx-categories'),
    search = q('input'),
    status = q('[role=status]')
  const sections = [...new Set([...fx.values()].map((v) => v.section))]
  const choices = [
    ['all', 'All adjustments', 'layout-grid'],
    ['star', 'Favorites', 'star'],
    ...sections.map((n) => [n, n, null]),
  ]
  const favorites = new Set()
  try {
    for (const id of JSON.parse(localStorage.getItem(key) || '[]')) if (fx.has(id)) favorites.add(id)
  } catch {}
  let group = 'all',
    data = null,
    bitmap = null
  const close = () => {
    pane.remove()
    form.inert = false
    back?.focus({ preventScroll: true })
  }
  function groups() {
    menu.innerHTML = choices
      .map(
        ([id, n, icon]) =>
          '<button type="button" data-fx-group="' +
          esc(id) +
          '" aria-pressed="' +
          (id === group) +
          '" class="' +
          (id === group ? 'is-on' : '') +
          '">' +
          (icon ? ico(icon) : '') +
          '<span>' +
          esc(n) +
          '</span><small>' +
          (id === 'all'
            ? fx.size
            : id === 'star'
              ? favorites.size
              : [...fx.values()].filter((e) => e.section === id).length) +
          '</small></button>',
      )
      .join('')
  }
  function draw() {
    if (!bitmap || !data) return
    for (const node of grid.querySelectorAll('canvas')) {
      const i = +node.dataset.cell
      const cell = data.cells[i]
      if (!cell) continue
      node.width = data.width
      node.height = data.height
      node
        .getContext('2d')
        .drawImage(bitmap, cell.x, cell.y, data.width, data.height, 0, 0, data.width, data.height)
    }
  }
  function show(remember = false) {
    const scroll = remember ? content.scrollTop : 0
    const items = ScienceData.findTools([...fx.values()], search.value).filter(
      (v) => group === 'all' || group === v.section || (group === 'star' && favorites.has(v.id)),
    )
    q('[data-fx-count]').textContent = items.length
    const list = [...fx.keys()]
    grid.innerHTML =
      items
        .map((v) => {
          const star = favorites.has(v.id)
          return (
            '<div class="fx-entry"><button type="button" class="fx-add" data-fx-pick="' +
            esc(v.id) +
            '" title="' +
            esc(v.description || 'Add ' + v.name) +
            '"><canvas data-cell="' +
            list.indexOf(v.id) +
            '" width="162" height="108"></canvas><span>' +
            esc(v.name) +
            '</span></button>' +
            '<button class="fx-star" type="button" aria-label="' +
            esc((star ? 'Remove from favorites · ' : 'Add to favorites · ') + v.name) +
            '" data-fx-star="' +
            esc(v.id) +
            '" aria-pressed="' +
            star +
            '">' +
            ico('star') +
            '</button></div>'
          )
        })
        .join('') ||
      '<p class="lab-quiet">' +
        (group === 'star' && !search.value
          ? 'Click the star on any adjustment to save it here.'
          : 'No matching adjustment. Try a different group or search term.') +
        '</p>'
    groups()
    icons()
    draw()
    content.scrollTop = scroll
  }
  pane.onclick = (e) => {
    e.stopPropagation()
    const button = e.target.closest('button')
    if (!button) return
    const attr = button.dataset
    if ('fxClose' in attr) {
      close()
      return
    }
    if (attr.fxPick) {
      close()
      select(attr.fxPick)
      return
    }
    if (attr.fxStar) {
      const id = attr.fxStar
      if (favorites.has(id)) favorites.delete(id)
      else favorites.add(id)
      try {
        localStorage.setItem(key, JSON.stringify([...favorites]))
      } catch {}
      show(true)
      ;(q('[data-fx-star="' + id + '"]') || search).focus({ preventScroll: true })
      return
    }
    if (attr.fxGroup) {
      group = attr.fxGroup
      search.value = ''
      show()
      q('[data-fx-group="' + group + '"]').focus({ preventScroll: true })
    }
  }
  pane.onkeydown = (e) => {
    e.stopPropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
      return
    }
    if (e.key === 'Enter' && e.target === search) {
      e.preventDefault()
      q('[data-fx-pick]')?.click()
    }
  }
  search.oninput = () => {
    group = 'all'
    show()
  }
  show()
  search.focus()
  request()
    .then(async (r) => {
      if (!pane.isConnected) return
      data = r.effectSheet
      const image = new Image()
      image.src = data.preview
      await image.decode()
      if (!pane.isConnected) return
      bitmap = image
      draw()
      status.textContent = 'Click a preview to add a layer. Pixel radii may look different at full size.'
    })
    .catch((e) => {
      status.textContent = 'Previews unavailable. ' + e.message
    })
}
