// Inert subset of Python's storage format used by PyMOL PSE/PZE files.
// This is a byte parser, with no object loading, module lookup or function dispatch.
// Read lists, primitives and selected string-keyed maps only. Two known data
// wrappers represent Latin-1 bytes and an unused session metadata container.
const SessionPickle = (() => {
  const { check, Reader, inflate, maxDecoded } = SessionBytes
  const bytesMarker = Symbol(),
    metadataMarker = Symbol(),
    metadata = Symbol()
  const bad = 'This PyMOL file contains unsupported records. Open a PDB or mmCIF file instead.'
  function parse(bytes) {
    const r = new Reader(bytes),
      stack = [],
      marks = [],
      memo = new Map()
    let operations = 0,
      entries = 0,
      allocations = 0
    const limit = () =>
      check(
        ++operations <= 6800000 &&
          entries <= 3600000 &&
          memo.size <= 620000 &&
          stack.length <= 550000 &&
          marks.length <= 128 &&
          allocations <= maxDecoded,
        'Choose a smaller PyMOL session with fewer objects or states.',
      )
    const push = (v) => stack.push(v)
    const pop = () => {
      check(stack.length > (marks.at(-1) ?? 0))
      return stack.pop()
    }
    const top = () => {
      check(stack.length > (marks.at(-1) ?? 0))
      return stack.at(-1)
    }
    const val = (id) => {
      check(memo.has(id))
      push(memo.get(id))
    }
    const save = (id) => {
      check(id <= 2400000)
      memo.set(id, top())
    }
    const count = (n) => {
      entries += n
      check(entries <= 3600000, 'This PyMOL session contains too many entries.')
    }
    const ascii = (n) => {
      const a = r.take(n)
      if (n <= 256 && a.every((b) => b >= 32 && b < 127)) return String.fromCharCode(...a)
      return a
    }
    const marker = (mod, name) => {
      if ((mod === '_codecs' || mod === 'codecs') && name === 'encode') return bytesMarker
      if (mod === 'pymol' && name === 'Session_Storage') return metadataMarker
      throw Error(bad)
    }
    function reduce(tag, params) {
      check(Array.isArray(params), bad)
      if (tag === metadataMarker && params.length === 0) return metadata
      check(
        tag === bytesMarker &&
          params.length === 2 &&
          typeof params[0] === 'string' &&
          ['latin1', 'latin-1'].includes(params[1]),
        bad,
      )
      const text = params[0]
      allocations += text.length
      check(allocations <= maxDecoded)
      const out = new Uint8Array(text.length)
      for (let j = 0; j < out.length; j++) {
        const v = text.charCodeAt(j)
        check(v <= 255)
        out[j] = v
      }
      return out
    }
    function oldNumber() {
      const s = r.line()
      check(/^[+-]?\d{1,40}L?$/.test(s))
      return Number(s.replace(/L$/, ''))
    }
    function smallInt(n) {
      check(n <= 16)
      const data = r.take(n)
      let x = data.at(-1) & 128 ? -1 : 0
      for (let i = n - 1; i >= 0; i--) x = x * 256 + data[i]
      return x
    }
    const set = (map, k, v) => {
      check(map instanceof Map)
      if ((typeof k === 'string' && k.length <= 256) || typeof k === 'number') map.set(k, v)
    }
    function end(kind) {
      const offset = marks.pop()
      check(offset != null && offset <= stack.length)
      const n = stack.length - offset
      count(n)
      if (kind === 'e' || kind === 'l' || kind === 't') {
        if (kind === 'e') {
          const arr = stack[offset - 1]
          check(offset > (marks.at(-1) ?? 0) && Array.isArray(arr))
          for (let i = offset; i < stack.length; i++) arr.push(stack[i])
          stack.length = offset
        } else push(stack.splice(offset))
      } else {
        check(n % 2 === 0)
        if (kind === 'u') check(offset > (marks.at(-1) ?? 0))
        const map = kind === 'u' ? stack[offset - 1] : new Map()
        check(map instanceof Map)
        for (let i = offset; i < stack.length; i += 2) set(map, stack[i], stack[i + 1])
        stack.length = offset
        if (kind === 'd') push(map)
      }
    }
    while (r.left) {
      limit()
      const op = String.fromCharCode(r.byte())
      switch (op) {
        case '\x80':
          check(r.i === 1 && r.byte() <= 5, bad)
          break
        case '\x95': {
          const frame = r.size()
          check(frame <= r.left)
          break
        }
        case 'N':
          push(null)
          break
        case '\x88':
          push(true)
          break
        case '\x89':
          push(false)
          break
        case 'K':
          push(r.byte())
          break
        case 'J':
          push(r.i32(true))
          break
        case 'M':
          push(r.u16(true))
          break
        case 'G':
          push(r.f64())
          break
        case 'L':
        case 'I':
          push(oldNumber())
          break
        case 'F': {
          const v = Number(r.line())
          check(Number.isFinite(v))
          push(v)
          break
        }
        case '\x8a':
          push(smallInt(r.byte()))
          break
        case '\x8b':
          push(smallInt(r.u32(true)))
          break
        case 'X':
          push(r.string(r.u32(true)))
          break
        case '\x8c':
          push(r.string(r.byte()))
          break
        case '\x8d':
          push(r.string(r.size()))
          break
        case 'T':
          push(ascii(r.u32(true)))
          break
        case 'U':
          push(ascii(r.byte()))
          break
        case 'B':
          push(r.take(r.u32(true)))
          break
        case 'C':
          push(r.take(r.byte()))
          break
        case '\x8e':
        case '\x96':
          push(r.take(r.size()))
          break
        case '(':
          marks.push(stack.length)
          break
        case ']':
        case ')':
          count(1)
          push([])
          break
        case '}':
          count(1)
          push(new Map())
          break
        case 'u':
        case 'd':
        case 'e':
        case 't':
        case 'l':
          end(op)
          break
        case 'a': {
          const v = pop(),
            a = top()
          check(Array.isArray(a))
          count(1)
          a.push(v)
          break
        }
        case 's': {
          const v = pop(),
            k = pop()
          count(2)
          set(top(), k, v)
          break
        }
        case '\x85':
        case '\x86':
        case '\x87': {
          const n = op.charCodeAt(0) - 132
          check(stack.length >= (marks.at(-1) ?? 0) + n)
          count(n)
          push(stack.splice(stack.length - n))
          break
        }
        case 'q':
          save(r.byte())
          break
        case 'r':
          save(r.u32(true))
          break
        case '\x94':
          save(memo.size)
          break
        case 'h':
          val(r.byte())
          break
        case 'j':
          val(r.u32(true))
          break
        case 'c':
          push(marker(r.line(), r.line()))
          break
        case '\x93': {
          const name = pop()
          push(marker(pop(), name))
          break
        }
        case 'R':
        case '\x81': {
          const args = pop()
          push(reduce(pop(), args))
          break
        }
        case 'b': {
          pop()
          check(top() === metadata, bad)
          break
        }
        case '.':
          check(!r.left && stack.length === 1 && !marks.length)
          return stack[0]
        default:
          throw Error(bad)
      }
    }
    throw Error(bad)
  }
  async function open(bytes) {
    let out = parse(bytes)
    if (out instanceof Uint8Array && out[0] === 0x78) {
      const data = await inflate(out, 'deflate')
      out = parse(data)
    }
    check(out instanceof Map && Array.isArray(out.get('names')), 'No PyMOL drawing was found.')
    return out
  }
  return { open }
})()
