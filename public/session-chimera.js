// ChimeraX session v3 stores a stream of data records. Look up only the
// view, model placement and numeric arrays needed to draw protein ribbons.
const ChimeraDrawing = (() => {
  const { check } = SessionBytes
  const { apply, valid, transpose, color, author, identity, title } = SessionView
  const shapeError = 'This drawing uses an unsupported ChimeraX atomic structure layout.'
  function count(v, limit) {
    check(Number.isSafeInteger(v) && v >= 0 && v <= limit, shapeError)
    return v
  }
  // Components are small independent groups without an alpha carbon. Skip
  // familiar polymer records even if a damaged file lacks their normal trace.
  const polymer = new Set(
    'ALA ARG ASN ASP ASX CYS GLN GLU GLX GLY HIS ILE LEU LYS MET PHE PRO SER THR TRP TYR VAL SEC PYL MSE UNK A C G T U DA DC DG DT DU'.split(
      ' ',
    ),
  )
  function atomGroups(data, budget) {
    const version = data.get('version')
    check(Number.isInteger(version) && version >= 6 && version <= 21, shapeError)
    const ints = data.get('ints'),
      misc = data.get('misc'),
      floats = data.get('floats')
    const atoms = misc?.[1]?.[0],
      res = misc?.[5],
      r = ints?.[5],
      elems = ints?.[1]
    check(
      Array.isArray(atoms) &&
        atoms.length <= 700000 &&
        Array.isArray(res?.[1]) &&
        res[1].length <= 240000 &&
        elems?.size >= atoms.length &&
        r?.size >= res[1].length,
      shapeError,
    )
    const fields = version < 10 ? 9 : version < 14 ? 8 : version < 15 ? 7 : 9
    const ca = [],
      extra = []
    let componentLimit = false
    let i = 0
    for (let j = 0; j < res[1].length; j++) {
      const tint = color(r.range(i + 2, 3), 255)
      const seq = r.at(i),
        ins = r.at(i + 1)
      i += version < 15 ? 6 : 10
      const n = count(r.at(i + fields - 1), atoms.length)
      const ss = r.at(i + (version < 10 ? 7 : version < 14 ? 6 : 5))
      i += fields
      check(i + n <= r.size, shapeError)
      const before = ca.length
      for (let k = 0; k < n; k++) {
        const a = count(r.at(i + k), atoms.length - 1)
        if (atoms[a] === 'CA' && elems.at(a) === 6) {
          ca.push({
            id: a,
            site: seq + '/' + ins,
            chain: res[1][j] || res[2]?.[j],
            ss: ss === 1 ? 'H' : ss === 2 ? 'E' : '.',
            color: tint,
          })
          break
        }
      }
      if (before === ca.length && n > 0) {
        const code = res[0]?.[j]
        if (typeof code === 'string' && !polymer.has(code.toUpperCase())) {
          if (n > 512 || budget.components + n > 48000) componentLimit = true
          else {
            budget.components += n
            for (let k = 0; k < n; k++) {
              const id = count(r.at(i + k), atoms.length - 1)
              const symbol = SessionView.elements[elems.at(id)]
              if (!symbol || symbol === 'H') continue
              extra.push({
                id,
                chain: res[1][j] || res[2]?.[j],
                component: { serial: id, id: String(j), code, label: atoms[id], symbol },
              })
            }
          }
        }
      }
      i += n
    }
    check(i === r.size, shapeError)
    const componentsOnly = ca.length < 2
    if (componentsOnly && !extra.length) return
    const pointsToRead = ca.concat(extra)
    function links(add) {
      const row = ints[2]
      if (!row?.size) return
      const length = row.at(0)
      if (!Number.isSafeInteger(length) || length < 1 || length > 1500000 || row.size < 1 + 2 * length)
        return
      for (let i = 0; i < length; i++) {
        const a = row.at(2 * i + 1),
          b = row.at(2 * i + 2)
        if (a >= 0 && b >= 0 && a < atoms.length && b < atoms.length && a !== b) add(a, b)
      }
    }
    const sets = ints[3],
      coords = floats[3]
    check(sets?.size && coords?.size, shapeError)
    const length = count(sets.at(0), 20000)
    if (!length) return
    const frames = new Map()
    let p = 1 + length,
      q = 0
    const ids = Array.from({ length }, (_, i) => sets.at(i + 1))
    const useIds =
      ids.every((n) => Number.isSafeInteger(n) && n >= 1 && n <= 100000) && new Set(ids).size === length
    for (let j = 0; j < length; j++) {
      for (let m = 0; m < 2; m++) {
        const n = count(sets.at(p++), atoms.length)
        p += n
        q += n
      }
      const n = count(sets.at(p++), 700000)
      check(p <= sets.size && q + n * 3 <= coords.size, shapeError)
      if (n >= (componentsOnly ? 1 : 2)) frames.set(useIds ? ids[j] : j + 1, { offset: q, n })
      q += n * 3
    }
    check(p === sets.size && q === coords.size, shapeError)
    if (!frames.size) return
    const active = [...frames.keys()][ints[0].at(1)]
    const states = [...frames.keys()]
    if (active && states[0] !== active) states.unshift(...states.splice(states.indexOf(active), 1))
    const visible = !!ints[0].at(3)
    function points(state, matrices) {
      const { offset, n } = frames.get(state)
      const rows = []
      rows.links = links
      rows.componentLimit = componentLimit
      for (const a of pointsToRead) {
        if (a.id >= n) continue
        let point = coords.range(offset + 3 * a.id, 3)
        for (const matrix of matrices) point = apply(matrix, point)
        rows.push({ ...a, point })
      }
      return rows
    }
    return { states, visible, points, componentsOnly }
  }
  function open(bytes) {
    const entries = SessionPack.read(bytes)
    const refs = new Map(),
      budget = { components: 0 }
    for (const { tag, record } of entries) if (tag?.key) refs.set(tag.key, record)
    const record = (x) => (x instanceof Map ? x : refs.get(x?.key))
    const state = (v) => record(v)?.get?.('structure state') || record(v)
    const asModel = (v) => state(v)?.get?.('model state') || record(v)?.get?.('model state') || record(v)
    let camera
    const list = [],
      notes = []
    for (const { tag, record: v } of entries) {
      if (tag?.type === 'View') {
        const cameraState = record(v?.get?.('camera'))
        const place = record(cameraState?.get?.('position'))
        const m = place?.get?.('matrix')
        if (m?.size === 12) camera = transpose(m.range(0, 12))
        continue
      }
      if (!['AtomicStructure', 'Structure'].includes(tag?.type)) continue
      const inner = v?.get?.('AtomicStructure version') ? state(v) : v
      const data = inner?.get?.('structure state'),
        model = inner?.get?.('model state')
      if (!(data instanceof Map) || !(model instanceof Map)) continue
      const backbone = atomGroups(data, budget)
      if (!backbone) continue
      const name = title(model.get('name'), 'Model ' + (list.length + 1))
      const placements = model.get('positions')
      const instances = placements ? placements.size / 12 : 1
      check(
        count(instances, 512) > 0 && instances + list.length <= 512,
        'Choose a session with fewer model instances.',
      )
      const parents = []
      let up = model.get('parent'),
        displayed = true
      while (up) {
        check(parents.length < 50, shapeError)
        const parent = asModel(up)
        if (!(parent instanceof Map)) break
        const m = parent.get('positions')
        if (m && m.size !== 12) notes.push('Only the first placement of a parent group is used.')
        parents.push(m ? m.range(0, 12) : identity)
        if (parent.get('display') === false) displayed = false
        up = parent.get('parent')
      }
      const visiblePositions = model.get('display_positions')
      for (let i = 0; i < instances; i++) {
        const placement = placements ? placements.range(i * 12, 12) : identity
        const transforms = [placement, ...parents]
        check(transforms.every(valid), shapeError)
        const visible =
          displayed && backbone.visible && (!visiblePositions?.size || !!visiblePositions.at(i))
        list.push({
          name: instances > 1 ? name + ' · ' + (i + 1) : name,
          visible,
          states: backbone.states,
          componentsOnly: backbone.componentsOnly,
          points: (id) => backbone.points(id, transforms),
        })
      }
    }
    return author('ChimeraX', list, camera, [...new Set(notes)])
  }
  return { open }
})()
