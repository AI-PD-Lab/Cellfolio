// Read one standard LZ4 frame (including linked blocks). Enforce size limits
// while copying matches and validate the frame's xxHash32 checksums.
const SessionLZ4 = (() => {
  const { Reader, check, maxDecoded } = SessionBytes
  const bad = 'This compressed ChimeraX session is incomplete or damaged.'
  function checksum(bytes) {
    const r = new Reader(bytes)
    const a = 0x9e3779b1,
      b = 0x85ebca77,
      c = 0xc2b2ae3d,
      d = 0x27d4eb2f,
      e = 0x165667b1
    const rotate = (v, k) => (v << k) | (v >>> (32 - k)),
      mul = Math.imul
    let x = e
    if (bytes.length >= 16) {
      const t = [a + b, b, 0, -a]
      while (r.left >= 16) for (let i = 0; i < 4; i++) t[i] = mul(rotate(t[i] + mul(r.u32(true), b), 13), a)
      x = rotate(t[0], 1) + rotate(t[1], 7) + rotate(t[2], 12) + rotate(t[3], 18)
    }
    x += bytes.length
    while (r.left >= 4) x = mul(rotate(x + mul(r.u32(true), c), 17), d)
    while (r.left) x = mul(rotate(x + mul(r.byte(), e), 11), a)
    x = mul(x ^ (x >>> 15), b)
    x = mul(x ^ (x >>> 13), c)
    return (x ^ (x >>> 16)) >>> 0
  }
  function decode(input) {
    const r = new Reader(input)
    check(r.u32(true) === 0x184d2204, bad)
    const flags = r.byte(),
      format = r.byte(),
      k = format >>> 4
    check((flags & 0xc3) === 0x40 && k >= 4 && k <= 7 && (format & 15) === 0, bad)
    const expected = flags & 8 ? r.size() : null,
      blockSize = 1 << (8 + 2 * k)
    const large = 'Choose a smaller session. Decompressed files are limited to 96 MB.'
    if (expected != null) check(expected <= maxDecoded && expected > 0, large)
    check(((checksum(input.subarray(4, r.i)) >>> 8) & 255) === r.byte(), bad)
    let result = new Uint8Array(expected ?? Math.min(4 * 1024 * 1024, blockSize * 2)),
      used = 0,
      blocks = 0
    const room = (n) => {
      check(n <= maxDecoded, large)
      if (n <= result.length) return
      check(expected == null, bad)
      const larger = new Uint8Array(Math.min(maxDecoded, Math.max(n, result.length * 2)))
      larger.set(result)
      result = larger
    }
    while (true) {
      const header = r.u32(true)
      if (!header) break
      check(++blocks <= 32768, bad)
      const n = header & 0x7fffffff
      check(n > 0 && n <= blockSize, bad)
      const bytes = r.take(n)
      if (flags & 16) check(checksum(bytes) === r.u32(true), bad)
      if (header >>> 31) {
        room(used + n)
        result.set(bytes, used)
        used += n
        continue
      }
      const b = new Reader(bytes),
        begin = used,
        earliest = flags & 32 ? begin : Math.max(0, begin - 65535)
      function length(token) {
        if (token < 15) return token
        let extra
        do {
          extra = b.byte()
          token += extra
          check(token <= blockSize, bad)
        } while (extra === 255)
        return token
      }
      while (b.left) {
        const token = b.byte(),
          plain = length(token >>> 4)
        check(used + plain - begin <= blockSize, bad)
        room(used + plain)
        result.set(b.take(plain), used)
        used += plain
        if (!b.left) break
        const offset = b.u16(true)
        check(offset > 0 && used - offset >= earliest, bad)
        const count = 4 + length(token & 15)
        check(used + count - begin <= blockSize, bad)
        room(used + count)
        for (let j = 0; j < count; j++) {
          result[used] = result[used - offset]
          used++
        }
      }
    }
    const bytes = result.subarray(0, used)
    if (flags & 4) check(checksum(bytes) === r.u32(true), bad)
    check(!r.left && (!expected || expected === used), bad)
    return bytes
  }
  return { decode, checksum }
})()
