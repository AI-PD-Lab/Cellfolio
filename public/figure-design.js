// Keep the scientific relationship constant when offering alternative layouts.
// All positions refer to real editor layers, including each connector.
const FigureDesign = (() => {
  const layouts = {
    pathway: 'Pathway',
    timeline: 'Timeline',
    vertical: 'Vertical',
    folded: 'Two rows',
    comparison: 'Comparison',
    grid: 'Grid',
    list: 'List',
    cycle: 'Cycle',
    split: 'One to many',
    merge: 'Many to one',
  }
  const frames = { tint: 'Light fill', none: 'No frame', outline: 'Outline', solid: 'Solid color' }
  const solid = { violet: '#b6a3fa', teal: '#60cbbc', berry: '#f296ac', ocean: '#86bbf4' }
  const parallel = ['comparison', 'grid', 'list']
  const choice = (v, options, why) => {
    if (typeof v !== 'string' || !Object.hasOwn(options, v)) throw Error(why)
    return v
  }
  function options({ layout = 'pathway', frame = 'tint', steps }) {
    choice(layout, layouts, 'Unknown layout')
    choice(frame, frames, 'Unknown frame style')
    const n = steps.length
    const list = parallel.includes(layout)
      ? parallel
      : ['split', 'merge', 'cycle'].includes(layout)
        ? [layout]
        : ['pathway', 'timeline', ...(n >= 4 ? ['folded'] : []), 'vertical']
    const all = [layout, ...list.filter((k) => k !== layout)]
    return all.length >= 3
      ? all.slice(0, 3).map((k) => ({ layout: k, frame, label: layouts[k] }))
      : [frame, ...['none', 'solid', 'outline', 'tint'].filter((k) => k !== frame)]
          .slice(0, 3)
          .map((k) => ({ layout, frame: k, label: frames[k] }))
  }
  function select(source, index) {
    const prefs = options(source)[index]
    if (!prefs) throw Error('Choose a design from 1 to 3.')
    return { ...source, layout: prefs.layout, frame: prefs.frame }
  }
  function summary(plan) {
    const labels = plan.steps.map((s) => s.label)
    if (plan.layout === 'split') return labels[0] + ' → ' + labels.slice(1).join(' · ')
    if (plan.layout === 'merge') return labels.slice(0, -1).join(' · ') + ' → ' + labels.at(-1)
    return labels.join(parallel.includes(plan.layout) ? ' · ' : ' → ')
  }
  function alternatives(figure) {
    return options(figure).map(({ label }, i) => ({ number: i + 1, label, figure: select(figure, i) }))
  }
  // An editable comparison page for review. Each proposal is a native group.
  function sheet(E, figure) {
    const list = alternatives(figure)
    const proposals = list.map((c) => E.validate(E.compose(c.figure)))
    const tall = proposals.filter((d) => d.h / d.w > 0.76).length >= 2
    const width = tall ? 1480 : 1240
    const gap = 26,
      cell = tall ? (width - gap * 4) / 3 : width - gap * 2
    const inner = cell - 56
    const maxHeight = tall ? 705 : 355
    const sizes = proposals.map((d) => Math.min(inner / d.w, maxHeight / d.h))
    const heights = proposals.map((d, i) => Math.ceil(sizes[i] * d.h) + 88)
    if (tall) heights.fill(Math.max(...heights))
    const h = tall ? heights[0] + 2 * gap : heights.reduce((s, n) => s + n + gap, gap)
    const doc = E.validate({ name: 'Design choices', w: width, h, paper: '#f2f4f8', things: [] })
    let x = gap,
      y = gap
    const G = E.author.geometry
    for (const [i, d] of proposals.entries()) {
      const box = heights[i]
      const group = crypto.randomUUID()
      const panel = E.item('rect', x, y, cell, box, { radius: 15, color: '#ffffff' })
      const label = E.item('text', x + 28, y + 17, cell - 56, 35, {
        fs: 22,
        bold: true,
        color: '#5140a6',
        align: 'start',
        text: i + 1 + '   ' + list[i].label,
      })
      const items = structuredClone(d.things)
      G.transform(items, d.things, { x: 0, y: 0, w: d.w, h: d.h }, sizes[i], 0, [
        x + cell / 2,
        y + 52 + (box - 52) / 2,
      ])
      doc.things.push(...[panel, label, ...items].map((o) => ({ ...o, group })))
      if (tall) x += cell + gap
      else y += box + gap
    }
    return E.validate(doc)
  }
  function stations(items) {
    const id = items[0]?.figStage?.id
    if (!id || !items.every((o) => o.figStage?.id === id)) return null
    const n = Math.max(...items.map((o) => o.figStage.step))
    if (n < 2 || n > 8) return null
    const bins = Array.from({ length: n + 1 }, () => [])
    for (const o of items) bins[o.figStage.step].push(o)
    const [fixed, ...sections] = bins
    // A duplicated or partially selected stage no longer defines a complete
    // presentation. Let the usual spatial grouping handle those selections.
    if (!fixed.length || sections.some((b) => b.filter((o) => o.kind === 'icon').length !== 1)) return null
    return { fixed, units: sections.map((items) => ({ items })) }
  }
  function compose({ name, steps, layout = 'pathway', frame = 'tint', palette = 'violet' }, tools) {
    const { colors, cycle, pick, box, edge, icon, caption, text } = tools
    choice(layout, layouts, 'Unknown layout')
    choice(frame, frames, 'Unknown frame style')
    const [accent, tint, ink] = colors
    const id = crypto.randomUUID()
    const tagged = (o, step) => Object.assign(o, { figStage: { id, step } })
    const surface = (o) => {
      if (frame === 'none') return null
      if (frame === 'outline') Object.assign(o, { noFill: true, stroke: accent, weight: 2.5 })
      o.color = frame === 'solid' ? solid[palette] : tint
      return o
    }
    const n = steps.length
    if (layout === 'cycle') {
      const d = cycle(name, steps, ...colors)
      // The cycle renderer orders its heading, arrows, then triples of
      // backdrop, artwork and label in the original sequence.
      d.things = d.things
        .map((o, i) => {
          const step = i === 0 ? 0 : i <= n ? Math.min(n, i + 1) : 1 + Math.floor((i - 1 - n) / 3)
          tagged(o, step)
          return o.kind === 'ellipse' ? surface(o) : o
        })
        .filter(Boolean)
      return d
    }
    const parts = steps.map((s) => {
      const value = text(s.label, 48)
      return { value, key: pick(value, s.icon), detail: s.detail ? text(s.detail, 64) : '' }
    })
    const things = [],
      wires = []
    const add = (o, i) => {
      if (o) things.push(tagged(o, i + 1))
    }
    const wire = (i, x, y, u, v, kind = 'arrow', weight = 4) => {
      wires.push(tagged(edge(x, y, u, v, accent, kind, weight), i + 1))
    }
    const circle = (i, x, y, r) => {
      add(surface(box('ellipse', x, y, 2 * r, 2 * r, {})), i)
      add(icon(parts[i].key, x, y, r * (frame === 'none' ? 1.86 : 1.6)), i)
    }
    const title = (width) => {
      const t = caption(name, 39, width - 104, 118, '#26344c')
      t.x = (width - t.w) / 2
      t.y = 38
      return tagged(t, 0)
    }
    function labels(s, width, limit = 76) {
      const label = caption(s.value, 26, width, limit, ink)
      const note = s.detail ? caption(s.detail, 18, width, 61, '#45536a') : null
      if (note) note.bold = false
      return { label, note, height: label.h + (note ? note.h + 7 : 0) }
    }
    function place(i, set, x, y, align = 'middle') {
      for (const t of [set.label, set.note]) {
        if (!t) continue
        t.align = align
        t.x = x - (align === 'start' ? 0 : align === 'end' ? t.w : t.w / 2)
        t.y = y
        y += t.h + 7
        add(t, i)
      }
    }
    let heading, w, h
    if (layout === 'vertical' || layout === 'list') {
      const directed = layout === 'vertical'
      w = 760
      heading = title(w)
      const top = heading.y + heading.h + 42
      const r = 73,
        gap = directed ? 68 : 34,
        pitch = r * 2 + gap
      const lines = parts.map((s) => labels(s, 446))
      const contentWidth = 2 * r + 38 + Math.max(...lines.map((o) => Math.max(o.label.w, o.note?.w || 0)))
      w = Math.max(488, contentWidth + 128, heading.w + 104)
      heading.x = (w - heading.w) / 2
      const x = (w - contentWidth) / 2 + r
      parts.forEach((s, i) => {
        const y = top + r + i * pitch
        const line = lines[i]
        if (i && directed) wire(i, x, y - pitch + r + 9, x, y - r - 9)
        circle(i, x, y, r)
        place(i, line, x + r + 38, y - line.height / 2, 'start')
      })
      h = top + n * pitch - gap + 48
    } else if (layout === 'split' || layout === 'merge') {
      const split = layout === 'split'
      w = 1500
      heading = title(w)
      const top = heading.y + heading.h + 46
      const anchor = split ? 0 : n - 1
      const pitch = 179,
        span = Math.max(pitch * (n - 1), 324)
      const cy = top + span / 2
      const ax = split ? 538 : w - 538
      const bx = split ? w - 530 : 530
      const main = labels(parts[anchor], 348)
      const ay = cy
      circle(anchor, ax, ay, 98)
      place(anchor, main, ax + (split ? -126 : 126), ay - main.height / 2, split ? 'end' : 'start')
      for (let j = 0; j < n - 1; j++) {
        const i = split ? j + 1 : j
        const by = cy + (j - (n - 2) / 2) * pitch
        const line = labels(parts[i], 373)
        circle(i, bx, by, 66)
        place(i, line, bx + (split ? 96 : -96), by - line.height / 2, split ? 'start' : 'end')
        // End at the boundary of each disk, independent of the slope.
        const dx = bx - ax,
          dy = by - ay,
          d = Math.hypot(dx, dy)
        const a = [ax + (dx * 113) / d, ay + (dy * 113) / d]
        const b = [bx - (dx * 81) / d, by - (dy * 81) / d]
        if (split) wire(i, ...a, ...b)
        else wire(anchor, ...b, ...a)
      }
      h = top + span + 78
    } else {
      const folded = layout === 'folded',
        grid = layout === 'grid',
        timeline = layout === 'timeline'
      const panels = layout === 'comparison' || grid
      const cols = folded || grid ? Math.ceil(n / 2) : n
      const span = cols === 1 ? 478 : cols === 2 ? 396 : cols === 3 ? 342 : 315
      w = cols * span + 96
      heading = title(w)
      const top = heading.y + heading.h + 44
      const r = timeline ? 78 : panels ? 88 : 94
      const lines = parts.map((s) => labels(s, span - 48))
      const labelHeight = Math.max(...lines.map((o) => o.height))
      const block = 2 * r + 20 + labelHeight
      const gap = folded ? 94 : 64
      const axis = top + block + 68
      const positions = parts.map((_, i) => {
        let col = i % cols
        const row = Math.floor(i / cols)
        if (row && folded) col = cols - col - 1
        if (row && grid) col += (2 * cols - n) / 2
        const x = 48 + span * (col + 0.5)
        const y = timeline ? axis + (i % 2 ? 68 : -68 - block) : top + row * (block + gap)
        return { x, y }
      })
      parts.forEach((s, i) => {
        const { x, y } = positions[i]
        if (timeline) {
          if (i) wire(i, x - span + 14, axis, x - 14, axis)
          wire(i, x, axis, x, i % 2 ? y - 10 : y + block + 10, 'line', 2.5)
          add(box('ellipse', x, axis, 17, 17, { color: accent }), i)
        } else if (i && !panels) {
          const a = positions[i - 1]
          if (y !== a.y) wire(i, x, a.y + block + 12, x, y - 14)
          else {
            const sign = Math.sign(x - a.x)
            wire(i, a.x + sign * (r + 15), y + r, x - sign * (r + 15), y + r)
          }
        }
        if (panels) {
          add(surface(box('rect', x, y + block / 2, span - 20, block + 42, { radius: 18 })), i)
          add(icon(s.key, x, y + r, r * 1.86), i)
        } else circle(i, x, y + r, r)
        place(i, lines[i], x, y + r * 2 + 20)
      })
      h = timeline
        ? axis + 68 + block + 48
        : top + block + (folded || grid ? gap + block : 0) + (panels ? 68 : 48)
    }
    // The target of a convergence is positioned first. Keep its layers last
    // in the saved reading order as well as in playback.
    if (layout === 'merge') things.sort((a, b) => a.figStage.step - b.figStage.step)
    return { name, w: Math.ceil(w), h: Math.ceil(h), things: [heading, ...wires, ...things] }
  }
  return { layouts, frames, options, select, parallel, summary, alternatives, sheet, stations, compose }
})()
