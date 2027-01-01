// Shared by the editor and MCP. Only the indexed files shipped with the
// application can be opened here. Every open starts from an independent copy.
const ExampleShelf = (() => {
  const groups = Object.freeze({
    measurements: 'Measurements',
    biology: 'Biology',
    layout: 'Pages & panels',
    models: 'ML diagrams',
    data: 'Data & graphs',
    images: 'Image Lab',
  })
  const sections = {
    'Start with measurements': 'measurements',
    'Biological illustration': 'biology',
    'Pages and panels': 'layout',
    'Model diagrams': 'models',
    'Data and graphs': 'data',
    'Images and layers': 'images',
  }
  const keywords = {
    'cell-detail': 'animated animation presentation six steps animal cell membrane DNA strands phospholipid bilayer channel protein nucleus bases',
    'ml/gradient-descent': 'animated animation presentation six steps motion path moving marker machine learning quadratic loss optimization learning rate weights',
    'ml/learning-curves': 'animated animation presentation six steps machine learning model training validation epochs accuracy loss curves graphs classifier',
    'cell-pair': 'microscopy cells fluorescence traces regions time series timelapse roi',
    'measuring-simulated-spots': 'chat histogram thresholding particles particle count mask regions',
    'rebuilt-signals': 'import workbook project recover compare saved curve results data series linked worksheet graphs',
    'recovered-panels': 'assemble panel layout resize handles worksheet linked saved axes labels custom positions recovered slots',
    'leave-one-out': 'case deletion PRESS influence refit sensitivity regression cross validation observations replicates residuals time course',
    'model-stability': 'compare candidates statistics regression AICc AIC BIC model selection bootstrap reweighted mean curve fitting weights out of bag stability first place uncertainty',
    'paired-refits': 'bootstrap uncertainty paired rows regression curves refit confidence bands intervals joint sampling histogram distribution rates',
    'fit-results': 'compare candidate curves regression models selection AICc diagnostics prediction fits plots arrange results tables',
    'follow-motion': 'play movie image stack playback animated video time lapse timelapse calibration graph synchronization timestamp caption position cursor microscopy',
    'sampling-windows': 'measure region stack z time frames analysis intensity roi manager movie xy trace series channels saved areas masks playback timeline',
    'motion-along-a-path':
      'line profiles speeds velocity signed kymograph kinetics scan tracking motion time',
    'signal-panels': 'compare graphs linked worksheet panels animated series grouped XY distribution different views',
    'paired-tasks': 'mean paired differences comparison confidence intervals prediction model',
    'circulating-cells': 'red blood cells vessel pattern brush t cell erythrocytes',
    'directions-and-axes': 'circular statistics mean direction resultant length axes orientation wrapped bootstrap angle Rayleigh Kuiper rose angular bearings interval',
    'motion-fields': 'vector arrows quiver displacement motion field direction rotation length velocity flow angle width profile stroke',
    'signal-retention': 'survival time event group kaplan meier censoring log rank nelson aalen risk curves step score buffer signal statistics weighted holm',
    'pinned-labels': '3D protein rotation model labels callouts pointers annotation ubiquitin PDB 1UBQ chain ligand playback',
    'turntable': '3d turntable protein spin turn angle rotation model camera caption storyboard figure steps playback animation video movie',
    'model-comparison': '3D protein models comparison session states overlay path lines drawing ribbon foreground angle turn color',
    'volume-views': 'maps volume grid MRC CCP4 illustration contour density 3D surface mesh slice section protein',
    'protein-cutaways': 'ubiquitin pdb 1ubq protein envelope illustration cutaway molecular surface ligands groups view 3d ribbon markers',
    'antibody-parts': 'immunoglobulin bispecific IgG Fab nanobody fragments domains',
    'icon-parts': 'layers editable parts lymphocyte T cell IgG',
    'strand-details': 'strand studio arch position highlights separation drawing styles base pair blocks symbols capsules discs pins helix',
    'dna-brushes': 'strands duplex bases base pairs double helix ladder',
    'live-masks': 'mask live highlight shadows luminance brightness curves hue color effect band pass frequency tissue selection grayscale cell',
    'cell-cycle': 'biology cell cycle lettering arc text studio curved labels path phases growth mitosis division editable cells chromatin G1 S G2 M',
    'membrane-motifs': 'bilayer brush studio reshape lipid head tail phospholipid leaflet membrane protein marker gated channel bend copy contour motif repeat',
    vesicle: 'lipid membrane phospholipids bilayer',
    'linked-report': 'presentation slides bookmarks chapters pages figures report links',
    'paired-panels': 'assembly traces regions fluorescence',
    'attention-equation': 'math formula notation typeset latex',
    'solid-blocks': 'machine learning neural network U-Net convolution segmentation',
    'ml/unet': 'layers skip connections convolution segmentation',
    'ml/model-metrics': 'accuracy confusion matrix evaluation training validation loss',
    'ml/clip': 'contrastive multimodal clip',
    'ml/gnn': 'graph neural network message passing',
    'ml/vit': 'vision transformer image patches',
    'ml/transformer': 'multi head attention encoder',
    'ml/rag': 'retrieval augmented generation',
    'workbooks/geometry-and-measurements': 'pixels regions selection outlines masks calibration',
    'workbooks/labels-and-trajectories': 'particles morphology segmentation tracking time lapse z stacks',
    'workbooks/group-comparisons': 'statistics hypothesis testing',
    'workbooks/patterns-and-series': 'clustering machine learning statistics',
    'workbooks/models-and-outcomes': 'statistics regression survival curves',
    'workbooks/choosing-a-graph': 'graph gallery charts plot types',
  }
  const names = new Map(ExampleIndex.map((r) => [r.id, r]))
  const paths = new Map()
  for (const id of names.keys()) {
    paths.set('/examples/' + id + '.cellfolio', 'examples/' + id + '.cellfolio')
    paths.set('/examples/' + id + '.png', 'docs/images/gallery/' + id + '.png')
  }
  const normalize = (value) =>
    String(value ?? '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/[^\p{L}\d]+/gu, ' ')
      .trim()
  const tokens = (phrase) => [...new Set(phrase.split(' ').filter(Boolean))].slice(0, 20)
  const check = (v, m) => {
    if (!v) throw Error(m)
  }
  const score = (text, query, words) => {
    if (!query) return 1
    if (text === query) return 180
    if (text.startsWith(query + ' ')) return 155
    if ((' ' + text + ' ').includes(' ' + query + ' ')) return 140
    if ((' ' + text).includes(' ' + query)) return 115
    return words.every(
      (w) =>
        (' ' + text + ' ').includes(' ' + w + (w.length === 1 ? ' ' : '')) ||
        (w.length > 3 && w.endsWith('s') && (' ' + text + ' ').includes(' ' + w.slice(0, -1))),
    )
      ? 85
      : 0
  }
  // Common names used on a figure can differ from the method's menu title.
  const aliases = {
    'data:xy': 'scatter plot scatterplot line chart line plot line graph xy chart points',
    'data:bars': 'bar chart bar graph stacked bars grouped bars',
    'data:meanbar': 'bar plot barplot column graph',
    'data:boxplot': 'box plot box and whisker',
    'data:heatmap': 'heat map',
    'data:dotplot': 'strip plot dot plot',
    'data:survival': 'kaplan meier survival curve survival plot log rank',
    'data:paired': 'paired samples t test paired ttest matched pairs t test',
    'data:anova': 'analysis of variance',
    'data:welch': 'independent samples t test',
    'data:contingency': 'chi square fisher exact test chi squared',
    'image:scan.kinetics': 'kymograph line scan motion intensity speed',
    'image:analyze.particles': 'particle counting count spots count particles',
    'image:threshold.apply': 'thresholding mask',
    'image:filters.gaussian': 'gaussian smoothing blur',
  }
  const index = new WeakMap()
  function projectList(engine) {
    if (index.has(engine)) return index.get(engine)
    const docs = ExampleIndex.map((item) => ({ ...item, group: sections[item.group] }))
    const known = new Set(docs.map((r) => r.id.replace(/^ml\//, '')))
    for (const t of engine.templates) {
      if (known.has(t.id)) continue
      docs.push({
        id: t.id,
        title: t.name,
        name: t.name,
        help: 'Start with an editable diagram.',
        template: true,
        group: t.ml ? 'models' : 'biology',
        pages: [['board-1', 'Artboard 1']],
        preview: 1,
      })
    }
    const records = docs.map((d) => {
      const rows = (d.rows || []).map(([method, title, page, object]) => ({
        entry: { method, title, page, board: d.pages[page - 1][0], object },
        label: normalize(title),
        code: normalize(method.split(':')[1]),
        alias: aliases[method] || '',
      }))
      const kind = d.template ? 'template' : rows.length ? 'workbook' : 'figure'
      const summary = {
        id: d.id,
        title: d.title,
        name: d.name,
        kind,
        group: d.group,
        help: d.help,
        pages: d.pages.length,
        previewPage: d.preview,
        methods: rows.length,
      }
      return {
        summary,
        rows,
        pages: d.pages,
        title: normalize(d.title),
        name: normalize(d.name),
        id: normalize(d.id.replace(/^(ml|workbooks)\//, '')),
        extra: normalize(
          [d.title, d.name, d.id, d.help, keywords[d.id], d.group, groups[d.group], kind].join(' '),
        ),
      }
    })
    index.set(engine, records)
    return records
  }
  function search(engine, a = {}) {
    const { id, group, method, query = '', limit = 60, offset = 0 } = a
    check(typeof query === 'string' && query.length <= 300, 'Search with up to 300 characters.')
    check(group == null || Object.hasOwn(groups, group), 'Choose a collection from the example gallery.')
    check(
      Number.isSafeInteger(limit) &&
        limit >= 1 &&
        limit <= 100 &&
        Number.isSafeInteger(offset) &&
        offset >= 0,
      'Check the example result range.',
    )
    check(method == null || (typeof method === 'string' && method.length <= 90), 'Use the full method ID.')
    const raw = query.trim().toLowerCase()
    const exact = method || (/^(?:data|effect|image):[\w.]+$/.test(raw) ? raw : '')
    const q = normalize(query),
      words = tokens(q)
    const ranked = []
    for (const x of projectList(engine)) {
      const s = x.summary
      if ((group && s.group !== group) || (id != null && s.id !== id)) continue
      let relevance = !q
        ? 1
        : Math.max(
            score(x.title, q, words),
            score(x.name, q, words),
            score(x.id, q, words),
            score(x.extra, q, words) * 0.68,
          )
      const hits = []
      if (q || exact) {
        for (const r of x.rows) {
          if (exact && r.entry.method !== exact) continue
          const points = exact
            ? 240
            : Math.max(
                score(r.label, q, words),
                score(r.code, q, words) * 0.9,
                score(r.alias, q, words) * 0.92,
              )
          if (points > 0) hits.push({ points, entry: r.entry })
        }
      }
      if (exact && !hits.length) continue
      if (!hits.length && !relevance) continue
      hits.sort((a, b) => b.points - a.points)
      const item = { ...s }
      if (hits.length) {
        item.matches = hits.slice(0, 5).map((h) => ({ ...h.entry }))
        item.matchCount = hits.length
        relevance = Math.max(relevance, hits[0].points * 0.94)
      }
      if (id != null) {
        item.entries = (query || method ? hits.map((h) => h.entry) : x.rows.map((r) => r.entry)).map(
          (r) => ({ ...r }),
        )
        item.boards = x.pages.map(([board, title], i) => ({ page: i + 1, board, title }))
      }
      ranked.push({ item, relevance })
    }
    ranked.sort((a, b) => b.relevance - a.relevance)
    const items = ranked.slice(offset, offset + limit).map((r) => r.item)
    return {
      total: ranked.length,
      items,
      ...(offset + items.length < ranked.length ? { nextOffset: offset + items.length } : {}),
    }
  }
  function request(raw, explicit = false) {
    // Match whole requests, not words quoted as part of an edit or a label.
    let text = String(raw ?? '')
      .trim()
      .replace(/[.!?]+$/, '')
      .trim()
      .replace(
        /^(?:(?:please|(?:could|can|will|would) you(?: please)?|i(?:'d| would) like(?: (?:you )?to)?|i (?:want|need))\s+)+/i,
        '',
      )
    if (
      !explicit &&
      !/^(?:show|give|bring|open|browse|search|find|see|look|examples?|templates?|workbooks?|sample (?:projects?|figures?)|(?:a|an|the|some|worked|editable) )\b/i.test(
        text,
      )
    )
      return null
    text = text.replace(
      /^(?:(?:show|give|bring|open|browse|search|find|see|look)(?: (?:me|us))?(?: for)?\s+)?(?:(?:an?|the|all|some|my|your|available|editable|worked|working|sample(?! (?:projects?|figures?))|built[- ]in) )*/i,
      '',
    )
    const marked = /\b(?:examples?|templates?|workbooks?|sample (?:projects?|figures?))\b/i
    if (
      !explicit &&
      (!marked.test(text) ||
        /^(?:how|why|where|when|who|what|if|which)\b/i.test(text) ||
        /\b(?:label|named|rename|change|replace|selected|selection|delete|move|remove|instead|don't|never|do not)\b/i.test(
          text,
        ))
    )
      return null
    if (marked.test(text)) text = text.replace(marked, ' ').trim()
    text = text
      .replace(
        /^\s*(?:(?:of|for|on|about|with|using|showing|that uses|related to|like|a|an|the|worked|working|editable)\s+)*/i,
        '',
      )
      .trim()
    return text
      .replace(/^["“‘](.+)["”’]$/, '$1')
      .replace(/\s+/g, ' ')
      .slice(0, 300)
  }
  function suggest(engine, raw) {
    const query = request(raw, true)
    let result = search(engine, { query, limit: 3 })
    let shown = query
    if (!result.total && query) {
      const simpler = query
        .replace(/\b(?:plots?|graphs?|charts?|diagrams?|figures?|drawings?|examples?)\b/gi, '')
        .trim()
      if (simpler) {
        result = search(engine, { query: simpler, limit: 3 })
        if (result.total) shown = simpler
      }
    }
    const examples = result.items
    const text = !result.total
      ? 'I couldn’t find that example. Try “DNA brushes”, “U-Net” or “Raincloud plot”.'
      : result.total > examples.length
        ? 'Here are three of ' + result.total + ' matches. Each opens as a new, editable copy.'
        : 'Open an editable copy in a new tab. Your current figure stays open.'
    return { text, examples, exampleQuery: result.total ? shown : '' }
  }
  function resolve(engine, a = {}) {
    const row = projectList(engine).find((r) => r.summary.id === a.example)
    check(row, 'Choose an example from the gallery.')
    const match = a.method != null ? row.rows.find((r) => r.entry.method === a.method)?.entry : null
    if (a.method != null) check(match, 'This example does not contain that method.')
    const page = a.page ?? match?.page ?? 1
    check(
      Number.isInteger(page) && page >= 1 && page <= row.pages.length,
      'Choose an available example page.',
    )
    check(!match || match.page === page, 'The method is on a different page.')
    const [board, heading] = row.pages[page - 1]
    return {
      ...row.summary,
      page,
      board,
      heading,
      ...(match ? { method: match.method, object: match.object, methodTitle: match.title } : {}),
    }
  }
  async function open(engine, a, load) {
    const source = resolve(engine, a)
    const raw = source.kind === 'template' ? engine.fromTemplate(source.id) : await load(source.id)
    let doc = engine.validate(raw)
    const boards = Artboards.records(doc)
    check(
      boards.length === source.pages && boards[source.page - 1].id === source.board,
      'The requested example is out of date.',
    )
    if (Artboards.active(doc) !== source.board) doc = Artboards.choose(doc, source.board)
    if (source.object)
      check(
        doc.things.some((o) => o.id === source.object),
        'The example layer is unavailable.',
      )
    return { doc, source }
  }
  return Object.freeze({
    groups,
    search,
    resolve,
    open,
    request,
    suggest,
    file: (path) => paths.get(path),
    files: () => [...paths].map(([url, path]) => ({ url, path })),
  })
})()
