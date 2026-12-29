// File settings and blank rasters use the same validated sources as MCP.
const ImageSources = (() => {
  const { help, both, field: f } = LabUI
  const dimensions = (w = 512, h = 512) =>
    both(integer('x', 'Width (px)', w), integer('y', 'Height (px)', h))
  const integer = (key, title, val, max = 16384, min = 1) =>
    f('new.' + key, title, val, 'number', { step: 1, min, max })
  const options = (key, title, val, choices) => f('new.' + key, title, val, 'select', { choices })
  const check = (key, title, val = false) => f('new.' + key, title, val, 'check')
  const bind = (ui, k) => ui.query('#labOverlay [data-bind="new.' + k + '"]')
  const base = (initial = {}) =>
    dimensions(initial.width, initial.height) +
    both(
      integer('z', 'Z slices', initial.slices ?? 1, 4096),
      integer('t', 'Time points', initial.frames ?? 1, 4096),
    )
  const fieldset = (body) =>
    '<div class="isource">' + body + '<div class="lab-hint" id="iFootprint"></div></div>'
  const formats = ['raw', 'bin', 'dat', 'txt', 'tsv', 'csv']
  const matrix = ['txt', 'csv', 'tsv']
  function size(ui, raw = false, bytes) {
    const value = (k) => +bind(ui, k).value
    const type = bind(ui, 'type').value
    const rgb = raw ? bind(ui, 'rgb').checked : type === 'rgb'
    const channels = bind(ui, 'c')
    const slices = value('z'),
      frames = value('t'),
      c = rgb ? 3 : value('c'),
      w = value('x'),
      h = value('y')
    const samples = w * h * slices * frames * c
    const size = samples * ((parseInt(type.replace(/\D/g, '')) || 8) / 8)
    const limit = w * h > 32e6 || samples > 80e6 || slices * frames > 4096
    channels.parentElement.hidden = rgb
    channels.disabled = rgb
    let label = '',
      invalid = limit
    if (!raw) {
      bind(ui, 'color').parentElement.hidden = !rgb
      bind(ui, 'value').parentElement.hidden = rgb
      bind(ui, 'value').disabled = rgb
      bind(ui, 'alpha').disabled = frames * slices > 1
      if (frames * slices > 1) bind(ui, 'alpha').checked = false
      label = (size / 1048576).toFixed(2) + ' MiB · ' + (frames * slices * c).toLocaleString() + ' planes'
    } else {
      const used =
        size +
        value('offset') +
        value('gap') * (slices * frames * (bind(ui, 'interleaved').checked ? 1 : c) - 1)
      label = used.toLocaleString() + ' bytes required · ' + bytes.toLocaleString() + ' in file'
      invalid ||= used > bytes
      bind(ui, 'rgb').disabled = type !== 'uint8'
      if (type !== 'uint8') bind(ui, 'rgb').checked = false
      bind(ui, 'endian').disabled = type.endsWith('8')
    }
    const note = ui.query('#iFootprint')
    note.textContent = limit
      ? 'Choose up to 32 megapixels per plane, 80 million samples and 4,096 planes.'
      : label
    note.classList.toggle('lab-error', invalid)
    ui.query('#labOverlay [type=submit]').disabled = invalid
  }
  function blank(ui, open) {
    ui.overlay(
      'New image',
      fieldset(
        f('new.name', 'Image name', 'Untitled', 'text', { maxlength: 100 }) +
          both(
            options('type', 'Pixels', 'rgb', [
              ['rgb', 'RGB color'],
              ['uint8', '8-bit grayscale'],
              ['uint16', '16-bit grayscale'],
              ['float32', '32-bit float'],
            ]),
            integer('c', 'Channels', 1, 96),
          ) +
          base({ width: 1024, height: 768 }) +
          both(
            f('new.color', 'Background', '#ffffff', 'color'),
            f('new.value', 'Pixel value', 0, 'number'),
          ) +
          check('alpha', 'Transparent background') +
          '<details class="is-cal"><summary>Pixel calibration</summary>' +
          both(
            f('new.pitch', 'Pixel width', 1, 'number', { min: 1e-12 }),
            f('new.dy', 'Pixel height', 1, 'number', { min: 1e-12 }),
          ) +
          both(
            f('new.dz', 'Slice spacing', 1, 'number', { min: 1e-12 }),
            f('new.unit', 'Units', 'pixel', 'text', { maxlength: 20 }),
          ) +
          f('new.dt', 'Frame interval (seconds)', 0, 'number', { min: 0 }) +
          '</details>',
      ) + help('Start a new recipe in Image Lab. The figure stays unchanged until you place the image.'),
      'Create',
      async () => {
        const v = (k) => bind(ui, k).value
        const type = v('type')
        const canvas = {
          width: +v('x'),
          height: +v('y'),
          type,
          slices: +v('z'),
          frames: +v('t'),
          transparent: bind(ui, 'alpha').checked,
          ...(type === 'rgb' ? { color: v('color') } : { channels: +v('c'), value: +v('value') }),
        }
        const calibration = {
          pixel_width: +v('pitch'),
          pixel_height: +v('dy'),
          pixel_depth: +v('dz'),
          unit: v('unit') || 'pixel',
          frame_interval: +v('dt'),
        }
        await open([{ name: v('name').trim() || 'Untitled', canvas }], { steps: [], calibration })
      },
      'plus',
    )
    const set = () => size(ui)
    ui.query('.isource').oninput = set
    set()
  }
  function raw(ui, entries, open, initial = {}) {
    const v = (k) => bind(ui, k).value
    const first = entries[0]
    const len = Math.min(
      ...entries.map((v) => Math.floor(v.bytes.length * 0.75) - (v.bytes.match(/=*$/)?.[0].length || 0)),
    )
    const edge = Math.max(1, Math.floor(Math.sqrt(len / 2)))
    ui.overlay(
      'Open binary pixels',
      help(entries.length > 1 ? entries.length + ' raw files with identical geometry' : first.name) +
        fieldset(
          both(
            options('type', 'Pixel type', initial.type || 'uint16', [
              ['uint8', 'Unsigned 8-bit'],
              ['uint16', 'Unsigned 16-bit'],
              ['uint32', 'Unsigned 32-bit'],
              ['int8', 'Signed 8-bit'],
              ['int16', 'Signed 16-bit'],
              ['int32', 'Signed 32-bit'],
              ['float32', 'Float 32-bit'],
              ['float64', 'Float 64-bit'],
            ]),
            options('endian', 'Byte order', initial.endian || 'little', [
              ['little', 'Little endian'],
              ['big', 'Big endian'],
            ]),
          ) +
            base({ width: edge, height: edge, ...initial }) +
            both(
              integer('c', 'Channels', initial.channels ?? 1, 96),
              options('order', 'Fastest axis first', initial.order || 'CZT', [
                'CZT',
                'CTZ',
                'ZCT',
                'ZTC',
                'TCZ',
                'TZC',
              ]),
            ) +
            both(
              integer('offset', 'Header (bytes)', initial.offset ?? 0, len, 0),
              integer('gap', 'Gap per plane (bytes)', initial.gap ?? 0, len, 0),
            ) +
            check('rgb', 'Interpret three 8-bit channels as RGB', initial.rgb) +
            check('interleaved', 'Channels interleaved per pixel', initial.interleaved) +
            check('flip', 'Flip vertically', initial.flip),
        ) +
        help(
          'Confirm the dimensions and storage order from the acquisition settings. Check the preview and calibration before measuring.',
        ),
      'Open',
      async () => {
        const raw = {
          width: +v('x'),
          height: +v('y'),
          slices: +v('z'),
          frames: +v('t'),
          type: v('type'),
          endian: v('endian'),
          order: v('order'),
          gap: +v('gap'),
          offset: +v('offset'),
          channels: bind(ui, 'rgb').checked ? 3 : +v('c'),
        }
        for (const k of ['rgb', 'interleaved', 'flip']) raw[k] = bind(ui, k).checked
        await open(entries.map((s) => ({ ...s, raw })))
      },
      'folder-open',
    )
    const set = () => {
      if (v('type') !== 'uint8') bind(ui, 'rgb').checked = false
      size(ui, true, len)
    }
    ui.query('.isource').oninput = set
    set()
  }
  function series(ui, item, source, open) {
    if (source.raw) return raw(ui, [source], async (list) => open(list[0]), source.raw)
    const n = item.series || 1,
      max = item.levels || 1
    ui.overlay(
      'Choose a series',
      help(item.name) +
        both(
          integer('series', 'Series', 1 + (source.series || 0), n),
          integer('level', 'Resolution level', 1 + (source.level || 0), max),
        ) +
        help(
          'This replays your steps on the selected pixels. Level 1 is the full resolution. Recheck all positions if the new series has different dimensions.',
        ),
      'Open',
      async () =>
        open({ ...source, series: +bind(ui, 'series').value - 1, level: +bind(ui, 'level').value - 1 }),
      'layers',
    )
  }
  return { formats, matrix, blank, raw, series }
})()
