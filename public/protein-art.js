// Make a schematic drawing from a coordinate file. Discard the source
// records, scale, coordinate origin and sequence labels. Optional components
// retain only their short code and schematic marker geometry.
// A saved drawing contains short integer polylines in illustration space.
const ProteinArt = (() => {
  const M = ProteinModels,
    C = ProteinComponents,
    F = ProteinEnvelope
  const limit = 24 * 1024 * 1024
  const maxSites = 10000
  const maxChains = 256
  const styles = {
    cartoon: 'Cartoon',
    ribbon: 'Ribbon',
    trace: 'Line',
    tube: 'Tube',
    band: 'Variable width',
    beads: 'Beads',
    cloud: 'Cloud',
    silhouette: 'Silhouette',
    envelope: 'Envelope',
  }
  const modes = {
    secondary: 'By structure',
    chain: 'By chain',
    length: 'Along path',
    depth: 'Front to back',
    one: 'One color',
  }
  const palettes = {
    classic: ['#6753c4', '#128c89', '#e78654', '#477fb9', '#c7557a', '#82973b'],
    coast: ['#285d92', '#38929d', '#e49054', '#725a9d', '#ca5d62', '#67a46d'],
    garden: ['#226b66', '#8aa954', '#3e88a5', '#c1824c', '#557697', '#826295'],
    flame: ['#993f55', '#d6644b', '#f2ad52', '#ee8241', '#a74976', '#673f6f'],
    iris: ['#4b48a3', '#7055b3', '#9b68cd', '#cc639a', '#94609e', '#7164cb'],
    spectrum: ['#4568b6', '#1c92b6', '#249f87', '#94b757', '#edbb49', '#df6c43', '#bd4673'],
    ink: ['#334359', '#596982', '#8597ac', '#687a90', '#44516c'],
  }
  const design = {
    style: 'tube',
    helix: '#7661cc',
    sheet: '#e29b38',
    loop: '#36a29a',
    helixWidth: 1,
    sheetWidth: 1,
    ribbonWidth: 1,
    coilWidth: 1,
    twist: 0,
    far: 0,
    near: 1,
    mode: 'chain',
    palette: 'classic',
    base: '#5847ba',
    ink: '#293650',
    yaw: 0,
    pitch: 0,
    roll: 0,
    size: 1,
    depth: 0.46,
    light: 0.35,
    edge: 0.13,
    fit: 0.92,
    perspective: 0,
    smooth: 1,
  }
  const ranges = {
    helixWidth: [0.2, 2.4],
    sheetWidth: [0.2, 2.4],
    ribbonWidth: [0.2, 2.4],
    coilWidth: [0.2, 2.4],
    twist: [-180, 180],
    far: [0, 0.99],
    near: [0.01, 1],
    yaw: [-360, 360],
    pitch: [-360, 360],
    roll: [-360, 360],
    size: [0.2, 3],
    depth: [0, 1],
    light: [0, 1],
    edge: [0, 1],
    fit: [0.25, 1],
    perspective: [0, 1],
    smooth: [0, 1],
    cutaway: [0, 1],
    cutAngle: [-180, 180],
    softness: [0, 1],
    lamp: [-180, 180],
    coreSize: [0.2, 2.4],
  }
  const framing = { fit: 'Fit each angle', steady: 'Fixed distance' }
  const choices = {
    framing,
    style: styles,
    mode: modes,
    palette: palettes,
    envelopeMode: F.modes,
    core: F.cores,
  }
  const check = (v, m = 'Check the structure illustration.') => {
    if (!v) throw Error(m)
  }
  const num = (v, lo, hi) => {
    check(Number.isFinite(v) && v >= lo && v <= hi, 'Use a value between ' + lo + ' and ' + hi + '.')
    return v
  }
  const integer = (n, min, max) => {
    check(Number.isInteger(n))
    return num(n, min, max)
  }
  const key = (s) => typeof s === 'string' && /^[a-zA-Z0-9._:+-]{1,24}$/.test(s)
  const validCode = (s) => typeof s === 'string' && /^(?:[0-9][A-Z0-9]{3}|PDB_[A-Z0-9]{8})$/i.test(s)
  const hex = (v) => {
    check(typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v), 'Choose a six-digit hex color.')
    return v.toLowerCase()
  }
  const norm = (s) => (s == null || s === '?' || s === '.' ? '' : String(s).trim())
  const number = (v) => (norm(v) === '' ? NaN : Number(v))
  const clip = (v, a, b) => Math.max(a, Math.min(v, b))
  const round = (v) => Math.round(100 * v) / 100
  function* lines(source) {
    let start = 0
    while (start < source.length) {
      const i = source.indexOf('\n', start)
      yield source.slice(start, i < 0 ? undefined : i)
      if (i < 0) break
      start = i + 1
    }
  }
  // Match author residue numbers and insertion codes only while reading the
  // file. The drawing keeps one schematic type per point, never source labels.
  function boundary(key, number, ins = '') {
    if (!/^[+-]?\d{1,9}$/.test(norm(number))) return null
    return { key: norm(key) || '_', id: Number(number), ins: norm(ins).slice(0, 8) }
  }
  function pdbAnnotation(row) {
    const helix = row.startsWith('HELIX ')
    const start = boundary(
      row[helix ? 19 : 21],
      row.slice(helix ? 21 : 22, helix ? 25 : 26),
      row[helix ? 25 : 26],
    )
    const end = boundary(row[helix ? 31 : 32], row.slice(33, 37), row[37])
    return { annotation: { kind: helix ? 'H' : 'E', field: 'author', start, end } }
  }
  function cifAnnotation(prefix, read) {
    const type = read('conf_type_id')
    const kind =
      prefix === '_struct_sheet_range.' ? 'E' : /^HELX/i.test(type) ? 'H' : /^STRN/i.test(type) ? 'E' : null
    if (!kind) return null
    for (const field of ['auth', 'label']) {
      const get = (where) =>
        boundary(
          read(where + '_' + field + '_asym_id'),
          read(where + '_' + field + '_seq_id'),
          field === 'auth' ? read('pdbx_' + where + '_pdb_ins_code') : '',
        )
      const start = get('beg'),
        end = get('end')
      if (start && end && start.key === end.key)
        return { annotation: { kind, field: field === 'auth' ? 'author' : 'label', start, end } }
    }
    return null
  }
  const comparePosition = (a, b) => a.id - b.id || Number(a.ins > b.ins) - Number(a.ins < b.ins)
  function assignSecondary(chains, annotations) {
    if (!annotations.length) return
    const columns = { author: new Map(), label: new Map() }
    for (const chain of chains) {
      chain.secondary = new Array(chain.points.length).fill('.')
      for (const [index, site] of chain.sites.entries()) {
        for (const [key, map] of Object.entries(columns)) {
          const position = site[key]
          if (!position) continue
          if (!map.has(position.key)) map.set(position.key, [])
          map.get(position.key).push({ index, chain, position })
        }
      }
    }
    for (const map of Object.values(columns))
      for (const rows of map.values()) rows.sort((a, b) => comparePosition(a.position, b.position))
    let work = 0
    for (const { start, end, field, kind } of annotations) {
      if (!start || !end || start.key !== end.key || comparePosition(start, end) > 0) continue
      const rows = columns[field].get(start.key)
      if (!rows) continue
      let i = 0,
        hi = rows.length
      while (i < hi) {
        const m = (i + hi) >>> 1
        if (comparePosition(rows[m].position, start) < 0) i = m + 1
        else hi = m
      }
      while (i < rows.length && comparePosition(rows[i].position, end) <= 0) {
        check(++work <= 800000, 'Too many overlapping structure annotations.')
        const { chain, index } = rows[i++]
        chain.secondary[index] = kind
      }
    }
    for (const chain of chains) chain.secondary = chain.secondary.join('')
  }
  function* records(source) {
    let model = 1,
      run = 0
    for (const s of lines(source)) {
      if (s.startsWith('HELIX ') || s.startsWith('SHEET ')) {
        yield pdbAnnotation(s)
        continue
      }
      if (s.startsWith('MODEL ')) {
        model = Number(s.slice(6).trim()) || model
        run++
        continue
      }
      if (s.startsWith('TER') || s.startsWith('ENDMDL')) {
        if (s.startsWith('ENDMDL')) model++
        run++
        continue
      }
      if (s.startsWith('CONECT')) {
        const serial = s.slice(6, 11).trim()
        for (let i = 11; i < 31 && i < s.length; i += 5) {
          const other = s.slice(i, i + 5).trim()
          if (serial && other) yield { link: [serial, other] }
        }
        continue
      }
      const extra = s.startsWith('HETATM')
      if (s.length < 54 || (!extra && (!s.startsWith('ATOM  ') || s.slice(12, 16).trim() !== 'CA')))
        continue
      const label = s.slice(12, 16).trim()
      const component = extra
        ? {
            code: s.slice(17, 20),
            symbol: s.slice(76, 78).trim() || (s[12] === ' ' ? label[0] : label.match(/^[a-z]{1,2}/i)?.[0]),
            serial: s.slice(6, 11).trim(),
            label,
            scope: run,
          }
        : undefined
      yield {
        model,
        run,
        component,
        key: s[21].trim() || '_',
        id: s.slice(22, 27),
        author: boundary(s[21], s.slice(22, 26), s[26]),
        alt: s[16].trim(),
        point: [30, 38, 46].map((i) => number(s.slice(i, i + 8))),
      }
    }
  }
  // The CIF reader is deliberately limited to illustration records. Multi-line
  // strings, quoted tokens and unrelated loops are skipped as whole values.
  function* tokens(source) {
    let multi = false
    for (const s of lines(source)) {
      if (s.startsWith(';')) {
        if (!multi) yield { value: '', quoted: true }
        multi = !multi
        continue
      }
      if (multi) continue
      let i = 0
      while (i < s.length) {
        while (i < s.length && /\s/.test(s[i])) i++
        if (i >= s.length || s[i] === '#') break
        const first = s[i]
        if (first === "'" || first === '"') {
          const k = ++i
          while (i < s.length && !(s[i] === first && (i + 1 === s.length || /\s/.test(s[i + 1])))) i++
          check(i < s.length, 'A quoted value in the CIF file is incomplete.')
          yield { value: s.slice(k, i++), quoted: true }
        } else {
          const k = i++
          while (i < s.length && !/\s/.test(s[i])) i++
          yield { value: s.slice(k, i), quoted: false }
        }
      }
    }
    check(!multi, 'A text field in the CIF file is incomplete.')
  }
  function* cif(source) {
    const list = tokens(source)
    let t = list.next().value,
      runs = 0
    const next = () => {
      t = list.next().value
    }
    const stop = () => !t || (!t.quoted && /^(?:_|loop_$|stop_$|data_|save_|global_)/i.test(t.value))
    const category = (s) =>
      s.toLowerCase().match(/^_(?:struct_conf|struct_sheet_range|atom_site|chem_comp_bond)\./)?.[0]
    function decode(prefix, read) {
      if (prefix === '_chem_comp_bond.')
        return { template: [read('comp_id'), read('atom_id_1'), read('atom_id_2')] }
      if (prefix !== '_atom_site.') return cifAnnotation(prefix, read)
      const group = read('group_pdb').toUpperCase(),
        label = read('label_atom_id', 'auth_atom_id')
      if (group !== 'HETATM' && (group !== 'ATOM' || label !== 'CA')) return null
      const component =
        group === 'HETATM'
          ? {
              code: read('label_comp_id', 'auth_comp_id'),
              symbol: read('type_symbol'),
              label,
              scope: read('label_asym_id').slice(0, 32),
            }
          : undefined
      const chain = read('auth_asym_id', 'label_asym_id') || '_'
      const ins = read('pdbx_pdb_ins_code')
      return {
        run: runs,
        component,
        model: Number(read('pdbx_pdb_model_num') || 1),
        key: chain,
        id: read('auth_seq_id', 'label_seq_id') + ':' + ins,
        author: boundary(chain, read('auth_seq_id'), ins),
        label: boundary(read('label_asym_id'), read('label_seq_id')),
        alt: read('label_alt_id', 'auth_alt_id'),
        point: ['cartn_x', 'cartn_y', 'cartn_z'].map((k) => number(read(k))),
      }
    }
    while (t) {
      const prefix = !t.quoted && category(t.value)
      if (prefix) {
        if (prefix === '_atom_site.') runs++
        const fields = Object.create(null)
        while (t && !t.quoted && category(t.value) === prefix) {
          const k = t.value.toLowerCase().slice(prefix.length)
          next()
          if (stop()) break
          fields[k] = t.value
          next()
        }
        const data = decode(prefix, (...keys) => keys.map((k) => norm(fields[k])).find(Boolean) || '')
        if (data) yield data
        continue
      }
      if (t.quoted || t.value.toLowerCase() !== 'loop_') {
        next()
        continue
      }
      next()
      const names = []
      while (t && !t.quoted && t.value.startsWith('_')) {
        check(names.length < 2048, 'Too many fields in a CIF loop.')
        names.push(t.value.toLowerCase())
        next()
      }
      const root = names.map(category).find(Boolean)
      if (!root) {
        while (!stop()) next()
        continue
      }
      const fields = Object.fromEntries(names.map((s, i) => [s, i]))
      const row = []
      const read = (...keys) => {
        for (const k of keys) {
          const value = norm(row[fields[root + k]])
          if (value) return value
        }
        return ''
      }
      if (root === '_atom_site.') runs++
      while (!stop()) {
        row.push(t.value)
        next()
        if (row.length < names.length) continue
        const data = decode(root, read)
        if (data) yield data
        row.length = 0
      }
      check(!row.length, 'A record in this CIF file is incomplete.')
    }
  }
  function parse(source, model, models) {
    check(
      typeof source === 'string' && source.trim() && source.length <= limit && !source.includes('\0'),
      'Choose a PDB or mmCIF text file up to 24 MB.',
    )
    if (model != null) integer(model, 1, 100000)
    if (models != null) {
      const ids = M.list(models, model)
      model ??= models[0]
      models = ids
    }
    source = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
    const mmcif = /^\s*_atom_site\./im.test(source)
    const all = new Set(),
      wanted = new Map()
    const allocate = () => ({ byKey: new Map(), seen: new Set(), marks: C.collect(), count: 0 })
    const first = allocate()
    for (const id of models || []) wanted.set(id, id === model ? first : allocate())
    const targets = models ? Array.from(wanted.values()) : [first]
    const annotations = []
    let componentModel = model,
      total = 0,
      markerCount = 0,
      links = 0
    // Read the source once for all requested models. Store only selected
    // positions. Bound accumulated records across models, not per model.
    for (const row of mmcif ? cif(source) : records(source)) {
      if (row.template || row.link) {
        if (models?.length > 1)
          check((links += targets.length) <= 1500000, 'Reduce the number of models with component links.')
        for (const t of targets)
          if (row.template) t.marks.template(...row.template)
          else t.marks.link(...row.link)
        continue
      }
      if (row.annotation) {
        check(annotations.length < 24000, 'Too many secondary structure annotations.')
        annotations.push(row.annotation)
        continue
      }
      if (
        !Number.isInteger(row.model) ||
        row.model < 1 ||
        row.model > 100000 ||
        !row.point.every((v) => Number.isFinite(v) && Math.abs(v) < 1e6) ||
        !['', 'A', '1'].includes(row.alt)
      )
        continue
      if (row.component) {
        componentModel ??= model ?? row.model
        const part = models ? wanted.get(row.model) : row.model === componentModel ? first : null
        if (part) {
          if (models?.length > 1)
            check(++markerCount <= 160000, 'Select fewer models with extra components.')
          part.marks.atom({ ...row.component, id: row.id, chain: row.key, point: row.point })
        }
        continue
      }
      all.add(row.model)
      model ??= row.model
      const part = models ? wanted.get(row.model) : row.model === model ? first : null
      if (!part) continue
      const { byKey, seen } = part
      const label = key(row.key) ? row.key : row.key.replace(/[^a-zA-Z0-9._:+-]/g, '_').slice(0, 24) || '_'
      const id = JSON.stringify([row.run, row.key, row.id])
      if (seen.has(id)) continue
      seen.add(id)
      const c = byKey.get(label) || { key: label, points: [], breaks: [], sites: [] }
      const prev = c.points.at(-1),
        q = row.point
      if (prev && (c.run !== row.run || Math.hypot(...q.map((v, j) => v - prev[j])) > 5))
        c.breaks.push(c.points.length)
      c.points.push(q)
      c.sites.push({ author: row.author, label: row.label })
      c.run = row.run
      byKey.set(label, c)
      part.count++
      check(++total <= 160000 && byKey.size <= 4096, 'Choose a smaller file or fewer models and chains.')
    }
    check(
      targets.every((t) => t.count >= 2),
      all.size
        ? 'No trace in this model. Choose another model.'
        : 'No continuous Cα drawing found. Choose a PDB or mmCIF file with connected positions.',
    )
    if (componentModel != null && componentModel !== model) return parse(source, model)
    assignSecondary(
      targets.flatMap((t) => [...t.byKey.values()]),
      annotations,
    )
    const result = (t, model) => ({
      model,
      ...t.marks.finish(),
      chains: [...t.byKey.values()].map(({ key, points, breaks, secondary }) => ({
        key,
        points,
        breaks,
        ...(secondary && /[HE]/.test(secondary) ? { secondary } : {}),
      })),
      count: t.count,
    })
    return {
      ...result(first, model),
      models: [...all],
      format: mmcif ? 'mmCIF' : 'PDB',
      ...(targets.length > 1
        ? { frames: models.filter((k) => k !== model).map((k) => result(wanted.get(k), k)) }
        : {}),
    }
  }
  function sessionStyle(parsed, drawing, keepColors = false) {
    const ink = drawing.chains.some((c) => c.secondary)
    const v = {
      style: ink ? 'cartoon' : 'ribbon',
      mode: drawing.chains.length === 1 ? (ink ? 'secondary' : 'length') : 'chain',
      light: 0.63,
    }
    if (keepColors) {
      const included = new Set(drawing.chains.map((c) => c.key))
      const colors = parsed.chains
        .filter((c) => c.color && included.has(c.key))
        .map(({ key, color }) => ({ key, color }))
      if (colors.length) {
        v.mode = 'chain'
        v.chains = colors
      }
    }
    return v
  }
  function compactCode(code) {
    return typeof code === 'string' ? code.toUpperCase().replace(/^PDB_0000(?=[0-9][A-Z0-9]{3}$)/, '') : ''
  }
  function inLibrary(code) {
    return typeof StructureDrawings !== 'undefined' && Object.hasOwn(StructureDrawings, compactCode(code))
  }
  function fromIcon(layer) {
    if (
      layer?.kind === 'icon' &&
      typeof layer.key === 'string' &&
      layer.key.startsWith('p') &&
      inLibrary(layer.key.slice(1))
    )
      return layer.key.slice(1)
    return null
  }
  function bundled(code, model, models) {
    check(
      inLibrary(code),
      'That code is not in the included library. Choose a local structure file or use the PDB lookup.',
    )
    const [first, rows] = StructureDrawings[compactCode(code)]
    if (models != null)
      check(
        M.list(models, model).length === 1 && models[0] === first,
        'The included drawing contains one model. Choose a local file or an archive lookup for more.',
      )
    check(
      model == null || model === first,
      'The included drawing contains one model. Open a local file for additional models.',
    )
    let count = 0
    const chains = rows.map(([key, breaks, secondary, data]) => {
      const packed = atob(data),
        points = []
      const read = (i) => ((packed.charCodeAt(i) | (packed.charCodeAt(i + 1) << 8)) << 16) >> 16
      for (let j = 0; j < packed.length; j += 6) points.push([read(j), read(j + 2), read(j + 4)])
      count += points.length
      return { key, breaks: breaks.slice(), points, ...(secondary ? { secondary } : {}) }
    })
    return { format: 'Cellfolio library', model: first, models: [first], count, chains }
  }
  const spanInfo = (c) =>
    c.secondary
      ? {
          helix: (c.secondary.match(/H/g) || []).length,
          sheet: (c.secondary.match(/E/g) || []).length,
        }
      : {}
  const index = () => (typeof StructureDrawings !== 'undefined' ? Object.keys(StructureDrawings) : [])
  function sketch(parsed, selection, components, volume) {
    let ids = null
    if (selection != null) {
      check(
        Array.isArray(selection) &&
          selection.length > 0 &&
          selection.length <= maxChains &&
          selection.every(key),
        'Choose 1 to 256 chains.',
      )
      ids = new Set(selection)
    }
    const choose = (frame) => {
      const chains = frame.chains.filter((c) => !ids || ids.has(c.key))
      if (ids) check(chains.length === ids.size, 'A chosen chain is missing from this model.')
      const n = chains.reduce((n, c) => n + c.points.length, 0)
      check(
        n > 1 && n <= maxSites && chains.length <= maxChains,
        'Choose up to 10,000 positions and 256 chains for one icon.',
      )
      const groups = C.select(frame, components)
      return { model: frame.model, chains, groups }
    }
    const selected = [parsed, ...(parsed.frames || [])].map(choose)
    if (selected.length > 1) M.list(selected.map((t) => t.model))
    const limits = [
      [Infinity, -Infinity],
      [Infinity, -Infinity],
      [Infinity, -Infinity],
    ]
    let count = 0
    for (const frame of selected)
      for (const obj of [...frame.chains, ...frame.groups]) {
        check(
          (count += obj.points.length) <= M.maxPoints,
          'Choose fewer models, chains or markers. A model set can contain 48,000 points.',
        )
        for (const point of obj.points)
          for (let k = 0; k < 3; k++) {
            if (point[k] < limits[k][0]) limits[k][0] = point[k]
            if (point[k] > limits[k][1]) limits[k][1] = point[k]
          }
      }
    const box = limits.map(([lo, hi]) => [(lo + hi) / 2, hi - lo])
    const scale = 2046 / Math.max(0.00001, ...box.map(([m, r]) => r))
    const pack = (q) => q.map((t, j) => Math.round((t - box[j][0]) * scale) || 0)
    const [main, ...frames] = selected.map((frame) => ({
      model: frame.model,
      ...C.normalize(frame.groups, pack),
      chains: frame.chains.map((v) => ({
        key: v.key,
        breaks: v.breaks.slice(),
        ...(v.secondary ? { secondary: v.secondary } : {}),
        xyz: v.points.flatMap(pack),
      })),
    }))
    return M.validate({
      ...main,
      ...(frames.length ? { frames } : {}),
      ...(volume ? { density: MapGrid.attach(volume, parsed, box, scale) } : {}),
    })
  }
  function validateDrawing(d, single = false) {
    if (single)
      check(d && d.density == null && d.frames == null, 'Do not nest drawings or maps in model sets.')
    if (d?.frames != null)
      check(
        Array.isArray(d.frames) && d.frames.length >= 1 && d.frames.length < M.maxFrames,
        'Keep 2 to 24 models per comparison.',
      )
    check(Array.isArray(d?.chains) && d.chains.length > 0 && d.chains.length <= maxChains)
    const keys = new Set()
    let total = 0
    const chains = d.chains.map((c) => {
      check(key(c?.key) && !keys.has(c.key))
      keys.add(c.key)
      check(Array.isArray(c.xyz) && c.xyz.length % 3 === 0 && c.xyz.length > 0)
      const n = c.xyz.length / 3
      total += n
      check(total <= maxSites && Array.isArray(c.breaks) && c.breaks.length < n)
      const breaks = c.breaks.map((b, i) => integer(b, i ? c.breaks[i - 1] + 1 : 1, n - 1))
      if (c.secondary != null)
        check(
          typeof c.secondary === 'string' && c.secondary.length === n && /^[HE.]+$/.test(c.secondary),
          'Check the secondary structure marks.',
        )
      return {
        key: c.key,
        breaks,
        xyz: c.xyz.map((v) => integer(v, -1023, 1023)),
        ...(c.secondary ? { secondary: c.secondary } : {}),
      }
    })
    check(total >= 2)
    return M.validate({
      model: integer(d.model, 1, 100000),
      ...C.validate(d.components),
      ...(d.density != null ? { density: MapGrid.read(d.density) } : {}),
      chains,
      ...(d.frames
        ? { frames: d.frames.map((t) => validateDrawing(t, true)).sort((a, b) => a.model - b.model) }
        : {}),
    })
  }
  function style(raw = {}, d) {
    const settings = { ...design },
      keys = d ? new Set(d.chains.map((c) => c.key)) : null
    check(raw && typeof raw === 'object' && !Array.isArray(raw))
    const validKeys = new Set([
      ...Object.keys(design),
      ...Object.keys(ranges),
      ...Object.keys(choices),
      'chains',
      'bands',
      'components',
      'componentLayer',
      'labels',
      'compare',
      'density',
    ])
    for (const [k, v] of Object.entries(raw)) {
      check(validKeys.has(k), 'Unknown illustration setting ' + k.slice(0, 40) + '.')
      if (k in choices && Object.hasOwn(choices, k)) {
        check(typeof v === 'string' && Object.hasOwn(choices[k], v), 'Choose an available ' + k + '.')
        settings[k] = v
      } else if (Object.hasOwn(ranges, k)) settings[k] = num(v, ...ranges[k])
      else if (k === 'labels') settings.labels = ProteinLabels.read(v, d)
      else if (k === 'compare') settings.compare = M.style(v, d)
      else if (k === 'density') {
        check(!d || d.density, 'Attach a map before changing its view.')
        settings.density = MapDrawing.style(v)
      } else if (k === 'components') settings.components = C.overrides(v, d)
      else if (k === 'componentLayer') {
        check(['depth', 'front'].includes(v), 'Use depth or front for the component layer.')
        settings.componentLayer = v
      } else if (k === 'bands') {
        check(Array.isArray(v) && v.length <= 128, 'Use up to 128 highlighted ranges.')
        const axes = new Map(d?.chains.map((c) => [c.key, c.xyz.length / 3]))
        settings.bands = v.map((item) => {
          check(
            item && key(item.key) && (!d || axes.has(item.key)),
            'Choose an included chain for the range.',
          )
          check(
            Object.keys(item).every((k) => ['key', 'start', 'end', 'color', 'size', 'hidden'].includes(k)),
            'Check the range settings.',
          )
          const max = axes.get(item.key) || maxSites
          const start = integer(item.start, 1, max - 1),
            end = integer(item.end, start + 1, max)
          const b = { key: item.key, start, end }
          if (item.color != null) b.color = hex(item.color)
          if (item.size != null) b.size = num(item.size, 0.2, 3)
          if (item.hidden != null) {
            check(typeof item.hidden === 'boolean')
            if (item.hidden) b.hidden = true
          }
          return b
        })
      } else if (k === 'chains') {
        check(Array.isArray(v) && v.length <= maxChains, 'Use a list of chain settings.')
        const seen = new Set()
        settings.chains = v.map((t) => {
          check(key(t?.key) && (!keys || keys.has(t.key)) && !seen.has(t.key), 'Check the chain labels.')
          seen.add(t.key)
          check(
            Object.keys(t).every((k) => ['key', 'color', 'hidden', 'size'].includes(k)),
            'Check the chain overrides.',
          )
          const out = { key: t.key }
          if (t.hidden != null) {
            check(typeof t.hidden === 'boolean')
            if (t.hidden) out.hidden = true
          }
          if (t.color != null) out.color = hex(t.color)
          if (t.size != null) out.size = num(t.size, 0.2, 3)
          return out
        })
      } else settings[k] = hex(v)
    }
    check(settings.near > settings.far, 'Keep the front clipping plane ahead of the back plane.')
    if (d?.density && !settings.density) settings.density = MapDrawing.style()
    return settings
  }

  const byte = (n) => clip(Math.round(n), 0, 255).toString(16).padStart(2, '0')
  function mix(a, b, t) {
    return (
      '#' +
      [1, 3, 5]
        .map((i) => {
          const v = parseInt(a.slice(i, i + 2), 16),
            w = parseInt(b.slice(i, i + 2), 16)
          return byte(v + (w - v) * t)
        })
        .join('')
    )
  }
  const shade = (a, v) => mix(a, v < 0 ? '#142444' : '#ffffff', Math.abs(v))
  const tint = (list, n) => {
    const q = clip(n, 0, 1) * (list.length - 1)
    return mix(list[Math.floor(q)], list[Math.ceil(q)], q % 1)
  }
  function rotation(v) {
    const [a, b, c] = [v.yaw, v.pitch, v.roll].map((t) => (t * Math.PI) / 180)
    const [sa, sb, sc] = [a, b, c].map(Math.sin)
    const [ca, cb, cc] = [a, b, c].map(Math.cos)
    return (x, y, z) => {
      const u = x * ca - z * sa,
        w = x * sa + z * ca,
        t = w * sb - y * cb,
        h = w * cb + y * sb
      const scale = 1 / (1 - (v.perspective * h) / 4200)
      return [(u * cc - t * sc) * scale, (u * sc + t * cc) * scale, h]
    }
  }
  function project(drawing, raw = {}, retain = true, hitList, componentHits, preview) {
    const d = validateDrawing(drawing),
      v = style(raw, d)
    const steady = v.framing === 'steady'
    let radius = 1
    if (steady)
      for (const state of [d, ...(d.frames || [])])
        for (const part of [...state.chains, ...(state.components || [])]) {
          const pts = part.xyz
          for (let j = 0; j < pts.length; j += 3)
            radius = Math.max(radius, Math.hypot(pts[j], pts[j + 1], pts[j + 2]))
        }
    const envelope = v.style === 'envelope'
    const core = envelope ? { ...v, style: v.core || 'cartoon', size: v.coreSize ?? 0.72 } : v
    const ribbons = ProteinRibbon.look(core),
      orient = ribbons ? rotation({ ...v, perspective: 0 }) : null
    const rotate = rotation(v),
      palette = palettes[v.palette]
    const overrides = new Map((v.chains || []).map((t) => [t.key, t]))
    const a = [Infinity, Infinity, Infinity],
      b = [-Infinity, -Infinity, -Infinity]
    const grow = (point) => {
      for (let i = 0; i < 3; i++) {
        a[i] = Math.min(a[i], point[i])
        b[i] = Math.max(b[i], point[i])
      }
    }
    function collect(d) {
      const lines = []
      for (const [index, c] of d.chains.entries()) {
        const opt = overrides.get(c.key) || {}
        if (opt.hidden) continue
        const frame = ribbons ? ProteinRibbon.trace(c, core, rotate, orient) : null
        const points = frame?.points || []
        if (!frame)
          for (let i = 0; i < c.xyz.length; i += 3)
            points.push(rotate(c.xyz[i], c.xyz[i + 1], c.xyz[i + 2]))
        const bands = []
        for (const b of v.bands || [])
          if (b.key === c.key) for (let i = b.start; i < b.end; i++) bands[i] = b
        const breaks = new Set(c.breaks)
        for (let j = 1; j < points.length; j++) {
          if (breaks.has(j) || bands[j]?.hidden) continue
          const p = points[j - 1],
            q = points[j],
            prev = breaks.has(j - 1) ? p : points[j - 2] || p,
            next = breaks.has(j + 1) ? q : points[j + 1] || q
          const left = p.map((t, i) => t + ((q[i] - prev[i]) * v.smooth) / 6)
          const right = q.map((t, i) => t - ((next[i] - p[i]) * v.smooth) / 6)
          const depth = (q[2] + p[2]) / 2
          const length = Math.hypot(...q.map((x, i) => x - p[i]))
          if (length < 0.00001) continue
          const k = clip(Math.hypot(q[0] - p[0], q[1] - p[1]) / length, 0, 1)
          const rail = frame?.rail(j)
          const secondary = c.secondary?.[j - 1] === c.secondary?.[j] ? c.secondary?.[j] : '.'
          const scale =
            (opt.size || 1) *
            (bands[j]?.size || 1) *
            (v.style === 'band' ? 0.4 + 0.95 * k * k : rail ? rail.width : ribbons ? 0.29 * v.coilWidth : 1)
          ;[p, q, left, right].forEach(grow)
          lines.push({
            index,
            opt,
            site: j,
            region: bands[j]?.color,
            secondary,
            rail,
            scale,
            ...(steady && v.style === 'band'
              ? { maxScale: (opt.size || 1) * (bands[j]?.size || 1) * 1.35 }
              : {}),
            ...(envelope ? { radiusScale: (opt.size || 1) * (bands[j]?.size || 1) } : {}),
            points: [p, left, right, q],
            depth,
            t: (j - 0.5) / (points.length - 1),
          })
        }
      }
      return lines
    }
    const lines = collect(d)
    check(lines.length, 'No connected paths are visible. Choose another chain or model.')
    const detail = C.scene(d, v, rotate, grow)
    const others = (d.frames || []).map((t) => ({
      model: t.model,
      lines: collect(t),
      extent: C.scene(t, v, rotate, grow).extent,
    }))
    const density = d.density
      ? MapDrawing.scene(
          d.density,
          v,
          orient || rotation({ ...v, perspective: 0 }),
          (p) => {
            for (let j = 0; j < 2; j++) {
              a[j] = Math.min(a[j], p[j])
              b[j] = Math.max(b[j], p[j])
            }
          },
          steady
            ? (p) => {
                radius = Math.max(radius, Math.hypot(...p))
              }
            : undefined,
        )
      : undefined
    if (steady) {
      if (v.perspective) {
        const perspective = (radius * v.perspective) / 4200
        check(
          perspective < 0.93,
          'The fixed frame crosses the camera. Reduce perspective or map size, or fit each angle.',
        )
        radius /= Math.sqrt(1 - perspective * perspective)
      }
      // Enclose the drawing at every angle in a sphere about the saved
      // center. A small allowance covers curvature between sample points.
      radius *= 1.025
      a[0] = a[1] = -radius
      b[0] = b[1] = radius
    }
    const xy = Math.max(1, b[0] - a[0], b[1] - a[1])
    const nominal = clip(
      100 / Math.sqrt(Math.max(lines.length, ...others.map((t) => t.lines.length))),
      3,
      9,
    )
    const thickness = {
      cartoon: 1.55,
      ribbon: 1.42,
      trace: 0.55,
      tube: 1,
      band: 1.35,
      beads: 1,
      cloud: 2.5,
      silhouette: 2.5,
    }[core.style]
    const width = round(clip(nominal * core.size * thickness, 0.15, 15))
    const details = (group) =>
      group.reduce((m, s) => Math.max(m, round(clip((s.maxScale ?? s.scale) * width, 0.12, 32))), 0)
    const maximum = Math.max(details(lines), ...others.map((t) => details(t.lines)))
    const extent = Math.max(
      detail.extent,
      ...others.map((t) => t.extent),
      others.length ? 5.4 : 0,
      steady && envelope && v.perspective ? 46 : 0,
      ...(envelope
        ? [lines, ...others.map((t) => t.lines)].filter((g) => g.length).map((g) => F.radius(g, xy, v))
        : []),
      maximum * ((v.style === 'beads' ? 0.84 : ribbons ? 0.89 : 0.5) + v.edge * 0.5) + 1.4,
    )
    const mag = ((256 - 2 * extent) * v.fit) / xy
    const map = (point) => [0, 1].map((i) => round(128 + (point[i] - (a[i] + b[i]) / 2) * mag))
    const modelColor = v.compare?.match
      ? M.color({ ...v.compare, mode: 'palette' }, d.model, M.ids(d), palette)
      : null
    const segments = [],
      widths = [],
      rails = []
    for (const g of lines) {
      const f = (g.depth - a[2]) / Math.max(1, b[2] - a[2])
      g.visible = f >= v.far && f <= v.near
      let color =
        g.region ||
        g.opt.color ||
        modelColor ||
        (v.mode === 'secondary'
          ? g.secondary === 'H'
            ? v.helix
            : g.secondary === 'E'
              ? v.sheet
              : v.loop
          : v.mode === 'one'
            ? v.base
            : v.mode === 'chain'
              ? palette[g.index % palette.length]
              : tint(palette, v.mode === 'length' ? g.t : f))
      if (envelope)
        g.albedo =
          !modelColor && !g.region && !g.opt.color && ['length', 'depth'].includes(v.mode)
            ? tint(palette, Math.round((v.mode === 'length' ? g.t : f) * 6) / 6)
            : color
      if (v.style !== 'silhouette' && v.depth > 0) color = shade(color, (f - 0.5) * v.depth * 1.35)
      if (g.rail && v.light > 0) color = shade(color, g.rail.lighting * v.light * 0.93)
      g.paint = color
      g.width = round(clip(g.scale * width, 0.12, 32))
    }
    if (v.labels?.length) {
      hitList ??= []
      componentHits ??= []
    }
    lines.sort((u, v) => u.depth - v.depth)
    for (const g of lines) {
      if (!g.visible) continue
      if (ribbons) rails.push(ProteinRibbon.offsets(g.rail, g.width))
      const path = g.points.flatMap(map)
      if (hitList) {
        const chain = d.chains[g.index]
        hitList.push({
          key: chain.key,
          position: g.site,
          x: path[0],
          y: path[1],
          type: chain.secondary?.[g.site - 1] || '.',
        })
        hitList.push({
          key: chain.key,
          position: g.site + 1,
          x: path[6],
          y: path[7],
          type: chain.secondary?.[g.site] || '.',
        })
      }
      segments.push([g.paint, ...path])
      widths.push(g.width)
    }
    check(segments.length, 'The current depth window hides the whole drawing.')
    const visible = lines.filter((g) => g.visible)
    const cover = envelope ? F.render(visible, segments, mag, v, shade, preview) : null
    return {
      width,
      segments,
      illustration: {
        style: v.style,
        ink: v.ink,
        light: v.light,
        edge: v.edge,
        widths,
        ...(ribbons ? { rails } : {}),
        ...(cover ? { skin: cover.skin } : {}),
        ...M.place(
          d,
          v,
          others,
          map,
          (g) => {
            const f = (g.depth - a[2]) / Math.max(1, b[2] - a[2])
            return f >= v.far && f <= v.near
          },
          palette,
        ),
        ...(density
          ? { density: density(map, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], mag, shade, preview?.quick) }
          : {}),
        ...detail.place(
          map,
          visible.map((g) => g.depth),
          a[2],
          b[2],
          componentHits,
          cover?.above,
        ),
        ...ProteinLabels.place(v, hitList, componentHits),
      },
      ...(retain ? { drawing: d, view: v } : {}),
    }
  }
  function extras(trace) {
    const t = trace.illustration
    if (!t) return {}
    const { style: look, ink, light, edge, widths } = t
    check(typeof look === 'string' && Object.hasOwn(styles, look))
    check(Array.isArray(widths) && widths.length === trace.segments.length)
    const result = {
      illustration: {
        style: look,
        ink: hex(ink),
        light: num(light, 0, 1),
        edge: num(edge, 0, 1),
        widths: widths.map((v) => num(v, 0.1, 32)),
        ...C.validateMarks(t.marks, widths.length),
      },
    }
    if (t.labels != null) result.illustration.labels = ProteinLabels.read(t.labels, null, true)
    if (t.comparison != null) result.illustration.comparison = M.read(t.comparison)
    if (t.density != null) result.illustration.density = MapDrawing.validate(t.density)
    if (look === 'envelope') result.illustration.skin = F.validate(t.skin)
    if (ProteinRibbon.look(t) || (look === 'envelope' && t.rails != null)) {
      check(Array.isArray(t.rails) && t.rails.length === widths.length, 'Check the ribbon rails.')
      result.illustration.rails = t.rails.map((row) => {
        if (row === null) return null
        check(Array.isArray(row) && [5, 9].includes(row.length), 'Check the projected ribbon offsets.')
        return row.map((n, i) => (i === 4 ? integer(n, 0, 3) : num(n, -32, 32)))
      })
    }
    if (trace.drawing) {
      result.drawing = validateDrawing(trace.drawing)
      result.view = style(trace.view, result.drawing)
    }
    return result
  }
  // Outline pass runs behind the drawing, so every path can be styled
  // independently without seams at the ends of its cubic pieces.
  function markup(trace) {
    const { style: look, ink, light, edge, widths } = trace.illustration
    const beads = look === 'beads',
      shiny = ['tube', 'band', 'cloud'].includes(look)
    const stroke = (color, w, d, move = '') =>
      '<path stroke="' + color + '" stroke-width="' + round(w) + '" d="' + d + '"' + move + '/>'
    const ball = (color, w, x, y) =>
      '<circle cx="' + x + '" cy="' + y + '" r="' + round(w) + '" fill="' + color + '"/>'
    let rim = '',
      body = ''
    // Put the glint across the join after both neighboring pieces are
    // painted. Otherwise round end caps break the highlight into dots.
    const marks = C.paint(trace.illustration, shade)
    const covered = look === 'envelope' && !trace.illustration.skin.showCore
    const joins = new Map()
    const highlights = []
    if (shiny && light > 0) {
      for (const [i, s] of trace.segments.entries()) {
        joins.set(s[1] + ',' + s[2], i)
        joins.set(s[7] + ',' + s[8], i)
      }
    }
    for (const [i, s] of trace.segments.entries()) {
      body += marks[i] || ''
      if (covered) continue
      const [color, x, y, ...p] = s
      const d = 'M' + x + ' ' + y + 'C' + p.join(' '),
        w = widths[i]
      if (
        (ProteinRibbon.look(trace.illustration) || look === 'envelope') &&
        trace.illustration.rails?.[i]
      ) {
        const strip = ProteinRibbon.strip(s, trace.illustration, trace.illustration.rails[i], w, shade)
        body += strip.body
        rim += strip.rim
        continue
      }
      if (edge > 0) rim += stroke(ink, (beads ? 0.38 : 1) * w + w * edge, d)
      if (beads) {
        body += stroke(shade(color, -0.35), w * 0.38, d)
        for (const [u, v] of [[x, y], p.slice(4)]) {
          if (edge > 0) body += ball(ink, w * (0.84 + edge * 0.5), u, v)
          body += ball(color, w * 0.84, u, v)
          if (light > 0)
            body += ball(shade(color, light * 0.93), w * 0.35, round(u - 0.21 * w), round(v - 0.27 * w))
        }
      } else {
        body += stroke(color, w, d)
        if (shiny && light > 0) {
          let after = i
          const endpoints = [
            [x, y],
            [p[4], p[5]],
          ]
          for (const [u, v] of endpoints) {
            let j = joins.get(u + ',' + v)
            for (let step = 0; j > i && step < 4; step++) {
              after = Math.max(after, j)
              const neighbor = trace.segments[j]
              const end = neighbor[1] === u && neighbor[2] === v ? 7 : 1
              if (Math.hypot(neighbor[end] - u, neighbor[end + 1] - v) > w * 0.6) break
              const next = joins.get(neighbor[end] + ',' + neighbor[end + 1])
              if (next <= j) break
              j = next
            }
          }
          highlights[after] =
            (highlights[after] || '') +
            stroke(
              shade(color, light * 0.76),
              w * (look === 'band' ? 0.38 : 0.47),
              d,
              ' transform="translate(' + round(-w * 0.1) + ' ' + round(-w * 0.16) + ')"',
            )
          body += highlights[i] || ''
        }
      }
    }
    const group = (name, art) => (art ? '<g data-name="' + name + '">' + art + '</g>' : '')
    const layered =
      look === 'envelope' ||
      trace.illustration.marks?.length ||
      trace.illustration.density ||
      trace.illustration.comparison ||
      trace.illustration.labels?.length
    return (
      '<g fill="none" stroke="none" stroke-linecap="round" stroke-linejoin="round">' +
      MapDrawing.markup(trace.illustration.density, 'back') +
      M.markup(trace.illustration.comparison) +
      (layered ? group(covered ? 'Background markers' : 'Backbone', rim + body) : rim + body) +
      (look === 'envelope' ? group('Envelope', F.markup(trace.illustration)) : '') +
      group('Foreground markers', marks[trace.segments.length]) +
      MapDrawing.markup(trace.illustration.density, 'front') +
      ProteinLabels.markup(trace.illustration.labels) +
      '</g>'
    )
  }
  function leaflet(t) {
    if (!t?.drawing)
      return { editable: false, segments: t.segments.length, style: t.illustration?.style || 'trace' }
    const chains = t.drawing.chains.map((c) => ({
      key: c.key,
      positions: c.xyz.length / 3,
      paths: c.breaks.length + 1,
      ...spanInfo(c),
    }))
    return {
      editable: true,
      segments: t.segments.length,
      model: t.drawing.model,
      ...M.summary(t.drawing),
      chains,
      ...C.summary(t.drawing),
      ...MapGrid.summary(t.drawing.density),
      ...(t.view.labels?.length
        ? { visibleLabels: (t.illustration.labels || []).map((l) => ({ index: l.index, at: l.at })) }
        : {}),
      values: t.view,
    }
  }
  function preview(text, model) {
    return describe(parse(text, model))
  }
  function describe(d) {
    return {
      format: d.format,
      model: d.model,
      models: d.models.slice(0, 100),
      modelCount: d.models.length,
      positions: d.count,
      ...(d.frames ? { selectedModels: M.ids(d) } : {}),
      ...C.summary(d),
      chains: d.chains.map((c) => ({
        key: c.key,
        positions: c.points.length,
        paths: c.breaks.length + 1,
        ...spanInfo(c),
      })),
    }
  }
  function fixed(trace) {
    const { drawing, view, ...out } = trace
    return out
  }
  function guide() {
    return {
      styles,
      framing,
      modes,
      palettes,
      defaults: design,
      labels: ProteinLabels.guide(),
      envelopeModes: F.modes,
      density: MapDrawing.guide(),
      coreStyles: F.cores,
      envelope:
        'Set style envelope for an illustrative shell over the backbone. size controls radius. Set envelopeMode shade, solid, levels or outline. cutaway reveals the core from 0 to 1. Rotate the divider with cutAngle in degrees. Set core to cartoon, ribbon or trace. Adjust coreSize, lamp direction in degrees and softness. This view has no surface measurements.',
      comparison:
        'For a file with multiple models choose models, a list of 1 to 24 different model numbers including the active model. The first is active unless model is given. All selected paths use the same frame and must have matching chain labels and lengths. Extra groups must match. Up to 48,000 total points. To switch, use action update and model. To discard models keep only the numbers in models. Set values.compare to {mode:"palette"|"one"|"off", color?, width?:0.2..8, match?:true, stroke?:"solid"|"dash"|"dot", overrides?:[{model,color?,hidden?}]}. Displays the other paths behind the foreground model. Set match:true to use an explicit model override or the palette on the foreground, under local chain or range colors. Use action modelInk with model and values {color} for one visible comparison line. No structural alignment or interpolation.',
      componentStyles: C.looks,
      components:
        'Use inspect_protein for the component list. On import, provide components as a list of IDs to include. Only selected groups are retained. Up to 512 groups, 2048 points and 4096 explicit links. Set values.componentLayer to front or depth. Use values.components to replace style overrides with [{id,style?,color?,hidden?,size?}]. Size ranges from 0.2 to 3. No bonds are inferred.',
      ranges,
      maxSites,
      maxChains,
      library: index(),
      usage:
        'Use edit_figure with op protein. Supply text (PDB or mmCIF) or pdbCode for an included drawing. Optionally select model and a list of chain keys in include. Use import_protein for online requests. It draws schematic Cα paths and optional components. Set retain false for fixed projected paths. The editable version keeps a normalized 3D illustration of the selected chains, including hidden ones. No source file, sequence labels or session is retained.',
      editing:
        'Select one editable illustration. Use action update with values, or action fix to discard the 3D drawing. values.chains replaces chain overrides with a list of {key,color?,size?,hidden?}. Position, rotation, scaling and cropping of the layer remain independent. Reprojection resets per-path paint overrides only when resetParts is true. Use inspect_protein for the chain list and view settings.',
      styling:
        'Cartoon uses helix and sheet marks from the file and a narrow coil for unmarked positions. Ribbon is a continuous strip. The angles and widths are illustrative. In mode secondary, set helix, sheet and loop colors. far and near set a normalized visible depth interval. Optional bands is a list of {key,start,end,color?,size?,hidden?}. Positions count from 1 within each included chain and are not archive residue numbers. Ranges set the segments from start through end. Later ranges take precedence.',
      examples: [
        {
          op: 'protein',
          options: {
            pdbCode: '1UBQ',
            values: {
              style: 'cartoon',
              mode: 'secondary',
              bands: [{ key: 'A', start: 4, end: 9, color: '#CA3972' }],
            },
          },
        },
        {
          op: 'protein',
          options: {
            action: 'update',
            values: {
              style: 'tube',
              mode: 'chain',
              yaw: 25,
              pitch: -15,
              chains: [{ key: 'A', color: '#385FA2', size: 1.3 }],
            },
          },
        },
        { op: 'protein', options: { action: 'fix' } },
      ],
    }
  }
  async function download(code) {
    check(validCode(code), 'Enter a four-character PDB code or an extended PDB ID.')
    const res = await fetch('https://files.rcsb.org/download/' + code.toLowerCase() + '.cif', {
      signal: AbortSignal.timeout(24000),
      redirect: 'error',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    check(res.ok && res.body, 'No mmCIF file was found. Check the code or choose a local file.')
    const sizeMessage = 'Choose a file up to 24 MB.'
    check(Number(res.headers.get('content-length') || 0) <= limit, sizeMessage)
    const decoder = new TextDecoder(),
      reader = res.body.getReader()
    let text = '',
      n = 0
    try {
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        n += value.length
        check(n <= limit, sizeMessage)
        text += decoder.decode(value, { stream: true })
      }
      return text + decoder.decode()
    } finally {
      await reader.cancel().catch(() => {})
    }
  }
  return {
    parse,
    sessionStyle,
    inLibrary,
    fromIcon,
    bundled,
    index,
    describe,
    sketch,
    project,
    style,
    extras,
    markup,
    leaflet,
    preview,
    fixed,
    guide,
    download,
    validCode,
    limit,
    styles,
    framing,
    modes,
    palettes,
    design,
    maxSites,
    maxChains,
    components: C,
    labels: ProteinLabels,
    models: M,
    maps: MapGrid,
    mapDrawing: MapDrawing,
  }
})()
