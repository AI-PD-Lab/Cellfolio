// Small, bounded readers used only by the local session import worker.
// The caller supplies file bytes. Paths, links and session scripts are never followed.
'use strict'
const SessionBytes = (() => {
  const maxFile = 32 * 1024 * 1024,
    maxDecoded = 96 * 1024 * 1024
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const check = (test, message = 'This session is incomplete or uses an unsupported format.') => {
    if (!test) throw Error(message)
  }
  function utf8(bytes) {
    try {
      return decoder.decode(bytes)
    } catch {
      throw Error('The session contains unreadable text.')
    }
  }
  class Reader {
    constructor(bytes) {
      check(bytes instanceof Uint8Array && bytes.length <= maxDecoded)
      this.bytes = bytes
      this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      this.i = 0
    }
    get left() {
      return this.bytes.length - this.i
    }
    at(n) {
      check(Number.isSafeInteger(n) && n >= 0 && n <= this.left)
      this.i += n
      return this.i - n
    }
    take(n) {
      return this.bytes.subarray(this.at(n), this.i)
    }
    string(n) {
      return utf8(this.take(n))
    }
    byte() {
      return this.bytes[this.at(1)]
    }
    u16(le = false) {
      return this.view.getUint16(this.at(2), le)
    }
    u32(le = false) {
      return this.view.getUint32(this.at(4), le)
    }
    i16(le = false) {
      return this.view.getInt16(this.at(2), le)
    }
    i32(le = false) {
      return this.view.getInt32(this.at(4), le)
    }
    f32(le = false) {
      return this.view.getFloat32(this.at(4), le)
    }
    f64(le = false) {
      return this.view.getFloat64(this.at(8), le)
    }
    size() {
      const n = this.u32(true)
      check(this.u32(true) === 0)
      return n
    }
    line() {
      const j = this.bytes.indexOf(10, this.i)
      check(j >= this.i && j - this.i <= 320)
      const s = this.string(j - this.i)
      this.at(1)
      return s
    }
  }
  async function inflate(data, format, max = maxDecoded) {
    const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream(format)).getReader()
    const chunks = []
    let total = 0
    try {
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        total += value.byteLength
        check(total <= max, 'This session is too large when expanded. Choose a smaller file.')
        chunks.push(value)
      }
    } finally {
      await reader.cancel().catch(() => {})
    }
    const result = new Uint8Array(total)
    let offset = 0
    for (const chunk of chunks) {
      result.set(chunk, offset)
      offset += chunk.length
    }
    return result
  }
  return { maxFile, maxDecoded, check, utf8, Reader, inflate }
})()
