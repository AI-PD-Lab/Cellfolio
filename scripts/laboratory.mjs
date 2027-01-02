import { ScienceData, ImageBatch, AnalysisGuide, engine } from './common.mjs'

// MCP discovery uses the same live descriptors as the editor. Compact search
// pages plus an exact-id lookup avoid embedding hundreds of forms on each turn.
const type = (type, description) => ({ type, description })
const optionalText = (description) => type('string', description)
const index = { type: 'integer', minimum: 0 }
const recording = {
  type: 'object',
  description:
    'Translate a reviewed .ijm recording separately for the first image in each input set. Supply instead of recipe. Use image_macro to inspect entries and inputs. Set checkRecording true to preview the resolved steps on a private copy without producing outputs.',
  properties: {
    source: { type: 'string', minLength: 1, maxLength: 65536 },
    entry: { ...index, maximum: 63 },
    inputs: {
      type: 'object',
      additionalProperties: {
        anyOf: [{ type: 'number' }, { type: 'string', maxLength: 512 }, { type: 'boolean' }],
      },
    },
    preferFiji: { type: 'boolean' },
    measure: { type: 'boolean', description: 'Append a final measurement to each resolved recipe.' },
  },
  additionalProperties: false,
  required: ['source'],
}
const checkRecording = type(
  'boolean',
  'Resolve the recording against each input. Pixel queries may preview preceding steps on a private copy. No files are created.',
)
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
const prismLayout = {
  prismType: {
    enum: ['auto', 'columns', 'xy', 'grouped', 'survival', 'contingency', 'nested', 'parts', 'variables'],
    description: 'Choose the PZFX data table design. XY and survival use the first numeric column for X.',
  },
  replicates: {
    type: 'integer',
    minimum: 1,
    maximum: 256,
    description: 'Consecutive measurement columns per data set in grouped, XY or nested tables.',
  },
  yFormat: {
    enum: ['replicates', 'SD', 'SE', 'CV', 'SDN', 'SEN', 'CVN', 'low-high', 'upper-lower-limits'],
    description: 'Optional grouped or XY summary design. Select SDN for adjacent mean, SD and N columns.',
  },
  rowTitles: { type: 'boolean', description: 'Use the first column as row titles, before X if present.' },
}
export const dimensions = {
  width: { type: 'integer', minimum: 1, maximum: 16384 },
  height: { type: 'integer', minimum: 1, maximum: 16384 },
  channels: { type: 'integer', minimum: 1, maximum: 96 },
  slices: { type: 'integer', minimum: 1, maximum: 4096 },
  frames: { type: 'integer', minimum: 1, maximum: 4096 },
}
const sourceImage = obj({
  canvas: obj(
    {
      ...dimensions,
      type: { enum: ['rgb', 'uint8', 'uint16', 'float32'] },
      color: optionalText('Background hex for RGB'),
      value: { type: 'number' },
      transparent: { type: 'boolean' },
    },
    ['width', 'height'],
  ),
  matrix: {
    type: 'boolean',
    description:
      'Read the supplied bytes as a numeric image matrix. No header. Columns are separated by commas or spaces.',
  },
  develop: obj({
    output: {
      enum: ['srgb16', 'srgb8', 'linear', 'sensor'],
      description: 'Develop to 16-bit sRGB by default. Sensor retains the unadjusted visible mosaic.',
    },
    scale: { enum: ['auto', 'half', 'full'] },
    balance: { enum: ['camera', 'auto', 'daylight', 'custom'] },
    demosaic: { enum: ['auto', 'AHD', 'DCB', 'LINEAR', 'VNG', 'PPG', 'DHT'] },
    highlights: { enum: ['Clip', 'Blend', 'ReconstructDefault', 'Ignore'] },
    noise: { enum: ['Off', 'Light', 'Full'] },
    red: { type: 'number', minimum: 0.1, maximum: 8 },
    blue: { type: 'number', minimum: 0.1, maximum: 8 },
    exposure: { type: 'number', minimum: -2, maximum: 3 },
    preserve: { type: 'number', minimum: 0, maximum: 1 },
    median: { type: 'integer', minimum: 0, maximum: 4 },
    denoise: { type: 'number', minimum: 0, maximum: 1000 },
    ...Object.fromEntries(
      ['temperature', 'tint', 'contrast', 'shadows', 'lights', 'saturation'].map((k) => [
        k,
        { type: 'number', minimum: -100, maximum: 100 },
      ]),
    ),
    bright: { type: 'boolean' },
    rotate: { type: 'boolean' },
    enhance: { type: 'boolean' },
  }),
  raw: obj(
    {
      ...dimensions,
      type: { enum: ['uint8', 'int8', 'uint16', 'int16', 'uint32', 'int32', 'float32', 'float64'] },
      endian: { enum: ['little', 'big'] },
      gap: index,
      offset: index,
      rgb: { type: 'boolean' },
      flip: { type: 'boolean' },
      interleaved: { type: 'boolean' },
      window: obj(
        {
          format: { enum: ['TIFF', 'BigTIFF', 'ImageJ TIFF', 'OME-TIFF', 'MRC', 'OME-Zarr', 'Zarr'] },
          series: index,
          level: { type: 'integer', minimum: 1, maximum: 32 },
          fullSize: obj({ x: { type: 'integer', minimum: 1 }, y: { type: 'integer', minimum: 1 },z:{type:'integer', minimum:1} }, [
            'x',
            'y',
          ]),
          shape: obj(Object.fromEntries([...'xyztc'].map((k) => [k, { type: 'integer', minimum: 1 }]))),
          ranges: obj(Object.fromEntries([...'xyztc'].map((k) => [k, { ...list(index, 3), minItems: 3 }]))),
          names: list({ type: 'string', maxLength: 80 }, 96),
          calibration: obj({
            pixel_width: { type: 'number' },
            pixel_height: { type: 'number' },
            pixel_depth: { type: 'number' },
            unit: { type: 'string' },
            frame_interval: { type: 'number' },
            time_unit: { type: 'string' },
          }),
          store: obj({
            version: {type:'integer',minimum:2,maximum:3},
            axes:{type:'string',minLength:2,maxLength:5},
            chunks:list({type:'integer',minimum:1},5),
            shard:list({type:'integer',minimum:1},5),
            origin:obj(Object.fromEntries([...'xyzt'].map(k=>[k,{type:'number'}]))),
            read:index, filled:index,
            display:list(obj({color:{type:'string',minLength:6,maxLength:6},visible:{type:'boolean'},inverted:{type:'boolean'},low:{type:'number'},high:{type:'number'}}),96),
          },['version','axes','chunks']),
          codecs: list({type:'string',maxLength:32},10),
          sampleBits:{type:'integer',minimum:1,maximum:15},
          palette16:{type:'string',maxLength:3072},
          inverted: { type: 'boolean' },
          magnitude: { type: 'boolean' },
        },
        ['format', 'shape', 'ranges'],
      ),
      order: {
        enum: ['CZT', 'CTZ', 'ZCT', 'ZTC', 'TCZ', 'TZC'],
        description: 'Planes from fastest to slowest axis. Interleaved places channels together per pixel.',
      },
    },
    ['width', 'height'],
  ),
  name: optionalText('Filename including suffix for uploaded bytes. Never a path.'),
  bytes: optionalText('Base64 image bytes, not a URL. Up to 64 MiB combined.'),
  bracket: {
    type: 'number',
    minimum: -12,
    maximum: 12,
    description:
      'For the hdr example only. Simulate a 16-bit sRGB exposure at this EV offset. Omit for the original linear 32-bit target.',
  },
  sample: {
    enum: ['spots', 'stack', 'timelapse', 'rgb', 'volume', 'camera', 'hdr', 'spectra', 'motion', 'cutouts'],
    description: 'Use a synthetic example instead of uploaded bytes.',
  },
  part: {
    ...index,
    description:
      'Select an individual PSD or OpenRaster layer as the source for measurements instead of the merged pixels. Bottom layer is zero.',
  },
  series: index,
  level: index,
})
const pointList = list({ type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 }, 12000)
const roi = obj(
  {
    type: { enum: ['rect', 'oval', 'line', 'point', 'polygon', 'freehand', 'polyline', 'mask'] },
    name: { type: 'string' },
    ...Object.fromEntries(
      ['x', 'y', 'w', 'h', 'x1', 'y1', 'x2', 'y2', 'width'].map((k) => [k, { type: 'number' }]),
    ),
    points: pointList,
    rle: {
      ...list(index, 180000),
      description: 'Flattened mask counts starting with background. Must sum to w × h.',
    },
    color: { type: 'string', pattern: '^#[a-fA-F0-9]{6}$' },
    group: { type: 'integer', minimum: 0, maximum: 255 },
    axes: {
      type: 'string',
      pattern: '^c?z?t?$',
      description: 'Position axes bound to this ROI. Empty applies to all planes.',
    },
    position: obj({ t: index, z: index, c: index }),
  },
  ['type'],
)
const palette = {
  ...obj({
    name: { type: 'string', minLength: 1, maxLength: 72 },
    colors: { ...list({ type: 'string', pattern: '^#[a-fA-F0-9]{6}$' }, 256), minItems: 2 },
    positions: { ...list({ type: 'number', minimum: 0, maximum: 1 }, 256), minItems: 2 },
    mode: { enum: ['rgb', 'linear', 'oklab', 'steps'] },
    bytes: {
      type: 'string',
      maxLength: 90000,
      description: 'Base64 LUT (64 KiB max). Supply instead of colors, positions and mode.',
    },
  }),
  description:
    'Custom display LUT. Supply colors with optional strictly increasing positions from 0 to 1, or bytes. The default ramp interpolates evenly in sRGB. Use mode steps for the nearest stop. Omit lut.',
}
const display = obj({
  mode: { enum: ['composite', 'single', 'grayscale'] },
  channels: list(
    obj({
      name: { type: 'string' },
      lut: { type: 'string' },
      palette,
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
  regionIndex: {
    ...index,
    description: 'Use a region generated by an earlier operation, by zero-based index.',
  },
  image: {
    ...index,
    description: 'Select an open image by zero-based index. Newly generated images append to the list.',
  },
  roi: {
    anyOf: [roi, { type: 'null' }],
    description: 'Selection in pixels. Rect/oval use x,y,w,h. Line uses x1,y1,x2,y2. Others use points.',
  },
  rois: list(
    { anyOf: [roi, obj({ regionIndex: index, name: { type: 'string' } }, ['regionIndex'])] },
    1000,
  ),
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
const sequence = obj({
  axis: { enum: ['t', 'z', 'c'], description: 'Time, slices or channels. Other positions stay fixed.' },
  first: { ...index, description: 'First zero-based index, default 0.' },
  last: { ...index, description: 'Inclusive zero-based endpoint, default end.' },
  step: { type: 'integer', minimum: 1 },
  fps: { type: 'number', minimum: 0.1, maximum: 50 },
  repeat: { type: 'boolean' },
  reverse: { type: 'boolean' },
  merge: { type: 'boolean', description: 'Append the selected channels as one composite.' },
  mono: { type: 'boolean' },
  columns: { ...index, description: '0 for automatic.' },
  width: { ...index, description: 'Frame width in pixels, 0 to keep original.' },
  labels: { enum: ['none', 'margin', 'overlay'] },
  gap: index,
  fontSize: { type: 'integer', minimum: 6, maximum: 360 },
  background: optionalText('Hex background color'),
  units: { type: 'boolean' },
  timeOrigin: { type: 'number' },
  zOrigin: { type: 'number' },
  prefix: optionalText('Label prefix'),
})
const fraction = { type: 'number', minimum: 0, maximum: 1 }
const degrees = { type: 'number', minimum: -360, maximum: 360 }
const volume = obj({
  view: { const: '3d', description: 'Use view 3d when storing a 3D view as recipe.presentation.' },
  mode: { enum: ['volume', 'maximum', 'surface', 'depth', 'slice', 'ortho'] },
  channel: {
    anyOf: [index, { const: 'display' }],
    description: 'Select a channel or use the visible channels. Surface and depth use one channel.',
  },
  azimuth: degrees,
  elevation: degrees,
  roll: degrees,
  zoom: { type: 'number', minimum: 0.2, maximum: 6 },
  zScale: {
    type: 'number',
    minimum: 0.01,
    maximum: 100,
    description: 'Visual Z exaggeration only. Mesh coordinates always use the physical voxel spacing.',
  },
  cutoff: {
    ...fraction,
    description: 'Fraction of display range at which rendering starts. A surface defaults to 0.35.',
  },
  threshold: {
    type: 'number',
    description: 'For surface mode or mesh export, use this raw lower bound instead of cutoff.',
  },
  density: { type: 'number', minimum: 0.01, maximum: 80 },
  section: {
    ...fraction,
    description: 'Relative position along the viewing direction for oblique slice mode.',
  },
  x: index,
  y: index,
  z: index,
  depthMap: optionalText('Named lookup table for depth coloring.'),
  crosshair: { type: 'boolean' },
  axes: { type: 'boolean' },
  scaleBar: { type: 'boolean' },
  background: optionalText('Hex background color'),
  transparent: { type: 'boolean' },
  color: optionalText('Hex surface color'),
  lighting: fraction,
  fit: {
    type: 'boolean',
    description: 'Fit to the projected dimensions, false keeps the same square frame at every angle.',
  },
  height: {
    type: 'integer',
    minimum: 96,
    maximum: 4096,
    description: 'Size of the longer edge in pixels.',
  },
  clipFront: fraction,
  clipBack: fraction,
  depthFade: fraction,
  interpolation: { enum: ['linear', 'nearest'] },
  minSize: { type: 'integer', minimum: 1, maximum: 80000000 },
  edges: { type: 'boolean', description: 'Exclude foreground objects touching the image boundary.' },
  largest: { type: 'boolean' },
  connectivity: { enum: [6, 18, 26] },
})
const orbit = {
  ...obj({
    axis: { enum: ['azimuth', 'elevation', 'roll'] },
    turn: { type: 'number', minimum: -360, maximum: 360 },
    frames: { type: 'integer', minimum: 2, maximum: 120 },
    size: { type: 'integer', minimum: 96, maximum: 1536 },
    fps: { type: 'number', minimum: 0.1, maximum: 50 },
    repeat: { type: 'boolean' },
    columns: { type: 'integer', minimum: 1, maximum: 12 },
    gap: { type: 'integer', minimum: 0, maximum: 160 },
    labels: { type: 'boolean' },
  }),
  description:
    'Orbit a volume in a fixed square frame. With export sheet (up to 48 views), frames, apng, gif or webp. Full turns avoid repeated end frames.',
}
const layerSchema = obj(
  {
    kind: { enum: ['adjust', 'paint', 'image', 'fill', 'opacity', 'transform', 'warp', 'repair'] },
    name: { type: 'string', maxLength: 100 },
    visible: { type: 'boolean' },
    clip: { type: 'boolean', description: 'Protect existing transparency.' },
    retain: type('boolean', 'On opacity layers, keep the masked area instead of erasing it.'),
    behind: { type: 'boolean', description: 'Place an image or fill underneath the composite.' },
    blend: optionalText('Blend mode, default normal. See science_catalog area layers.'),
    opacity: { type: 'number', minimum: 0, maximum: 1 },
    effect: optionalText('Adjustment ID from science_catalog area layers.'),
    params: type(
      'object',
      'Adjustment or warp controls. For warp use method perspective, mesh, pins or liquify. See science_catalog area layers, id warp.',
    ),
    mask: type(
      'object',
      'A saved area, luminance/color range, painted mask or gradient. See science_catalog area layers.',
    ),
    masks: list(
      type(
        'object',
        'Additional live mask with combine, kind and fields from science_catalog area layers id mask.',
      ),
      7,
    ),
    strokes: list(
      type(
        'object',
        'A stroke with points, mode, color, flow, hardness, radius and optional sample or strength.',
      ),
      600,
    ),
    source: { ...index, description: 'Index of another image for kind image.' },
    part: { ...index, description: 'Layer index inside a PSD or ORA source, bottom is zero.' },
    usePartMask: type('boolean', 'Apply the embedded PSD pixel mask if present.'),
    transform: type('object', 'Image geometry in pixels, rotation in degrees.'),
    position: state.position,
    gradient: {
      enum: ['solid', 'linear', 'reflected', 'radial', 'ellipse', 'diamond', 'square', 'conic', 'spiral'],
    },
    aspect: { type: 'number' },
    turns: { type: 'number' },
    offset: { type: 'number' },
    repeat: { enum: ['pad', 'repeat', 'mirror'] },
    mode: { enum: ['rgb', 'linear', 'oklab', 'steps'] },
    stops: {
      type: 'array',
      minItems: 2,
      maxItems: 32,
      items: {
        type: 'array',
        minItems: 2,
        maxItems: 3,
        items: { anyOf: [{ type: 'number' }, { type: 'string' }] },
      },
      description: '[position, #rrggbb, optional opacity] stops ordered from 0 to 1.',
    },
    pattern: optionalText('Repeated motif from science_catalog area layers id fill.'),
    patternColor: optionalText('Ink color #rrggbb'),
    period: { type: 'number' },
    weight: { type: 'number' },
    rotation: { type: 'number' },
    ink: { type: 'number' },
    paper: { type: 'number' },
    color: optionalText('Hex fill color'),
    endColor: optionalText('Gradient end color'),
    cx: { type: 'number' },
    cy: { type: 'number' },
    angle: { type: 'number' },
    span: { type: 'number' },
  },
  ['kind'],
)
const layers = {
  ...list(layerSchema, 48),
  description:
    'Non-destructive display layers in back-to-front order. Rendered in PNG views and sequences. Measurements and raw TIFF data exclude layers.',
}
const tone = obj({
  transfer: { enum: ['Auto', 'sRGB', 'Linear'] },
  curve: { enum: ['Photographic', 'Filmic', 'Soft shoulder', 'Logarithmic', 'Asinh', 'Linear'] },
  ...Object.fromEntries(
    [
      'exposure',
      'white',
      'compression',
      'local',
      'detail',
      'radius',
      'edge',
      'shadows',
      'lights',
      'contrast',
      'color',
      'vibrance',
      'warmth',
      'tint',
      'gamma',
    ].map((k) => [k, { type: 'number' }]),
  ),
})
export const recipe = obj({
  tone: {
    ...tone,
    description:
      'Display tone curve before layers for a grayscale or RGB image. See science_catalog area images, tone. Does not alter measurements or TIFF data. To make a new toned image use light.tonemap.',
  },
  layers,
  hideBase: type(
    'boolean',
    'Hide the source display under the layer stack. Measurements still use source pixels.',
  ),
  presentation: {
    anyOf: [sequence, { ...volume, required: ['view'] }],
    description:
      'An editable channel, time or Z grid, or a calibrated 3D stack view with view set to 3d. Applies on placement and PNG export. Raw data and single-plane previews are unaffected.',
  },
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
        seed: {
          ...index,
          maximum: 2147483647,
          description: 'Seeded operations default to 42 for reproducible replay.',
        },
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
    'Search graph, statistics, image commands and display layers. Use area layers to discover image adjustments, warp, brush, transform and mask settings. Pass id to get required columns, settings, model equations, limits and defaults.',
    {
      area: { enum: ['analysis', 'images', 'layers'] },
      query: { type: 'string', maxLength: 120 },
      category: optionalText(
        'Exact category from the categories list. Combine with query for a narrower search.',
      ),
      id: { type: 'string', maxLength: 120 },
      offset: index,
      limit: { type: 'integer', minimum: 1, maximum: 100 },
    },
    ['area'],
  ),
  def(
    'analysis_guide',
    'Explore graphs and tests by question and study design. Start without arguments for goals. Give goal for its questions, then goal and question for method IDs, assumptions and table-width checks. Use method for related questions. A supplied table stays local. No calculation or significance screening.',
    {
      goal: { type: 'string', enum: AnalysisGuide.paths.map((p) => p.id) },
      question: optionalText('Question ID within a goal.'),
      method: optionalText('Find questions for a specific method.'),
      table: worksheet,
    },
  ),
  def(
    'analysis_example',
    'Get a deterministic synthetic worksheet for an analysis or graph. The output table is ready for analyze_data.',
    { method: { type: 'string' } },
    ['method'],
  ),
  def(
    'image_example',
    'Get a runnable example with synthetic sources and editable steps. Use an image operation ID such as scan.kinetics, or prefix a layer effect with effect: as in effect:shadow. Send the returned sources and recipe directly to process_image to preview it. No project is created.',
    { id: { type: 'string', minLength: 1, maxLength: 120 } },
    ['id'],
  ),
  def(
    'read_worksheet',
    'Read pasted text, XLS, XLSX or PZFX tables or compressed data projects. Use listOnly to inspect sheets, graphs, layouts and analysis proposals. Set includeResults for saved views and records to the zero-based analysis indices for saved parameters and values. Use sheet for one table or indices for several. Exclusions are blank by default. No saved commands run.',
    {
      format: { enum: ['csv', 'tsv', 'semicolon', 'auto', 'xlsx', 'xls', 'pzfx', 'prism', 'prismt'] },
      sheet: index,
      indices: list(index, 120),
      all: { type: 'boolean' },
      listOnly: { type: 'boolean' },
      includeExcluded: { type: 'boolean' },
      includeResults: { type: 'boolean' },
      records: list(index, 24),
      skipEmpty: { type: 'boolean' },
      layout: {
        enum: ['wide', 'long'],
        description:
          'Long table layout gives a row per nonempty measurement with replicate and source row.',
      },
      text: { type: 'string' },
      bytes: optionalText('Base64 workbook bytes.'),
    },
    ['format'],
  ),
  def(
    'write_workbook',
    'Return XLSX or PZFX tables as an embedded resource. PZFX layouts can be set for each table. Result values are exported as data.',
    {
      format: { enum: ['xlsx', 'pzfx'] },
      tables: list(
        obj(
          { name: optionalText('Worksheet title'), ...worksheet.properties, ...prismLayout },
          worksheet.required,
        ),
        120,
      ),
      ...prismLayout,
    },
    ['tables', 'format'],
  ),
  def(
    'analyze_data',
    'Run a named local analysis or graph. Supply table unless the method has settingsOnly. Returns result tables, editable plot data, warnings and method versions. Use science_catalog with the exact id for options and design.',
    {
      method: { type: 'string' },
      table: worksheet,
      options: type(
        'object',
        'Use columns to select an ordered list of column names or zero-based indices. For methods with facets, use facet.by with one grouping column for wrapped panels or two for a grid. Use settings for this method only.',
      ),
      includePlots: { type: 'boolean', description: 'Include numeric plot specifications, default true.' },
    },
    ['method'],
  ),
  def(
    'read_regions',
    'Read a .roi file or a ZIP of saved regions. Optionally provide image shape for bounds and legacy stack positions. Use returned regions as recipe.rois, or in one processing step.',
    {
      name: optionalText('Original filename.'),
      bytes: optionalText('Base64 region file, up to 4 MB.'),
      shape: obj({ x: index, y: index, c: index, z: index, t: index }),
    },
    ['bytes'],
  ),
  def(
    'batch_images',
    'Apply one Image Lab recipe independently to up to 200 sets of files or examples. Pools matching tables with file and group identifiers and returns a per-job log. Request an optional ZIP with CSV, recipe and processed files. Only supplied images are used.',
    {
      jobs: list(
        obj(
          {
            label: optionalText('Source identifier'),
            group: optionalText('Group identifier'),
            sources: list(sourceImage, 12),
          },
          ['sources'],
        ),
        200,
      ),
      recipe,
      recording,
      checkRecording,
      includeReadings: type(
        'boolean',
        'With a recording, add a separate Recorder readings worksheet for the numeric queries that guided each run. Applies only when running the batch.',
      ),
      measure: {
        type: 'boolean',
        description: 'Append a final measurement of the selection or current plane.',
      },
      assets: { enum: ['none', 'png', 'tiff', 'rois', 'frames'] },
      includeArchive: {
        type: 'boolean',
        description: 'Return a ZIP as an embedded resource. Defaults on when assets are requested.',
      },
      includeTables: {
        type: 'boolean',
        description: 'Return pooled rows in JSON. Set false for summary only.',
      },
      continueOnError: {
        type: 'boolean',
        description: 'Default true. Failed inputs are listed in the report and excluded from pooled data.',
      },
    },
    ['jobs'],
  ),
  def(
    'inspect_pdf',
    'Inspect local PDF pages without importing artwork. Returns page numbers, upright size in points, rotation, object and annotation counts. Defaults to the first 24 pages. Use import_pdf to convert chosen pages.',
    {
      name: optionalText('Original PDF filename'),
      bytes: optionalText('Base64 PDF up to 64 MiB'),
      pages: { type: 'array', items: { type: 'integer', minimum: 1 }, maxItems: 64 },
    },
    ['name', 'bytes'],
  ),
  def(
    'inspect_slides',
    'Read slide numbers, names and visibility from a local PPTX file without importing layers. Use import_slides to place specific slides on artboards.',
    {
      name: optionalText('Original filename ending in .pptx'),
      bytes: optionalText('Base64 PPTX presentation up to 64 MiB'),
    },
    ['name', 'bytes'],
  ),
  def(
    'inspect_layered_file',
    'Inspect PSD or OpenRaster bytes. Returns layer names, bounds, opacity, mask and blend settings. For supported files, use the returned recipe with process_image or edit_image and the original file as the sole source to edit individual layers.',
    {
      name: optionalText('Original filename ending in .psd or .ora'),
      bytes: optionalText('Base64 file content up to 64 MiB'),
    },
    ['name', 'bytes'],
  ),
  def(
    'image_macro',
    'Translate .ijm recorder statements to editable Image Lab steps (source), record a supported recipe as .ijm text (recipe), or search supported commands and examples (query). For pixels, results or Overlay queries supply sources and optional baseRecipe in place of image. Recorded Overlay indices start at zero. Check reads before applying the recipe. The built-in reader may preview preceding steps on a private copy. No scripts run. Pass the resulting recipe to process_image, batch_images or edit_image.',
    {
      source: {
        type: 'string',
        minLength: 1,
        maxLength: 65536,
        description:
          'Recorded .ijm commands with optional numeric and text constants or bounded integer for loops.',
      },
      entry: {
        ...index,
        maximum: 63,
        description: 'Choose one named recording by zero-based index. Default 0.',
      },
      inputs: {
        type: 'object',
        additionalProperties: {
          anyOf: [{ type: 'number' }, { type: 'string', maxLength: 512 }, { type: 'boolean' }],
        },
        description:
          'Optional overrides by fields[].key. Leave empty to preview defaults. Only local number, text, choice and checkbox fields can be translated.',
      },
      review: {
        type: 'boolean',
        description:
          'Return available entries, fields and an issue if a recording or choice needs revision. An issue never includes an applicable recipe.',
      },
      image: {
        type: 'object',
        description:
          'For metadata reads use the active process_image images[image] description. The translator reads numeric metadata from shape {x,y,c,z,t}, display (zero-based c,z,t,mode and channels), calibration and rgb. Supply region for active vector geometry and regions for saved selections in pixel coordinates. No image bytes are needed. Re-translate after image or region changes.',
        properties: {
          shape: obj({ x: index, y: index, c: index, z: index, t: index }),
          display: { type: 'object' },
          calibration: state.calibration,
          rgb: { type: 'boolean' },
          region: state.roi,
          regions: list(roi, 1000),
          regionCount: index,
        },
      },
      sources: {
        ...list(sourceImage, 12),
        minItems: 1,
        description:
          'Local input images for recorder queries such as getStatistics, getPixel, getHistogram, getProfile and getResult. Use instead of image. Review reads for one-based c,z,t, source lines and resolved values.',
      },
      baseRecipe: {
        ...recipe,
        description:
          'Optional current Image Lab settings and steps to apply to sources before translating. The returned recipe contains the new steps only.',
      },
      preferFiji: {
        type: 'boolean',
        description:
          'Choose the built-in classic filters for matching commands. Both modes run within Cellfolio.',
      },
      recipe,
      query: { type: 'string', maxLength: 120 },
      limit: { type: 'integer', minimum: 1, maximum: 100 },
      offset: index,
    },
  ),
  def(
    'color_lut',
    'Import, sample, derive or export an RGB color lookup table. Call with no fields for the guide. Choose one of look, layers or infer. Use the returned layer in recipe.layers. Ranges for RGB samples use 0–1 by default.',
    {
      look: {
        anyOf: [
          optionalText('Built-in look name'),
          type(
            'object',
            'Packed color table or {format, text or bytes, name?, depth?}. The 3dl bit depth is optional.',
          ),
        ],
      },
      layers: list(layerSchema, 48),
      infer: list(
        obj(
          {
            name: optionalText('File name'),
            bytes: optionalText('Base64 PNG, WebP or JPEG. Supply original first, matching grade second.'),
          },
          ['bytes'],
        ),
        2,
      ),
      samples: list({ ...list({ type: 'number' }, 3), minItems: 3 }, 4096),
      name: optionalText('Table name for derived looks'),
      size: {
        type: 'integer',
        minimum: 2,
        maximum: 65,
        description: 'Grid edge. For 3dl choose 5, 9, 17, 33 or 65. For Hald PNG use the square of 2–8.',
      },
      smoothing: { type: 'number', minimum: 0, maximum: 4 },
      interpolation: { enum: ['Tetrahedral', 'Trilinear', 'Nearest'] },
      export: { enum: ['cube', '3dl', 'hald'] },
      includeLook: {
        type: 'boolean',
        description: 'Include the packed layer. True by default except on export.',
      },
    },
  ),
  def(
    'image_palette',
    'Create, inspect, import or export a channel color map. Specify one named LUT or a palette. Returns editable stops, the 256 sampled colors and a .lut file. Put the palette in recipe.display.channels[i].palette using single or composite display.',
    { lut: optionalText('Built-in color map name from science_catalog.'), palette },
    [],
  ),
  def(
    'process_image',
    'Run a non-destructive local image recipe on supplied bytes or examples. Intensity measurements use pixel data before display adjustments. Returns tables, linked profile plots and an optional PNG view. Use science_catalog for settings. All filters run inside Cellfolio. Check numerical results before reusing a validated workflow.',
    {
      sources: list(sourceImage, 12),
      recipe,
      recording,
      checkRecording,
      probe: pointList,
      thumbnails: {
        ...list({ anyOf: [index, obj({ image: index, t: index, z: index })] }, 24),
        description:
          'Preview open images or selected slices and frames for alignment. Use zero-based indices or objects with image, t and z. Missing fields use the active image or position. maxSide ≤ 1024.',
      },
      sequence,
      volume,
      orbit,
      maxSide: { type: 'integer', minimum: 64, maximum: 8192 },
      thresholdPreview: { type: 'boolean' },
      showMask: { ...index, description: 'Preview this layer mask (zero based).' },
      maskView: {
        enum: ['mask', 'overlay', 'outline', 'cutout', 'white', 'black'],
        description: 'Preview style for showMask.',
      },
      maskRegion: type(
        'boolean',
        'With showMask, return a selection as maskRegion. To measure it set recipe.roi to that returned value.',
      ),
      maskLevel: {
        type: 'integer',
        minimum: 1,
        maximum: 255,
        description: 'Mask coverage threshold to create a selection, default 128.',
      },
      effectSheet: {
        ...obj({
          effects: list(
            {
              anyOf: [
                { type: 'string' },
                obj({ id: { type: 'string' }, params: { type: 'object' } }, ['id']),
              ],
            },
            140,
          ),
          width: { type: 'integer', minimum: 72, maximum: 320 },
          columns: { type: 'integer', minimum: 1, maximum: 14 },
          labels: { type: 'boolean' },
        }),
        description:
          'Preview display adjustments as a labeled contact sheet. Use an array of IDs or {id,params}. Defaults to all adjustments on a small copy. The recipe stays unchanged.',
      },
      showFreeze: { ...index, description: 'Preview protected areas in a liquify layer (zero based).' },
      returnPreview: { type: 'boolean' },
      includeRegions: { type: 'boolean' },
      separateAnnotations: {
        type: 'string',
        maxLength: 2048,
        description: 'Preview an image with chosen annotations separated. Returns annotationLayers.items in pixel coordinates and a Hide step for the original drawing. Use an empty string for visible drawings, last, or one-based numbers such as 1,3-4. Use edit_image with annotationLayers to place them.',
      },
      includeOverlays: type(
        'boolean',
        'Return overlayItems with names, visibility, coordinates and one-based numbers for overlay.edit. Up to 500 items and 60,000 contour points. See overlay.annotate overlayGuide.',
      ),
      includeMarks: type(
        'boolean',
        'Return the calibrated measurement and counter marks on the active image. See measure.mark markGuide for the coordinate format.',
      ),
      includeScan: type(
        'boolean',
        'Return the latest scan.profile or scan.kinetics matrix and coordinates. See scanGuide for base64 layout, plane indices, calibration and trace anchors.',
      ),
      includeTracks: type(
        'boolean',
        'Return the spot and track model with coordinates, IDs and lineage links. Use with tracking.edit_model. See editGuide for changes.',
      ),
      export: {
        enum: [
          'preview',
          'png',
          'psd',
          'ora',
          'tiff',
          'mrc',
          'mrc_stack',
          'zarr',
          'zarr2',
          'zarr_pyramid',
          'exr',
          'hdr',
          'imagej',
          'lut',
          'volume',
          'classifier',
          'classifier3d',
          'counter_xml',
          'marks_json',
          'trackmate',
          'tracks_csv',
          'track_features',
          'tile_config',
          'warp',
          'warp_inverse',
          'warp_raw',
          'obj',
          'ply',
          'stl',
          'raw',
          'matrix',
          'roi',
          'rois',
          'regions',
          'sheet',
          'frames',
          'gif',
          'apng',
          'webp',
        ],
        description:
          'psd and ora export the current display plane, including visible layers and masks. Layer files can reveal covered content. Backdrop-dependent edits are rasterized. counter_xml exports counter point marks and marks_json includes all measurements. classifier and classifier3d export a portable .cftrain feature set for segment.restore_training. trackmate exports model XML for image.tif, tracks_csv exports calibrated spots and track_features exports a ZIP of spot, link and trajectory statistics. tile_config exports Fiji tile positions. warp, warp_inverse and warp_raw export the stored bUnwarpJ transform. volume renders a 3D preview. Use volume for view options. obj, ply and stl export a calibrated closed surface with its measurements. lut exports the selected channel color map before inversion or gamma. matrix exports one numeric plane in TSV. raw exports the full stack with metadata in a ZIP. exr and hdr export the current Z/T plane in linear light before display edits. Input floats retain their values, unsigned RGB uses inverse sRGB, unsigned gray is normalized as linear. EXR preserves more precision and transparency. tiff exports OME-TIFF. zarr exports a complete OME-Zarr 0.5 ZIP, zarr2 uses 0.4. zarr_pyramid includes averaged XY overviews and retains original samples at level zero. mrc exports the current channel and frame as a calibrated XYZ map with zero origin. mrc_stack writes that channel across all 3D frames. imagej exports a Fiji hyperstack with calibration and regions. roi exports the active selection, rois a Fiji ROI Manager ZIP, regions a Cellfolio JSON list. Use sequence with sheet for a PNG panel grid, frames for a PNG ZIP, or gif, webp or apng for animation.',
      },
    },
    ['sources'],
  ),
]

export async function scienceCall(service, name, args) {
  if (name === 'analysis_guide') {
    const { methods } = await service.run('catalog')
    const summary = args.table == null ? null : AnalysisGuide.profile(ScienceData.table(args.table, true))
    return AnalysisGuide.guide(methods, args, summary)
  }
  if (name === 'science_catalog') {
    if (args.area === 'layers') {
      const cat = (await service.run('image_catalog')).layers
      if (args.id === 'mask') return cat.mask
      if (args.id === 'selection') return cat.mask.selection
      if (args.id === 'repair') return cat.repair
      if (args.id === 'fill') return cat.fill
      if (args.id === 'warp') return cat.warp
      if (args.id) {
        const effect = cat.effects.find((v) => v.id === args.id)
        if (!effect) throw Error('Choose a layer effect ID from science_catalog.')
        return {
          effect,
          ...(args.id === 'color_lut' ? { guide: cat.colorTable } : {}),
          layer: {
            kind: 'adjust',
            effect: args.id,
            params: Object.fromEntries(effect.controls.map((p) => [p.key, p.default])),
          },
        }
      }
      const { effects: adjustments, ...settings } = cat
      const effects = [
        ...adjustments,
        {
          id: 'repair',
          name: 'Inpainting, retouching and seamless patches',
          section: 'Retouch',
          keywords: settings.repair.methods,
        },
        {
          id: 'selection',
          name: 'Selection brush, graph cut and magnetic lasso',
          section: 'Masks',
          keywords: ['wand', 'mask', 'foreground', 'region', ...settings.mask.selection.methods],
        },
        {
          id: 'fill',
          name: 'Color fills, gradients and patterns',
          section: 'Fills',
          keywords: [...settings.fill.gradient, ...settings.fill.pattern],
        },
        {
          id: 'mask',
          name: 'Live masks and compound masks',
          section: 'Masks',
          keywords: settings.mask.kind,
        },
        {
          id: 'warp',
          name: 'Warp, perspective, mesh, pins & liquify',
          section: 'Distort',
          keywords: settings.warp.brushes,
        },
      ]
      const matches = ScienceData.findTools(
        args.category ? effects.filter((v) => v.section === args.category) : effects,
        args.query || '',
      )
      const { offset = 0, limit = 40 } = args
      if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 100)
        throw Error('Check offset and limit.')
      return {
        ...settings,
        total: matches.length,
        available: effects.length,
        next: offset + limit < matches.length ? offset + limit : null,
        categories: [...new Set(effects.map((e) => e.section))].map((name) => ({
          name,
          count: effects.filter((v) => v.section === name).length,
        })),
        commands: matches
          .slice(offset, offset + limit)
          .map(({ id, name, section }) => ({ id, name, category: section })),
        layer: layerSchema,
        usage:
          'Set recipe.layers on a new image. On edit_image or read_image, layers replaces just the display layers. An opacity layer removes coverage under its mask. clip protects existing alpha.',
        stroke: {
          mode: 'paint',
          points: [
            [20, 10],
            [45, 60],
          ],
          color: '#3733AA',
          radius: 8,
          hardness: 0.9,
          flow: 1,
          strength: 0.6,
          sample: [30, 20],
        },
        transform: {
          x: 10,
          y: 15,
          width: 300,
          height: 200,
          angle: 18,
          skew: 0,
          flipX: false,
          flipY: false,
          interpolation: 'Cubic / Linear / Nearest',
          fit: 'actual / contain / cover / stretch when width and height are omitted',
        },
        examples: [
          {
            kind: 'adjust',
            effect: 'levels',
            params: { low: 20, high: 230 },
            mask: { kind: 'saved', index: 0, feather: 4 },
          },
          { kind: 'image', source: 1, transform: { fit: 'contain' }, blend: 'screen' },
          {
            kind: 'paint',
            strokes: [
              {
                mode: 'clone',
                radius: 12,
                points: [
                  [60, 70],
                  [80, 90],
                ],
                sample: [30, 20],
              },
            ],
          },
        ],
      }
    }
    if (!['analysis', 'images'].includes(args.area)) throw Error('Choose analysis, images or layers.')
    const images = args.area === 'images',
      catalog = await service.run(images ? 'image_catalog' : 'catalog')
    const all = images ? catalog.commands : catalog.methods
    if (args.id) {
      const command = all.find((m) => m.id === args.id || (images && m.shortId === args.id))
      if (!command) throw Error('Unknown command. Search without an id for a list.')
      if (images)
        return {
          command: command.id === args.id ? command : { ...command, id: args.id },
          scopes: catalog.scopes,
          fiji: catalog.fiji,
          luts: catalog.luts,
          formats: catalog.formats,
          pixelTypes: catalog.pixelTypes,
          canvasTypes: catalog.canvasTypes,
          camera: catalog.camera,
          tone: catalog.tone,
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
        ...(command.id === 'xy'
          ? {
              panelExample: {
                method: 'xy',
                table: catalog.panelExample,
                options: { columns: [2, 3, 4], facet: { by: [0, 1] } },
              },
            }
          : {}),
        formatting:
          'Use chart_guide to discover style names and limits. Use analyze_figure to attach results to a project, inspect_chart to review them and chartStyle in edit_figure to change their appearance.',
        ...(controls.worksheetMath || controls.worksheetWhen
          ? { guide: catalog.sheetGuide, functions: catalog.sheetFunctions, windows: catalog.windows }
          : {}),
        ...(controls.formula || controls.plotFormula || controls.curveModels || controls.curveReadings
          ? { functions: catalog.functions, expressionGuide: catalog.expressionGuide }
          : {}),
        ...(controls.curveModels ? { curveGuide: catalog.curveGuide, models: catalog.curveGallery } : {}),
        ...(controls.equation || controls.curveModels
          ? { equations: catalog.equations, parameterOrder: catalog.parameterOrder }
          : {}),
      }
    }
    const category = (m) => m.category || m.section
    const requestedCategory =
      images && typeof args.category === 'string'
        ? args.category.replace(/^ImageJ\//, 'Classic/')
        : args.category
    const categories = [...new Set(all.map(category))].map((name) => ({
      name,
      count: all.filter((m) => category(m) === name).length,
    }))
    const matches = ScienceData.findTools(
      requestedCategory
        ? all.filter((m) => category(m) === requestedCategory || m.section === requestedCategory)
        : all,
      args.query || '',
    )
    const { offset = 0, limit = 40 } = args
    if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 100)
      throw Error('Check offset and limit.')
    return {
      categories,
      total: matches.length,
      available: all.length,
      ...(images
        ? {
            fiji: catalog.fiji,
            camera: catalog.camera,
            tone: catalog.tone,
            ready: all.filter((m) => !m.unavailable).length,
          }
        : {}),
      next: offset + limit < matches.length ? offset + limit : null,
      commands: matches.slice(offset, offset + limit).map((m) => ({
        id: m.id,
        name: m.name || m.title,
        category: m.category || m.section,
        ...(m.source ? { source: m.source } : {}),
        ...(m.facets ? { panels: true } : {}),
        ...(m.unavailable ? { unavailable: m.unavailable } : {}),
        ...(m.requires_roi ? { selection: m.requires_roi } : {}),
      })),
    }
  }
  if (name === 'analysis_example') return service.run('sample', args)
  if (name === 'image_example') return service.run('image_example', args)
  if (name === 'write_workbook') return service.run('workbook', args)
  if (name === 'read_worksheet') return service.run('import', args)
  if (name === 'analyze_data') {
    const { includePlots = true, ...input } = args
    const result = await service.run('analyze', input)
    if (!includePlots) delete result.plots
    return result
  }
  if (name === 'batch_images') {
    for (const k of [
      'measure',
      'includeArchive',
      'includeTables',
      'includeReadings',
      'continueOnError',
      'checkRecording',
    ])
      if (args[k] !== undefined && typeof args[k] !== 'boolean')
        throw Error('Use true or false for ' + k + '.')
    const codec = args.includeArchive || (args.assets && args.assets !== 'none') ? engine.press() : null
    const result = await ImageBatch.run(args, { codec, process: (input) => service.run('image', input) })
    if (args.includeTables === false)
      result.tables = result.tables.map((t) => ({ ...t, rows: t.rows.length }))
    if (result.archive) {
      result.resource = {
        uri: 'cellfolio://export/batch.zip',
        mimeType: 'application/zip',
        blob: codec.base64(result.archive),
      }
      delete result.archive
    }
    return result
  }
  if (name === 'inspect_pdf') {
    const { name: filename, bytes, pages } = args
    return service.run('pdf_document', { file: { name: filename, bytes }, inspect: true, pages })
  }
  if (name === 'inspect_slides') return service.run('slide_document', { file: args, inspect: true })
  if (name === 'inspect_layered_file') return service.run('layer_document', { file: args })
  if (name === 'image_macro') {
    const { offset = 0, limit = 24, ...body } = args
    const data = await service.run('image_macro', body)
    if (data.commands) {
      const size = Math.max(1, Math.min(100, Math.trunc(limit))),
        start = Math.max(0, Math.trunc(offset))
      data.commands = data.commands.slice(start, start + size)
      if (start + size < data.count) data.nextOffset = start + size
    }
    return data
  }
  if (name === 'color_lut') return service.run('color_lut', args)
  if (name === 'image_palette') return service.run('image_palette', args)
  if (name === 'read_regions') return service.run('read_regions', args)
  if (name === 'process_image') return service.run('image', args)
  throw Error('Unknown science tool.')
}
