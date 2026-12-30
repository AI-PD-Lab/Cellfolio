// Hover values never become part of the drawing until the user pins one.
const LabelUI = (() => {
  function controls(c, tools) {
    const { section, both, field, b, help, txt, select, num, check, picker } = tools
    const s = c.style || {},
      p = c.plot
    const mark = (v, i) => {
      const bind = (k, name, type, val, opt) => field('label.' + i + '.' + k, name, v[k] ?? val, type, opt)
      const linked = v.series != null
      const part =
        v.panel && p.facets ? FacetPlots.parts(c).find((x) => JSON.stringify(x.labels) === v.panel) : null
      const data = v.panel ? part?.plot.series[v.localSeries] : p.series[v.series]
      return (
        '<div class="dl-annotation" data-callout="' +
        i +
        '">' +
        '<div class="lab-row"><strong>Label ' +
        (i + 1) +
        '</strong><div class="spacer"></div>' +
        (linked
          ? b('detachLabel:' + i, 'unlink', 'Fix position', 'Use the current X and Y coordinates')
          : '') +
        b('removeAnnotation:' + i, 'trash-2', '', 'Remove label') +
        '</div>' +
        (linked
          ? help(
              (part ? part.labels.join(' · ') + ' · ' : '') +
                (data?.name || 'Missing series') +
                ' · point ' +
                (v.point + 1) +
                '. Follows its position in the series.',
            )
          : both(bind('x', 'X', 'number', 0), bind('y', 'Y', 'number', 0)) +
            (s.secondAxis && s.secondAxis !== 'none'
              ? bind('axis', 'Y axis', 'select', 'y', {
                  choices: [
                    ['y', 'First'],
                    ['right', 'Second'],
                  ],
                })
              : '')) +
        bind('content', 'Show', 'select', 'text', {
          choices: [
            ['text', 'Custom text'],
            ['value', 'Y value'],
            ['pair', 'X and Y'],
            ...(linked
              ? [
                  ['name', 'Series name'],
                  ['summary', 'Series and Y'],
                  ...(['bubble', 'heatBubble'].includes(data?.shape) ? [['area', 'Area value']] : []),
                  ...(['heatPoints', 'heatBubble'].includes(data?.shape)
                    ? [['mapped', 'Color value']]
                    : []),
                  ...(data?.labels?.length ? [['detail', 'Point name']] : []),
                ]
              : []),
          ],
        }) +
        (!v.content || v.content === 'text' ? bind('label', 'Text', 'text', '', { maxlength: 100 }) : '') +
        both(
          bind('dx', 'Move X', 'number', 0, { min: -1200, max: 1200 }),
          bind('dy', 'Move Y', 'number', v.arrow ? -32 : 0, { min: -1200, max: 1200 }),
        ) +
        both(
          bind('size', 'Type size', 'number', s.size || 14, { min: 6, max: 60 }),
          bind('color', 'Text', 'color', s.ink || '#202D46'),
        ) +
        both(bind('bold', 'Bold', 'check', true), bind('box', 'Fill', 'check', false)) +
        (v.box
          ? both(
              bind('fill', 'Fill', 'color', s.background || '#FFFFFF'),
              bind('corner', 'Radius', 'number', 3, { min: 0, max: 30 }),
            )
          : '') +
        both(
          bind('arrow', 'Pointer', 'check', false),
          bind('maxWidth', 'Max width', 'number', 248, { min: 20, max: 1000 }),
        ) +
        (v.arrow
          ? both(
              bind('head', 'End', 'select', 'arrow', {
                choices: [
                  ['arrow', 'Arrow'],
                  ['dot', 'Dot'],
                  ['none', 'Line'],
                ],
              }),
              bind('pattern', 'Style', 'select', 'solid', { choices: ['solid', 'dash', 'dot'] }),
            ) +
            both(
              bind('weight', 'Width', 'number', 1.5, { min: 0.1, max: 10 }),
              bind('leaderColor', 'Pointer', 'color', v.color || s.ink || '#202D46'),
            )
          : '') +
        '</div>'
      )
    }
    const auto =
      select(
        'valuePlacement',
        'Preferred position',
        [
          ['auto', 'Automatic'],
          ['above', 'Above'],
          ['below', 'Below'],
          ['left', 'Left'],
          ['right', 'Right'],
          ['middle', 'Center'],
        ],
        'auto',
      ) +
      select(
        'valueOverlap',
        'Overlaps',
        [
          ['avoid', 'Move labels'],
          ['hide', 'Hide crowded labels'],
          ['allow', 'Keep position'],
        ],
        'avoid',
      ) +
      both(num('valueGap', 'Gap', 4, 0, 80), num('valueSize', 'Size', (s.size || 14) * 0.84, 6, 44)) +
      both(check('valueMatch', 'Series color'), check('valueBacking', 'Solid backing')) +
      (s.valueMatch ? '' : picker('valueColor', 'Text color', s.ink || '#202D46'))
    return section(
      'Point labels',
      help('Double-click a point to label it. Drag a label in the graph to reposition it.') +
        (s.annotations || []).map(mark).join('') +
        b('addAnnotation', 'plus', 'Label at coordinates', '', 'lab-link') +
        '<h4>Automatic labels</h4>' +
        auto,
      false,
      'callouts',
    )
  }
  function bind(el, read, actions) {
    let audit,
      grid = new Map(),
      drag = null,
      frame = 0,
      latest
    const bucket = (x, y) => Math.floor(x / 20) + 1000 * Math.floor(y / 20)
    const tip = document.createElement('div')
    const halo = document.createElement('div')
    tip.className = 'dl-sample-tip'
    halo.className = 'dl-sample-halo'
    tip.setAttribute('role', 'tooltip')
    el.parentElement.append(tip, halo)
    const clear = () => {
      tip.hidden = halo.hidden = true
      el.style.cursor = ''
    }
    const update = (a) => {
      clear()
      audit = a
      grid = new Map()
      if (a?.samples)
        for (const sample of a.samples.values()) {
          const key = bucket(sample.cx, sample.cy)
          if (!grid.has(key)) grid.set(key, [])
          grid.get(key).push(sample)
        }
    }
    update(null)
    const point = (e) => {
      if (!audit?.axes || !read()) return
      const matrix = el.querySelector('svg')?.getScreenCTM()
      if (!matrix || !matrix.a) return
      const pos = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse())
      return { x: pos.x, y: pos.y, z: matrix.a, matrix }
    }
    const findLabel = ({ x, y }) =>
      audit.axes.callouts?.findLast(
        (q) => Math.abs(q.tx - x) < q.w * 0.5 + 3 && Math.abs(q.ty - y) < q.h * 0.5 + 3,
      )
    const closest = ({ x, y, z }) => {
      let best,
        dist = Math.min(23, Math.max(6, 10 / z)) ** 2
      const main = bucket(x, y)
      for (let j = -2; j <= 2; j++)
        for (let i = -2; i <= 2; i++) {
          for (const item of grid.get(main + 1000 * j + i) || []) {
            const d = (item.cx - x) ** 2 + (item.cy - y) ** 2
            if (d < dist) {
              best = item
              dist = d
            }
          }
        }
      return best
    }
    const draw = () => {
      frame = 0
      if (!drag || !latest) return
      actions.move(drag.q.index, latest, false)
    }
    el.addEventListener('pointermove', (e) => {
      const local = point(e)
      if (!local) return
      if (drag) {
        if (e.pointerId !== drag.id) return
        const { tx, ty, cx, cy } = drag.q
        const x = local.x - drag.local.x,
          y = local.y - drag.local.y
        if (!latest && Math.hypot(x, y) < 2) return
        const int = (v) => Math.max(-1200, Math.min(1200, Math.round(v)))
        latest = { dx: int(tx - cx + x), dy: int(ty - cy + y) }
        if (!frame) frame = requestAnimationFrame(draw)
        return
      }
      const label = findLabel(local)
      const target = label ? null : closest(local)
      clear()
      if (label) {
        el.style.cursor = 'grab'
        return
      }
      if (!target) return
      const { name, note, cx, cy, tint, xLabel, value } = target
      const pos = new DOMPoint(cx, cy).matrixTransform(local.matrix)
      const rect = el.parentElement.getBoundingClientRect()
      const ox = pos.x - rect.left,
        oy = pos.y - rect.top
      const heading = document.createElement('strong')
      const summary = document.createElement('span')
      const caption = document.createElement('small')
      heading.textContent = note || name
      const view = read(),
        xt = view.style.x || view.plot.x || 'X',
        yt = target.axis === 'right' ? view.style.rightTitle || 'Y₂' : view.style.y || view.plot.y || 'Y'
      summary.textContent =
        (note ? name + '  ·  ' : '') + xt + ' ' + xLabel + '  ·  ' + (yt === name ? 'Y' : yt) + ' ' + value
      if (target.extras) summary.textContent += '  ·  ' + target.extras
      caption.textContent = 'Double-click to label'
      tip.replaceChildren(heading, summary, caption)
      tip.hidden = halo.hidden = false
      el.style.cursor = 'crosshair'
      const w = tip.offsetWidth,
        h = tip.offsetHeight
      tip.style.left = Math.max(3, Math.min(rect.width - w - 3, ox - w / 2)) + 'px'
      tip.style.top =
        Math.max(3, Math.min(rect.height - h - 3, oy - h - 15 < 4 ? oy + 16 : oy - h - 15)) + 'px'
      Object.assign(halo.style, { left: ox + 'px', top: oy + 'px', borderColor: tint })
    })
    el.addEventListener('pointerleave', clear)
    el.addEventListener('dblclick', (e) => {
      const local = point(e)
      if (!local || findLabel(local)) return
      const v = closest(local)
      if (!v) return
      e.preventDefault()
      clear()
      actions.pin(v)
    })
    el.addEventListener('pointerdown', (e) => {
      const local = point(e)
      if (!local || e.button !== 0 || !e.isPrimary || drag) return
      const q = findLabel(local)
      if (!q) return
      e.preventDefault()
      clear()
      drag = { q, local, id: e.pointerId }
      latest = null
      el.setPointerCapture(e.pointerId)
      el.classList.add('dl-label-drag')
    })
    const stop = (e) => {
      if (!drag || e.pointerId !== drag.id) return
      if (frame) cancelAnimationFrame(frame)
      frame = 0
      const i = drag.q.index
      const next = latest
      latest = null
      drag = null
      el.classList.remove('dl-label-drag')
      if (e.type === 'pointerup') {
        if (next) actions.move(i, next, true)
        else actions.focus(i)
      } else actions.restore()
    }
    el.addEventListener('pointerup', stop)
    el.addEventListener('lostpointercapture', stop)
    return { update }
  }
  return { controls, bind }
})()
