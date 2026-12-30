// A diagram is an ordinary figure layer carrying a small, editable graph.
// Layout is reconstructed from that graph in the editor and every renderer.
const Diagrams = (() => {
  const layouts = {
    steps: 'Numbered steps',
    timeline: 'Milestones',
    flow: 'Flowchart',
    tree: 'Hierarchy',
    cycle: 'Cycle',
    mind: 'Mind map',
    lanes: 'Swimlanes',
    schedule: 'Time ranges',
    grid: 'Icon grid',
  }
  const palettes = {
    coast: ['#22689b', '#087972', '#5b55a2', '#b65328', '#a64168', '#376d51'],
    ink: ['#35405b', '#355568', '#214657', '#526176'],
    meadow: ['#35694e', '#147775', '#547235', '#3b6590', '#6c5284'],
    signal: ['#4342a8', '#a82e66', '#b45119', '#08766f', '#514478', '#2a638d'],
    earth: ['#944830', '#735734', '#5f6746', '#385964', '#774757'],
    mono: ['#283044'],
  }
  const choice = {
    layout: Object.keys(layouts),
    direction: ['auto', 'right', 'down'],
    style: ['paper', 'solid', 'outline', 'minimal'],
    connector: ['auto', 'straight', 'elbow', 'arc', 'step', 'none'],
    tip: ['arrow', 'open', 'none', 'bar', 'dot', 'ring', 'diamond', 'fork'],
    palette: Object.keys(palettes),
    shape: ['round', 'square', 'pill', 'oval', 'diamond'],
  }
  const switches = ['numbers', 'icons', 'notes', 'times']
  const ranges = {
    columns: [0, 32],
    size: [50, 200],
    gap: [50, 200],
    iconSize: [40, 160],
    first: [0, 999],
    ticks: [2, 16],
  }
  const defaults = {
    layout: 'steps',
    direction: 'auto',
    style: 'paper',
    palette: 'coast',
    shape: 'round',
    connector: 'auto',
    tip: 'arrow',
    numbers: true,
    icons: true,
    notes: true,
    times: true,
    columns: 0,
    size: 100,
    iconSize: 100,
    gap: 100,
    first: 1,
    ticks: 6,
    ink: '#1c2a43',
    line: '#52637c',
    paper: '#ffffff',
    unit: '',
    title: '',
  }
  const fields = [...Object.keys(defaults), 'steps', 'links']
  const nodeKeys = ['id', 'title', 'note', 'time', 'icon', 'lane', 'start', 'end', 'shape', 'color']
  const edgeKeys = ['from', 'to', 'label', 'color', 'tip', 'dashed', 'mode']
  const check = (v, m) => {
    if (!v) throw Error(m)
  }
  const keys = (v, allowed, form) => {
    check(v && typeof v === 'object' && !Array.isArray(v), 'Provide ' + form + ' settings.')
    for (const k of Object.keys(v))
      check(allowed.includes(k), 'Unknown ' + form + ' setting “' + k.slice(0, 40) + '”.')
  }
  const words = (v, n, req = false) => {
    check(
      typeof v === 'string' &&
        v.length <= n &&
        (!req || v.trim()) &&
        !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v),
      'Enter ' + (req ? 'a label' : 'text') + ' up to ' + n + ' characters.',
    )
    return v.trim()
  }
  const one = (v, a) => {
    check(a.includes(v), 'Choose ' + a.join(', ') + '.')
    return v
  }
  const color = (v) => {
    check(typeof v === 'string' && /^#[a-f\d]{6}$/i.test(v), 'Use a six-digit hex color.')
    return v
  }
  const lookup = (i, k) => (i?.get ? i.get(k) : Object.hasOwn(i || {}, k) ? i[k] : null)
  const ident = (k) => {
    check(
      typeof k === 'string' &&
        /^[\w-]{1,48}$/.test(k) &&
        !['constructor', 'prototype', '__proto__'].includes(k),
      'Use a unique step name of up to 48 letters, digits, underscores or dashes.',
    )
    return k
  }
  function validate(v, index) {
    keys(v, fields, 'diagram')
    const s = { ...defaults }
    for (const [k, a] of Object.entries(choice)) if (v[k] != null) s[k] = one(v[k], a)
    for (const k of switches)
      if (v[k] != null) {
        check(typeof v[k] === 'boolean', 'Choose whether to show ' + k + '.')
        s[k] = v[k]
      }
    for (const [k, [lo, hi]] of Object.entries(ranges))
      if (v[k] != null) {
        check(
          Number.isInteger(v[k]) && v[k] >= lo && v[k] <= hi,
          'Use an integer between ' + lo + ' and ' + hi + ' for ' + k + '.',
        )
        s[k] = v[k]
      }
    for (const k of ['ink', 'paper', 'line']) if (v[k] != null) s[k] = color(v[k])
    for (const k of ['unit', 'title']) if (v[k] != null) s[k] = words(v[k], k === 'unit' ? 24 : 120)
    check(Array.isArray(v.steps) && v.steps.length > 0 && v.steps.length <= 48, 'Include 1–48 steps.')
    const ids = new Set()
    s.steps = v.steps.map((raw, i) => {
      const a = typeof raw === 'string' ? { title: raw } : raw
      keys(a, nodeKeys, 'step')
      const o = { id: ident(a.id ?? 's' + (i + 1)), title: words(a.title, 120, true) }
      check(!ids.has(o.id), 'Step names must be unique. Check “' + o.id + '”.')
      ids.add(o.id)
      for (const [k, n] of [
        ['time', 48],
        ['lane', 60],
        ['note', 320],
      ])
        if (a[k] != null && a[k] !== '') o[k] = words(a[k], n)
      if (a.icon != null && a.icon !== '') {
        check(
          typeof a.icon === 'string' && a.icon.length <= 100 && (!index || lookup(index, a.icon)),
          'Choose a library icon for step ' + (i + 1) + '. Use search_icons for keys.',
        )
        o.icon = a.icon
      }
      if (a.shape) o.shape = one(a.shape, choice.shape)
      if (a.color) o.color = color(a.color)
      for (const k of ['start', 'end'])
        if (a[k] != null) {
          check(
            Number.isFinite(a[k]) && Math.abs(a[k]) <= 1e9,
            'Enter a numeric start and end for each range.',
          )
          o[k] = a[k]
        }
      if (o.end != null && o.start != null)
        check(o.end >= o.start, 'The end of step ' + (i + 1) + ' precedes its start.')
      return o
    })
    if (v.links != null) {
      check(Array.isArray(v.links) && v.links.length <= 128, 'Include up to 128 connections.')
      const seen = new Set()
      s.links = v.links.map((raw) => {
        const a =
          Array.isArray(raw) && raw.length >= 2 && raw.length <= 3
            ? { from: raw[0], to: raw[1], label: raw[2] }
            : raw
        keys(a, edgeKeys, 'connection')
        const o = { from: ident(a.from), to: ident(a.to) }
        check(
          o.from !== o.to && ids.has(o.from) && ids.has(o.to),
          'Join two different steps in this diagram.',
        )
        const k = o.from + '>' + o.to
        check(!seen.has(k), 'Only one connection per direction between the same two steps.')
        seen.add(k)
        if (a.label) o.label = words(a.label, 60)
        if (a.tip) o.tip = one(a.tip, choice.tip)
        if (a.mode)
          o.mode = one(
            a.mode,
            choice.connector.filter((n) => n !== 'none'),
          )
        if (a.color) o.color = color(a.color)
        if (a.dashed != null) {
          check(typeof a.dashed === 'boolean', 'Choose whether to dash the connection.')
          o.dashed = a.dashed
        }
        return o
      })
    }
    return s
  }
  function links(s) {
    if (s.links != null) return s.links
    if (['grid', 'schedule'].includes(s.layout)) return []
    const a = s.steps
    const edges = a.slice(1).map((b, i) => ({
      from: a[s.layout === 'mind' ? 0 : s.layout === 'tree' ? Math.floor(i / 2) : i].id,
      to: b.id,
    }))
    if (s.layout === 'cycle' && a.length > 1) edges.push({ from: a.at(-1).id, to: a[0].id })
    return edges
  }
  const presets = {
    'image-survey': [
      'Image analysis',
      'steps',
      [
        ['Collect images', 'b129', 'Image archive'],
        ['Review quality', 'ml_image', 'Check focus and scale'],
        ['Segment', 'ml_maskedpatch', 'Mark regions'],
        ['Measure', 'ml_table', 'Area and intensity'],
        ['Compare', 'ml_bars', 'Summarize groups'],
      ],
    ],
    vision: [
      'Vision transformer',
      'steps',
      [
        ['Image', 'ml_image'],
        ['Patches', 'ml_maskedpatch'],
        ['Embedding', 'ml_vector'],
        ['Transformer', 'ml_transformer'],
        ['Classifier', 'ml_mlp'],
        ['Prediction', 'ml_argmax'],
      ],
      { palette: 'signal', style: 'outline' },
    ],
    encoder: [
      'Encoder and decoder',
      'steps',
      [
        ['Input', 'ml_image'],
        ['Encoder', 'ml_encoder'],
        ['Latent vector', 'ml_vector'],
        ['Decoder', 'ml_decoder'],
        ['Reconstruction', 'ml_maps'],
      ],
      { palette: 'ink', numbers: false, style: 'minimal' },
    ],
    research: [
      'Research milestones',
      'timeline',
      [
        ['Research question', 'b659', 'Scope and prior work', 'Jan'],
        ['Data review', 'b212', 'Check coverage', 'Mar'],
        ['Analysis', 'ml_bars', 'Estimate effects', 'May'],
        ['Manuscript', 'b126', 'Draft figures', 'Aug'],
        ['Release', 'b676', 'Share results', 'Oct'],
      ],
      { numbers: false },
    ],
    cohort: [
      'Cohort visits',
      'timeline',
      [
        ['Baseline', 'lib62191d3f80104d02', '', 'Week 0'],
        ['Questionnaire', 'ml_document', '', 'Week 4'],
        ['Review', 'lib529e29ef084b42a1', '', 'Week 8'],
        ['Follow-up', 'b672', '', 'Week 12'],
      ],
      { palette: 'meadow', style: 'minimal', numbers: false },
    ],
    publication: [
      'Figure review',
      'flow',
      [
        ['Draft', 'b126'],
        ['Ready?', null, null, null, null, 'diamond'],
        ['Publish', 'b676'],
        ['Revise', 'b705'],
      ],
      {
        links: [
          ['s1', 's2'],
          ['s2', 's3', 'Yes'],
          ['s2', 's4', 'No'],
          { from: 's4', to: 's1', dashed: true },
        ],
        numbers: false,
      },
    ],
    split: [
      'Model comparison',
      'flow',
      [
        ['Dataset', 'ml_database'],
        ['Tree model', 'ml_tree'],
        ['Neural network', 'ml_mlp'],
        ['Compare', 'ml_bars'],
        ['Report', 'ml_document'],
      ],
      {
        links: [
          ['s1', 's2'],
          ['s1', 's3'],
          ['s2', 's4'],
          ['s3', 's4'],
          ['s4', 's5'],
        ],
        palette: 'signal',
        numbers: false,
      },
    ],
    hierarchy: [
      'Model families',
      'tree',
      [
        ['Predictive models'],
        ['Tree models', 'ml_tree'],
        ['Neural networks', 'ml_mlp'],
        ['Single tree'],
        ['Ensemble', 'ml_forest'],
        ['Convolutional', 'ml_cnn'],
        ['Graph', 'ml_gnn'],
      ],
      { style: 'solid', direction: 'down', numbers: false, tip: 'none' },
    ],
    iteration: [
      'Analysis cycle',
      'cycle',
      [
        ['Question', 'b659'],
        ['Data', 'b212'],
        ['Model', 'ml_training'],
        ['Evaluation', 'ml_bars'],
        ['Interpretation', 'b705'],
      ],
      { numbers: false, style: 'minimal', palette: 'meadow', title: 'Iterate' },
    ],
    organs: [
      'Organ systems',
      'mind',
      [
        ['Human body'],
        ['Brain', 'b838'],
        ['Heart', 'b922'],
        ['Lung', 'b956'],
        ['Kidney', 'b940'],
        ['Liver', 'b951'],
      ],
      { numbers: false, tip: 'none' },
    ],
    teams: [
      'Team handoffs',
      'lanes',
      [
        ['Outline', 'b705', '', '', 'Authors'],
        ['Design', 'ml_image', '', '', 'Graphics'],
        ['Check', 'b659', '', '', 'Reviewers'],
        ['Revise', 'b126', '', '', 'Authors'],
        ['Deliver', 'b676', '', '', 'Graphics'],
      ],
      { numbers: false, style: 'outline' },
    ],
    calendar: [
      'Publication plan',
      'schedule',
      [
        ['Planning', 'lib529e29ef084b42a1', '', '', '', null, 1, 3],
        ['Analysis', 'ml_table', '', '', '', null, 2, 7],
        ['Figures', 'ml_image', '', '', '', null, 4, 8],
        ['Review', 'b659', '', '', '', null, 6, 9],
        ['Release', 'b676', '', '', '', null, 10, 10],
      ],
      { numbers: false, unit: 'Week', palette: 'earth', ticks: 10 },
    ],
    cells: [
      'Immune cell key',
      'grid',
      [
        ['T cell', 'tc'],
        ['B cell', 'cell7'],
        ['Monocyte', 'b460'],
        ['Macrophage', 'flat_macro'],
        ['Lymphocytes', 'b428'],
        ['Antibody', 'igg'],
      ],
      { numbers: false, columns: 3, style: 'minimal' },
    ],
    blank: [
      'Start with text',
      'steps',
      [['First step'], ['Next step'], ['Final step']],
      { style: 'solid' },
    ],
  }
  function preset(id = 'image-survey') {
    check(Object.hasOwn(presets, id), 'Choose a diagram from diagram_guide.')
    const [, layout, rows, opts] = presets[id]
    const steps = rows.map(([title, icon, note, time, lane, shape, start, end]) => ({
      title,
      icon,
      note,
      time,
      lane,
      shape,
      start,
      end,
    }))
    return validate({ layout, steps, ...opts })
  }
  const catalog = () =>
    Object.entries(presets).map(([id, [name, layout, rows]]) => ({ id, name, layout, count: rows.length }))
  const dimensions = (s) => {
    const [w, h] = {
      cycle: [710, 600],
      mind: [740, 580],
      tree: [950, 550],
      flow: [980, 480],
      lanes: [1020, 490],
      schedule: [960, 430],
      timeline: [1020, 430],
      grid: [820, 480],
    }[s.layout] || [1040, s.steps.length > 6 ? 500 : 292]
    return s.direction === 'down' && ['steps', 'timeline', 'flow'].includes(s.layout) ? [h, w] : [w, h]
  }
  const nextId = (s) => {
    let i = s.steps.length + 1
    while (s.steps.some((v) => v.id === 's' + i)) i++
    return 's' + i
  }

  // Accept text only. No directives, HTML evaluation or external graph services.
  function parse(input) {
    const text = words(input, 26000, true)
      .replace(/\r\n?/g, '\n')
      .replace(/^\s*\x60\x60\x60(?:mermaid)?\s*\n?/i, '')
      .replace(/\n?\x60\x60\x60\s*$/, '')
    const rows = text
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('%%'))
    const head = rows[0]?.match(/^(?:graph|flowchart)\s+(LR|TD|TB)\s*;?\s*$/i)
    if (head || rows.some((l) => /--?>|→/.test(l))) {
      if (head) rows.shift()
      const map = new Map(),
        edges = [],
        aliases = new Map()
      const node = (line) => {
        let x = line.trim()
        const m = x.match(/^([\w-]+)\s*(?:\[([^\[\]]+)\]|\(([^()]+)\)|\{([^{}]+)\})$/)
        check(
          x && !/^[%]|^(?:click |classDef |style |subgraph |linkStyle |class )/i.test(x),
          'Use plain labels or A[Label] --> B{Decision} in a flowchart.',
        )
        const name = m?.[1] || x
        if (!aliases.has(name)) {
          let id = /^[\w-]{1,48}$/.test(name) ? name : 'n' + (map.size + 1)
          if (id !== name) while (map.has(id)) id = 'n' + id
          check(!map.has(id), 'Use distinct flowchart names.')
          aliases.set(name, id)
          map.set(id, { id, title: name })
        }
        const o = map.get(aliases.get(name))
        if (m) {
          o.title = (m[2] || m[3] || m[4]).trim().replace(/^"(.+)"$/, '$1')
          if (m[4]) o.shape = 'diamond'
          if (m[3]) o.shape = 'pill'
        }
        return o.id
      }
      for (const row of rows.flatMap((l) => l.split(';')).filter((l) => l.trim())) {
        const parts = row.split(/\s*(?:--?>|→)\s*/)
        let prev = node(parts.shift())
        for (const step of parts) {
          const m = step.match(/^\|([^|]+)\|\s*(.+)$/)
          const id = node(m?.[2] || step)
          edges.push({ from: prev, to: id, label: m?.[1] })
          prev = id
        }
      }
      return validate({
        layout: 'flow',
        direction: !head ? 'auto' : head[1].toUpperCase() === 'LR' ? 'right' : 'down',
        numbers: false,
        steps: [...map.values()],
        links: edges,
      })
    }
    let layout = 'steps'
    const steps = rows.map((line) => {
      const chunks = line
        .replace(/^(?:[*•-]|\d+[.)])\s+/, '')
        .split(/\t|\|/)
        .map((x) => x.trim())
      check(chunks.length <= 7, 'Use one step per line with up to 7 tab-separated fields.')
      const [title, note, time, lane, icon, start, end] = chunks
      if (start || end) layout = 'schedule'
      else if (lane && layout !== 'schedule') layout = 'lanes'
      else if (time && layout === 'steps') layout = 'timeline'
      return {
        title,
        note,
        time,
        lane,
        icon,
        start: start ? Number(start) : null,
        end: end ? Number(end) : null,
      }
    })
    return validate({ steps, layout, numbers: layout === 'steps' })
  }
  function create(a, index) {
    check(!(a.outline != null && a.preset != null), 'Use a preset or an outline at a time.')
    const base =
      a.outline != null
        ? parse(a.outline)
        : a.preset != null
          ? preset(a.preset)
          : a.values?.steps
            ? {}
            : preset()
    keys(a.values || {}, fields, 'diagram')
    return validate({ ...base, ...a.values }, index)
  }
  const actions = [
    'insert',
    'replace',
    'update',
    'add',
    'remove',
    'move',
    'step',
    'link',
    'unlink',
    'automatic',
    'release',
  ]
  function edit(s, a, index) {
    const op = one(a.action || 'update', actions)
    if (op === 'replace') return create(a, index)
    if (op === 'update') {
      keys(a.values, fields, 'diagram')
      return validate({ ...s, ...a.values }, index)
    }
    const v = structuredClone(s)
    if (op === 'automatic') delete v.links
    else if (op === 'link' || op === 'unlink') {
      const edges = links(v)
      const pos = edges.findIndex((e) => e.from === a.from && e.to === a.to)
      if (op === 'unlink') {
        check(pos >= 0, 'Choose an existing connection to remove.')
        edges.splice(pos, 1)
      } else {
        keys(a.values || {}, edgeKeys.slice(2), 'connection')
        edges[pos < 0 ? edges.length : pos] = { ...edges[pos], ...a.values, from: a.from, to: a.to }
      }
      v.links = edges
    } else {
      const i = v.steps.findIndex((t) => t.id === a.step)
      check(op === 'add' || i >= 0, 'Choose an existing step by its ID.')
      if (op === 'step') {
        keys(a.values, nodeKeys.slice(1), 'step')
        Object.assign(v.steps[i], a.values)
      } else if (op === 'remove') {
        v.steps.splice(i, 1)
        if (v.links) v.links = v.links.filter((e) => e.from !== a.step && e.to !== a.step)
      } else {
        check(op === 'add' || op === 'move', 'Choose an edit action.')
        if (op === 'add') keys(a.values, nodeKeys, 'step')
        const o = op === 'move' ? v.steps.splice(i, 1)[0] : { id: nextId(v), ...a.values }
        const n = a.at ?? v.steps.length
        check(
          Number.isInteger(n) && n >= 0 && n <= v.steps.length,
          'Set a zero-based step position from 0 to ' + v.steps.length + '.',
        )
        v.steps.splice(n, 0, o)
      }
    }
    return validate(v, index)
  }
  function artwork(things) {
    return things.flatMap((o) =>
      o.diagram
        ? o.diagram.icons
          ? o.diagram.steps.filter((n) => n.icon).map((n) => ({ kind: 'icon', key: n.icon }))
          : []
        : [o],
    )
  }
  const cache = new WeakMap()
  function layout(o, index) {
    const key = JSON.stringify([o.w, o.h, o.diagram])
    const prior = cache.get(o)
    if (prior?.key === key && prior.index === index) return prior.scene
    const scene = diagramLayout(o, index, links(o.diagram), palettes[o.diagram.palette], lookup)
    cache.set(o, { key, index, scene })
    return scene
  }
  function release(d, o, index) {
    check(o?.diagram && !o.locked, 'Select an unlocked diagram.')
    check(
      !o.symbol && !o.clips && !o.appearance && !o.master && !o.blend && !o.plane,
      'Detach shared content, effects and masks and return to flat view before separating this diagram.',
    )
    check(
      !d.things.some(
        (n) =>
          n.clips?.some?.((c) => c.source === o.id) ||
          n.from === o.id ||
          n.to === o.id ||
          n.inset?.ids?.includes(o.id),
      ),
      'Detach references to the diagram before separating its steps.',
    )
    const { things, nodes } = layout(o, index)
    check(
      things.length + d.things.length <= 1501,
      'The page can hold 1,500 layers. Move the diagram to another page first.',
    )
    const id = () => crypto.randomUUID()
    const t = structuredClone(things),
      ids = new Map(t.map((z) => [z.id, id()]))
    for (const n of nodes) {
      const items = t.filter((u) => n.ids.includes(u.id))
      if (items.length > 1) LayerTree.wrap(items, { name: n.title.slice(0, 100), id: id() })
    }
    for (const g of [...LayerTree.path(o)].reverse()) LayerTree.wrap(t, g)
    for (const u of t) {
      u.id = ids.get(u.id)
      u.opacity *= o.opacity ?? 1
      if (o.hidden) u.hidden = true
      if (o.tag) u.tag = o.tag
      if (u.from) u.from = ids.get(u.from)
      if (u.to) u.to = ids.get(u.to)
    }
    const geo = createGeometry()
    geo.transform(t, things, { x: 0, y: 0, w: o.w, h: o.h }, 1, o.rot || 0, [o.x + o.w / 2, o.y + o.h / 2])
    if (o.rot % 360)
      for (const [j, line] of t.entries()) {
        if (!line.route) continue
        // Orthogonal routes normally follow page axes. Bake their corners into
        // chord-local nodes to retain the diagram's chosen angle on release.
        if (['step', 'elbow'].includes(line.route.mode)) {
          const { a, b, middle, r } = Routes.trace(things[j])
          for (const [end, src, dst] of [
            ['start', line.from, line.to],
            ['end', line.to, line.from],
          ]) {
            if (r[end + 'Anchor'] !== 'auto') continue
            const u = t.find((q) => q.id === src),
              v = t.find((q) => q.id === dst)
            const [dx, dy] = geo.rotate(
              v.x + v.w / 2 - u.x - u.w / 2,
              v.y + v.h / 2 - u.y - u.h / 2,
              -o.rot,
            )
            line.route[end + 'Anchor'] =
              Math.abs(dx) / u.w >= Math.abs(dy) / u.h
                ? dx < 0
                  ? 'left'
                  : 'right'
                : dy < 0
                  ? 'top'
                  : 'bottom'
          }
          line.route.mode = 'nodes'
          line.route.nodes = middle.map((p) => Routes.along(a, b, p))
        }
        if (line.route.label) line.route.labelRotation = o.rot % 360
      }
    geo.connect(t)
    d.things.splice(d.things.indexOf(o), 1, ...t)
    return t
  }
  function inspect(o, index) {
    const { nodes, edges, warnings, things } = layout(o, index)
    return {
      id: o.id,
      spec: o.diagram,
      frame: { x: o.x, y: o.y, w: o.w, h: o.h, rot: o.rot },
      coordinates: 'Unrotated pixels from the top left of this diagram.',
      nodes: nodes.map(({ ids, ...v }) => v),
      edges,
      warnings,
      layerCount: things.length,
    }
  }
  function guide() {
    return {
      actions,
      defaults,
      choices: choice,
      ranges,
      layouts,
      presets: catalog(),
      fields,
      step: nodeKeys,
      edge: edgeKeys,
      steps:
        '1–48 names or objects with title. Missing IDs become s1, s2, etc. Optional note, time label, numeric start/end (same value for a milestone), lane, icon from search_icons, hex color and shape.',
      links:
        'Omit for automatic links. [] disconnects all steps. Supply up to 128 objects or [from,to,label?]. Link/unlink makes connections explicit. Use automatic to follow order again. Schedule always draws ranges. Other layouts keep all links even if hidden with connector none.',
      outline:
        'One line per step, optional tab or | columns title, note, time, lane, icon, start, end. Also accepts plain A -> B and a text subset of Mermaid flowcharts (LR, TD, TB, [], {}, (), -->|label|). No scripts or directives.',
      examples: [
        { op: 'diagram', as: 'journey', options: { preset: 'image-survey', w: 860, h: 265 } },
        {
          op: 'diagram',
          ids: ['@journey'],
          options: { action: 'step', step: 's2', values: { title: 'Visual check', color: '#006677' } },
        },
        {
          op: 'diagram',
          ids: ['@journey'],
          options: { action: 'link', from: 's3', to: 's1', values: { label: 'Review', dashed: true } },
        },
        { op: 'diagram', ids: ['@journey'], options: { action: 'move', step: 's3', at: 1 } },
      ],
    }
  }
  return {
    defaults,
    choice,
    switches,
    ranges,
    fields,
    layouts,
    validate,
    links,
    palettes,
    preset,
    catalog,
    dimensions,
    parse,
    create,
    nextId,
    edit,
    artwork,
    layout,
    release,
    inspect,
    guide,
  }
})()
