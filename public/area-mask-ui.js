// An area can control a layer or just one effect. Editing it never replaces
// the effect's tone, opacity, range or other settings.
function createAreaMaskEditor({
  ui,
  q,
  base,
  items,
  heading,
  pick,
  b,
  btn,
  check,
  help,
  icons2,
  state,
  activate,
}) {
  const A = Appearance
  const tab = (key, title, on) => b('area:' + key, '', title, '', '', 'aria-pressed="' + on + '"')
  const fade = FieldPaint.ramps,
    shape = ['ellipse', 'rect']
  const choice = (k) => [k, A.masks[k]]
  let view = 'result',
    editing = false
  function leave() {
    editing = false
    view = 'result'
  }
  function current(v, mode) {
    return editing && mode === 'effects' && v?.mask && v.mask.kind !== 'brush' ? v.mask : null
  }
  const transferActions = (m, local) => {
    const { stacks } = state()
    if (m.kind === 'image' || (!local && !stacks.effects.length)) return ''
    if (local && stacks.masks.length >= 8 && stacks.effects.length < 2) return ''
    return (
      '<div class="range-actions ap-mask-transfer">' +
      b('area:copy', 'copy-plus', 'Copy to…', 'Copy mask to another location') +
      b('area:move', 'arrow-right-left', 'Move to…', 'Move mask to another location') +
      '</div>'
    )
  }
  function controls(v, local) {
    const kinds = v.start ? fade : shape.includes(v.kind) ? shape : null
    return (
      (local
        ? '<div class="range-actions">' +
          b('area:back', 'arrow-left', 'Effect settings') +
          b('area:toggle', v.hidden ? 'eye-off' : 'eye', v.hidden ? 'Enable' : 'Disable') +
          '</div>' +
          (v.hidden ? help('This mask is disabled. Enable it to limit the effect again.') : '') +
          '<div class="range-tabs">' +
          tab('result', 'Result', view === 'result') +
          tab('area', 'Mask', view === 'area') +
          tab('combined', 'Combined', view === 'combined') +
          '</div>'
        : '') + (kinds ? pick('area.kind', v.start ? 'Fade' : 'Shape', v.kind, kinds.map(choice)) : '')
    )
  }
  function menu(v) {
    if (!v.mask)
      return (
        '<div class="range-actions">' +
        b('dab:open', 'paintbrush', 'Paint mask') +
        b(
          'area:choose',
          'scan',
          'Shape, fade or live',
          'Limit this effect to a shape, a fade, a live range or an existing mask',
        ) +
        '</div>'
      )
    return (
      '<div class="range-actions ap-area-open">' +
      b(
        v.mask.kind === 'brush' ? 'dab:open' : 'area:edit',
        icons2[v.mask.kind] || 'scan',
        'Edit ' + A.masks[v.mask.kind].toLowerCase(),
      ) +
      btn(
        'area:toggle',
        v.mask.hidden ? 'eye-off' : 'eye',
        v.mask.hidden ? 'Enable effect mask' : 'Disable effect mask',
      ) +
      btn('area:remove', 'trash-2', 'Remove effect mask') +
      '</div>'
    )
  }
  function apply(a, k, i) {
    const { stacks, mode } = state()
    const o = { ...base, appearance: { effects: stacks.effects, masks: stacks.masks } }
    A.edit(o, a, a.from)
    const result = o.appearance || {}
    stacks.effects = result.effects || []
    stacks.masks = result.masks || []
    activate(k, i, a.action === 'moveMask' ? mode : null)
  }
  function choose() {
    const { at, stacks } = state()
    const choices = [...shape, ...fade, 'live'].map(choice)
    const options = Object.fromEntries(
      [...shape, ...fade, 'live'].map((kind) => [
        kind,
        {
          action: 'update',
          section: 'effects',
          index: at,
          values: {
            mask: A.mask(shape.includes(kind) ? { kind, x: 0.15, y: 0.15, w: 0.7, h: 0.7 } : { kind }),
          },
        },
      ]),
    )
    const offer = (key, label, opt) => {
      choices.push([key, label])
      options[key] = opt
    }
    const copy = (section, index) => ({ action: 'copyMask', section, index, toSection: 'effects', to: at })
    stacks.masks.forEach((v, i) => {
      if (v.kind !== 'image')
        offer('mask-' + i, 'Layer mask ' + (i + 1) + ' · ' + heading(v), copy('masks', i))
    })
    stacks.effects.forEach((v, i) => {
      if (v.mask && i !== at)
        offer('effect-' + i, 'Effect ' + (i + 1) + ' · ' + heading(v), copy('effects', i))
    })
    doc.things.forEach((o, i) => {
      if (A.shape(o) && !items.includes(o) && o.w > 0 && o.h > 0)
        offer('outline-' + i, 'Outline ' + (i + 1) + ' · ' + layerCaption(o), {
          action: 'shapeMask',
          section: 'effects',
          index: at,
          from: o,
        })
    })
    ui.overlay(
      'Mask this effect',
      pick('area.source', 'Shape, fade or live', 'ellipse', choices) +
        help(
          'Live masks follow the artwork’s colors and detail. Drag handles on shapes or fades. Existing outlines and masks are copied.',
        ),
      'Add mask',
      (layer) => {
        const key = layer.querySelector('select').value
        if (!Object.hasOwn(options, key)) throw Error('Choose a shape, fade or mask.')
        apply(options[key], 'effects', at)
      },
    )
    q('#labOverlay select')?.focus()
  }
  function transfer(move) {
    const { at, mode, stacks } = state()
    const destinations = []
    if (mode === 'effects' && stacks.masks.length < 8) destinations.push(['layer', 'Layer · new mask'])
    const taken = new Set()
    stacks.effects.forEach((v, i) => {
      if (mode === 'effects' && at === i) return
      destinations.push([i, 'Effect ' + (i + 1) + ' · ' + heading(v) + (v.mask ? ' (has a mask)' : '')])
      if (v.mask) taken.add(i)
    })
    if (!destinations.length) throw Error('Add another effect or make room for a new mask first.')
    ui.overlay(
      move ? 'Move mask' : 'Copy mask',
      pick('area.destination', 'Destination', destinations[0][0], destinations) +
        '<div id="apReplaceMask">' +
        check('area.replace', 'Replace the existing mask', false) +
        '</div>' +
        help(
          (move ? 'This removes the source mask. ' : 'The copy can be edited independently. ') +
            'Layer masks affect the whole layer. An effect uses its mask together with any selected color or tone range.',
        ),
      move ? 'Move mask' : 'Copy mask',
      (layer) => {
        const key = layer.querySelector('select').value,
          effect = key !== 'layer'
        const toSection = effect ? 'effects' : 'masks',
          to = effect ? Number(key) : stacks.masks.length
        apply(
          {
            action: move ? 'moveMask' : 'copyMask',
            section: mode,
            index: at,
            toSection,
            to,
            replace: effect && layer.querySelector('input').checked,
          },
          toSection,
          to,
        )
      },
    )
    const select = q('#labOverlay select')
    select.onchange = () => {
      q('#apReplaceMask').hidden = !taken.has(Number(select.value))
      q('#apReplaceMask input').checked = false
    }
    select.onchange()
    select.focus()
  }
  function action(v, k) {
    if (k === 'choose') return choose()
    if (k === 'move' || k === 'copy') return transfer(k === 'move')
    if (k === 'edit') editing = true
    else if (k === 'back') leave()
    else if (k === 'remove') {
      leave()
      delete v.mask
      return 'changed'
    } else if (k === 'toggle') {
      v.mask.hidden = !v.mask.hidden
      if (v.mask.hidden) view = 'result'
      return 'changed'
    } else if (['result', 'area', 'combined'].includes(k)) view = k
    return 'view'
  }

  const dot = (u, v) => u[0] * v[0] + u[1] * v[1]
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
  const unit = (p) => [p[0] * base.w, p[1] * base.h]
  const arm = (v) => [v.end[0] - v.start[0], v.end[1] - v.start[1]]
  const cross = (v) => {
    const [x, y] = arm(v)
    return [-y, x]
  }
  function overlay(v, handle, guide, z) {
    const gold = '#f6b438',
      tint = '#5534bf',
      white = '#ffffff'
    if (v.start) {
      const a = unit(v.start),
        end = unit(v.end),
        u = unit(arm(v)),
        n = unit(cross(v))
      const add = (p, k = 1) => [a[0] + p[0] * k, a[1] + p[1] * k]
      let html = guide('M' + a.join(' ') + 'L' + end.join(' '))
      const circle = FieldPaint.sweepRing(v)
      if (circle) html += guide(circle.path(unit))
      const radius = v.radius ?? 1
      if (v.kind === 'radial') {
        const points = Array.from({ length: 80 }, (_, i) => {
          const t = (i * Math.PI) / 40
          return [0, 1].map((j) => a[j] + u[j] * Math.cos(t) + n[j] * Math.sin(t) * radius).join(' ')
        })
        const height = add(n, radius)
        html +=
          guide('M' + points.join('L') + 'Z') +
          guide('M' + a.join(' ') + 'L' + height.join(' ')) +
          handle(height, 'height', gold)
      }
      if (v.kind === 'conical') {
        const height = unit(FieldPaint.crossAxis({ ...v, type: 'conical' }))
        html += guide('M' + a.join(' ') + 'L' + height.join(' ')) + handle(height, 'sweep-axis', gold)
      }
      if (v.kind === 'diamond' || v.kind === 'square') {
        const corner = (x, y) => [0, 1].map((j) => a[j] + x * u[j] + y * n[j]).join(' ')
        const points =
          v.kind === 'diamond'
            ? [
                [1, 0],
                [0, 1],
                [-1, 0],
                [0, -1],
              ]
            : [
                [1, 1],
                [-1, 1],
                [-1, -1],
                [1, -1],
              ]
        html += guide('M' + points.map((pair) => corner(...pair)).join('L') + 'Z')
      }
      const mid = add(u, 0.5)
      const length = Math.hypot(...u) || 1
      const grip = [mid[0] + (18 * z * u[1]) / length, mid[1] - (18 * z * u[0]) / length]
      html += guide('M' + mid.join(' ') + 'L' + grip.join(' ')) + handle(grip, 'fade-center', '#008b8a')
      v.levels?.forEach(([t, value], i) => {
        if (t > 0.001 && t < 0.999) {
          const g = Math.round((v.invert ? 1 - value : value) * 255)
          html += handle(
            circle ? unit(circle.point(t)) : add(u, t),
            'level-' + i,
            'rgb(' + [g, g, g].join(',') + ')',
          )
        }
      })
      html += handle(a, 'start', tint) + handle(end, 'end', white)
      return {
        html,
        message:
          'Drag the endpoints to set the fade. Teal moves it as a whole.' +
          (v.kind === 'radial'
            ? ' Gold changes the height.'
            : v.kind === 'conical'
              ? ' Drag gold to shear, stretch or reverse the sweep. Shift keeps a right angle.'
              : '') +
          (v.levels?.length > 2 ? ' Drag a stop to reposition it.' : ''),
      }
    }
    const w = v.w * base.w,
      h = v.h * base.h,
      cx = v.x * base.w + w / 2,
      cy = v.y * base.h + h / 2
    const x = w / 2,
      y = h / 2
    const d = 'M' + [-x, -y].join(' ') + 'h' + w + 'v' + h + 'h' + -w + 'Z'
    const angleY = -y - 23 * z
    let html =
      `<g transform="translate(${cx} ${cy}) rotate(${v.angle})">` + guide(d + 'M0 ' + -y + 'V' + angleY)
    if (v.kind === 'ellipse') html += guide(`M${-x} 0A${x} ${y} 0 1 1 ${x} 0A${x} ${y} 0 1 1 ${-x} 0`)
    if (v.kind === 'rect' && v.radius) {
      const r = v.radius * Math.min(w, h)
      html += guide(
        `M${r - x} ${-y}H${x - r}a${r} ${r} 0 0 1 ${r} ${r}V${y - r}a${r} ${r} 0 0 1 ${-r} ${r}H${r - x}a${r} ${r} 0 0 1 ${-r} ${-r}V${r - y}a${r} ${r} 0 0 1 ${r} ${-r}Z`,
      )
    }
    if (v.kind === 'path') {
      const [a, b, c, d, e, f] = v.matrix
      const tr = [a * w, b * h, c * w, d * h, e * w - x, f * h - y]
      html += `<path d="${v.d}" transform="matrix(${tr.join(' ')})" fill="none" stroke="#674adc" stroke-width="1.5" vector-effect="non-scaling-stroke" pointer-events="none"/>`
    }
    if (w > 48 * z && h > 48 * z) {
      html +=
        handle([-x, -y], 'top-left', white) +
        handle([x, -y], 'top-right', white) +
        handle([-x, y], 'bottom-left', white)
      html +=
        handle([0, -y], 'top', white) +
        handle([0, y], 'bottom', white) +
        handle([x, 0], 'right', white) +
        handle([-x, 0], 'left', white)
    }
    html +=
      handle([0, angleY], 'rotate', gold) +
      handle([x, y], 'size', white) +
      handle([0, 0], 'center', tint) +
      '</g>'
    return {
      html,
      message:
        'Move with purple, resize with white and rotate with gold. Shift constrains. Option or Alt fixes the opposite edge.',
    }
  }
  function move(key, v, old, dx, dy, e, z) {
    const x = dx / base.w,
      y = dy / base.h
    if (key === 'fade-center') {
      for (let i = 0; i < 2; i++) {
        const p = old.start[i],
          q = old.end[i]
        const d = clamp(i ? y : x, -10 - Math.min(p, q), 10 - Math.max(p, q))
        v.start[i] = p + d
        v.end[i] = q + d
      }
      return
    }
    if (key === 'sweep-axis') {
      const point = FieldPaint.crossAxis({ ...old, type: 'conical' })
      const next = { ...old, type: 'conical' }
      FieldPaint.updateAxis(next, [point[0] + x, point[1] + y], e.shiftKey)
      for (const k of ['aspect', 'shear', 'reverse']) v[k] = next[k]
      return
    }
    if (key === 'height') {
      const n = unit(cross(old))
      v.radius = clamp((old.radius ?? 1) + dot(n, [dx, dy]) / Math.max(1e-8, dot(n, n)), 0.01, 10)
      return
    }
    if (key.startsWith('level-')) {
      const i = +key.slice(6),
        u = unit(arm(old)),
        l = v.levels
      const circle = FieldPaint.sweepRing(old)
      const t = circle
        ? circle.drag(old.levels[i][0], x, y)
        : old.levels[i][0] + dot(u, [dx, dy]) / Math.max(1e-8, dot(u, u))
      l[i][0] = clamp(t, l[i - 1]?.[0] ?? 0, l[i + 1]?.[0] ?? 1)
      return
    }
    if (key === 'start' || key === 'end') {
      v[key] = [clamp(old[key][0] + x, -10, 10), clamp(old[key][1] + y, -10, 10)]
      return
    }
    if (key === 'center') {
      v.x = clamp(old.x + x, -100, 100)
      v.y = clamp(old.y + y, -100, 100)
      return
    }
    const [u, t] = geo.rotate(dx, dy, -old.angle)
    if (key === 'rotate') {
      const turn =
        e?.type === 'keydown' ? dx + dy : (Math.atan2(u, (old.h * base.h) / 2 + 23 * z - t) * 180) / Math.PI
      const a = e?.shiftKey ? Math.round((old.angle + turn) / 15) * 15 : old.angle + turn
      v.angle = (((a % 360) + 540) % 360) - 180
      return
    }
    const anchor = e?.altKey === true,
      k = anchor ? 1 : 2
    const ax = key.includes('left') ? -1 : key === 'size' || key.includes('right') ? 1 : 0
    const ay = key.includes('top') ? -1 : key === 'size' || key.includes('bottom') ? 1 : 0
    let w = old.w + (k * ax * u) / base.w,
      h = old.h + (k * ay * t) / base.h
    if (e?.shiftKey && old.w && old.h) {
      const sx = w / old.w,
        sy = h / old.h
      const factor = clamp(
        Math.abs(sx - 1) > Math.abs(sy - 1) ? sx : sy,
        0.00001 / Math.min(old.w, old.h),
        1000 / Math.max(old.w, old.h),
      )
      w = old.w * factor
      h = old.h * factor
    }
    v.w = clamp(w, 0.00001, 1000)
    v.h = clamp(h, 0.00001, 1000)
    const dw = (v.w - old.w) / 2,
      dh = (v.h - old.h) / 2
    const [mx, my] = anchor ? geo.rotate(ax * dw * base.w, ay * dh * base.h, old.angle) : [0, 0]
    v.x = clamp(old.x - dw + mx / base.w, -100, 100)
    v.y = clamp(old.y - dh + my / base.h, -100, 100)
  }
  return {
    current,
    leave,
    enter: () => {
      leave()
      editing = true
    },
    view: () => view,
    menu,
    controls,
    transferActions,
    action,
    overlay,
    move,
  }
}
