// Read PyMOL's drawing records without restoring the session or its plugins.
const PyMolDrawing = (() => {
  const { check, Reader } = SessionBytes
  const { apply, valid, transpose, color, author } = SessionView
  const smallText = (s) => (typeof s === 'string' && s.length <= 128 ? s.trim() : '')
  function lexicon(data) {
    const r = new Reader(data)
    const size = r.u32(true)
    check(size <= 220000 && size <= r.left / 5)
    const ids = Array.from({ length: size }, () => r.u32(true)),
      dict = new Map()
    for (const id of ids) {
      const n = r.bytes.indexOf(0, r.i) - r.i
      check(n >= 0)
      if (n <= 128) dict.set(id, new TextDecoder().decode(r.take(n)).trim())
      else r.at(n)
      r.at(1)
    }
    return (id) => dict.get(id) || ''
  }
  function atoms(entry, total, colors, budget) {
    const out = new Map()
    out.backbone = 0
    const mark = (serial, chain, seq, ins, code, label, symbol) => {
      if (!Number.isInteger(seq) || !symbol || symbol === 'H' || !code || !label) return
      if (++budget.components > 48000) {
        out.componentLimit = true
        return
      }
      out.set(serial, { chain, component: { serial, id: seq + '_' + smallText(ins), code, label, symbol } })
    }
    const remember = (i, chain, seq, ins, ss, shade) => {
      out.backbone++
      const rgb = colors.get(shade)
      out.set(i, {
        chain,
        site: Number.isInteger(seq) ? String(seq) + smallText(ins) : null,
        ss,
        ...(rgb ? { color: rgb } : {}),
      })
    }
    if (Array.isArray(entry?.[0])) {
      check(entry.length === total)
      for (let i = 0; i < total; i++) {
        const a = entry[i]
        if (
          Array.isArray(a) &&
          a[19] === 1 &&
          ['', 'A', '1'].includes(a[2]) &&
          !(smallText(a[6]) === 'CA' && smallText(a[7]) === 'C')
        ) {
          mark(
            i,
            smallText(a[1]) || smallText(a[4]),
            a[0],
            a[3],
            smallText(a[5]),
            smallText(a[6]),
            smallText(a[7]),
          )
          continue
        }
        if (
          !Array.isArray(a) ||
          smallText(a[6]) !== 'CA' ||
          smallText(a[7]) !== 'C' ||
          !['', 'A', '1'].includes(a[2])
        )
          continue
        remember(i, smallText(a[1]) || smallText(a[4]), a[0], a[3], a[10], a[21])
      }
      return out
    }
    const [version, blob, names] = entry
    const stride = version === 181 ? 120 : version === 177 ? 144 : version === 176 ? 164 : 0
    check(
      stride && blob instanceof Uint8Array && blob.length === total * stride,
      'Unsupported PyMOL atom layout. Open an uncompressed coordinate file instead.',
    )
    const word = lexicon(names),
      v = new DataView(blob.buffer, blob.byteOffset, blob.byteLength)
    const int = (i) => v.getInt32(i, true)
    const letter = (i) => (blob[i] ? String.fromCharCode(blob[i]) : '')
    const field = (i, n) => {
      let s = ''
      for (let j = 0; j < n && blob[i + j]; j++) s += letter(i + j)
      return s.trim()
    }
    for (let i = 0, p = 0; i < total; i++, p += stride) {
      if (version === 181) {
        if (
          blob[p + 100] & 1 &&
          [0, 65, 49].includes(blob[p + 114]) &&
          !(word(int(p + 24)) === 'CA' && blob[p + 105] === 6)
        ) {
          mark(
            i,
            word(int(p + 16)) || word(int(p + 12)),
            int(p + 40),
            letter(p + 106),
            word(int(p + 20)),
            word(int(p + 24)),
            SessionView.elements[blob[p + 105]],
          )
          continue
        }
        if (word(int(p + 24)) !== 'CA' || blob[p + 105] !== 6 || ![0, 65, 49].includes(blob[p + 114]))
          continue
        remember(
          i,
          word(int(p + 16)) || word(int(p + 12)),
          int(p + 40),
          letter(p + 106),
          letter(p + 112),
          int(p + 68),
        )
      } else {
        const offset = version === 177 ? 8 : 0
        const q = p + offset,
          t = q + (version === 177 ? 121 : 122)
        if (
          blob[q + (version === 177 ? 88 : 84)] & 1 &&
          [0, 65, 49].includes(blob[t + 2]) &&
          !(field(q + 105, 5) === 'CA' && field(q + 110, 5) === 'C')
        ) {
          mark(
            i,
            word(int(q + 96)) || field(q + 100, 5),
            int(q),
            field(q + 115, 6),
            field(t + 4, 5),
            field(q + 105, 5),
            field(q + 110, 5),
          )
          continue
        }
        if (
          blob[q + 105] !== 67 ||
          blob[q + 106] !== 65 ||
          blob[q + 107] !== 0 ||
          blob[q + 110] !== 67 ||
          blob[q + 111] !== 0 ||
          ![0, 65, 49].includes(blob[t + 2])
        )
          continue
        let ins = ''
        for (let j = q + 115; j < q + 121 && blob[j]; j++) ins += letter(j)
        remember(i, word(int(q + 96)), int(q), ins, letter(t), int(q + 32))
      }
    }
    return out
  }
  function vector(a, n, integer = false) {
    if (Array.isArray(a)) {
      check(a.length === n)
      return (i) => a[i]
    }
    check(a instanceof Uint8Array && a.byteLength === 4 * n)
    const view = new DataView(a.buffer, a.byteOffset, a.byteLength)
    return integer ? (i) => view.getInt32(i * 4, true) : (i) => view.getFloat32(i * 4, true)
  }
  function explicitLinks(entry, n, total) {
    if (!Number.isSafeInteger(n) || n < 1 || n > 1500000 || !Array.isArray(entry)) return
    const pair = (a, b, add) => {
      if (
        Number.isInteger(a) &&
        Number.isInteger(b) &&
        a >= 0 &&
        b >= 0 &&
        a < total &&
        b < total &&
        a !== b
      )
        add(a, b)
    }
    if (Array.isArray(entry[0]) && entry.length === n)
      return (add) => {
        for (const row of entry) if (Array.isArray(row)) pair(row[0], row[1], add)
      }
    const [version, blob] = entry
    const stride = version === 181 ? 20 : version === 177 ? 24 : version === 176 ? 32 : 0
    if (!stride || !(blob instanceof Uint8Array) || blob.length !== n * stride) return
    const data = new DataView(blob.buffer, blob.byteOffset, blob.byteLength)
    return (add) => {
      for (let i = 0; i < blob.length; i += stride)
        pair(data.getInt32(i, true), data.getInt32(i + 4, true), add)
    }
  }
  function object(record, colors, budget) {
    const obj = record[5],
      name = record[0]
    if (!Array.isArray(obj) || !obj[3] || !Array.isArray(obj[4])) return
    const total = obj[3]
    check(Number.isInteger(total) && total > 0 && total <= 700000)
    budget.atoms += total
    check(budget.atoms <= 1200000, 'This PyMOL session has too many atoms.')
    const ca = atoms(obj[7], total, colors, budget)
    const componentsOnly = ca.backbone < 2
    if (componentsOnly && ca.size === ca.backbone) return
    const links = explicitLinks(obj[6], obj[2], total)
    check(obj[4].length <= 20000)
    const sets = obj[4],
      states = []
    for (const [i, set] of sets.entries())
      if (Array.isArray(set) && set[0] >= (componentsOnly ? 1 : 2)) states.push(i + 1)
    if (!states.length) return
    const matrix = obj[0]?.[7] ? obj[0]?.[11] : null
    if (matrix) check(valid(matrix) && matrix.length === 16 && matrix.slice(12).every(Number.isFinite))
    function points(state, filter) {
      const frame = sets[state - 1]
      const count = frame[0]
      check(Number.isInteger(count) && count >= 1 && count <= total)
      const xyz = vector(frame[2], count * 3)
      const indexes = frame[3] == null && count === total ? (i) => i : vector(frame[3], count, true)
      const rows = []
      rows.links = links
      rows.componentLimit = ca.componentLimit
      for (let j = 0; j < count; j++) {
        const i = indexes(j),
          a = ca.get(i)
        if (!a || (filter && !filter.has(i))) continue
        const v = [xyz(j * 3), xyz(j * 3 + 1), xyz(j * 3 + 2)]
        check(v.every(Number.isFinite))
        // The object transform has a pre-translation in the bottom row.
        const point = matrix
          ? apply(
              matrix,
              v.map((n, k) => n + matrix[k + 12]),
            )
          : v
        rows.push({ ...a, point })
      }
      return rows
    }
    return { name, states, visible: !!record[2], points, ca, componentsOnly }
  }
  async function open(bytes) {
    const data = await SessionPickle.open(bytes)
    const colors = new Map(),
      notes = [],
      budget = { atoms: 0, components: 0 }
    const group = data.get('colors')
    if (Array.isArray(group))
      for (const item of group) {
        if (Array.isArray(item) && Number.isSafeInteger(item[1])) colors.set(item[1], color(item[2]))
      }
    const records = data.get('names')
    check(records.length <= 16000, 'Choose a PyMOL session with fewer objects.')
    const list = [],
      byName = new Map()
    for (const n of records) {
      if (!Array.isArray(n) || n[1] !== 0 || n[4] !== 1 || !smallText(n[0])) continue
      const item = object(n, colors, budget)
      if (!item) continue
      list.push(item)
      byName.set(item.name, item)
    }
    // PyMOL named selections list zero-based atom indices by object. Only
    // explicitly intersected positions are retained.
    let selected = 0
    for (const n of records) {
      if (!Array.isArray(n) || n[1] !== 1 || !smallText(n[0]) || !Array.isArray(n[5])) continue
      const parts = []
      for (const row of n[5]) {
        if (!Array.isArray(row) || !Array.isArray(row[1])) continue
        const item = byName.get(row[0])
        if (!item) continue
        selected += row[1].length
        check(selected <= 1600000, 'Choose a session with fewer saved selections.')
        const filter = new Set(row[1].filter((i) => Number.isSafeInteger(i) && item.ca.has(i)))
        if (filter.size)
          parts.push({
            states: item.states,
            componentsOnly: [...filter].filter((i) => !item.ca.get(i).component).length < 2,
            points: (state) => item.points(state, filter),
          })
      }
      if (parts.some((v) => !v.componentsOnly)) {
        const states = [...new Set(parts.filter((v) => !v.componentsOnly).flatMap((v) => v.states))].sort(
          (a, b) => a - b,
        )
        list.push({ name: n[0], kind: 'selection', states, group: parts, visible: false })
      }
    }
    return author('PyMOL', list, transpose(data.get('view')), notes)
  }
  return { open }
})()
