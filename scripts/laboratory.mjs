// MCP discovery uses the same live descriptors as the editor. Compact search
// pages plus an exact-id lookup avoid embedding hundreds of forms on each turn.
const type = (type, description) => ({ type, description })
const optionalText = (description) => type('string', description)
const index = { type: 'integer', minimum: 0 }
const obj = (properties, required = []) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
})
const list = (items, maxItems) => ({ type: 'array', items, maxItems })
const cell = { anyOf: [{ type: 'string', maxLength: 4096 }, { type: 'number' }, { type: 'null' }] }
export const worksheet = obj(
  {
    headers: list({ type: 'string', minLength: 1, maxLength: 120 }, 256),
    rows: list(list(cell, 256), 100000),
  },
  ['headers', 'rows'],
)
export const sourceImage = obj({
  name: optionalText('Filename including suffix for uploaded bytes. Never a path.'),
  bytes: optionalText('Base64 image bytes, not a URL. Up to 64 MiB combined.'),
  sample: {
    enum: ['spots', 'stack', 'timelapse', 'rgb'],
    description: 'Use a synthetic example instead of uploaded bytes.',
  },
  series: index,
  level: index,
})
const pointList = list({ type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 }, 12000)
const roi = obj(
  {
    type: { enum: ['rect', 'oval', 'line', 'point', 'polygon', 'freehand', 'polyline'] },
    name: { type: 'string' },
    ...Object.fromEntries(
      ['x', 'y', 'w', 'h', 'x1', 'y1', 'x2', 'y2', 'width'].map((k) => [k, { type: 'number' }]),
    ),
    points: pointList,
  },
  ['type'],
)
const display = obj({
  mode: { enum: ['composite', 'single', 'grayscale'] },
  channels: list(
    obj({
      name: { type: 'string' },
      lut: { type: 'string' },
      min: { type: 'number' },
      max: { type: 'number' },
      auto: { type: 'boolean' },
      visible: { type: 'boolean' },
      inverted: { type: 'boolean' },
      gamma: { type: 'number' },
    }),
    96,
  ),
})
const state = {
  image: {
    ...index,
    description: 'Select an open image by zero-based index. Newly generated images append to the list.',
  },
  roi: {
    anyOf: [roi, { type: 'null' }],
    description: 'Selection in pixels. Rect/oval use x,y,w,h. Line uses x1,y1,x2,y2. Others use points.',
  },
  rois: list(roi, 1000),
  position: obj({ c: index, z: index, t: index }),
  display,
  calibration: obj({
    pixel_width: { type: 'number' },
    pixel_height: { type: 'number' },
    pixel_depth: { type: 'number' },
    unit: { type: 'string' },
    frame_interval: { type: 'number' },
    time_unit: { type: 'string' },
    value_unit: { type: 'string' },
  }),
}
export const recipe = obj({
  ...state,
  cutout: { enum: ['inside', 'outside'] },
  overlays: { type: 'boolean' },
  steps: list(
    obj(
      {
        ...state,
        op: optionalText('Operation ID from science_catalog.'),
        params: type(
          'object',
          'Parameters given in science_catalog. Image parameters are zero-based indices or active.',
        ),
        enabled: { type: 'boolean' },
        scope: { enum: ['plane', 'slice', 'channel', 'stack'] },
      },
      ['op'],
    ),
    80,
  ),
})
const def = (name, description, properties, required = []) => ({
  name,
  description,
  inputSchema: obj(properties, required),
  annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false, idempotentHint: true },
})
export const laboratoryTools = [
  def(
    'science_catalog',
    'Search available graph, statistics or image commands. Pass id to get required columns, settings, model equations, limits and defaults.',
    {
      area: { enum: ['analysis', 'images'] },
      query: { type: 'string', maxLength: 120 },
      id: { type: 'string', maxLength: 120 },
      offset: index,
      limit: { type: 'integer', minimum: 1, maximum: 100 },
    },
    ['area'],
  ),
  def(
    'analysis_example',
    'Get a deterministic synthetic worksheet for an analysis or graph. The output table is ready for analyze_data.',
    { method: { type: 'string' } },
    ['method'],
  ),
  def(
    'read_worksheet',
    'Parse pasted CSV, TSV or base64 Excel data into a worksheet. Header row is required. Cached spreadsheet values only.',
    {
      format: { enum: ['csv', 'tsv', 'semicolon', 'auto', 'xlsx'] },
      sheet: index,
      text: { type: 'string' },
      bytes: optionalText('Base64 workbook bytes.'),
    },
    ['format'],
  ),
  def(
    'analyze_data',
    'Run a named local analysis or graph. Returns result tables, editable plot data, warnings and method versions. Use science_catalog with the exact id for options and design.',
    {
      method: { type: 'string' },
      table: worksheet,
      options: type(
        'object',
        'Use columns to select an ordered list of column names or zero-based indices. Use settings for this method only.',
      ),
      includePlots: { type: 'boolean', description: 'Include numeric plot specifications, default true.' },
    },
    ['method', 'table'],
  ),
  def(
    'process_image',
    'Run a non-destructive local image recipe on supplied bytes or examples. Intensity measurements use pixel data before display adjustments. Returns tables, linked profile plots and an optional PNG view. Use science_catalog for image settings.',
    {
      sources: list(sourceImage, 12),
      recipe,
      probe: pointList,
      maxSide: { type: 'integer', minimum: 64, maximum: 8192 },
      thresholdPreview: { type: 'boolean' },
      returnPreview: { type: 'boolean' },
      includeRegions: { type: 'boolean' },
      export: { enum: ['preview', 'png', 'tiff'] },
    },
    ['sources'],
  ),
]

export async function scienceCall(service, name, args) {
  if (name === 'science_catalog') {
    if (!['analysis', 'images'].includes(args.area)) throw Error('Choose analysis or images.')
    const images = args.area === 'images',
      catalog = await service.run(images ? 'image_catalog' : 'catalog')
    const all = images ? catalog.commands : catalog.methods
    if (args.id) {
      const command = all.find((m) => m.id === args.id)
      if (!command) throw Error('Unknown command. Search without an id for a list.')
      if (images)
        return {
          command,
          scopes: catalog.scopes,
          luts: catalog.luts,
          formats: catalog.formats,
          examples: catalog.examples,
        }
      const controls = Object.fromEntries(command.controls.map((k) => [k, catalog.controls[k]]))
      for (const [key, allowed] of Object.entries(command.choices || {})) {
        controls[key] = {
          ...controls[key],
          choices: controls[key].choices.filter(([v]) => allowed.includes(v)),
        }
      }
      return {
        command,
        controls,
        ...(controls.equation
          ? { equations: catalog.equations, parameterOrder: catalog.parameterOrder }
          : {}),
      }
    }
    const query = String(args.query || '')
      .trim()
      .toLowerCase()
      .split(/\s+/)
    const matches = all.filter((m) =>
      query.every((q) =>
        [m.id, m.name, m.title, m.keywords, m.category, m.section, m.description, m.help]
          .join(' ')
          .toLowerCase()
          .includes(q),
      ),
    )
    const { offset = 0, limit = 40 } = args
    if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 100)
      throw Error('Check offset and limit.')
    return {
      total: matches.length,
      available: all.length,
      next: offset + limit < matches.length ? offset + limit : null,
      commands: matches
        .slice(offset, offset + limit)
        .map((m) => ({
          id: m.id,
          name: m.name || m.title,
          category: m.category || m.section,
          ...(m.requires_roi ? { selection: m.requires_roi } : {}),
        })),
    }
  }
  if (name === 'analysis_example') return service.run('sample', args)
  if (name === 'read_worksheet') return service.run('import', args)
  if (name === 'analyze_data') {
    const { includePlots = true, ...input } = args
    const result = await service.run('analyze', input)
    if (!includePlots) delete result.plots
    return result
  }
  if (name === 'process_image') return service.run('image', args)
  throw Error('Unknown science tool.')
}
