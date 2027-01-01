// An independent TIFF writer. Every level has different pixel values so
// reading and subsampling the original cannot pass these tests.
export function pyramid({
  big = false,
  w = 19,
  h = 13,
  orientation = 1,
  levels = 2,
  ome = true,
  flag = 1,
  swap = false,
  alias = false,
  missing = false,
  unequal = false,
  damage = false,
} = {}) {
  const count = big ? 8 : 2,
    field = big ? 20 : 12,
    word = big ? 8 : 4
  const head = Buffer.alloc(4096),
    start = big ? 16 : 8
  const directory = (plane, level) => start + 384 * (plane * (levels + 1) + level)
  const put = (offset, n, width = word) => {
    if (width === 8) head.writeBigUInt64LE(BigInt(n), offset)
    else head.writeUIntLE(n, offset, width)
  }
  head.write('II')
  put(2, big ? 43 : 42, 2)
  if (big) put(4, 8, 2)
  put(big ? 8 : 4, start)
  const text = `<OME><Image Name="Field"><Pixels DimensionOrder="XYCZT" SizeX="${w}" SizeY="${h}" SizeC="2" SizeZ="1" SizeT="1" PhysicalSizeX="0.5" PhysicalSizeY="0.25"><Channel Name="A"/><Channel Name="B"/><TiffData IFD="${swap ? 1 : 0}" FirstC="0" PlaneCount="1"/><TiffData IFD="${swap ? 0 : 1}" FirstC="1" PlaneCount="1"/></Pixels></Image></OME>`
  if (ome) head.write(text, 3072)
  let pos = head.length
  const parts = [head],
    offsets = []
  for (let plane = 0; plane < 2; plane++) {
    offsets.push([])
    for (let level = 0; level <= levels; level++) {
      const index = directory(plane, level)
      const dx = unequal && plane && level === 1 ? 1 : 0
      const x = Math.ceil(w / 2 ** level) + dx,
        y = Math.ceil(h / 2 ** level)
      const pixels = Buffer.alloc(x * y)
      for (let j = 0; j < pixels.length; j++) pixels[j] = level * 60 + plane * 40 + (j % 37)
      offsets[plane].push(pos)
      const list = [
        [256, x],
        [257, y],
        [258, 8, 3],
        [259, 1, 3],
        [262, 1, 3],
        [273, pos, big ? 16 : 4],
        [274, orientation, 3],
        [277, 1, 3],
        [279, pixels.length],
      ]
      if (!level) {
        if (plane === 0 && ome) list.push([270, 3072, 2, Buffer.byteLength(text) + 1])
        const location = 2560 + 32 * plane
        const ptr = (i) =>
          alias && plane ? directory(0, i) : damage && !plane && i === 1 ? start : directory(plane, i)
        if (!(missing && plane)) list.push([330, levels === 1 ? ptr(1) : location, big ? 18 : 13, levels])
        for (let i = 1; i <= levels; i++) put(location + (i - 1) * word, ptr(i))
      } else if (flag !== null) list.push([254, flag])
      put(index, list.length, count)
      list
        .sort(([a], [b]) => a - b)
        .forEach(([id, value, kind = 4, n = 1], j) => {
          const k = index + count + j * field
          put(k, id, 2)
          put(k + 2, kind, 2)
          put(k + 4, n)
          put(k + 4 + word, value)
        })
      if (plane === 0 && !level) put(index + count + field * list.length, directory(1, 0))
      parts.push(pixels)
      pos += pixels.length
    }
  }
  return { data: Buffer.concat(parts), offsets }
}
