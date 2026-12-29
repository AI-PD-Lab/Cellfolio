// The same ordered role descriptions are served in science_catalog.
const VariableUI = (() => {
  function labels(m, settings) {
    const choices = m.roleChoices?.[String(settings[m.roleControl])]
    return choices || m.roles || []
  }
  function limit(m, settings) {
    const roles = labels(m, settings)
    return !roles.length || roles.some((v) => v.repeat) ? m.max : Math.min(m.max, roles.length)
  }
  function fit(m, settings, cols) {
    const roles = labels(m, settings)
    if (!roles.length || roles.some((v) => v.repeat)) return cols
    return cols.slice(0, roles.length)
  }
  function slots(m, settings, cols, width) {
    const roles = labels(m, settings)
    if (!roles.length) return []
    let optional = cols.length - roles.filter((v) => !v.optional).length
    const stretch = roles.findIndex((v) => v.repeat)
    let cursor = 0
    const available = cols.length < width && cols.length < m.max
    const rows = []
    let gap = false
    for (const [j, item] of roles.entries()) {
      const n = item.repeat ? Math.max(1, m.min - roles.length + 1, cols.length - roles.length + 1) : 1
      for (let k = 0; k < n; k++) {
        const active = !item.optional || optional-- > 0
        const has = active && cursor < cols.length
        const index = cursor
        const name = item.label + (item.repeat && n > 1 ? ' ' + (k + 1) : '')
        const remove = has && cols.length > m.min && (item.repeat || item.optional)
        rows.push({
          name,
          index,
          has,
          remove: remove && (!item.optional || cursor === cols.length - 1 || !roles[j + 1]?.optional),
          enabled: has || (available && cursor <= cols.length && !gap),
          optional: item.optional && !active,
        })
        if (!active && item.optional && roles[j + 1]?.optional) gap = true
        if (active) cursor++
      }
      if (j === stretch && available && cursor <= cols.length && cols.length >= m.min)
        rows.push({
          name: 'Add ' + item.label.toLowerCase(),
          index: cursor,
          has: false,
          enabled: true,
          optional: true,
        })
    }
    return m.groupFields ? rows.filter((v) => !v.optional || v.enabled) : rows
  }
  function assign(slot, value, current) {
    if (!slot?.enabled) throw Error('Choose the earlier variables first.')
    const list = current.slice()
    if (value === '') {
      if (slot.remove) list.splice(slot.index, 1)
      return list
    }
    const index = Number(value)
    const previous = list.indexOf(index)
    if (slot.has) {
      if (previous >= 0) list[previous] = list[slot.index]
      list[slot.index] = index
    } else {
      if (previous >= 0)
        throw Error('This column is already assigned. Drop it on a filled field to swap columns.')
      list.splice(slot.index, 0, index)
    }
    return list
  }
  function fields(m, settings, cols, t) {
    const rows = slots(m, settings, cols, t.headers.length)
    if (!rows.length || rows.length > 14) return ''
    return (
      '<div class="dl-role-list">' +
      rows
        .map((r, j) => {
          const assigned = r.has ? cols[r.index] : null
          const dropdown = t.headers
            .map(
              (v, i) =>
                '<option value="' +
                i +
                '" ' +
                (i === assigned ? 'selected' : !r.has && cols.includes(i) ? 'disabled' : '') +
                '>' +
                esc(Worksheets.column(i) + ' · ' + v) +
                '</option>',
            )
            .join('')
          return (
            '<label class="dl-variable' +
            (r.has ? '' : ' dl-unset') +
            '" data-slot="' +
            j +
            '"><span title="' +
            esc(r.name) +
            '">' +
            esc(r.name) +
            '</span><select data-bind="slot.' +
            j +
            '" aria-label="Assign ' +
            esc(r.name) +
            '" ' +
            (r.enabled ? '' : 'disabled') +
            '>' +
            (!r.has
              ? '<option value="">' + (r.optional ? 'None' : 'Choose…') + '</option>'
              : r.remove
                ? '<option value="">Remove</option>'
                : '') +
            dropdown +
            '</select></label>'
          )
        })
        .join('') +
      '</div>' +
      LabUI.help('Choose inputs or drag column letters here. Selecting an assigned column swaps the two.')
    )
  }
  function drag(ui, change) {
    const mime = 'application/x-cellfolio-column'
    let assigned = null
    const cleanup = () => ui.all('.dl-variable.is-over').forEach((el) => el.classList.remove('is-over'))
    ui.on('dragstart', (e) => {
      const token = e.target.closest('[data-assign]')
      if (!token || !e.dataTransfer) return
      assigned = Number(token.dataset.assign)
      e.dataTransfer.effectAllowed = 'copy'
      e.dataTransfer.setData(mime, String(assigned))
      token.classList.add('is-dragging')
    })
    ui.on('dragend', () => {
      assigned = null
      cleanup()
      ui.all('[data-assign].is-dragging').forEach((el) => el.classList.remove('is-dragging'))
    })
    ui.on('dragover', (e) => {
      if (assigned == null || !e.dataTransfer.types.includes(mime)) return
      e.preventDefault()
      e.stopPropagation()
      const row = e.target.closest('.dl-variable')
      cleanup()
      if (row && row.querySelector('select:enabled')) {
        e.dataTransfer.dropEffect = 'copy'
        row.classList.add('is-over')
      }
    })
    ui.on('drop', (e) => {
      if (assigned == null || !e.dataTransfer.types.includes(mime)) return
      e.stopPropagation()
      e.preventDefault()
      const row = e.target.closest('.dl-variable')
      cleanup()
      const col = assigned
      assigned = null
      if (row && row.querySelector('select:enabled')) ui.event(change, Number(row.dataset.slot), col)
    })
  }
  return { limit, fit, slots, assign, fields, drag }
})()
