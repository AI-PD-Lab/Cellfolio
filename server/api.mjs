import releaseInfo from '../package.json' with { type: 'json' }
import { shelfService } from './shelf.mjs'
import { createAssetService } from './assets.mjs'
import { studioService } from './studio.mjs'
// The same service is used by the Site Worker, local HTTP and local MCP.
const str = (description, maxLength = 80) => ({ type: 'string', description, maxLength, minLength: 1 })
const schema = (properties, required = []) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
})
const num = { type: 'number' }
const title = str('Figure title')
const figureId = str('The id returned by create_figure or list_figures')
const step = schema(
  {
    label: str('Label under the icon', 48),
    icon: str('Exact id from search_icons, e.g. tc for a T cell'),
    detail: str('Optional short explanation, omitted in cycle layouts', 64),
  },
  ['label', 'icon'],
)
const normalized = { type: 'number', minimum: 0, maximum: 1 }
const pointList = (minItems, maxItems) => ({
  type: 'array',
  minItems,
  maxItems,
  items: { type: 'array', minItems: 2, maxItems: 2, items: normalized },
  description: 'Pairs of [x, y] fractions within the box, from 0 to 1.',
})
const properties = {
  kind: {
    type: 'string',
    enum: ['path', 'text', 'rect', 'ellipse', 'icon', 'strand', 'chart', 'line', 'leader', 'arrow'],
  },
  x: num,
  y: num,
  w: num,
  h: num,
  key: str('Library icon ID'),
  layerName: str('Layer name', 100),
  tag: {
    type: 'integer',
    minimum: 0,
    maximum: 7,
    description: 'Nonprinting layer color tag. 0 removes the tag.',
  },
  d: str('Vector path data', 1000000),
  matrix: { type: 'array', items: num, minItems: 6, maxItems: 6 },
  evenOdd: { type: 'boolean' },
  cap: { type: 'string', enum: ['round', 'square'] },
  join: { type: 'string', enum: ['round', 'bevel'] },
  chart: schema(
    {
      type: {
        type: 'string',
        enum: ['line', 'scatter', 'bar', 'matrix', 'box', 'strip', 'paired', 'error', 'stacked', 'band'],
      },
      title: { type: 'string', maxLength: 48 },
      y: { type: 'string', maxLength: 32 },
      palette: { type: 'string', enum: ['ocean', 'forest', 'violet', 'ember'] },
      grid: { type: 'boolean' },
      legend: { type: 'boolean' },
      dots: { type: 'boolean' },
      values: { type: 'boolean' },
      colors: { type: 'array', minItems: 4, maxItems: 4, items: str('Hex color', 7) },
      yMin: num,
      yMax: num,
      fontSize: num,
      thickness: num,
      headers: { type: 'array', minItems: 2, maxItems: 13, items: str('Header', 32) },
      rows: {
        type: 'array',
        maxItems: 500,
        items: { type: 'array', minItems: 2, maxItems: 13, items: { anyOf: [num, str('Category', 32)] } },
        description:
          'Rows start with numeric x for line/scatter/band, otherwise a name. Numeric columns follow. Band uses estimate, lower, upper. Error uses estimate, error. Box/strip use individual values. Paired uses 2–4 measurements per ID.',
      },
    },
    ['type', 'title', 'y', 'palette', 'headers', 'rows'],
  ),
  text: str('Text box contents', 4000),
  family: {
    type: 'string',
    enum: ['Arial', 'Helvetica', 'Georgia', 'Times New Roman', 'Verdana', 'Courier New'],
  },
  leading: { type: 'number', minimum: 1, maximum: 2.5 },
  underline: { type: 'boolean' },
  fs: num,
  tracking: num,
  duplex: schema({
    bases: { type: 'array', minItems: 4, maxItems: 4, items: str('Hex color in A,T,C,G order', 7) },
    look: { type: 'string', enum: ['letters', 'tiles', 'beads', 'twist', 'rungs'] },
    sites: { type: 'integer', minimum: 3, maximum: 180 },
    ends: {
      type: 'array',
      minItems: 4,
      maxItems: 4,
      items: { type: 'integer', minimum: 0 },
      description: 'Trim counts at A start, A end, B start, B end for a unit_dna strand.',
    },
    first: str('Color A', 7),
    second: str('Color B', 7),
    weight: num,
    labels: { type: 'boolean' },
    colors: { type: 'boolean' },
    single: { type: 'boolean' },
  }),
  color: str('Hex color, e.g. #285467'),
  weight: num,
  rot: num,
  skew: {
    type: 'number',
    minimum: -55,
    maximum: 55,
    description: 'Horizontal slant in degrees for icons and images.',
  },
  crop: schema(
    {
      shape: { type: 'string', enum: ['rect', 'oval', 'round', 'hex', 'diamond', 'polygon'] },
      x: normalized,
      y: normalized,
      w: normalized,
      h: normalized,
      points: pointList(3, 48),
    },
    ['shape', 'x', 'y', 'w', 'h'],
  ),
  points: pointList(2, 64),
  unit: { type: 'number', minimum: 1, maximum: 1000, description: 'Size in pixels of each repeated icon.' },
  offset: {
    type: 'number',
    minimum: -360,
    maximum: 360,
    description: 'Angle in degrees relative to the brush path.',
  },
  spacing: { type: 'number', minimum: 0.4, maximum: 4 },
  closed: { type: 'boolean' },
  follow: { type: 'boolean' },
  smooth: { type: 'boolean' },
  opacity: num,
  blend: str('Layer blend mode, e.g. multiply, screen or soft-light'),
  blur: num,
  shadow: schema({ x: num, y: num, blur: num, color: str('Shadow hex color'), opacity: normalized }, [
    'x',
    'y',
    'blur',
    'color',
    'opacity',
  ]),
  gradient: schema(
    {
      ramp: { type: 'string', enum: ['linear', 'radial'] },
      fill: str('Start hex color'),
      end: str('End hex color'),
      angle: num,
    },
    ['ramp', 'fill', 'end'],
  ),
  parts: {
    type: 'object',
    description:
      'Complete map of existing icon part overrides, keyed by zero-based shape index. Preserve other entries on changes.',
    additionalProperties: schema({
      name: str('Part label'),
      fill: str('Fill color or none'),
      stroke: str('Border color or none'),
      weight: num,
      dash: { type: 'string', enum: ['solid', 'dots', 'dash'] },
      ramp: { type: 'string', enum: ['linear', 'radial'] },
      end: str('End color'),
      angle: num,
      d: str('Edited curve geometry', 1000000),
      matrix: { type: 'array', items: num, minItems: 6, maxItems: 6 },
      opacity: normalized,
      shade: num,
      saturation: num,
      tint: str('Overlay color'),
      strength: num,
      locked: { type: 'boolean' },
      hidden: { type: 'boolean' },
    }),
  },
  hue: num,
  rx: { type: 'boolean' },
  ry: { type: 'boolean' },
  dashed: { type: 'boolean' },
  bold: { type: 'boolean' },
  italic: { type: 'boolean' },
  hidden: { type: 'boolean' },
  locked: { type: 'boolean' },
  flip: { type: 'boolean' },
  group: str('Shared group ID'),
  stroke: str('Outline hex color'),
  radius: num,
  noFill: { type: 'boolean' },
  flipY: { type: 'boolean' },
  align: { type: 'string', enum: ['start', 'middle', 'end'] },
  bend: { type: 'number', minimum: -1, maximum: 1 },
  tip: { type: 'string', enum: ['open', 'bar', 'double'] },
  brush: { type: 'string', enum: ['helix', 'membrane'] },
}
const objectSpec = schema(properties, ['kind', 'x', 'y', 'w', 'h'])
const objects = {
  type: 'array',
  maxItems: 150,
  items: objectSpec,
  description:
    'Object coordinates start at the box top left. For lines use rx or ry to reverse each axis. Text uses the box center. For a repeating brush use kind strand, a library key (e.g. unit_bilayer), points, unit, spacing (1 for touching icons) and offset (normally 0). Closed paths require at least three points.',
}
const tool = (name, description, inputSchema, readOnlyHint = true) => ({
  name,
  description,
  inputSchema,
  annotations: {
    readOnlyHint,
    destructiveHint: false,
    openWorldHint: false,
    idempotentHint: readOnlyHint,
  },
})
const baseTools = [
  tool(
    'search_icons',
    'Search Cellfolio science artwork. Use the returned ids to build a figure.',
    schema(
      {
        query: str('Biological object, organ, apparatus or category'),
        limit: { type: 'integer', minimum: 1, maximum: 50 },
      },
      ['query'],
    ),
  ),
  tool(
    'list_templates',
    'List editable figure templates with their exact IDs for use in create_figure.',
    schema({}),
  ),
  tool(
    'create_figure',
    'Create a new editable project and return its editor link. Choose a template ID, use 2–8 steps with icon IDs for automatic layout, or supply canvas dimensions and objects for a custom diagram. Objects can also overlay steps. Never replaces existing work.',
    schema(
      {
        name: title,
        template: str('ID from list_templates, e.g. car-t. Use instead of steps.'),
        steps: { type: 'array', items: step, minItems: 2, maxItems: 8 },
        layout: { type: 'string', enum: ['pathway','timeline','vertical','folded','comparison','grid','list','cycle','split','merge'], description:'Use split for one input and several outputs, merge for several inputs and one output. Comparison, grid and list have no arrows.' },
        frame: {type:'string', enum:['tint','none','outline','solid'], description:'Icon backdrop style. Every fill is opaque.'},
        palette: { type: 'string', enum: ['violet', 'teal', 'berry', 'ocean'] },
        width: num,
        height: num,
        objects,
      },
      ['name'],
    ),
    false,
  ),
  tool(
    'list_figures',
    'List saved project snapshots, newest first. Search names, labels and folder paths. Use list_project_folders for folder IDs. Filter by folder (null for unfiled), favorite or an exact tag. Does not read local drafts.',
    schema({
      cursor: str('Continuation token from previous list', 2048),
      trash: { type: 'boolean' },
      search: str('Search words', 300),
      folder: { anyOf: [{ type: 'string' }, { enum: [null] }] },
      recursive: { type: 'boolean' },
      favorite: { type: 'boolean' },
      tag: str('Project label', 36),
    }),
  ),
  tool(
    'get_figure',
    'Read the editable objects in one saved project. Uploaded image bytes are omitted.',
    schema({ id: figureId }, ['id']),
  ),
  tool(
    'revise_figure',
    'Save a separate revised copy. Use get_figure first for object IDs. Supports adding objects, changing individual properties and omitting objects from the copy.',
    schema(
      {
        id: figureId,
        name: title,
        add: objects,
        omit: { type: 'array', items: str('Object ID') },
        changes: {
          type: 'array',
          maxItems: 150,
          items: schema({ id: str('Object ID'), ...properties }, ['id']),
        },
      },
      ['id', 'name'],
    ),
    false,
  ),
]
const keyPattern = /^[0-9]{13}-[a-f0-9-]{36}$/
const ensure = (value, message) => {
  if (!value) throw Error(message)
}
const maxBytes = 8 * 1024 * 1024
export function service(engine, store, origin, science = null) {
  const limit = store?.maxBytes || maxBytes
  const summary = (record) => ({
    id: record.id,
    name: record.doc.name,
    created: record.created,
    source: record.source,
    ...(record.trashedAt ? { trashedAt: record.trashedAt } : {}),
    parent: record.parent,
    count: engine.author?.Artboards?.items(record.doc).length ?? record.doc.things.length,
    ...(record.doc.artboards ? { boardCount: record.doc.artboards.length } : {}),
    url: origin + '/#figure=' + record.id,
  })
  const artwork = createAssetService(engine, store?.assets?.(), limit)
  const shelf = shelfService(engine.author, store, keyPattern)
  const studio = studioService({ engine, science, artwork, shelf, baseTools, save, read, list, manage, summary, objectSpec })
  const tools = baseTools.concat(studio.tools, science?.tools || [])
  async function save(doc, source, parent) {
    doc = engine.validate(doc)
    const record = {
      id: String(9999999999999 - Date.now()).padStart(13, '0') + '-' + crypto.randomUUID(),
      created: new Date().toISOString(),
      source,
      parent,
      doc,
    }
    const meta = summary(record)
    ensure(
      new TextEncoder().encode(JSON.stringify(record)).length <= limit,
      'Project exceeds ' + Math.floor(limit / 1024 / 1024) + ' MiB. Download a local copy instead.',
    )
    await store.write(record, meta)
    return meta
  }
  async function read(id, includeTrash = false) {
    ensure(typeof id === 'string' && keyPattern.test(id), 'Invalid figure ID')
    const record = await store.read(id)
    ensure(record && (includeTrash || !record.trashedAt), 'Figure not found in your projects')
    if (engine.author?.Artboards?.items(record.doc).some(o=>o.wrapRule||o.textPin))
      return { ...record, doc:engine.validate(record.doc) }
    return record
  }
  async function list(cursor, trash = false, filters = {}) {
    const S = engine.author?.ProjectShelf
    const state = shelf ? await shelf.view() : S?.empty()
    const matches = state ? S.matcher(state,filters) : ()=>true
    // A page can contain only discarded items. Continue until a match or the end.
    let page
    do {
      page = await store.list(cursor)
      page.figures = page.figures.filter((r) => Boolean(r.trashedAt) === trash && matches(r))
      if (state) page.figures = S.annotate(state,page.figures)
      cursor = page.cursor
    } while (!page.figures.length && cursor)
    return page
  }
  async function manage(id, input) {
    const { action, name } = input || {}
    ensure(['rename', 'duplicate', 'trash', 'restore'].includes(action), 'Unknown figure action')
    const record = await read(id, action === 'restore')
    if (action === 'restore') {
      ensure(record.trashedAt, 'This figure is already in your workspace')
      delete record.trashedAt
    } else if (action === 'trash') {
      record.trashedAt = new Date().toISOString()
    } else {
      ensure(
        typeof name === 'string' && name.trim() && name.trim().length <= 100,
        'Enter a name of 1–100 characters',
      )
      record.doc.name = name.trim()
      if (action === 'duplicate') return save(record.doc, 'Studio', id)
    }
    const meta = summary(record)
    await store.update(record, meta)
    return meta
  }
  async function execute(name, args = {}) {
    // Earlier integrations can keep calling their saved tool names.
    if (name === 'inspect_affinity') name = 'inspect_af'
    if (name === 'import_affinity') name = 'import_af'
    const definition = tools.find((t) => t.name === name)
    ensure(definition, 'Unknown tool')
    ensure(
      args &&
        typeof args === 'object' &&
        Object.keys(args).every((k) => Object.hasOwn(definition.inputSchema.properties, k)),
      'Unexpected field',
    )
    ensure(
      definition.inputSchema.required.every((k) => args[k] !== undefined),
      'Required field missing',
    )
    if (studio.tools.includes(definition)) return studio.execute(name, args)
    if (science?.tools?.includes(definition)) return science.execute(name, args)
    if (name === 'search_icons') {
      ensure(typeof args.query === 'string' && args.query.trim(), 'A query is required')
      return { icons: engine.search(args.query, args.limit) }
    }
    if (name === 'list_templates') return { templates: engine.templates }
    if (name === 'list_figures') return list(args.cursor, args.trash === true, args)
    if (name === 'get_figure') {
      const r = await read(args.id)
      return {
        ...summary(r),
        width: r.doc.w,
        height: r.doc.h,
        objects: r.doc.things.map(({ src, trace, vector, imageLab, ...o }) => o),
      }
    }
    const cleanAdd = (arr) => {
      ensure(Array.isArray(arr) && arr.length <= 150, 'Supply up to 150 objects')
      return arr.map((o) => {
        ensure(
          o && o.kind !== 'image' && Object.keys(o).every((k) => Object.hasOwn(properties, k)),
          'Unknown object field or unsupported image',
        )
        return { ...o, id: crypto.randomUUID() }
      })
    }
    if (name === 'create_figure') {
      ensure(args.template || args.steps || args.objects?.length, 'Supply a template, steps or objects')
      ensure(!(args.template && args.steps), 'Choose either a template or steps')
      const d = args.template
        ? engine.fromTemplate(args.template, args.name)
        : args.steps
          ? engine.compose(args)
          : { name: args.name, w: args.width ?? 1200, h: args.height ?? 790, things: [] }
      d.things.push(...cleanAdd(args.objects || []))
      return save(d, 'MCP')
    }
    if (name === 'revise_figure') {
      const r = await read(args.id),
        d = structuredClone(r.doc)
      d.name = args.name
      const ids = new Map(d.things.map((o) => [o.id, o]))
      for (const { id, ...fields } of args.changes || []) {
        const o = ids.get(id)
        ensure(
          o && Object.keys(fields).every((k) => Object.hasOwn(properties, k)),
          'Unknown object or property',
        )
        ensure(!fields.kind || fields.kind === o.kind, 'To change kind, omit and add a replacement')
        if ('text' in fields && fields.text !== o.text) {
          delete o.wraps
          delete o.runs
        }
        Object.assign(o, fields)
      }
      const omit = new Set(args.omit || [])
      for (const id of omit) ensure(ids.has(id), 'Unknown object to omit')
      d.things = d.things.filter((o) => !omit.has(o.id)).concat(cleanAdd(args.add || []))
      return save(d, 'MCP', args.id)
    }
  }
  async function rpc(message) {
    const { method, id, params } = message
    const base = { jsonrpc: '2.0', id: id ?? null }
    if (method?.startsWith('notifications/')) return null
    const info = { name: 'cellfolio', version: releaseInfo.version },
      capabilities = { tools: {} }
    if (method === 'server/discover')
      return { ...base, result: { supportedVersions: ['2026-07-28'], capabilities, serverInfo: info } }
    if (method === 'initialize')
      return {
        ...base,
        result: {
          protocolVersion: ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25', '2026-07-28'].includes(
            params?.protocolVersion,
          )
            ? params.protocolVersion
            : '2025-11-25',
          serverInfo: info,
          capabilities,
        },
      }
    if (method === 'ping') return { ...base, result: {} }
    if (method === 'tools/list') return { ...base, result: { tools } }
    if (method !== 'tools/call') return { ...base, error: { code: -32601, message: 'Method not found' } }
    try {
      const data = await execute(params.name, params.arguments)
      const content = []
      if (data.preview?.startsWith('data:image/png;base64,')) {
        content.push({ type: 'image', mimeType: 'image/png', data: data.preview.split(',')[1] })
        delete data.preview
      }
      if (['read_image','process_image'].includes(params.name)&&data.effectSheet?.preview?.startsWith('data:image/png;base64,')){
        data.effectSheet.contentIndex=content.length+1
        content.push({type:'image',mimeType:'image/png',data:data.effectSheet.preview.split(',')[1]})
        delete data.effectSheet.preview
      }
      if (['read_image', 'process_image'].includes(params.name) && Array.isArray(data.thumbnails)) {
        for (const view of data.thumbnails) {
          if (!view.preview?.startsWith('data:image/png;base64,')) continue
          view.contentIndex = content.length + 1
          content.push({ type: 'image', mimeType: 'image/png', data: view.preview.split(',')[1] })
          delete view.preview
        }
      }
      if (params.name === 'write_workbook' && data.bytes) {
        data.uri = 'cellfolio://export/worksheets.' + data.format
        content.push({
          type: 'resource',
          resource: { uri: data.uri, mimeType: data.mimeType, blob: data.bytes },
        })
        delete data.bytes
      }
      if (['export_figure', 'export_chemical', 'batch_images', 'print_figure'].includes(params.name) && data.resource) {
        content.push({ type: 'resource', resource: data.resource })
        data.uri = data.resource.uri
        delete data.resource
      }
      if (['read_image', 'process_image', 'image_palette', 'color_lut'].includes(params.name) && data.file?.bytes) {
        content.push({
          type: 'resource',
          resource: {
            uri:
              'cellfolio://export/' +
              (data.file.ext
                ? (data.file.basename ? data.file.basename + '.' : data.sequence ? 'series.' : data.file.ext === 'tif' ? 'processed.' : 'regions.') + data.file.ext
                : 'processed.ome.tif'),
            mimeType: data.file.type || 'image/tiff',
            blob: data.file.bytes,
          },
        })
        delete data.file.bytes
      }
      content.unshift({ type: 'text', text: JSON.stringify(data) })
      return { ...base, result: { content } }
    } catch (e) {
      return { ...base, result: { isError: true, content: [{ type: 'text', text: e.message }] } }
    }
  }
  return { save, read, list, manage, execute, rpc, artwork, shelf }
}
export function bucketStore(bucket, user, shelf = false) {
  const prefix = (shelf ? 'artwork/' : 'figures/') + encodeURIComponent(user) + '/'
  async function put(r, meta) {
    const summary = encodeURIComponent(JSON.stringify({ ...meta, url: undefined }))
    await bucket.put(prefix + r.id, JSON.stringify(r), { customMetadata: { summary } })
  }
  return {
    async readShelf(){
      const obj=await bucket.get('workspace/'+encodeURIComponent(user)+'/index.json')
      return obj?{data:await obj.json(),token:obj.etag}:{data:null,token:null}
    },
    async writeShelf(data,token){
      const onlyIf=token?{etagMatches:token}:new Headers({'If-None-Match':'*'})
      return (await bucket.put('workspace/'+encodeURIComponent(user)+'/index.json',JSON.stringify(data),{onlyIf}))!==null
    },
    async hasFigure(id){
      if(!keyPattern.test(id))return false
      return !!(await (bucket.head?bucket.head(prefix+id):bucket.get(prefix+id)))
    },
    assets: () => bucketStore(bucket, user, true),
    write: put,
    update: put,
    async read(key) {
      const obj = await bucket.get(prefix + key)
      return obj ? obj.json() : null
    },
    async list(cursor) {
      let page = await bucket.list({
        prefix,
        cursor: cursor || undefined,
        limit: 40,
        include: ['customMetadata'],
      })
      return {
        figures: page.objects.map((o) => JSON.parse(decodeURIComponent(o.customMetadata.summary))),
        cursor: page.truncated ? page.cursor : null,
      }
    },
  }
}
export async function handle(request, engine, store, base, science = null) {
  const url = new URL(request.url),
    p = url.pathname
  const json = (data, status = 200) =>
    Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
  const api = service(engine, store, base || url.origin, science)
  const post = request.method === 'POST'
  const requireUser = () => ensure(store, 'Sign in to access your figures')
  if (post && request.headers.get('origin') && request.headers.get('origin') !== url.origin)
    return json({ error: 'Origin mismatch' }, 403)
  try {
    if (p === '/api/info' && request.method === 'GET') {
      const { result } = await api.rpc({ id: 1, method: 'tools/list' })
      const names = result.tools.map((t) => t.name)
      if (science && base === 'cellfolio://studio' && !names.includes('desktop_exchange'))
        names.push('desktop_exchange')
      return json({
        version: releaseInfo.version,
        science: !!science,
        tools: names,
        commands: engine.author?.commands?.() || [],
        projects: !!store,
      })
    }
    if (p === '/api/affinity-document') {
      if (!post) return json({ error: 'POST required.' }, 405)
      if (!engine.readAffinity) return json({ error: 'Open this document in the Cellfolio desktop app.' }, 503)
      ensure(request.headers.get('content-type')?.includes('application/json'), 'Expected JSON')
      ensure(Number(request.headers.get('content-length')) <= 66 * 1024 ** 2, 'Request too large')
      const body = await request.json()
      if (body?.op === 'export') {
        if (!engine.writeAffinity) return json({error: 'Use Cellfolio desktop to write an Affinity document.'},503)
        ensure(!Object.keys(body).some(k=>!['op','project','options'].includes(k)), 'Supply a project and export options.')
        const { data, mimeType, report } = await engine.writeAffinity(body.project, body.options, request.signal)
        return json({bytes:data.toString('base64'),mimeType,report})
      }
      const { file, preview } = body
      return json(await engine.readAffinity(file, { signal: request.signal, preview: preview === true }))
    }
    if (p === '/api/science') {
      if (!science)
        return json(
          { error: 'Install the Cellfolio science runtime or open the science desktop edition.' },
          503,
        )
      if (!post) return json({ error: 'POST required.' }, 405)
      ensure(request.headers.get('content-type')?.includes('application/json'), 'Expected JSON')
      ensure(Number(request.headers.get('content-length')) <= 100 * 1024 * 1024, 'Request too large')
      const { action, input } = await request.json()
      return json(await science.run(action, input, request.signal))
    }
    if (post && p === '/mcp') {
      const msg = await request.json()
      if (
        msg.method === 'tools/call' &&
        !['search_icons', 'list_templates', 'example_gallery', 'browse_icons', 'editor_guide'].includes(msg.params?.name)
      )
        requireUser()
      const answer = await api.rpc(msg)
      return answer ? json(answer) : new Response(null, { status: 202 })
    }
    requireUser()
    if (p === '/api/assets' && post) {
      ensure(api.artwork, 'This workspace does not have a saved artwork library.')
      ensure(request.headers.get('content-type')?.includes('application/json'), 'Expected JSON')
      ensure(Number(request.headers.get('content-length')) <= (store?.maxBytes || maxBytes), 'Artwork file too large')
      return json(await api.artwork.run(await request.json()))
    }
    if (p === '/api/figures' && url.searchParams.get('library') === '1') {
      ensure(api.shelf, 'Workspace organization is unavailable.')
      if (request.method === 'GET') return json(await api.shelf.view())
      ensure(post && request.headers.get('content-type')?.includes('application/json'), 'Expected JSON')
      ensure(Number(request.headers.get('content-length')) <= 1024 * 1024, 'Workspace request too large')
      return json(await api.shelf.apply(await request.json()))
    }
    if (p === '/api/figures' && post) {
      ensure(request.headers.get('content-type')?.includes('application/json'), 'Expected JSON')
      ensure(
        Number(request.headers.get('content-length')) <= (store?.maxBytes || maxBytes),
        'Project too large',
      )
      const parent = url.searchParams.get('parent') || undefined
      if (parent) await api.read(parent)
      return json(await api.save(await request.json(), 'Studio', parent), 201)
    }
    if (p === '/api/figures' && request.method === 'GET')
      return json(
        await api.list(url.searchParams.get('cursor') || undefined, url.searchParams.get('trash') === '1'),
      )
    if (post && /^\/api\/figures\/[^/]+$/.test(p)) {
      ensure(request.headers.get('content-type')?.includes('application/json'), 'Expected JSON')
      return json(await api.manage(p.split('/').pop(), await request.json()))
    }
    if (p.startsWith('/api/figures/') && request.method === 'GET')
      return json(await api.read(p.split('/').pop(), url.searchParams.get('trash') === '1'))
    return json({ error: 'Not found' }, 404)
  } catch (e) {
    return json({ error: e.message }, store ? 400 : 401)
  }
}
