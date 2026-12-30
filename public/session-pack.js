// Read the MessagePack stream of ChimeraX session format 3. Unknown
// extensions are opaque. No class, bundle or data source is loaded.
const SessionPack = (() => {
  const { Reader, check } = SessionBytes
  const bad = 'Choose a ChimeraX version 3 session with embedded protein drawings.'
  function numbers(obj) {
    if (!(obj instanceof Map)) return null
    const dtype = obj.get('dtype'),
      bytes = obj.get('data')
    if (typeof dtype !== 'string' || dtype.length > 12 || !(bytes instanceof Uint8Array)) return null
    const match = /^([=<|>]?)([fiu])([1248])$/.exec(dtype)
    if (!match) return null
    const stride = Number(match[3]),
      little = match[1] !== '>'
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const kind = match[2]
    const read =
      kind === 'f'
        ? stride === 4
          ? 'getFloat32'
          : stride === 8
            ? 'getFloat64'
            : null
        : stride === 8
          ? null
          : 'get' + (kind === 'i' ? 'Int' : 'Uint') + stride * 8
    if (!read || bytes.length % stride) return null
    const size = bytes.length / stride
    return {
      dtype,
      shape: obj.get('shape'),
      size,
      at(i) {
        check(Number.isInteger(i) && i >= 0 && i < size, bad)
        return view[read](i * stride, little)
      },
      range(i, k) {
        check(Number.isInteger(k) && k >= 0 && k <= 64, bad)
        return Array.from({ length: k }, (_, j) => this.at(i + j))
      },
    }
  }
  function unique(bytes) {
    const b = new Reader(bytes),
      mode = b.byte()
    check(mode <= 1, bad)
    const bn = mode ? b.byte() : 0,
      cn = b.byte(),
      n = b.byte()
    check(b.left === bn + cn + n && n >= 1 && n <= 8, bad)
    const bundle = b.string(bn),
      type = b.string(cn),
      id = [...b.take(n)].join('.')
    return { type, bundle, key: [bundle, type, id].join('/') }
  }
  function read(bytes) {
    const r = new Reader(bytes)
    check(r.line() === '# ChimeraX Session version 3', bad)
    let nodes = 0
    function value(b, depth = 0) {
      check(depth <= 80 && ++nodes <= 4400000, 'This ChimeraX session is too complex to open.')
      function list(n) {
        check(n <= b.left && n <= 1500000, bad)
        const rows = []
        for (let j = 0; j < n; j++) rows.push(value(b, depth + 1))
        return rows
      }
      function dict(n) {
        check(n <= b.left / 2 && n <= 240000, bad)
        const out = new Map()
        for (let j = 0; j < n; j++) {
          let key = value(b, depth + 1)
          if (key instanceof Uint8Array && key.length < 60) key = String.fromCharCode(...key)
          const v = value(b, depth + 1)
          if ((typeof key === 'string' && key.length < 256) || typeof key === 'number') out.set(key, v)
          else if (key?.key) out.set(key.key, v)
        }
        return out
      }
      function ext(n) {
        const code = b.byte(),
          data = b.take(n)
        if (code === 0) return unique(data)
        if (![1, 3, 4, 5, 6, 10, 11, 12].includes(code)) return null
        const inner = new Reader(data)
        const v = value(inner, depth + 1)
        check(!inner.left, bad)
        if (code === 1) return numbers(v)
        if (code === 10) {
          const num = numbers(v)
          return num?.size === 1 ? num.at(0) : null
        }
        if (code === 5 && Array.isArray(v)) {
          const map = new Map()
          for (const row of v) if (Array.isArray(row) && row.length === 2) map.set(row[0], row[1])
          return map
        }
        return v
      }
      const c = b.byte()
      if (c < 128) return c
      if (c >= 224) return c - 256
      if (c < 144) return dict(c & 15)
      if (c < 160) return list(c & 15)
      if (c < 192) return b.string(c & 31)
      switch (c) {
        case 192:
          return null
        case 194:
          return false
        case 195:
          return true
        case 196:
          return b.take(b.byte())
        case 197:
          return b.take(b.u16())
        case 198:
          return b.take(b.u32())
        case 199:
          return ext(b.byte())
        case 200:
          return ext(b.u16())
        case 201:
          return ext(b.u32())
        case 202:
          return b.f32()
        case 203:
          return b.f64()
        case 204:
          return b.byte()
        case 205:
          return b.u16()
        case 206:
          return b.u32()
        case 207:
          return b.u32() * 4294967296 + b.u32()
        case 208:
          return b.view.getInt8(b.at(1))
        case 209:
          return b.i16()
        case 210:
          return b.i32()
        case 211:
          return b.i32() * 4294967296 + b.u32()
        case 212:
        case 213:
        case 214:
        case 215:
        case 216:
          return ext(1 << (c - 212))
        case 217:
          return b.string(b.byte())
        case 218:
          return b.string(b.u16())
        case 219:
          return b.string(b.u32())
        case 220:
          return list(b.u16())
        case 221:
          return list(b.u32())
        case 222:
          return dict(b.u16())
        case 223:
          return dict(b.u32())
        default:
          throw Error(bad)
      }
    }
    const metadata = value(r),
      bundles = value(r)
    check(metadata instanceof Map && bundles instanceof Map, bad)
    const entries = []
    while (r.left) {
      const tag = value(r)
      if (tag === null) {
        check(!r.left, bad)
        return entries
      }
      const record = value(r)
      check(entries.length < 150000, bad)
      entries.push({ tag, record })
    }
    throw Error(bad)
  }
  return { read }
})()
