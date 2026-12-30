// Tree state (folds, filters and isolation) belongs to this editor view.
// Export continues to use the project's explicit Show/Hide flags.
const LayerPanel = (() => {
  const T = LayerTree
  let key = '',
    folded = new Set(),
    trail = [],
    region = null,
    visible = null,
    scroll = 0
  const trailBar = $('#layerTrail')
  function refresh() {
    const next = activeDraft + '/' + Artboards.active(doc)
    if (key !== next) {
      key = next
      trail = []
      folded.clear()
      scroll = 0
    }
    region = null
    visible = null
    while (trail.length) {
      const scope = trail.at(-1),
        list = scope.group
          ? T.members(doc.things, scope.group)
          : doc.things.filter((o) => scope.ids.has(o.id))
      if (list.some((o) => !o.hidden)) {
        region = scope
        visible = new Set(list.map((o) => o.id))
        break
      }
      trail.pop()
    }
    const label = region
      ? region.group
        ? T.path(doc.things.find((o) => visible.has(o.id))).find((g) => g.id === region.group)?.name ||
          'Group'
        : region.title
      : ''
    const title = region ? 'Isolated · ' + label : ''
    if (trailBar.dataset.scope !== title) {
      trailBar.dataset.scope = title
      trailBar.hidden = !region
      trailBar.innerHTML = region
        ? btn('leaveGroup', 'arrow-left', 'Back', 'Leave isolation (Esc)') +
          '<span class="clip">' +
          esc(title) +
          '</span>' +
          btn('showAllLayers', 'x', '', 'Exit all isolated groups')
        : ''
      if (region) icons()
    }
  }
  const included = (o) => !visible || visible.has(o.id)
  const contents = (items) => (visible ? items.filter(included) : items)
  const groupFor = (o) => {
    if (!region) return o.group
    if (!region.group) return null
    const p = T.path(o)
    const i = p.findIndex((g) => g.id === region.group)
    return i < 0 ? null : p[i + 1]?.id
  }
  const editable = (o) => included(o) && !o.hidden && !o.locked
  const exact = () => T.complete(doc.things, current(), true)
  function showScope(scope) {
    if (scope.group && region?.group === scope.group) return
    trail.push(scope)
    folded.delete(scope.group)
    refresh()
    setSelection([])
    if (panel !== 'layers') openPanel('layers')
  }
  function isolate(entry) {
    const members = entry?.items || current()
    if (!members.length) return toast('Select a group or layer to isolate')
    if (!members.some((o) => !o.hidden)) return toast('Show this artwork before isolating it')
    const group = entry ? entry.meta : exact()
    if (group) showScope({ group: group.id })
    else
      showScope({
        ids: new Set(members.map((o) => o.id)),
        title: members.length === 1 ? layerCaption(members[0]).slice(0, 35) : 'Selection',
      })
  }
  function enter(o) {
    const group = groupFor(o)
    if (!group) return false
    showScope({ group })
    return true
  }
  function exit(all = false) {
    if (!trail.length) return false
    const last = trail.pop()
    if (all) trail = []
    refresh()
    const ids = doc.things
      .filter(
        (o) =>
          editable(o) && (last.group ? T.path(o).some((g) => g.id === last.group) : last.ids.has(o.id)),
      )
      .map((o) => o.id)
    setSelection(ids)
    return true
  }
  // Capture inserted layers in the active scope. Undo, artboard switches and
  // exports never invoke this path.
  function attach(previous) {
    if (!region || !previous || !visible || Artboards.active(previous) !== Artboards.active(doc)) return
    const ids = new Set(previous.things.map((o) => o.id))
    const added = doc.things.filter((o) => !ids.has(o.id))
    if (!added.length) return
    if (region.group) {
      const owner = T.members(doc.things, region.group)[0]
      if (!owner) return
      const p = T.path(owner),
        prefix = p.slice(0, p.findIndex((g) => g.id === region.group) + 1)
      for (const o of added) {
        const nodes = T.path(o)
        if (nodes.some((g) => g.id === region.group)) continue
        if (prefix.length + nodes.length <= 24) T.put(o, [...prefix, ...nodes])
      }
    } else for (const o of added) region.ids.add(o.id)
  }
  function act(options, ids = [], preserve = false) {
    try {
      const result = engine.author.edit(doc, [{ op: 'layers', options, ids }])
      change(() => {
        doc = result.doc
        refresh()
        const chosen = new Set(preserve ? sel : result.selection)
        sel = doc.things.filter((o) => chosen.has(o.id) && editable(o)).map((o) => o.id)
      })
    } catch (error) {
      toast(error.message.replace(/^Command \d+ · \w+ · /, ''))
    }
  }
  const update = (id, fields) => act({ action: 'update', id, ...fields }, [], true)
  function group(force) {
    const complete = exact()
    if (force === 'ungroup' && !complete) return toast('Select a complete group to ungroup')
    if (complete && force !== 'wrap') return act({ action: 'dissolve', id: complete.id })
    if (sel.length < 2) return toast('Select two or more layers to group')
    try {
      const result = engine.author.edit(doc, [{ op: 'group', ids: sel }])
      change(() => {
        doc = result.doc
      })
    } catch (e) {
      toast(e.message.replace(/^Command \d+ · \w+ · /, ''))
    }
  }
  function rename(entry) {
    if (entry.layer) return renameLayer(entry.layer)
    modal(
      'Rename group',
      '<label>Group name<input id="layerTitle" maxlength="100" value="' +
        esc(entry.meta.name || '') +
        '" placeholder="Group"></label><p class="sub">Individual layer names stay as they are.</p>',
      'Rename',
      () => update(entry.id, { name: $('#layerTitle').value.trim() }),
    )
    $('#layerTitle').select()
  }
  function pick(entry, add = false) {
    const next = entry.items.filter(editable).map((o) => o.id)
    if (!next.length) return
    const values = new Set(sel)
    if (!add) values.clear()
    const remove = next.every((k) => values.has(k))
    for (const id of next)
      if (remove) values.delete(id)
      else values.add(id)
    setSelection([...values])
  }
  function flag(entry, k) {
    const link = doc.masters && MasterPages.locate(doc).get(entry.id)
    if (link && (k === 'locked' || link.source)) return MasterUI.open(link.m.id, link.source)
    if (entry.meta) return update(entry.id, { [k]: !entry.meta[k] })
    change(() => {
      T.flag(entry.layer, k, !T.own(entry.layer, k))
      sel = sel.filter((id) => id !== entry.id)
    })
  }
  function move(entry, where, target) {
    if (target === entry) return
    const useSelection = entry.layer && sel.length > 1 && sel.includes(entry.id)
    const opts = {
      action: 'move',
      where,
      ...(entry.meta ? { id: entry.id } : !useSelection ? { leaves: true } : {}),
      ...(target ? { target: target.id, targetGroup: !!target.meta } : {}),
    }
    if (where === 'inside' && target) folded.delete(target.id)
    act(opts, entry.meta ? [] : useSelection ? sel : [entry.id])
  }
  function moveDialog(entry) {
    const all = [...T.index(doc.things).groups.values()].filter((g) => entry.layer || g.id !== entry.id)
    const caption = (g) => g.meta.name || 'Group'
    const text = (g) =>
      [
        ...T.path(g.items[0])
          .slice(
            0,
            T.path(g.items[0]).findIndex((n) => n.id === g.id),
          )
          .map((g) => g.name || 'Group'),
        caption(g),
      ].join(' / ')
    modal(
      'Move to group',
      '<label>Destination<select id="ltDest"><option value="">Artboard</option>' +
        all
          .map((g, i) => '<option value="' + i + '">' + esc(text(g)) + ' · ' + g.items.length + '</option>')
          .join('') +
        '</select></label><p class="sub">Move to the top of this group without changing the position on the artboard.</p>',
      'Move',
      () => {
        const v = $('#ltDest').value
        move(entry, 'inside', v === '' ? null : all[+v])
      },
    )
  }
  function menu(entry, e) {
    e.preventDefault()
    e.stopPropagation()
    const group = entry.meta,
      hidden = group ? group.hidden : T.own(entry.layer, 'hidden'),
      locked = group ? group.locked : T.own(entry.layer, 'locked')
    const options = [
      ...(doc.masters && MasterPages.locate(doc).has(entry.id)
        ? [
            [
              'panels-top-left',
              'Master layout…',
              () => {
                const ref = MasterPages.locate(doc).get(entry.id)
                MasterUI.open(ref.m.id, ref.source)
              },
            ],
          ]
        : []),
      ['pencil', 'Rename…', () => rename(entry)],
      ['scan', 'Isolate', () => isolate(entry)],
      ['folder-input', 'Move to group…', () => moveDialog(entry)],
      ['scan', 'Live masks…', () => ClipUI.open(entry.items, null, !entry.layer || !!entry.layer.clips)],
      ...(entry.items.some((o) => o.clips)
        ? [['unlink', 'Release live masks', () => ClipUI.remove(entry.items)]]
        : []),
      ...(entry.layer && sel.some((id) => id !== entry.id)
        ? [
            [
              'scan',
              'Mask selection with this layer',
              () =>
                ClipUI.quick(
                  current().filter((o) => o !== entry.layer),
                  entry.layer,
                ),
            ],
          ]
        : []),
      ...(entry.parent
        ? [['corner-up-left', 'Move out one level', () => move(entry, 'above', entry.parent)]]
        : []),
      ...(group ? [['ungroup', 'Ungroup', () => act({ action: 'dissolve', id: entry.id })]] : []),
      [hidden ? 'eye' : 'eye-off', hidden ? 'Show' : 'Hide', () => flag(entry, 'hidden')],
      [locked ? 'lock-open' : 'lock', locked ? 'Unlock' : 'Lock', () => flag(entry, 'locked')],
      [
        'copy-plus',
        'Duplicate',
        () => {
          pick(entry)
          if (entry.items.some(editable)) acts.duplicate()
        },
      ],
      [
        'trash-2',
        group ? 'Delete group' : 'Delete layer',
        () => {
          if (entry.items.some((o) => o.locked)) return toast('Unlock these layers before deleting')
          sel = entry.items.map((o) => o.id)
          acts.delete()
        },
      ],
    ]
    popup.innerHTML =
      options
        .map(([ic, text], i) => '<button data-lt-option="' + i + '">' + ico(ic) + text + '</button>')
        .join('') +
      (group
        ? '<div class="ltTags">' +
          tagNames
            .map(
              (n, i) =>
                '<button data-lt-tag="' +
                i +
                '" title="' +
                n +
                '" aria-label="' +
                n +
                '"><span style="background:' +
                (tagColors[i] || 'white') +
                '">' +
                (i ? '' : '×') +
                '</span></button>',
            )
            .join('') +
          '</div>'
        : '')
    for (const b of popup.querySelectorAll('[data-lt-option]'))
      b.onclick = () => {
        popup.hidden = true
        options[+b.dataset.ltOption][2]()
      }
    if (group)
      for (const b of popup.querySelectorAll('[data-lt-tag]'))
        b.onclick = () => {
          popup.hidden = true
          update(entry.id, { tag: +b.dataset.ltTag })
        }
    icons()
    popup.hidden = false
    popup.scrollTop = 0
    popup.style.left = Math.max(4, Math.min(innerWidth - popup.offsetWidth - 5, e.clientX)) + 'px'
    popup.style.top = Math.max(4, Math.min(innerHeight - popup.offsetHeight - 5, e.clientY)) + 'px'
    popup.querySelector('button').focus({ preventScroll: true })
  }

  function render(el) {
    refresh()
    const previous = scroll
    const list = contents(doc.things),
      tree = T.index(list),
      maskMap = LayerClips.index(doc.things),
      selected = new Set(sel)
    const filter = layerFilters(el)
    const tools = el.querySelector('.layerTools')
    const toolbar = document.createElement('div')
    toolbar.className = 'ltTools'
    const tool = (name, icon, label, disabled = false) =>
      '<button data-lt="' +
      name +
      '" title="' +
      label +
      '" aria-label="' +
      label +
      '" ' +
      (disabled ? 'disabled' : '') +
      '>' +
      ico(icon) +
      '</button>'
    const whole = exact()
    toolbar.innerHTML =
      tool('group', 'group', 'Group selection', sel.length < 2) +
      tool('ungroup', 'ungroup', 'Ungroup', !whole) +
      tool(
        'isolate',
        region ? 'arrow-left' : 'scan',
        region ? 'Exit isolation' : 'Isolate selection',
        !sel.length && !region,
      ) +
      tool('mask', 'scan', 'Live masks · Drop onto a layer thumbnail to mask it', !sel.length) +
      tool('collapse', 'chevrons-down-up', 'Collapse all groups', !tree.groups.size) +
      tool('expand', 'chevrons-up-down', 'Expand all groups', !tree.groups.size)
    tools.insertBefore(toolbar, $('#layerCount'))
    toolbar.onclick = (e) => {
      const k = e.target.closest('button')?.dataset.lt
      if (k === 'mask') ClipUI.open()
      if (k === 'group') group('wrap')
      if (k === 'ungroup') group('ungroup')
      if (k === 'isolate') region ? exit() : isolate()
      if (k === 'collapse' || k === 'expand') {
        for (const id of tree.groups.keys())
          if (k === 'collapse') folded.add(id)
          else folded.delete(id)
        filter()
      }
    }
    const body = document.createElement('div')
    body.className = 'ltTree'
    body.setAttribute('role', 'tree')
    body.setAttribute('aria-multiselectable', 'true')
    body.setAttribute('aria-label', 'Layer stack')
    let source = null
    const clearDrop = () => {
      for (const row of body.querySelectorAll('[data-drop]')) delete row.dataset.drop
    }
    function dropping(row, entry, e) {
      if (!source || entry === source) return
      e.preventDefault()
      e.stopPropagation()
      const box = row.getBoundingClientRect(),
        at = (e.clientY - box.top) / box.height
      const overPicture = e.target.closest('.layerName > svg,.layerName > img')
      const where =
        entry?.layer && e.altKey && LayerClips.sourceOK(entry.layer)
          ? 'clip'
          : entry && overPicture && LayerClips.sourceOK(source.layer)
            ? 'mask'
            : row.classList.contains('ltRootDrop') || (entry?.meta && at > 0.23 && at < 0.77)
              ? 'inside'
              : !entry
                ? 'inside'
                : at < 0.5
                  ? 'above'
                  : 'below'
      clearDrop()
      if (e.type === 'drop') {
        const dragged = source
        source = null
        if (where === 'mask') ClipUI.quick(entry.items, dragged.layer)
        else if (where === 'clip') ClipUI.quick(dragged.items, entry.layer)
        else move(dragged, where, entry)
      } else {
        e.dataTransfer.dropEffect = 'move'
        row.dataset.drop = where
        const rect = el.getBoundingClientRect()
        if (e.clientY > rect.bottom - 28) el.scrollTop += 14
        if (e.clientY < rect.top + tools.offsetHeight + 20) el.scrollTop -= 14
      }
    }
    const formBtn = (k, icon, title, disabled = false) =>
      '<button data-branch="' +
      k +
      '" title="' +
      esc(title) +
      '" aria-label="' +
      esc(title) +
      '" ' +
      (disabled ? 'disabled' : '') +
      '>' +
      ico(icon) +
      '</button>'
    function append(parent, entry, level) {
      const o = entry.layer,
        g = entry.meta,
        children = g ? entry.children : []
      const container = document.createElement('div'),
        row = document.createElement('div')
      parent.append(container)
      container.append(row)
      const name = g ? g.name || 'Group' : layerCaption(o)
      const title = g
        ? name + ' · ' + entry.items.length + ' layers'
        : name + (o.symbol ? ' · ' + o.symbol.name : '') + (o.pins ? ' · Pinned' : '')
      const editableItems = entry.items.filter(editable),
        count = editableItems.filter((o) => selected.has(o.id)).length
      const active = count > 0 && count === editableItems.length
      row.className =
        'row layer ltRow' + (g ? ' ltFolder' : '') + (active ? ' selected' : count ? ' ltPartial' : '')
      row.style.setProperty('--level', Math.min(5, level))
      row.setAttribute('role', 'treeitem')
      row.setAttribute('aria-level', level + 1)
      row.setAttribute('aria-selected', String(active))
      if (g) {
        row.dataset.groupId = g.id
        container.className = 'ltBranch'
      } else row.dataset.layerId = o.id
      const tag = (g || o).tag
      if (tag) row.style.setProperty('--ltTag', tagColors[tag])
      if (o?.symbol && !tag) row.style.setProperty('--ltTag', o.symbol.paused ? '#edb573' : '#7652de')
      const hidden = g ? !!g.hidden : T.own(o, 'hidden'),
        locked = g ? !!g.locked : T.own(o, 'locked')
      const picture = g
        ? ico('folder')
        : o.key || o.src
          ? '<img loading="lazy" alt="" draggable="false" src="' + esc(partURI(o)) + '">'
          : ico(
              o.kind === 'text'
                ? 'type'
                : o.kind === 'chart'
                  ? 'chart-no-axes-combined'
                  : o.kind === 'path'
                    ? 'pen-tool'
                    : o.kind === 'strand'
                      ? 'paintbrush'
                      : 'shapes',
            )
      row.innerHTML =
        (g ? formBtn('fold', 'chevron-down', 'Expand or collapse group') : '') +
        '<button class="layerName" title="' +
        esc(title) +
        '"' +
        (!editableItems.length ? ' disabled' : '') +
        '>' +
        picture +
        '<span class="clip">' +
        esc(name) +
        '</span>' +
        (o?.clips ? '<small class="lcMark" title="Edit live masks">' + ico('scan') + '</small>' : '') +
        (o && maskMap.users.has(o.id)
          ? '<small class="lcMark lcSource" title="Edit layers masked with this source">' +
            ico('layers') +
            '</small>'
          : '') +
        (o?.field
          ? '<small class="lcMark dfMark" title="Edit linked field">' + ico('braces') + '</small>'
          : '') +
        (o?.pins ? '<small title="Layout constraint">' + ico('pin') + '</small>' : '') +
        (g ? '<small>' + entry.items.length + '</small>' : '') +
        '</button>' +
        formBtn('hidden', hidden ? 'eye-off' : 'eye', hidden ? 'Show' : 'Hide') +
        formBtn('locked', locked ? 'lock' : 'lock-open', locked ? 'Unlock' : 'Lock') +
        formBtn('more', 'ellipsis', 'More layer actions')
      const nameBtn = row.querySelector('.layerName')
      nameBtn.onclick = (e) => {
        if (e.target.closest('.dfMark')) return FieldEditor.open(false, o)
        if (e.target.closest('.lcSource')) return ClipUI.open(maskMap.users.get(o.id), o, true)
        if (e.target.closest('.lcMark')) return ClipUI.open([o], null, true)
        pick(entry, e.shiftKey || e.ctrlKey || e.altKey || e.metaKey)
      }
      nameBtn.ondblclick = () => rename(entry)
      nameBtn.onkeydown = (e) => {
        if (e.key === 'F2') {
          e.preventDefault()
          e.stopPropagation()
          rename(entry)
        }
      }
      row.oncontextmenu = (e) => {
        if (e.ctrlKey) {
          e.preventDefault()
          return pick(entry, true)
        }
        menu(entry, e)
      }
      row.draggable = !entry.items.some((o) => o.locked)
      row.ondragstart = (e) => {
        source = entry
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('application/x-cellfolio-layer', entry.id)
      }
      row.ondragend = () => {
        source = null
        clearDrop()
      }
      row.ondragover = row.ondrop = (e) => dropping(row, entry, e)
      row.ondragleave = (e) => {
        if (!row.contains(e.relatedTarget)) delete row.dataset.drop
      }
      for (const b of row.querySelectorAll('[data-branch]'))
        b.onclick = (e) => {
          const k = b.dataset.branch
          if (k === 'fold') {
            if (folded.has(g.id)) folded.delete(g.id)
            else folded.add(g.id)
            filter()
          } else if (k === 'more') {
            const r = b.getBoundingClientRect()
            menu(entry, {
              preventDefault: () => e.preventDefault(),
              stopPropagation: () => e.stopPropagation(),
              clientX: r.right,
              clientY: r.y,
            })
          } else if (k === 'hidden' && e.altKey) isolate(entry)
          else flag(entry, k)
        }
      if (g) {
        const branch = document.createElement('div')
        branch.className = 'ltChildren'
        branch.setAttribute('role', 'group')
        container.append(branch)
        for (const child of children) append(branch, child, level + 1)
      }
    }
    const scope = tree.groups.get(region?.group)
    for (const entry of scope ? scope.children : tree.roots) append(body, entry, 0)
    if (!body.childElementCount) body.innerHTML = '<p class="sub">New layers will appear here.</p>'
    const drop = document.createElement('div')
    drop.className = 'ltRootDrop'
    drop.textContent = region?.group ? 'Move to this group' : 'Move to artboard'
    drop.ondragover = drop.ondrop = (e) => dropping(drop, scope || null, e)
    drop.ondragleave = clearDrop
    body.addEventListener('dragstart', () => body.classList.add('ltMoving'))
    body.addEventListener('dragend', () => body.classList.remove('ltMoving'))
    body.addEventListener('drop', () => body.classList.remove('ltMoving'), true)
    body.append(drop)
    el.append(body)
    filter()
    el.scrollTop = previous
    el.onscroll = () => {
      if (el.isConnected) scroll = el.scrollTop
    }
  }
  function filterBranches(el, search) {
    for (const row of Array.from(el.querySelectorAll('[data-group-id]')).reverse()) {
      const branch = row.nextElementSibling
      row.parentElement.hidden = ![...branch.children].some(
        (child) => !child.hidden && !child.firstElementChild?.hidden,
      )
      const closed = !search && folded.has(row.dataset.groupId)
      branch.hidden = closed
      row.setAttribute('aria-expanded', String(!closed))
    }
  }
  Object.assign(acts, {
    group: () => group(),
    ungroup: () => group('ungroup'),
    isolateLayers: () => isolate(),
    leaveGroup: () => exit(),
    showAllLayers: () => exit(true),
  })
  return {
    view: () => ({key, folded, trail, scroll}),
    restore(view) {
      key = view?.key ?? ''
      folded = view?.folded ?? new Set()
      trail = view?.trail ?? []
      scroll = view?.scroll ?? 0
      refresh()
    },
    render,
    refresh,
    groupFor,
    contents,
    editable,
    attach,
    exact,
    filterBranches,
    enter,
    exit,
    group,
  }
})()
