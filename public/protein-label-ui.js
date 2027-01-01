// Label editing shares the protein camera and the same hit coordinates as
// the range picker. Only the handles in the preview are interactive.
const ProteinLabelUI = (() => {
  const L = ProteinLabels
  function create({ scene, q, read, button, select, range, color, redraw, populate, schedule }) {
    let active = 0,
      moving = false
    const items = () => read().view.labels || []
    const pointName = (p) => (p.component ? 'Group ' + p.component : p.key + ' · ' + p.position)
    const field = (k) => q('fields').querySelector('[data-pr-field="label:' + k + '"]')
    const textField = () => field('text')
    const projected = () => read().current?.illustration?.labels || []
    function clear() {
      active = 0
      moving = false
    }
    function clean() {
      const { view, drawing } = read()
      if (!view.labels) return
      view.labels = view.labels.filter((t) =>
        t.component
          ? drawing.components?.some((c) => c.id === t.component)
          : drawing.chains.some((c) => c.key === t.key && t.position <= c.xyz.length / 3),
      )
      clear()
    }
    function fields() {
      const { drawing } = read(),
        list = items()
      if (!list[active]) active = 0
      const v = list[active]
      const targets = Object.fromEntries([
        ...drawing.chains.map((c) => ['c' + c.key, 'Chain ' + c.key]),
        ...(drawing.components || []).map((g) => ['g' + g.id, g.code + ' · ' + g.chain + ' · #' + g.id]),
      ])
      const first = v?.component ? 'g' + v.component : 'c' + (v?.key || drawing.chains[0].key)
      const n = drawing.chains.find((c) => c.key === first.slice(1))?.xyz.length / 3
      const pick =
        select('label:target', 'Attach to', targets, first) +
        (first[0] === 'c'
          ? '<label>Position <input type="number" step="1" min="1" max="' +
            n +
            '" data-pr-field="label:position" value="' +
            (v?.position || 1) +
            '" aria-label="Chain position from 1 to ' +
            n +
            '"></label>'
          : '')
      let s =
        '<div id="prLabelPanel"><p>Click a chain or ligand to add a label. Drag the text to place it. Positions count from 1 on each chain.</p>'
      if (!v)
        return s + '<div class="prLbRow">' + pick + '</div>' + button('label:add', 'Add label') + '</div>'
      const names = list.map((t, i) => [i, i + 1 + ' · ' + t.text + (t.hidden ? ' (hidden)' : '')])
      s +=
        '<div class="prLbRow prLbList">' +
        select('label:current', 'Label', Object.fromEntries(names), String(active)) +
        button('label:new', '+ New') +
        '</div>'
      s +=
        '<label>Text <input type="text" maxlength="92" autocomplete="off" data-pr-field="label:text" value="' +
        esc(v.text) +
        '"></label>'
      s += '<div class="prLbRow">' + pick + '</div>'
      s +=
        '<div class="prLbTools">' +
        button('label:move', moving ? 'Cancel pick' : 'Pick target', moving) +
        button('label:auto', 'Auto place') +
        button('label:arrange', 'Arrange all') +
        '</div>'
      s += '<div id="prLbStatus" role="status"></div>'
      s +=
        range('label:size', 'Type size', v.size, 4, 22, 1, '') +
        '<div class="prLbRow">' +
        color('label:color', 'Color', v.color) +
        select('label:paper', 'Background', L.papers, v.paper) +
        select('label:leader', 'Leader', L.leaders, v.leader) +
        select('label:marker', 'Marker', L.markers, v.marker) +
        '</div>'
      return (
        s +
        '<div class="prLbTools">' +
        button('label:show', v.hidden ? 'Show label' : 'Hide label') +
        button('label:remove', 'Remove label') +
        '</div></div>'
      )
    }
    function focus() {
      const el = textField()
      if (el) {
        el.focus({ preventScroll: true })
        el.select()
      }
    }
    function apply(action, values, index) {
      const { drawing, view } = read()
      view.labels = L.change(view, drawing, { action, values, index })
      moving = false
    }
    function add(target) {
      const group = target.component
        ? read().drawing.components?.find((g) => g.id === target.component)
        : null
      apply('addLabel', { ...target, text: group ? group.code : target.key + ' ' + target.position })
      active = items().length - 1
      redraw()
      focus()
    }
    function typed() {
      const value = field('target').value
      if (value.startsWith('g')) return { component: +value.slice(1) }
      return { key: value.slice(1), position: +(field('position')?.value ?? 1) }
    }
    function pick(p) {
      const target = p.component ? { component: p.component } : { key: p.key, position: p.position }
      if (!moving) return add(target)
      apply('updateLabel', target, active)
      redraw()
    }
    function input(k, el) {
      const v = items()[active]
      if (k === 'current') {
        active = +el.value
        moving = false
        redraw()
        return
      }
      if (k === 'target') {
        const target = el.value
        const c = target[0] === 'c' ? read().drawing.chains.find((c) => c.key === target.slice(1)) : null
        if (!v) {
          const row = el.parentElement.parentElement
          row.querySelector('input')?.parentElement.remove()
          if (c)
            row.insertAdjacentHTML(
              'beforeend',
              '<label>Position <input type="number" step="1" min="1" max="' +
                c.xyz.length / 3 +
                '" data-pr-field="label:position" value="1"></label>',
            )
          return
        }
        apply('updateLabel', c ? { key: c.key, position: 1 } : { component: +target.slice(1) }, active)
        redraw()
        return
      }
      if (!v) return
      if (k === 'position' && (!el.value || !el.checkValidity())) return
      if (k === 'text') {
        try {
          apply('updateLabel', { text: el.value }, active)
          el.setCustomValidity('')
          field('current').options[active].textContent = active + 1 + ' · ' + items()[active].text
        } catch (e) {
          el.setCustomValidity(e.message)
          q('error').textContent = e.message
          return
        }
      } else {
        apply('updateLabel', { [k]: ['size', 'position'].includes(k) ? +el.value : el.value }, active)
        if (k === 'size') q('fields').querySelector('output').value = el.value
      }
      schedule()
    }
    function action(k) {
      if (k === 'add') return add(typed())
      if (k === 'new') {
        const v = items()[active]
        return add(v.component ? { component: v.component } : { key: v.key, position: v.position })
      }
      if (k === 'move') moving = !moving
      if (k === 'auto') apply('updateLabel', { auto: true }, active)
      if (k === 'arrange') apply('arrangeLabels')
      if (k === 'show') apply('updateLabel', { hidden: !items()[active].hidden }, active)
      if (k === 'remove') {
        apply('removeLabel', undefined, active)
        active = Math.max(0, Math.min(active, items().length - 1))
      }
      redraw()
    }
    function status() {
      const el = q('fields').querySelector('#prLbStatus')
      if (!el) return
      const v = items()[active]
      el.textContent = moving
        ? 'Click a new target for this label.'
        : v?.hidden
          ? 'Hidden in every view.'
          : v && !projected().some((t) => t.index === active)
            ? 'The target is hidden or outside the depth window.'
            : ''
    }
    function handles() {
      const svg = scene.querySelector('svg')
      if (!svg) return
      for (const el of svg.querySelectorAll('[data-pr-caption]')) el.remove()
      for (const t of projected()) {
        const el = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
        const b = L.bounds(t)
        for (const [k, v] of Object.entries({
          x: b.x - b.w * 0.5 - 1,
          y: b.y - b.h * 0.5 - 1,
          width: b.w + 2,
          height: b.h + 2,
          rx: 2,
          fill: 'transparent',
          stroke: active === t.index ? '#6749c7' : 'none',
          'stroke-width': 1.4,
          'stroke-dasharray': '4 3',
          'vector-effect': 'non-scaling-stroke',
          'data-pr-caption': t.index,
        }))
          el.setAttribute(k, v)
        svg.appendChild(el)
      }
      status()
    }
    function begin(e) {
      const el = e.target.closest?.('[data-pr-caption]')
      if (!el) return
      const i = +el.dataset.prCaption
      const t = projected().find((t) => t.index === i)
      if (!t) return
      moving = false
      active = i
      populate()
      handles()
      return { i, x: t.x, y: t.y }
    }
    function drag(start, dx, dy) {
      const v = items()[start.i]
      if (!v) return
      const scale = Math.min(scene.clientWidth, scene.clientHeight)
      const box = L.bounds(v, 256 * (start.x + dx / scale), 256 * (start.y + dy / scale))
      v.x = box.x / 256
      v.y = box.y / 256
    }
    function sync(trace) {
      if (!trace?.view?.labels?.length) return
      read().view.labels = trace.view.labels.map((t) => ({ ...t }))
    }
    function hint(h) {
      if (moving) return 'Click a new target · Drag to turn'
      if (h) return pointName(h) + ' · Click to add label'
      return 'Click to label · Drag text to move · Drag elsewhere to turn'
    }
    return { fields, input, action, pick, handles, begin, drag, clean, clear, sync, hint, status }
  }
  return { create }
})()
