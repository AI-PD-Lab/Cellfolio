// Translate selected, single-file stack metadata into logical dimensions.
// The full description, paths, experiment details and UUIDs stay in the file.
const StackTags = (() => {
  const positive = (v) => Number.isFinite(v) && v >= 1e-15 && v <= 1e12
  const toMicron = { m: 1e6, cm: 1e4, mm: 1e3, µm: 1, um: 1, nm: 1e-3, pm: 1e-6, Å: 1e-4 }
  const text = (s, n = 80) =>
    String(s ?? '')
      .replace(/[\x00-\x1f\x7f]/g, ' ')
      .trim()
      .slice(0, n)
  const unit = (s) => text(s, 20).replaceAll('μ', 'µ')
  function oma(pixels, shape, notes) {
    const cal = {}
    const num = (k) => Number(pixels.getAttribute(k))
    const units = (k) => unit(pixels.getAttribute(k + 'Unit') || 'µm')
    const xUnit = units('PhysicalSizeX')
    function spacing(k) {
      const input = units(k)
      if (input === xUnit) return num(k)
      if (!Object.hasOwn(toMicron, input) || !Object.hasOwn(toMicron, xUnit)) return NaN
      return (num(k) * toMicron[input]) / toMicron[xUnit]
    }
    const x = spacing('PhysicalSizeX'),
      y = spacing('PhysicalSizeY'),
      z = spacing('PhysicalSizeZ')
    if (xUnit && positive(x) && positive(y)) {
      Object.assign(cal, { pixel_width: x, pixel_height: y, unit: xUnit })
      if (positive(z)) cal.pixel_depth = z
      else if (shape.z > 1)
        notes.push('Z spacing is unspecified. Check the default of 1 ' + xUnit + ' before measuring.')
    } else if (x || y || z)
      notes.push('The spatial units or dimensions are incomplete. Check calibration before measuring.')
    const time = num('TimeIncrement')
    if (positive(time))
      Object.assign(cal, {
        frame_interval: time,
        time_unit: unit(pixels.getAttribute('TimeIncrementUnit') || 's'),
      })
    return cal
  }
  function parseOME(desc, series, n, { check, Parser }) {
    check(
      typeof Parser === 'function' && !/<!\s*(?:DOCTYPE|ENTITY)|<\?xml-stylesheet/i.test(desc),
      'Choose a self-contained OME description without document types or entities.',
    )
    let dom
    try {
      dom = new Parser({
        onError: () => {
          throw Error('XML')
        },
      }).parseFromString(desc, 'application/xml')
    } catch {
      throw Error('The OME metadata is malformed.')
    }
    const root = dom.documentElement
    check(root?.localName === 'OME', 'The OME description cannot be read.')
    const children = (node, key) => {
      const result = []
      for (let child = node.firstChild; child; child = child.nextSibling)
        if (child.nodeType === 1 && child.localName === key) result.push(child)
      return result
    }
    const images = children(root, 'Image')
    check(
      images.length > 0 && images.length <= 4096 && series < images.length,
      'Select an available image series from a self-contained OME-TIFF.',
    )
    const pixels = children(images[series], 'Pixels')[0]
    check(pixels, 'The selected series has no OME pixel layout.')
    const order = (pixels.getAttribute('DimensionOrder') || '').toLowerCase()
    check(
      order.startsWith('xy') && order.slice(2).split('').sort().join('') === 'ctz',
      'Check the OME dimension order.',
    )
    function int(el, key, fallback) {
      if (!el.hasAttribute(key) && fallback !== undefined) return fallback
      const value = el.getAttribute(key)
      check(/^\d{1,10}$/.test(value) && Number(value) <= 2147483647, 'Check OME field ' + key + '.')
      return Number(value)
    }
    const shape = Object.fromEntries([...order].map((k) => [k, int(pixels, 'Size' + k.toUpperCase())]))
    check(
      Object.values(shape).every((v) => v > 0),
      'Check OME dimensions.',
    )
    const channels = children(pixels, 'Channel')
    const samples = channels.length ? int(channels[0], 'SamplesPerPixel', 1) : 1
    check(
      samples >= 1 &&
        samples <= 96 &&
        channels.every((c) => int(c, 'SamplesPerPixel', 1) === samples) &&
        shape.c % samples === 0 &&
        (!channels.length || channels.length * samples === shape.c),
      'Choose a series with consistent OME channels and samples.',
    )
    const size = { ...shape, c: shape.c / samples }
    const planes = size.z * size.c * size.t
    check(
      planes <= n,
      'The selected OME series spans additional files or missing planes. Choose a self-contained stack.',
    )
    const stride = {}
    let delta = 1
    for (const k of order.slice(2)) {
      stride[k] = delta
      delta *= size[k]
    }
    const index = (z, c, t) => stride.z * z + stride.c * c + stride.t * t
    const entries = children(pixels, 'TiffData')
    check(entries.length > 0, 'Choose an OME file that stores its image planes locally.')
    const table = new Int32Array(planes).fill(-1)
    const used = new Set()
    const uuid = root.getAttribute('UUID')?.trim()
    for (const entry of entries) {
      const links = children(entry, 'UUID')
      check(
        !links.length || links.every((el) => uuid && el.textContent.trim() === uuid),
        'This OME series references a different file. Choose a single-file stack.',
      )
      const offset = int(entry, 'IFD', 0)
      const first = ['z', 'c', 't'].map((key) => {
        const position = int(entry, 'First' + key.toUpperCase(), 0)
        check(position < size[key], 'An OME plane starts outside its series.')
        return position
      })
      const i = index(...first)
      const length = int(entry, 'PlaneCount', entry.hasAttribute('IFD') ? 1 : Math.min(planes - i, n))
      check(
        i + length <= planes && offset + length <= n,
        'The OME plane layout points outside the current file.',
      )
      for (let k = 0; k < length; k++) {
        check(table[i + k] === -1 && !used.has(offset + k), 'The OME plane layout contains an overlap.')
        table[i + k] = offset + k
        used.add(offset + k)
      }
    }
    check(used.size === planes, 'This OME series is missing image planes.')
    const notes = []
    const names =
      shape.c <= 4096
        ? Array.from({ length: shape.c }, (_, i) => {
            const name = text(channels[Math.floor(i / samples)]?.getAttribute('Name'))
            return samples === 1
              ? name
              : (name ? name + ' · ' : '') +
                  (['Red', 'Green', 'Blue', 'Alpha'][i % samples] || String(i + 1))
          })
        : undefined
    const info = {
      seriesCount: images.length,
      order: order.toUpperCase(),
      format: 'OME-TIFF',
      shape,
      notes,
      seriesNames: images.map((el, i) => text(el.getAttribute('Name')) || 'Series ' + (i + 1)),
      calibration: oma(pixels, shape, notes),
    }
    if (names?.some(Boolean)) info.names = names.map((name) => name.slice(0, 80))
    return { info, samples, page: (z, c, t) => table[index(z, Math.floor(c / samples), t)] }
  }
  function generic(desc, base, n, big, check) {
    const notes = [],
      calibration = {}
    const { x, y, samples, resolution } = base
    const shape = { x, y, z: n, c: samples, t: 1 }
    const isIJ = /^ImageJ=/im.test(desc)
    let virtual = false,
      format = big ? 'BigTIFF' : 'TIFF',
      order = 'XYCZT'
    if (isIJ) {
      format = 'ImageJ TIFF'
      const values = new Map()
      for (const row of desc.split(/[\r\n]/)) {
        const i = row.indexOf('=')
        if (i > 0) values.set(row.slice(0, i).trim().toLowerCase(), row.slice(i + 1).trim())
      }
      const get = (k, fallback = 1) => Number(values.get(k) ?? fallback)
      const images = get('images', n),
        channels = get('channels'),
        frames = get('frames')
      const slices = get('slices', images / (channels * frames))
      check(
        [images, channels, frames, slices].every(
          (v) => Number.isSafeInteger(v) && v >= 1 && v <= 2147483647,
        ) &&
          images === channels * frames * slices &&
          (images === n || n === 1),
        'Check the TIFF stack dimensions and plane count.',
      )
      virtual = images > 1 && n === 1
      shape.z = slices
      shape.t = frames
      shape.c = channels * samples
      const u = unit(values.get('unit'))
      if (u && !/^(?:pixel|pixels|px)$/.test(u) && positive(resolution.x) && positive(resolution.y)) {
        Object.assign(calibration, {
          pixel_width: 1 / resolution.x,
          pixel_height: 1 / resolution.y,
          unit: u,
        })
        if (positive(get('spacing', 0))) calibration.pixel_depth = get('spacing')
        else if (slices > 1) notes.push('Section spacing is missing. Check Z calibration before measuring.')
      }
      const dt = get('finterval', 0) || 1 / get('fps', 0)
      if (positive(dt))
        Object.assign(calibration, { frame_interval: dt, time_unit: unit(values.get('tunit')) || 's' })
    } else {
      if (desc.trimStart().startsWith('{')) {
        let metadata
        try {
          metadata = JSON.parse(desc)
        } catch {}
        const axes = metadata?.axes,
          size = metadata?.shape
        if (
          typeof axes === 'string' &&
          Array.isArray(size) &&
          axes.length === size.length &&
          /^[TZC]*YX(S)?$/.test(axes) &&
          new Set(axes).size === axes.length
        ) {
          const dims = Object.fromEntries([...axes].map((k, i) => [k, size[i]]))
          check(
            size.every((v) => Number.isSafeInteger(v) && v > 0) &&
              dims.X === x &&
              dims.Y === y &&
              (dims.S || 1) === samples &&
              (dims.Z || 1) * (dims.C || 1) * (dims.T || 1) === n,
            'The TIFF axes do not match its stored planes.',
          )
          shape.z = dims.Z || 1
          shape.t = dims.T || 1
          shape.c = (dims.C || 1) * samples
          const stackOrder = [...axes.split('Y')[0]].reverse()
          order = 'XY' + stackOrder.join('') + [...'CZT'].filter((k) => !stackOrder.includes(k)).join('')
        }
      }
      const scale = resolution.unit === 2 ? 25400 : resolution.unit === 3 ? 10000 : 0
      if (scale && positive(resolution.x) && positive(resolution.y)) {
        Object.assign(calibration, {
          pixel_width: scale / resolution.x,
          pixel_height: scale / resolution.y,
          unit: 'µm',
        })
        if (shape.z > 1)
          notes.push('Only X and Y resolution are specified. Check Z spacing before measuring.')
      }
      if (n > 1 && shape.z === n)
        notes.push('The file has one page per Z slice. Confirm the axis and spacing before measuring.')
    }
    const step = {}
    let stride = 1
    for (const k of order.slice(2).toLowerCase()) {
      step[k] = stride
      stride *= k === 'c' ? shape.c / samples : shape[k]
    }
    return {
      samples,
      virtual,
      page: (z, c, t) => z * step.z + Math.floor(c / samples) * step.c + t * step.t,
      info: {
        shape,
        seriesCount: 1,
        format,
        order,
        notes,
        calibration,
      },
    }
  }
  return { parseOME, generic }
})()
