// An independent, completely synthetic two-level fixture. Dimension order
// differs from Cellfolio's in memory. All coordinates in the value formula
// are zero-based, and the final rows/columns need padded edge chunks.
import { zipSync, strToU8 } from 'fflate'
import { gzipSync } from 'node:zlib'
export const point = (t, c, z, y, x, level = 0) =>
  x + y * 50 + z * 1300 + c * 6000 + t * 15000 + level * 311
export function imageStore(options = {}) {
  const zero = { type: 'translation', translation: [-5, 0, 2, 0, 0] }
  const image = {
    name: 'Light sheet',
    axes: [
      { name: 't', type: 'time', unit: 'second' },
      { name: 'c', type: 'channel' },
      ...['z', 'y', 'x'].map((name) => ({
        name,
        type: 'space',
        unit: name === 'x' ? 'nanometer' : 'micrometer',
      })),
    ],
    datasets: [0, 1].map((level) => ({
      path: String(level),
      coordinateTransformations: [
        { type: 'scale', scale: [0.25, 1, 1.5 * (1 + level), 0.2 * (1 + level), 150 * (1 + level)] },
        zero,
      ],
    })),
    coordinateTransformations: [{ type: 'scale', scale: [2, 1, 1, 1, 1] }],
  }
  const out = {}
  const put = (name, data) => {
    out[name] = strToU8(JSON.stringify(data))
  }
  const putRoot = () =>
    put('zarr.json', {
      zarr_format: 3,
      node_type: 'group',
      attributes: {
        ome: {
          version: '0.5',
          multiscales: [image],
          omero: {
            channels: [
              { label: 'Interior', color: '11CC77' },
              { label: 'Contour', color: 'CC1144' },
            ],
          },
        },
      },
    })
  putRoot()
  for (const l of [0, 1]) {
    const [nz, ny, nx] = l ? [2, 11, 15] : [4, 22, 30]
    const array = {
      node_type: 'array',
      zarr_format: 3,
      dimension_names: Array.from('tczyx'),
      data_type: 'uint16',
      shape: [3, 2, nz, ny, nx],
      fill_value: 22,
      chunk_grid: { name: 'regular', configuration: { chunk_shape: [2, 1, 2, 8, 12] } },
      chunk_key_encoding: { name: 'default', configuration: { separator: '/' } },
      codecs: [
        { name: 'bytes', configuration: { endian: 'little' } },
        { name: 'gzip', configuration: { level: 4 } },
      ],
    }
    put(l + '/zarr.json', array)
    for (let t = 0; t < 3; t += 2)
      for (let c = 0; c < 2; c++)
        for (let z = 0; z < nz; z += 2)
          for (let y = 0; y < ny; y += 8)
            for (let x = 0; x < nx; x += 12) {
              const key = [l, 'c', t / 2, c, z / 2, y / 8, x / 12].join('/')
              if (options.omit === key) continue
              const buf = Buffer.alloc(2 * 2 * 8 * 12 * 2)
              let offset = 0
              for (let it = t; it < t + 2; it++)
                for (let iz = z; iz < z + 2; iz++)
                  for (let iy = y; iy < y + 8; iy++)
                    for (let ix = x; ix < x + 12; ix++) {
                      buf.writeUInt16LE(point(it, c, iz, iy, ix, l), offset)
                      offset += 2
                    }
              out[key] = gzipSync(buf)
            }
  }
  return out
}
export function archive(entries = imageStore(), level = 0) {
  return Buffer.from(
    zipSync(Object.fromEntries(Object.entries(entries).map(([k, v]) => ['Light.ome.zarr/' + k, v])), {
      level,
    }),
  )
}
export function openable(data, name = 'Light.ome.zarr.zip') {
  return { name, size: data.length, read: (offset, n) => data.subarray(offset, offset + n) }
}
