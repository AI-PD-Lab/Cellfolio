// Binary records for ordinary unencrypted Affinity drawing documents.
// Source geometry is always rebuilt from validated Cellfolio layers.
// No original file or installed editor is used for writing.
import { crc32, deflateSync } from 'node:zlib'

const MAX = 64 * 1024 ** 2
const check = (v, m = 'An invalid document field was requested.') => {
  if (!v) throw Error(m)
}
export class Bytes {
  constructor(cap = 2048, max = MAX) {
    this.buf = Buffer.alloc(cap)
    this.max = max
    this.pos = 0
  }
  space(n) {
    const from = this.pos,
      next = from + n
    check(next <= this.max, 'This document is too large to write as one Affinity file.')
    if (next > this.buf.length) {
      const nextBuf = Buffer.alloc(Math.min(this.max, Math.max(next, 2 * this.buf.length)))
      this.buf.copy(nextBuf, 0, 0, this.pos)
      this.buf = nextBuf
    }
    this.pos = next
    return from
  }
  add(bytes) {
    const b = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes)
    const p = this.space(b.length)
    this.buf.set(b, p)
  }
  tag(tag) {
    check(typeof tag === 'string' && tag.length === 4)
    this.add(Buffer.from(tag, 'latin1').reverse())
  }
  text(value) {
    const bytes = Buffer.from(value, 'utf8')
    this.u32(bytes.length)
    this.add(bytes)
  }
  u8(x) {
    const p = this.space(1)
    this.buf.writeUInt8(x, p)
  }
  u16(x) {
    const p = this.space(2)
    this.buf.writeUInt16LE(x, p)
  }
  u32(x) {
    const p = this.space(4)
    this.buf.writeUInt32LE(x, p)
  }
  i32(x) {
    const p = this.space(4)
    this.buf.writeInt32LE(x, p)
  }
  u64(x) {
    const p = this.space(8)
    this.buf.writeBigUInt64LE(BigInt(x), p)
  }
  f32(x) {
    check(Number.isFinite(x))
    const p = this.space(4)
    this.buf.writeFloatLE(x, p)
  }
  f64(x) {
    check(Number.isFinite(x))
    const p = this.space(8)
    this.buf.writeDoubleLE(x, p)
  }
  buffer() {
    return this.buf.subarray(0, this.pos)
  }
}

// A shared class is declared the first time it is used. Subsequent
// instances need only its class tag. Object links are always backwards.
class Stream extends Bytes {
  constructor() {
    super(4096)
    this.classes = new Set()
    this.objects = new Map()
  }
  shared(obj) {
    if (obj == null) {
      this.u8(0)
      return
    }
    if (this.objects.has(obj)) {
      this.u8(2)
      this.u32(this.objects.get(obj))
      return
    }
    const id = this.objects.size
    check(id < 390000, 'Reduce the number of layers in this export.')
    this.objects.set(obj, id)
    this.u8(1)
    this.u32(id)
    let stop = false
    for (const entry of obj.classes) {
      const [tag, version = 1, fields] = typeof entry === 'string' ? [entry] : entry
      if (this.classes.has(tag)) {
        this.u8(1)
        this.tag(tag)
        stop = true
        break
      }
      this.classes.add(tag)
      this.u8(0)
      this.tag(tag)
      this.u16(version)
      this.fields(fields)
    }
    if (!stop) this.u8(2)
    this.fields(obj.fields)
  }
  scalar(code, value) {
    if (code >= 0x35 && code <= 0x74) {
      check(value.length === code - 0x34)
      this.add(value)
      return
    }
    if (code >= 0x15 && code <= 0x19) {
      check(value.length === code - 0x13)
      for (const n of value) this.i32(n)
      return
    }
    if (code >= 0x1f && code <= 0x23) {
      check(value.length === code - 0x1d)
      for (const n of value) this.f32(n)
      return
    }
    if (code >= 0x24 && code <= 0x28) {
      check(value.length === code - 0x22)
      for (const n of value) this.f64(n)
      return
    }
    switch (code) {
      case 0x01:
        this.u8(value)
        return
      case 0x02:
        this.u16(value)
        return
      case 0x03:
      case 0x2f:
      case 0x34:
        this.u32(value)
        return
      case 0x04:
        this.u64(value)
        return
      case 0x05:
      case 0x06: {
        const n = code === 5 ? 1 : 2,
          p = this.space(n)
        this.buf.writeIntLE(value, p, n)
        return
      }
      case 0x07:
        this.i32(value)
        return
      case 0x08: {
        const p = this.space(8)
        this.buf.writeBigInt64LE(BigInt(value), p)
        return
      }
      case 0x09:
        this.f32(value)
        return
      case 0x0a:
        this.f64(value)
        return
      case 0x29:
        this.u8(value ? 1 : 0)
        return
      case 0x2a:
        this.u16(Array.isArray(value) ? value[0] : value)
        this.u16(Array.isArray(value) ? value[1] : 0)
        return
      case 0x2b:
      case 0x2e:
        this.text(value)
        return
      case 0x2c:
        this.u16(value.length)
        this.add(value)
        return
      case 0x2d:
        this.u32(value.length)
        this.add(value)
        return
      case 0x30:
        this.fields(value, false)
        return
      case 0x31:
        this.shared(value)
        return
      case 0x32:
        this.u8(value ? 1 : 0)
        if (value) {
          this.tag(value.tag)
          this.u16(value.version ?? 1)
          this.fields(value.fields)
        }
        return
      case 0x33:
        this.u32(value[0])
        this.text(value[1])
        return
      case 0x75:
        this.u16(value[0])
        this.u8(value[1].length)
        this.add(value[1])
        return
      default:
        throw Error('Unknown document field.')
    }
  }
  list(code, values) {
    if (code === 0x2b || code === 0x2e) this.u32(values.reduce((n, v) => n + 4 + Buffer.byteLength(v), 0))
    if (code === 0x32) {
      const [cls, version, entries] = values
      this.u32(entries.length)
      this.tag(cls)
      this.u16(version)
      for (const row of entries) {
        this.u8(row ? 1 : 0)
        if (row) this.fields(row)
      }
      return
    }
    if (code === 0x2c) {
      const [size, rows] = values
      this.u32(rows.length)
      this.u16(size)
      for (const v of rows) {
        check(v.length === size)
        this.add(v)
      }
      return
    }
    this.u32(values.length)
    if (code === 0x29) {
      for (let i = 0; i < values.length; i += 8) {
        let b = 0
        for (let j = 0; j < 8; j++) if (values[i + j]) b |= 1 << j
        this.u8(b)
      }
    } else if (code === 0x2a) {
      this.u16(0)
      for (const v of values) this.u16(v)
    } else if (code === 1) this.add(values)
    else for (const value of values) this.scalar(code, value)
  }
  fields(fields = [], tagged = true) {
    for (const item of fields) {
      if (!item) continue
      const [name, code, value] = item
      if (value === undefined) continue
      this.u8(code)
      if (tagged) this.tag(name)
      if (code & 0x80) this.list(code & 127, value)
      else this.scalar(code, value)
    }
    this.u8(0)
  }
}
export function encodeDrawing(fields, root = 'Pers') {
  const s = new Stream()
  s.add([0, 255, 75, 83])
  s.u16(2)
  s.tag(root)
  s.u16(1)
  s.u32(31)
  s.fields(fields)
  return s.buffer()
}
const record = (stream, type, bytes) => {
  stream.u32(0xffffffff)
  stream.add(type)
  stream.u32(1)
  stream.u32(bytes.length + 13)
  stream.u32(29)
  stream.u32(0)
  stream.u32(bytes.length)
  stream.u8(1)
  stream.add(bytes)
}
export function archive({ data, entries = [], thumbnail, title = '', pages = 1, artboards = 0 }) {
  const result = new Bytes(16384, 48 * 1024 ** 2)
  const files = [['doc.dat', data], ...entries],
    records = new Bytes(),
    dirs = new Map()
  result.space(72)
  let packedSize = 0,
    total = 0
  for (const [i, [name, bytes]] of files.entries()) {
    check(!i || /^[cd]\/[a-z0-9]+$/.test(name), 'Unsupported embedded file.')
    if (i) dirs.set(name.slice(0, 2), (dirs.get(name.slice(0, 2)) || 0) + 1)
    total += bytes.length
    check(total <= 120 * 1024 ** 2, 'Reduce embedded artwork before exporting.')
    const packed = deflateSync(bytes, { level: 5 })
    packedSize += packed.length
    records.u32(i + 1)
    records.u8(0)
    records.u64(result.pos)
    records.u64(bytes.length)
    records.u64(packed.length)
    records.u32(crc32(bytes))
    records.u8(1)
    records.u32(31)
    records.u32(crc32(packed))
    records.u16(name.length)
    records.add(name)
    result.add('#Fil')
    result.add(packed)
    result.u32(0xffffffff)
  }
  const time = Math.floor(Date.now() / 1000),
    index = result.pos
  for (const name of [...dirs.keys()].sort()) {
    records.u16(name.length)
    records.u64(dirs.get(name))
    records.add(name)
  }
  const preview = index + 59 + records.pos
  result.add('#FT4')
  result.u64(0)
  result.u64(time)
  result.u64(thumbnail ? preview : 0)
  result.u64(packedSize)
  result.u64(0)
  result.u32(files.length)
  result.u32(0)
  result.u32(records.pos)
  result.u16(dirs.size)
  result.u8(dirs.has('c/') ? 2 : 0)
  result.add(records.buffer())
  if (thumbnail) record(result, 'Thmb', thumbnail)
  record(
    result,
    'Meta',
    Buffer.from(
      JSON.stringify({
        document: {
          artboardCount: artboards,
          author: '',
          clientVersion: '3.7.0',
          hasLinkedResources: false,
          isBeta: false,
          pageCount: pages,
          tags: [],
          title,
        },
      }),
    ),
  )
  const head = new Bytes(72)
  head.add([0, 255, 75, 65])
  head.u16(12)
  head.u16(0x0300)
  head.add('nsrP#Inf')
  head.u64(index)
  head.u64(thumbnail ? preview : 0)
  head.u64(packedSize)
  head.u64(0)
  head.u64(time)
  head.u32(2)
  head.u32(files.length + 1)
  head.add('Prot')
  head.u32(0)
  result.buf.set(head.buffer(), 0)
  return result.buffer()
}
