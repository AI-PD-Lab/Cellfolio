// On-device figure requests share the same operation schema, review gates,
// catalog and preflight checks as the editor. No project data leaves this file.
const StudioAssistant = (() => {
  const clean = (s) =>
    String(s ?? '')
      .trim()
      .replace(/\s+/g, ' ')
  const basic = (s) =>
    clean(s)
      .toLowerCase()
      .replace(/[-_–]/g, ' ')
      .replace(/[^a-z0-9α-ω]+/gi, ' ')
      .trim()
  const sentences = (parts) => parts.filter(Boolean).join('\n')
  const compact = (s) => clean(s).slice(0, 55)
  const num = (n) => +n.toFixed(2)
  const plural = (n, s) => n + ' ' + s + (n === 1 ? '' : 's')
  const inRange = (v, a, b) => Number.isFinite(v) && v >= a && v <= b
  const refs = (list) => list.map((l) => l.ref)
  const classify = (k) =>
    ({ text: 'label', strand: 'brush', path: 'shape', rect: 'rectangle', ellipse: 'ellipse' })[k] || k
  const quotes = (s) =>
    Array.from(
      s.matchAll(
        /"([^"\n]{1,480})"|“([^”\n]{1,480})”|‘([^’\n]{1,480})’|(?:^|\s)'([^'\n]{1,480})'(?=\s|[,.!?]|$)/g,
      ),
      (m) => m.slice(1).find(Boolean),
    )
  const reply = (text, actions = []) => ({ text, actions })
  const proposal = (text, commands = []) => ({ text, commands, used: true })
  const idle = () =>
    reply(
      'Select the layers you want to edit. To work across the page, name a group such as “all labels” or “all rectangles”.',
      ['panel:layers'],
    )
  const warning = () =>
    reply(
      'I can preview layout, text and drawing edits. Use the layer panel to remove, hide or lock objects.',
      ['panel:layers'],
    )
  const colors = {
    red: '#dc434c',
    crimson: '#b72c52',
    orange: '#e27c36',
    yellow: '#f3c64a',
    gold: '#d49e17',
    olive: '#718645',
    green: '#218c61',
    mint: '#78d6b7',
    teal: '#16847c',
    turquoise: '#15aeb1',
    cyan: '#12a5c4',
    blue: '#3069d2',
    navy: '#18335a',
    indigo: '#4547b9',
    purple: '#6944d4',
    violet: '#7641bf',
    pink: '#dc6699',
    magenta: '#b93597',
    brown: '#935d42',
    black: '#000000',
    gray: '#7c8392',
    grey: '#7c8392',
    white: '#ffffff',
    'dark blue': '#143779',
    'light blue': '#acd7f7',
    'light gray': '#d6dbe4',
    'light grey': '#d6dbe4',
    'dark gray': '#37404c',
    'dark grey': '#37404c',
    'dark green': '#135633',
    'dark red': '#962e34',
    'light green': '#b0e1ad',
  }
  function ink(q) {
    const hex = q.match(/#([\da-f]{6}|[\da-f]{3})\b/i)?.[1]
    if (hex) return '#' + (hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex).toLowerCase()
    const value = basic(q)
    return Object.entries(colors)
      .reverse()
      .find(([name]) => (' ' + value + ' ').includes(' ' + name + ' '))?.[1]
  }
  const nativeToolIds = new Set(
    'panel:icons panel:layers panel:arrange panel:brushes figureSteps playImage animateSelection followPath bioBrush strandStudio shapeLibrary newChart diagram preflight affinity openPdf openSlides figureStudio artworkLibrary createIcon colorStudio colorAdjustments appearance swatches colorPalettes parts pathStudio pathCorners pressure vectorWarp typeStudio typeWarp textStyles findText chemistry proteinIcon imageLab dataLab seriesGraph facetLab matchGraphs printSize pageGuides constraints scaleBar pages transformSelection sequences modelGallery gridSettings help'.split(
      ' ',
    ),
  )
  function canOpen(id) {
    return (
      nativeToolIds.has(id) ||
      /^(?:data|image|effect|diagram|shape|brush):[a-z0-9._-]+$/i.test(id) ||
      /^lab:(?:imageLayers|volume|markObjects|lineScan|tracks|smartSelect|tone)$/.test(id)
    )
  }
  const actionWords =
    /^(?:please\s+)?(?:(?:can|could|would|will) you (?:please )?)?(?:use|align|line up|center|centre|distribute|space|match|unlink|unmatch|detach|share|sync|synchronize|synchronise|arrange|layout|lay out|rotate|turn|flip|mirror|resize|scale|move|shift|nudge|place|adjust|group|connect|join|link|draw|create|insert|add|color|colour|recolor|recolour|set|change|replace|rename|label|make|increase|reduce|decrease|shorten|condense|trim|fix|tighten|stretch|italicize|bold|underline|apply)\b/i
  const shorten =
    /\b(shorten|shorter|condense|compress|succinct|concise|trim|brevity|kürze|kürzen|kürzer)\b/i
  const feedback =
    /\b(?:review|audit|check|proof|feedback|critique|evaluate|inspect|suggest|improve|clearer|tidy|improving|readable|legible)\b/i
  const guideWords =
    /\b(?:how (?:to|can|do|should|would)|how (?:can|do|should) i|where|explain|which tool|find|open|show me|learn to|help (?:me )?(?:to |with )?|can i|tutorial|what (?:tool|command|menu)|is there)\b/i
  function route(request) {
    if (request.mode != null && !['chat', 'draft', 'edit'].includes(request.mode))
      throw Error('Use a supported assistant request.')
    const task = AssistantSkills.parse(request.question, request)
    const q = task.question
    if (!task.skill && AssistantArtwork.intent(q)) task.skill = 'edit'
    if (!task.skill && (actionWords.test(q) || shorten.test(q)) && !guideWords.test(q) && !feedback.test(q))
      task.skill = 'edit'
    return task
  }
  function explicitDraft(q, mode) {
    if (
      mode !== 'draft' &&
      (mode !== 'edit' ||
        !/(?:→|⇒|⟶|--?>|=>)/.test(q) ||
        (/\b(?:replace|rename|label|text|caption)\b/i.test(q) && quotes(q).length))
    )
      return null
    const stages = AssistantSkills.steps(q)
    if (!stages) return null
    const short = stages.length <= 8 && stages.every((t) => t && t.length <= 48)
    if (!short)
      return reply('Write two to eight steps separated by arrows. Use at most 48 characters per step.')
    const layout = AssistantSkills.appearance(q).layout
    const title = AssistantSkills.titleFor(stages, layout)
    if (mode === 'edit')
      return proposal('Preview a connected diagram. The labels and routes stay editable.', [
        {
          op: 'diagram',
          options: { values: { style: 'solid', steps: stages }, layerName: title.slice(0, 78) },
        },
      ])
    return { title: title.slice(0, 80), stages: stages.map((label) => ({ label, icon: label })) }
  }
  function feedbackFor(E, c, env) {
    const list = c.layers
    if (!list.length)
      return reply(
        'The current page has no visible objects to check. Type steps separated by arrows to draft a diagram or open the figure builder.',
        ['diagram'],
      )
    const lines = [],
      actions = new Set()
    const tasks = issues(E, env)
    const n = c.scope === 'selected' ? 'selected' : 'visible'
    lines.push(
      'I checked ' +
        plural(list.length, n + ' layer') +
        ' on the ' +
        c.width +
        ' × ' +
        c.height +
        ' px page.' +
        (c.omitted ? ' Select a smaller area to include the remaining ' + c.omitted + '.' : ''),
    )
    const labels = list.filter((o) => o.kind === 'text')
    const label = (o) => '“' + compact(o.text || o.name || classify(o.kind)) + '”'
    const examples = new Set()
    for (const i of tasks) {
      if (examples.has(i.code) || examples.size >= 3) continue
      const layer = list.find((l) => l.ref === i.ref)
      if (!layer) continue
      examples.add(i.code)
      lines.push(label(layer) + ' · ' + i.title + '. ' + i.detail)
      actions.add('preflight')
    }
    const a = labels.filter((l) => !l.rot && l.text)
    for (let i = 0; i < a.length; i++) {
      const left = a[i]
      const right = a
        .slice(i + 1)
        .find(
          (r) =>
            Math.min(left.x + left.w, r.x + r.w) - Math.max(left.x, r.x) > 2 &&
            Math.min(left.y + left.h, r.y + r.h) - Math.max(left.y, r.y) > 2,
        )
      if (right) {
        lines.push(
          'The text boxes for ' +
            label(left) +
            ' and ' +
            label(right) +
            ' overlap. Check the lettering and increase the gap if needed.',
        )
        actions.add('panel:arrange')
        break
      }
    }
    const sizes = new Set(labels.filter((l) => l.fs).map((l) => l.fs))
    if (sizes.size >= 4) {
      lines.push(
        'I found ' +
          sizes.size +
          ' text sizes. Keep a single size for comparable captions and reserve larger type for headings.',
      )
      actions.add('textStyles')
    }
    if (lines.length === 1) {
      if (list.length > 1) {
        const across = direction(list) === 'x'
        const sorted = [...list].sort((a, b) => (across ? a.x - b.x : a.y - b.y))
        const gaps = sorted
          .slice(1)
          .map((o, i) => (across ? o.x - sorted[i].x - sorted[i].w : o.y - sorted[i].y - sorted[i].h))
        if (gaps.length > 1 && Math.min(...gaps) >= 0 && Math.max(...gaps) - Math.min(...gaps) > 2) {
          lines.push(
            'The gaps vary from ' +
              num(Math.min(...gaps)) +
              ' to ' +
              num(Math.max(...gaps)) +
              ' px. Select the sequence and ask me to space it evenly.',
          )
          actions.add('panel:arrange')
        }
      }
      if (lines.length === 1) {
        lines.push(
          'I found no obvious layout issue in these checks. Review the figure at its intended print size. I can check text boxes and geometry, but cannot judge the contents of image pixels.',
        )
        actions.add('preflight')
      }
    }
    return reply(sentences(lines), Array.from(actions))
  }
  function issues(E, env) {
    if (!env?.doc || !env.refs) return []
    const ids = new Map(Array.from(env.refs, ([r, id]) => [id, r]))
    const audit = E.author.Preflight.analyze(env.doc)
    return audit.issues.filter((o) => ids.has(o.id)).map((o) => ({ ...o, ref: ids.get(o.id) }))
  }
  const guides = [
    [/\b(?:play in figure|synchroni[sz]\w* (?:the )?(?:graph|image|stack|plot)|(?:play|animate) (?:a |an |the |this |my |selected )?(?:time lapse|timelapse|stack|image stack|z stack|channel sequence)|graph marker|live timestamp)\b/, 'image-playback'],
    [/^(?=.*\b(?:text|labels?|letters?|lettering|caption|words?|title)\b).*\b(?:envelope|warp|warping|mesh|distort|bend|bending)\b/, 'type'],
    [/^(?!.*\b(?:photo|image|pixel|layer mask)\b).*\b(?:envelope|warp|warping|mesh|distort|corners?|fillet|chamfer|notch)\b/, 'vectors'],
    [/\b(?:animat(?:e|ed|ing|ion|ions)|storyboards?|figure steps|motion paths?|presentations?|reveal in steps|follow (?:a |the )?(?:curve|path)|move (?:.* )?along (?:a |the )?(?:curve|path))\b/, 'steps'],
    [
      /\b(?:survival|kaplan meier|cox|fine gray|competing risks?|cumulative incidence|hazards?|risk table|log rank|schoenfeld)\b/,
      'event-curves',
    ],
    [
      /\b(?:contrasts|planned (?:comparison|comparisons|contrast)|compare (?:means|visits)|comparison family|difference of differences|multiple comparisons)\b/,
      'contrasts',
    ],
    [
      /\b(?:paired (?:values|plots?|profiles?|data|graphs?|observations)|grouped (?:distributions?|plots?|values|points)|subject paths?|color strips?|category order)\b/,
      'paired-data',
    ],
    [
      /\b(?:small multiples|combine series|matched graphs|plot (?:areas?|edges?)|match (?:graphs|plots)|(?:shared|match|align|link) (?:x |y )?(?:axes|axis|limits?|ranges?))\b/,
      'combine',
    ],
    [
      /\b(?:select|drag|modifier|option click|ctrl|control click|multi select|align|distribute|space evenly|proportions?|aspect ratio|proportional|resize|scaling|stretch|group)\b/,
      'select',
    ],
    [
      /\b(?:kymographs?|line scans?|line profiles?|motion traces?|velocity along|straighten.*image)\b/,
      'scans',
    ],
    [
      /\b(?:proteins?|pdb|mmcif|pymol|chimera|chimerax|coordinates|from (?:an? )?image|image to icon)\b/,
      'sources',
    ],
    [/\b(?:molfile|molecule|chemdraw|chemistry|chemical|smiles|skeletal|bonds?|cdx|cdxml)\b/, 'chemical'],
    [/\b(?:dna|rna|bilayer|membrane|bases|base pairs?|brushes?|ink)\b/, 'brushes'],
    [/\b(?:layers? of (?:an? )?icon|icon|icons|parts|recolor|recolour)\b/, 'parts'],
    [/\b(?:machine learning|neural|ml|model|encoder|classifier)\b/, 'models'],
    [/\b(?:vectors?|curves?|boolean|path|node|nodes|pen|knife)\b/, 'vectors'],
    [/\b(?:panels?|artboards?|guides|assembly)\b/, 'pages'],
    [/\b(?:fonts?|label|labels|type|text|caption|typography|paragraph|typeface|wrap)\b/, 'type'],
    [/\b(?:fit|fitting|regression|dose response)\b/, 'fit'],
    [/\b(?:statistics|compare|groups|test|confidence|p value)\b/, 'compare'],
    [/\b(?:charts?|prism|plots?|graphs?|spreadsheet|worksheet|data lab)\b/, 'first-plot'],
    [/\b(?:measure|calibrate|regions?|scale bars?|roi|distance|areas?)\b/, 'measure'],
    [/\b(?:stack|volume|slice|3d|projection)\b/, 'stack'],
    [/\b(?:photo|images?|fiji|imagej|lumen|brightness|contrast|exposure)\b/, 'layers'],
    [/\b(?:home|rename|restore|project|folder|organize|delete)\b/, 'library'],
    [/\b(?:affinity|powerpoint|pdf|afdesign|pptx)\b/, 'exchange'],
    [/\b(?:export|resolution|publish|publication|proof|press|dpi)\b/, 'publish'],
    [/\b(?:assistant|chat|codex|claude)\b/, 'assistant'],
    [/\b(?:tools|workspace|shortcut|preferences|theme)\b/, 'setup'],
  ]
  // Match a tool, never a worksheet value or a user-supplied executable.
  // Choosing a suggestion opens the normal review screen for that method.
  function labReply(E, task, rows) {
    const { skill } = task
    const image = skill === 'image'
    const tools = (rows || []).filter(
      (row) =>
        !row.unavailable &&
        canOpen(row.id) &&
        (image ? /^(image|effect):/.test(row.id) : /^data:/.test(row.id)),
    )
    if (!tools.length)
      return reply('Open the full desktop app for the built-in graph, statistics and image tools.')
    const norm = (s) =>
      basic(s)
        .replace(/\bt ?tests?\b/g, 't test')
        .replace(/\bplots?\b/g, 'plot')
    const assignment = image ? null : AssistantData.parse(task.raw)
    const phrase = norm(assignment?.subject || task.raw)
    const q = phrase
      .replace(
        /^(?:(?:please|(?:can|could|would) you|i need|i want|i d like|i would like|me|an?|the|do|use|give|run|make|apply|perform|conduct|carry out|create|generate|compute|show|build|fit|draw|prepare|calculate|open|extract|add|give me|try|new|simple)\s+)+/,
        '',
      )
      .replace(/^(?:plot|graph|chart|visuali[sz]e)\s+/, '')
      .replace(
        /\b(?:using|on|to|of|from|for|in|with)\s+(?:(?:the|my|this|these|that|current|selected|first|active|two|three)\s+){0,3}(?:data|results?|worksheet|table|sheet|stack|image|photo|selection|column|chart|graph|sample|micrograph)s?\b.*/,
        '',
      )
      .replace(
        /\b(?:my|this|the|selected|current)\s+(?:data|image|photo|stack|table|worksheet|sheet)\b/g,
        '',
      )
      .replace(/^(?:an?|the)\b\s*/, '')
      .trim()
    const literal = image
      ? tools.find((t) => t.id === task.raw.toLowerCase().split(/\s/)[0])
      : tools.find((t) => t.id === task.raw.toLowerCase() || norm(t.title) === norm(task.raw))
    const exact =
      literal ||
      tools.find(
        (t) =>
          norm(t.id) === phrase ||
          norm(t.title) === phrase ||
          norm(t.title) === q ||
          t.id.slice(t.id.indexOf(':') + 1) ===
            task.raw
              .toLowerCase()
              .trim()
              .replace(/^classic\./, 'fiji.'),
      )
    const suggestions = []
    function offer(id) {
      const o = tools.find((r) => r.id === id)
      if (!o || suggestions.includes(o) || suggestions.some((r) => basic(r.title) === basic(o.title)))
        return
      suggestions.push(o)
    }
    const aliases = image
      ? [
          [/\b(?:kymograph|line scan|intensity profile|line profile)\b/, 'scan.kinetics scan.profile'],
          [/\b(?:count|detec\w*|analy\w*)\b.*\b(?:particles?|spots?)\b/, 'analyze.particles'],
          [/\b(?:make binary|binary mask|convert to mask)\b/, 'binary.make'],
          [/\b(?:otsu threshold|threshold with otsu)\b/, 'threshold.compute'],
          [/\bmedian filter\b/, 'filters.median'],
          [/^invert(?:\s|$)/, 'edit.invert'],
          [/\bgaussian blur 3d\b/, 'filters.gaussian3d'],
          [/\bgaussian blur\b/, 'filters.gaussian'],
          [
            /\b(?:rolling ball|subtract background|background subtraction)\b/,
            'process.subtract_background',
          ],
          [/\bz (?:stack )?projection\b/, 'stacks.z_project'],
          [/\blocal contrast\b/, 'process.clahe'],
          [/\b(?:image histogram|histogram)\b/, 'analyze.histogram'],
          [/\b(?:sharpen)\b/, 'process.sharpen'],
          [/\bdenoise\b/, 'filters.nlmeans filters.rof_denoise'],
        ]
      : [
          [/\b(?:paired|matched)(?: samples?)? t test\b/, 'paired'],
          [/\b(?:welch|unequal variance)\b.*t test\b/, 'welch'],
          [/\b(?:unpaired|independent)(?: samples?)? t test\b/, 'welch student'],
          [/\bone sample t test\b/, 'one_sample'],
          [/^(?:t test|paired test)$/, 'paired welch student one_sample'],
          [/^(?:anova|analysis of variance)$/, 'anova repeated factorial'],
          [
            /\b(?:(?:two|three|2|3) way repeated measures|repeated measures (?:two|three|2|3) way) anova\b/,
            'within split_plot',
          ],
          [/\b(?:two|three|2|3) way anova\b/, 'factorial'],
          [/\brepeated measures anova\b/, 'repeated'],
          [/\b(?:kaplan meier|survival (?:plot|curve|graph)|log rank|survival analysis)\b/, 'survival'],
          [/\b(?:cox model|cox regression|cox proportional hazards)\b/, 'cox'],
          [/\bfine gray\b/, 'fine_gray'],
          [/\b(?:wilcoxon matched|wilcoxon paired|wilcoxon signed rank)\b/, 'wilcoxon signed_rank'],
          [/\b(?:mann whitney)\b/, 'mann_whitney'],
          [/\b(?:fisher s? ?exact|chi square|chi squared)\b/, 'contingency'],
          [/\b(?:roc curve)\b/, 'roc'],
          [/\b(?:linear model|linear regression)\b/, 'linear'],
          [
            /^(?:(?:pearson|spearman|kendall)(?: s)? )?(?:rank )?correlation(?: matrix| coefficient)?$/,
            'correlation',
          ],
          [/^confidence intervals?$/, 'describe proportions poisson_rates'],
          [/\bdescriptive statistics\b/, 'describe'],
          [/^(?:(?:circular|directional|axial) (?:statistics|summary|mean|analysis)|(?:rayleigh|kuiper)(?: s)? (?:uniformity )?test|mean direction|direction summary)\b/,'direction_stats'],
          [/^circular histogram\b/,'rose'],
          [/\b(?:pca|principal component|biplot)\b/, skill === 'plot' ? 'biplot' : 'pca'],
          [/\b(?:3d scatter|scatter 3d)\b/, 'scatter3d'],
          [/\b(?:scatterplot matrix|scatter plot matrix)\b/, 'scatter_matrix'],
          [/^(?:line|scatter|xy|scatterplot|lineplot|point)(?: plot| graph| chart)?\b/, 'xy'],
          [/\b(?:grouped|stacked|horizontal|vertical|percent|percentage) bar/, 'bars'],
          [/^(?:barplot|bars?|column)(?: plot| graph| chart)?$/, 'meanbar bars'],
          [/\b(?:box plot|boxplot|box and whisker)\b/, 'boxplot'],
          [/^histogram\b/, 'hist'],
          [/\b(?:donut|pie chart|piechart)\b/, 'pie'],
          [/^heat map\b/, 'heatmap'],
          [/\b(?:dot plot|strip plot)\b/, 'dotplot color_strip'],
          [/\bforest plot\b/, 'forest intervals'],
        ]
    const regionAction = image && (OverlayTools.request(task.raw) || ImageTables.request(task.raw) || RegionSeries.request(task.raw))
    if (regionAction) offer(regionAction.step.id)
    else if (image && literal) offer(literal.id)
    else if (image && /\b(?:3d gaussian blur|gaussian blur 3d)\b/.test(q)) offer('image:filters.gaussian3d')
    else if (image && /\bgaussian blur\b/.test(q)) offer('image:filters.gaussian')
    else if (image && /\bmedian filter\b/.test(q)) offer('image:filters.median')
    else if (image && /\b(?:binary mask|make binary|convert to mask)\b/.test(q)) offer('image:binary.make')
    else if (image && /\botsu threshold\b/.test(q)) offer('image:threshold.compute')
    if (image && !regionAction && !exact && /\b(?:brightness|contrast)\b/.test(q) && !q.includes('local contrast'))
      offer('effect:light')
    if (image && !suggestions.length && /^blur(?:\s|$)/.test(q)) offer('image:filters.gaussian')
    if (image && /^(?:a |an )?(?:kymograph|line (?:profile|scan)|intensity profile)$/.test(q))
      offer('image:scan.kinetics')
    if (!image && /^(?:unpaired|independent)(?: samples?)? t test$/.test(q)) {
      offer('data:welch')
      offer('data:student')
    }
    if (!suggestions.length && exact) offer(exact.id)
    if (!suggestions.length) {
      const alias = aliases.find(([pattern]) => pattern.test(q))
      if (alias) for (const id of alias[1].split(' ')) offer((image ? 'image:' : 'data:') + id)
    }
    if (!suggestions.length && q) {
      const preferred = tools.filter((r) =>
        skill === 'stats' ? r.section !== 'graph' : image || r.section === 'graph',
      )
      const keywords = q
        .replace(/\b(?:test|plot|chart|graph|diagram|calculate|analy[sz]e|measure|run)\b/g, ' ')
        .trim()
      for (const term of new Set([q, keywords])) {
        if (!term || term.length > 256) continue
        for (const row of E.author.ToolIndex.search(preferred, { query: term, limit: 4 }).items)
          offer(row.id)
        if (suggestions.length) break
      }
    }
    if (!suggestions.length)
      return reply(
        image
          ? 'Name an image operation, for example “Gaussian blur” or “Analyze particles”.'
          : 'Give a graph or analysis name, for example “Violin plot” or “Paired t test”.',
        [image ? 'imageLab' : 'dataLab'],
      )
    const first = suggestions[0],
      actions = suggestions.map((s) => s.id)
    if (image && first.id.startsWith('image:scan.') && rows.some((r) => r.id === 'lab:lineScan'))
      actions.unshift('lab:lineScan')
    const detail = image
      ? clean(first.help)
          .split(/(?<=[.!?])\s+/)
          .filter((line) => !/\b(?:fiji|imagej|prism|photoshop|affinity|claude|codex)\b/i.test(line))
          .join(' ')
      : clean(first.help)
    const note = detail.length <= 210 ? detail : detail.slice(0, 209).replace(/\s+\S*$/, '') + '…'
    const text = sentences([
      suggestions.length > 1 ? 'Choose the method that matches your data.' : first.title,
      suggestions.length === 1 ? note : '',
      image
        ? 'Preview here, or open Image Lab for more settings.'
        : 'Review the inputs here or open Data Lab for more settings.',
    ])
    const settings = {}
    if (image)
      for (const id of actions) {
        const params = AssistantImage.infer(id, task.raw)
        if (Object.keys(params).length) settings[id] = params
      }
    if (actions.includes('data:correlation')) {
      const match = /\b(pearson|spearman|kendall)\b/.exec(phrase)
      if (match) settings['data:correlation'] = { correlation: match[1] }
    }
    if (actions.includes('data:direction_stats')) {
      const opts = {}
      if (/\baxial\b/.test(phrase)) opts.angleKind = 'axis'
      if (/\bkuiper\b/.test(phrase)) opts.angleTest = 'kuiper'
      if (/\brayleigh\b/.test(phrase)) opts.angleTest = 'rayleigh'
      if (/\bradians?\b/.test(phrase)) opts.angleUnit = 'rad'
      if (/\bcompass\b/.test(phrase)) opts.angleFrame = 'compass'
      if (Object.keys(opts).length) settings['data:direction_stats'] = opts
    }
    if (actions.includes('data:hist') && assignment?.bins != null)
      settings['data:hist'] = { bins: assignment.bins }
    if (actions.includes('data:xy')) {
      if (/\b(?:scatter|scatterplot|point plot)\b/.test(phrase)) settings['data:xy'] = { mark: 'points' }
      else if (/\bline (?:plot|graph|chart)\b/.test(phrase)) settings['data:xy'] = { mark: 'line' }
    }
    if (actions.includes('data:bars')) {
      if (/\b(?:percent|percentage|100)\b/.test(phrase)) settings['data:bars'] = { barMode: 'percent' }
      else if (/\bstacked\b/.test(phrase)) settings['data:bars'] = { barMode: 'stack' }
      else if (/\bhorizontal\b/.test(phrase)) settings['data:bars'] = { barMode: 'horizontal' }
    }
    if (actions.includes('data:pie') && /\b(?:pie|piechart|donut)\b/.test(phrase))
      settings['data:pie'] = { donut: phrase.includes('donut') }
    if (literal && assignment) {
      assignment.fields = ''
      assignment.sheetName = ''
    }
    return { ...reply(text, actions), lab: image ? 'image' : 'data', settings, assignment }
  }
  function help(E, question, rows) {
    const q = basic(question)
    if (
      /\b(?:insert(?:ing)? symbols?|symbols? (?:browser|picker)|unicode|greek letters?|subscript|superscript|small caps|insert (?:a |an |the )?(?:symbol|unit))\b/.test(
        q,
      )
    )
      return reply(
        'In a label, select the letters to replace and choose Ω. In Text studio, choose Insert symbol → All symbols & units. In chat, select the label and try “Replace ‘unit’ with square micrometre” or “Subscript ‘2’ in ‘H2O’”.',
        ['typeStudio'],
      )
    const keywords = q
      .split(' ')
      .filter(
        (x) =>
          !'a an the my this in on to how i what is where are do should could can for your of make find show me cellfolio use open please with from add get draw tool select an at'
            .split(' ')
            .includes(x),
      )
    const relevant = keywords.join(' ')
    const topicId = guides.find(([r]) => r.test(q))?.[1]
    const topic = E.author.GuideBook.topics.find((t) => t.id === topicId)
    const catalog = rows || E.author.toolRows()
    const targets = catalog.filter((t) => canOpen(t.id))
    const actions = [],
      answers = []
    function offer(key) {
      if (key && canOpen(key) && !actions.includes(key) && targets.some((r) => r.id === key))
        actions.push(key)
    }
    const hits = relevant ? E.author.ToolIndex.search(targets, { query: relevant, limit: 5 }).items : []
    const exact = hits.find((row) => basic(row.title) === relevant)
    const specific = hits.find(
      (row) =>
        /^(?:image|data|effect):/.test(row.id) &&
        (!topic || keywords.every((w) => basic(row.title).includes(w))),
    )
    if (exact || specific) {
      const chosen = exact || specific
      offer(chosen.id)
      answers.push('Open ' + chosen.title + (chosen.group ? ' in ' + chosen.group : '') + '.')
    }
    if (topic) {
      const steps = topic.steps.map((s, i) => {
        const title = basic(s.name + ' ' + s.tool)
        const info = basic(s.detail)
        const score = keywords.reduce((n, k) => n + (title.includes(k) ? 5 : info.includes(k) ? 2 : 0), 0)
        return { ...s, score, index: i }
      })
      const preferred =
        topicId === 'select'
          ? /\b(?:scale|stretch|free|aspect|resize|ratio|proportions?)\b/.test(q)
            ? 2
            : /\b(?:align|distribute|space|spacing)\b/.test(q)
              ? 1
              : /\bgroup(?:ed)?\b/.test(q)
                ? 3
                : 0
          : topicId === 'brushes' && /\b(?:dna|base|bases|strands?|overhang)\b/.test(q)
            ? 2
            : topicId === 'sources'
              ? /\b(?:pdb|mmcif|pymol|chimera|chimerax|coordinates|proteins?)\b/.test(q)
                ? 1
                : 0
              : topicId === 'exchange' && /\b(?:affinity|afdesign)\b/.test(q)
                ? 2
                : -1
      if (topicId === 'chemical' && /\b(?:chemdraw|import|file|open|cdx|cdxml|smiles|mol|sdf)\b/.test(q))
        steps[1].score += 200
      if (topicId === 'steps' && /\b(?:motion path|follow|along)\b/.test(q)) steps[2].score += 200
      if (steps[preferred]) steps[preferred].score += 200
      const step = steps.sort((a, b) => b.score - a.score)[0]
      if (step) {
        answers.push(step.detail)
        offer(step.tool)
        if (topicId === 'steps') offer('figureSteps')
        if (topicId === 'image-playback') offer('playImage')
        if (topicId === 'layers') offer('imageLab')
      }
      if (!actions.length) for (const step of steps) offer(step.tool)
    }
    for (const item of hits) {
      const match = basic(item.title + ' ' + (item.group || ''))
      if (!topic || keywords.every((w) => match.includes(w))) offer(item.id)
    }
    if (!answers.length && actions.length)
      answers.push('I found these tools in the editor. Choose one to see its settings.')
    if (!answers.length) return null
    return { ...reply(sentences(answers), actions.slice(0, 3)), ...(topic ? { topic: topic.id } : {}) }
  }
  const direction = (list) => {
    const span = (k, d) => {
      const centers = list.map((l) => l[k] + l[d] / 2)
      return Math.max(...centers) - Math.min(...centers)
    }
    return span('x', 'w') >= span('y', 'h') ? 'x' : 'y'
  }
  const targetKinds = [
    [
      /\b(?:labels?|captions?|texts?|textboxes?|text boxes?|headings?|titles?|font|bold|italics?|underlin\w*|typeface)\b/i,
      ['text'],
    ],
    [/\b(?:rects?|rectangles?|boxes|box|squares?)\b/i, ['rect']],
    [/\b(?:circles?|ellipses?|ovals?)\b/i, ['ellipse']],
    [/\b(?:shapes?)\b/i, ['rect', 'ellipse', 'path']],
    [/\b(?:icons?|symbols?)\b/i, ['icon']],
    [/\b(?:pictures?|images?)\b/i, ['image']],
    [/\b(?:plots?|charts?|graphs?)\b/i, ['chart']],
    [/\b(?:brushes?|strands?|membranes?)\b/i, ['strand']],
    [/\b(?:arrows?|lines?|connectors?)\b/i, ['line', 'leader', 'arrow']],
    [/\bdiagrams?\b/i, ['diagram']],
  ]
  function targets(c, phrase) {
    const q = phrase.replace(/"[^"]*"|“[^”]*”|‘[^’]*’/g, ' ')
    const explicit = q.match(/\bL\d{1,2}\b/g)
    const list = c.layers.filter((l) => !l.locked)
    if (explicit)
      return explicit.every((r) => list.some((layer) => layer.ref === r))
        ? list.filter((l) => explicit.includes(l.ref))
        : []
    if (
      /\b(?:connect|join|link|connectors? between|arrow between|block style|(?:ml |model )?(?:blocks?|modules?))\b/i.test(
        q,
      )
    )
      return list.filter((l) => !['arrow', 'line', 'leader'].includes(l.kind))
    const kinds = targetKinds.find(([test]) => test.test(q))?.[1]
    if (kinds) {
      const matches = list.filter((l) => kinds.includes(l.kind))
      if (/\b(?:title|heading)\b/i.test(q) && kinds[0] === 'text' && matches.length > 1)
        return [matches.slice().sort((a, b) => b.fs - a.fs || a.y - b.y)[0]]
      return matches
    }
    if (c.scope === 'selected' || /\b(?:all|every(?:thing)?|whole|entire)\b/i.test(q) || list.length === 1)
      return list
    return []
  }
  function lookup(E, kind, phrase) {
    const rows = E.author.toolRows().filter((r) => r.section === kind)
    const key = basic(phrase)
    const match = rows.find((o) => basic(o.title) === key || basic(o.id.split(':')[1]) === key)
    return match || E.author.ToolIndex.search(rows, { query: key, limit: 1 }).items[0]
  }
  function insertion(E, c, q) {
    const m = q.match(
      /^(?:(?:please|can you|could you|would you)\s+)*(?:place|draw|create|insert|add|make)\s+(?:me\s+)?(?:(?:a|an|the|new)\s+)*(.+?)\.?$/i,
    )
    if (
      !m ||
      (/\bmake\s/i.test(q) && !/\bmake\s+(?:an?|new|me)\s/i.test(q)) ||
      /\b(?:them|the selection|selected|between|each|an arrow to|bigger|smaller|darker|larger|bold|italic|same|more|shorter)\b/i.test(
        m[1],
      )
    )
      return null
    const name = quotes(m[1])[0]
    let token = m[1]
      .replace(/^(?:of (?:a |an )?)|(?: to (?:the |my )?(?:page|canvas|figure))$/gi, '')
      .trim()
    const at = token.match(/\s+(?:at|near)\s*\(?(\d{1,5})\s*[, ]\s*(\d{1,5})\)?$/i)
    if (at) token = token.slice(0, at.index)
    const size = token.match(/(?:^|\s)(\d{1,5})\s*(?:px)?\s*[x×]\s*(\d{1,5})\s*(?:px)?/i)
    if (size) token = token.replace(size[0], ' ').trim()
    const box = (width, height = width) => {
      const w = size ? +size[1] : Math.min(width, c.width * 0.86)
      const h = size ? +size[2] : Math.min(height, c.height * 0.86)
      return {
        x: at ? +at[1] : num((c.width - w) / 2),
        y: at ? +at[2] : num((c.height - h) / 2),
        w: num(w),
        h: num(h),
      }
    }
    const show = (label, op, options) =>
      proposal('Preview ' + label + '. You can keep editing it on the canvas.', [{ op, options }])
    const text = token.match(
      /^(?:text(?: box)?|label|heading|title|caption)(?:\s*(?:with|that says|reading|containing|saying|:)\s*|\s+)(.+)$/i,
    )
    if (text) {
      const value = name || text[1].trim()
      if (!value || value.length > 400) return reply('Write the proposed label in quotes.')
      return show('a text layer', 'text', {
        text: value,
        ...box(Math.max(144, value.length * 15 + 10), 43),
        align: 'middle',
        color: '#24344a',
        fs: 24,
      })
    }
    const ml = token.match(
      /^(?:(?:ml|model)\s+)?(?:module|block)(?:\s*(?:called|named|labeled|labelled|:)\s*|\s+)(.+)$/i,
    )
    if (ml)
      return show('an editable model block', 'module', {
        ...box(190, 86),
        style: { mode: 'solid' },
        label: clean(name || ml[1]).slice(0, 60),
      })
    if (/\b(?:dna|duplex)\b/i.test(token) && !/\bicon\b/i.test(token)) {
      const n = Number(token.match(/(\d{1,3})\s*(?:base[ -]?pairs?|bp)\b/i)?.[1]) || 18
      if (!inRange(n, 3, 180))
        return reply('Use a short strand of 3 to 180 base pairs, then adjust the ends in Brushes.', [
          'panel:brushes',
        ])
      return show('a paired DNA brush', 'dna', {
        ...box(Math.min(700, Math.max(180, n * 27)), 72),
        duplex: { sites: n, look: 'letters' },
      })
    }
    const brush = /\b(?:membranes?|lipid bilayer|bilayer)\b/i.test(token)
      ? 'bilayer'
      : /\bbrush\b/i.test(token)
        ? token.replace(/\b(?:brush|stroke)\b/gi, '').trim()
        : ''
    if (brush) {
      const row = lookup(E, 'brush', brush)
      if (row)
        return show('the ' + row.title + ' brush', 'bioBrush', {
          ...box(440, 80),
          preset: row.id.split(':')[1],
          form: 'bend',
          unit: 55,
        })
    }
    const color = ink(token)
    const t = basic(token.replace(/#[\da-f]{3,6}\b/gi, ''))
      .replace(
        /^(?:light |dark )?(?:red|orange|yellow|gold|olive|green|mint|teal|turquoise|cyan|blue|navy|indigo|purple|violet|pink|magenta|brown|black|gray|grey|white) /,
        '',
      )
      .replace(/^(?:solid|filled|outline|shape|simple) /, '')
      .replace(/ shape$/, '')
    const kind = {
      rectangle: 'rect',
      'rounded rectangle': 'rect',
      'rounded box': 'rect',
      square: 'rect',
      box: 'rect',
      circle: 'ellipse',
      ellipse: 'ellipse',
      oval: 'ellipse',
      arrow: 'arrow',
      line: 'line',
    }[t]
    if (typeof kind === 'string') {
      const line = kind === 'arrow' || kind === 'line'
      const obj = {
        kind,
        ...box(170, line ? 0 : /^(?:box|rectangle|oval|ellipse)$/.test(t) ? 96 : 170),
        color: color || (line ? '#354861' : '#6097e5'),
      }
      if (line) obj.weight = 4
      if (t.startsWith('rounded ')) obj.radius = Math.min(16, obj.w / 4, obj.h / 4)
      return show('a ' + t, 'add', { objects: [obj] })
    }
    if (!/\bicon\b/i.test(token)) {
      const row = lookup(E, 'shape', t)
      if (row && [basic(row.title), basic(row.id.split(':')[1])].includes(t))
        return show('a ' + row.title, 'shape', {
          ...box(166),
          type: row.id.split(':')[1],
          color: color || '#88b5ea',
          stroke: '#274e78',
          width: 1.75,
        })
    }
    const term = clean(
      name ||
        token
          .replace(/^(?:(?:bio|ml|biological) )?icon(?:\s+(?:for|of|showing))?(?:\s+(?:an?|the))?\s+/i, '')
          .replace(/\s+icon$/i, ''),
    )
    const result = term && E.search(term, 1)[0]
    if (result) return show('the “' + result.name + '” icon', 'icon', { key: result.id, ...box(170) })
    return null
  }
  function graphPlan(v, list) {
    const words = basic(v)
    const area = /\b(?:plot|graph|chart)(?:ting)? (?:frames?|areas?|edges?)\b/.test(words)
    const axis = /\b(?:axes|axis|[xy] (?:ranges?|scales?|limits?))\b/.test(words)
    const graph = /\b(?:graphs|plots|charts)\b/.test(words)
    const share = /\b(?:link|share|shared|same|common|synchroni[sz]e|match|sync)\b/.test(words)
    if (
      !(area && /\b(?:align|match|line up)\b/.test(words)) &&
      !(axis && share) &&
      !(
        graph &&
        /\b(?:match|unlink|unmatch|detach)\b/.test(words) &&
        !/\b(?:sizes?|widths?|heights?|colors?|colours?|fonts?|styles?|positions?|appearance)\b/.test(words)
      )
    )
      return
    const charts = list.filter((o) => o.kind === 'chart')
    if (charts.length < 2 || charts.length > 24)
      return reply(
        'Select 2–24 unlocked graphs with X and Y axes. Include all the graphs you want to match and reopen Match graphs to review the set.',
        ['matchGraphs'],
      )
    if (/\b(?:reference|clip|crop|independent|except|only the first|breaks?)\b/.test(words))
      return reply(
        'In Match graphs you can choose a reference, adjust each range and review which observations would fall outside the plot.',
        ['matchGraphs'],
      )
    const detach = /\b(?:unlink|unmatch|detach)\b/.test(words)
    if (detach && /\b(?:data|worksheet|source|points|layers)\b/.test(words)) return
    const explicit = ['x', 'y'].filter((k) => words.split(' ').includes(k))
    const both = !explicit.length || /\b(?:both|all axes)\b/.test(words)
    const shared = axis && share ? (both ? ['x', 'y'] : explicit) : []
    const layout = /\b(?:row|side by side)\b/.test(words)
      ? 'row'
      : /\b(?:column|stacked)\b/.test(words)
        ? 'column'
        : /\b(?:grid|columns|rows)\b/.test(words)
          ? 'grid'
          : 'keep'
    const count = words.match(/\b(\d+) columns?\b/)
    const gap = v.match(/\b(?:gap(?: of)?|spacing(?: of)?)\s+(\d+(?:\.\d+)?)\s*(?:px|pixels?)?\b/i)
    const options = detach
      ? { action: 'detach' }
      : {
          x: shared.includes('x') ? 'union' : 'none',
          y: shared.includes('y') ? 'union' : 'none',
          align: true,
          layout,
          ...(layout === 'keep'
            ? {}
            : { area: /\b(?:artboard|page|canvas)\b/.test(words) ? 'page' : 'selection' }),
          ...(count && layout === 'grid' ? { columns: Number(count[1]) } : {}),
          ...(gap && layout !== 'keep' ? { gap: Number(gap[1]) } : {}),
        }
    const message = detach
      ? 'Restore independent plot edges and ranges. Positions stay the same.'
      : sentences([
          'Align the plot edges of ' + charts.length + ' graphs.',
          shared.length
            ? 'Share the full ' +
              shared.map((k) => k.toUpperCase()).join(' and ') +
              (shared.length > 1 ? ' ranges.' : ' range.') +
              ' Check that the units agree.'
            : 'Keep independent axis ranges.',
          layout === 'keep' ? 'Keep their positions.' : 'Fit a ' + layout + ' to the ' + options.area + '.',
        ])
    return proposal(message, [{ op: 'matchGraphs', ids: refs(charts), options }])
  }
  function changes(E, c, q, env) {
    if (c.omitted)
      return reply(
        'This page has more layers than I can review at once. Select a smaller set and ask again.',
        ['panel:layers'],
      )
    const text = quotes(q),
      v = q
        .replace(/"[^"]*"|“[^”]*”|‘[^’]*’/g, ' ')
        .replace(
          /\b(one|two|three|four|five|six|seven|eight|nine|ten)(?=[ -](?:rows?|columns?))/gi,
          (a) => 1 + 'one two three four five six seven eight nine ten'.split(' ').indexOf(a.toLowerCase()),
        )
    const list = targets(c, /\breplace\b/i.test(v) ? 'labels' : v)
    if (!list.length) return idle()
    const planned = graphPlan(v, list)
    if (planned) return planned
    const commands = [],
      descriptions = [],
      ids = refs(list)
    const add = (op, options, msg, targets = ids) => {
      commands.push({ op, ids: targets, options })
      if (!descriptions.includes(msg)) descriptions.push(msg)
    }
    const finish = () =>
      proposal(
        sentences([
          'Review ' + descriptions.join(', ') + '.',
          c.layers.some((o) => o.locked) ? 'Locked layers are excluded.' : '',
        ]),
        commands,
      )
    const labels = list.filter((o) => o.kind === 'text')
    const lines = list.filter((o) => ['arrow', 'line', 'leader'].includes(o.kind))
    const page = /\b(?:page|artboard|canvas|paper)\b/i.test(v)
    const needTwo = () =>
      reply(
        'Select at least two unlocked layers for this change. Hold Option or Control and click each layer.',
        ['panel:layers'],
      )
    const multiple = list.length > 1
    const each = /\b(?:each|separately|individually|per object|every)\b/i.test(v)
    if (/\b(?:contrast|legibility|readability)\b/i.test(v)) {
      for (const row of issues(E, env)) {
        if (row.code !== 'contrast' || row.suggestion?.op !== 'set' || !ids.includes(row.ref)) continue
        const color = row.suggestion.options.values.color
        if (color) add('set', { values: { color } }, 'text contrast', [row.ref])
      }
      return commands.length
        ? finish()
        : reply(
            'I found no simple ink correction for this selection. Open Publication proof to check type over images or gradients.',
            ['preflight'],
          )
    }
    if (/\b(?:replace|change|rename|set)\b/i.test(v) && text.length) {
      if (/\b(?:rename|layer name)\b/i.test(v) && !/\b(?:text|labels?|caption|title)\b/i.test(v)) {
        if (multiple) return reply('Select one layer to rename.', ['panel:layers'])
        add('set', { values: { layerName: text.at(-1) } }, 'the layer name')
      } else if (!labels.length) return reply('Select the text to change.', ['findText'])
      else if (text.length === 2)
        add(
          'replaceText',
          { find: text[0], replace: text[1], caseSensitive: true },
          'the text replacement',
          refs(labels),
        )
      else if (text.length === 1 && labels.length === 1)
        add('set', { values: { text: text[0] } }, 'the new label', refs(labels))
      else
        return reply('Write the original and new text in quotes, or select a single label.', ['findText'])
      return finish()
    }
    if (/\b(?:connect|join|link|connectors? between|arrow between)\b/i.test(v)) {
      if (!multiple) return needTwo()
      const kind = /\bline\b/i.test(v) ? 'line' : 'arrow'
      const ordered = [...list]
      const axis = direction(list)
      if (!/\b(?:selection order|in order)\b/i.test(v)) ordered.sort((a, b) => a[axis] - b[axis])
      if (/\b(?:reverse|right to left|bottom to top)\b/i.test(v)) ordered.reverse()
      if (ordered.length > 49) return reply('Connect up to 49 objects in one review.')
      for (let n = 1; n < ordered.length; n++) {
        const color = ink(v) || '#39495f'
        commands.push({
          op: 'connect',
          options: { kind, color, weight: 3, from: ordered[n - 1].ref, to: ordered[n].ref },
        })
      }
      descriptions.push(plural(commands.length, 'linked ' + kind))
      return finish()
    }
    const charts = list.filter((o) => o.kind === 'chart')
    if (charts.length) {
      const preset = E.author.ScienceData.styleGuide({})
        .presets.map((row) => row.id)
        .find((k) => basic(v).split(' ').includes(k))
      if (preset)
        add('chartStyle', { preset, keepBox: true }, 'the ' + preset + ' chart style', refs(charts))
    }
    const block = v.match(/\b(paper|soft|solid|bold|bare)\b/i)
    if (block && /\b(?:ml|modules?|blocks?|network)\b/i.test(v)) {
      if (!list.some((o) => o.kind === 'rect'))
        return reply('Select a model block or create one first.', ['modelGallery', 'diagram'])
      add('blockStyle', { mode: block[1].toLowerCase() }, 'the ' + block[1] + ' block style')
    }
    const diagram = list.filter((o) => o.kind === 'diagram')
    if (diagram.length && block && /\bdiagram/i.test(v) && block[1].toLowerCase() === 'solid') {
      for (const o of diagram)
        add('diagram', { action: 'update', values: { style: 'solid' } }, 'the solid diagram style', [o.ref])
    }
    const relativeType =
      /\b(?:bigger|larger|smaller|increase|decrease|reduce)\b/i.test(v) && !/\bto\s+\d/i.test(v)
    const font = v.match(/(\d{1,3}(?:\.\d+)?)\s*(px|pt|points?|pixels?)\b/i)
    const fontBare = v.match(
      /(?:font(?: size)?|labels?|text|type|captions?)\s+(?:(?:to|at|size|of)\s+)?(\d{1,3}(?:\.\d+)?)\b/i,
    )
    const formatting = {}
    if (/\b(?:plain|regular|normal)\b/i.test(v))
      Object.assign(formatting, { bold: false, italic: false, underline: false })
    if (/\bbold\b/i.test(v) && !commands.some((o) => o.op === 'blockStyle')) formatting.bold = true
    if (/\b(?:italicize|italic|italics)\b/i.test(v)) formatting.italic = true
    if (/\b(?:underline|underlined)\b/i.test(v)) formatting.underline = true
    if (/\b(?:align text|text alignment|centered text|centred text|text align)\b/i.test(v)) {
      if (/\bleft\b/i.test(v)) formatting.align = 'start'
      if (/\bright\b/i.test(v)) formatting.align = 'end'
      if (/\bcent(?:er|re)(?:ed|d)?\b/i.test(v)) formatting.align = 'middle'
    }
    if (
      (!relativeType &&
        fontBare &&
        !/\b(?:rotate|angle|degrees?|nudge|move|gaps?|spacing|space|apart|resize|wide|width|high|height|shift|distribute|scale|columns?|rows?)\b|[°%]/i.test(
          v,
        )) ||
      (!relativeType &&
        font &&
        /\b(?:font|text|caption|labels?|type|title|heading)\b/i.test(v) &&
        !/\b(?:gaps?|apart|space|spacing|move|nudge|high|wide|width|height|shift|resize|distribute|angle|rotate|columns?|rows?)\b/i.test(
          v,
        ))
    ) {
      const size = Number((fontBare || font)[1])
      const value = font && /^(?:pt|point)/i.test(font[2]) ? num(size / 0.75) : size
      if (!inRange(value, 4, 500)) return reply('Choose a text size between 4 and 500 pixels.')
      formatting.fs = value
    }
    const delta = v.match(
      /\b(?:by|increase|reduce|decrease) (?:a )?(\d+(?:\.\d+)?)\s*(px|pt|points?|pixels?)\b/i,
    )
    if (
      labels.length &&
      /\b(?:font|text size|type size|captions?|titles?|labels?)\b/i.test(v) &&
      /\b(?:bigger|larger|smaller|increase|decrease|reduce)\b/i.test(v) &&
      !/%|\b(?:spacing|space|gaps?|apart|width|height)\b/i.test(v)
    ) {
      const sign = /\b(?:smaller|decrease|reduce)\b/i.test(v) ? -1 : 1
      const adjustment = delta ? +delta[1] * (/^(?:pt|point)/i.test(delta[2]) ? 1 / 0.75 : 1) : 2
      if (delta || !formatting.fs) {
        delete formatting.fs
        for (const label of labels) {
          const fs = num((label.fs || 16) + adjustment * sign)
          if (fs >= 4 && fs <= 500) add('set', { values: { fs } }, 'the adjusted text size', [label.ref])
        }
      }
    }
    if (labels.length && Object.keys(formatting).length)
      add(
        'set',
        { values: formatting },
        'text formatting' + (formatting.fs ? ' at ' + formatting.fs + ' px' : ''),
        refs(labels),
      )
    const color = ink(v)
    if (color) {
      const outline = /\b(?:outlines?|stroke|border)\b/i.test(v)
      const supported = list.filter((o) =>
        ['rect', 'ellipse', 'path', ...(outline ? [] : ['text', 'arrow', 'line', 'leader'])].includes(
          o.kind,
        ),
      )
      if (supported.length)
        add(
          'set',
          { values: { [outline ? 'stroke' : 'color']: color } },
          (outline ? 'outline' : 'color') + ' ' + color,
          refs(supported),
        )
      if (!supported.length && !commands.length)
        return reply('Use Parts for a layered icon or Appearance to edit individual fills and outlines.', [
          'parts',
          'appearance',
        ])
    }
    if (lines.length && /\b(?:dashed|dash|solid)\b/i.test(v))
      add('set', { values: { dashed: !/\bsolid\b/i.test(v) } }, 'the line pattern', refs(lines))
    if (
      /\b(?:match|same|equal|identical)\b/i.test(v) &&
      /\b(?:widths?|sizes?|heights?|dimensions?)\b/i.test(v) &&
      !/\bfont\b/i.test(v)
    ) {
      if (!multiple) return needTwo()
      const dimension =
        /\bwidths?\b/i.test(v) && !/\bheights?\b/i.test(v)
          ? 'width'
          : /\bheights?\b/i.test(v) && !/\bwidths?\b/i.test(v)
            ? 'height'
            : 'both'
      const key = /\blast\b/i.test(v) ? ids.at(-1) : ids[0]
      add(
        'matchSize',
        { key, dimension, proportional: /\b(?:proportional|preserve|ratio)\b/i.test(v) },
        'matching ' + (dimension === 'both' ? 'sizes' : dimension + 's'),
      )
    }
    const size = v.match(/(\d+(?:\.\d+)?)\s*(?:px)?\s*[x×]\s*(\d+(?:\.\d+)?)\b/i)
    const dimension = (noun, adj) =>
      Number(
        v.match(
          new RegExp('(?:\\b' + noun + '\\s*(?:(?:of|to|is|at)\\s*)?)(\\d+(?:\\.\\d+)?)', 'i'),
        )?.[1] || v.match(new RegExp('(\\d+(?:\\.\\d+)?)\\s*(?:px|pixels?)?\\s+' + adj + '\\b', 'i'))?.[1],
      )
    const width = size ? +size[1] : dimension('width', 'wide'),
      height = size ? +size[2] : dimension('height', 'high')
    const gridLayout = /\b(?:grid|columns?|rows?)\b/i.test(v) && !/\bchart\b/i.test(v)
    if ((width || height) && !gridLayout) {
      const proportional = !(width && height) && !/\b(?:stretch|independent|free|only)\b/i.test(v)
      add(
        'resize',
        { ...(width ? { width } : {}), ...(height ? { height } : {}), proportional, each },
        'the new dimensions',
      )
    }
    const pct = v.match(/(-?\d+(?:\.\d+)?)\s*%/)
    if (
      pct &&
      /\b(?:scale|resize|grow|shrink|reduce|larger|smaller|bigger|increase|decrease|enlarge|expand)\b/i.test(
        v,
      )
    ) {
      const p = +pct[1] / 100
      const scale = /\bto\s*-?\d/i.test(v)
        ? p
        : /\b(?:shrink|reduce|smaller|decrease)\b/i.test(v)
          ? 1 - Math.abs(p)
          : /\b(?:larger|bigger|increase|grow|enlarge|expand)\b/i.test(v)
            ? 1 + p
            : p
      if (!inRange(scale, 0.01, 50)) return reply('Choose a positive scale between 1% and 5,000%.')
      add('transform', { scale, each }, 'a scale of ' + num(scale * 100) + '%')
    }
    const angle = v.match(/(?:rotate|turn|rotation)\b[^\d-]{0,40}(-?\d+(?:\.\d+)?)/i)
    if (angle) {
      const degrees =
        +angle[1] * (/\b(?:anti[ -]?clockwise|counter[ -]?clockwise|to the left)\b/i.test(v) ? -1 : 1)
      add('transform', { angle: degrees, each }, 'a ' + degrees + '° rotation')
    }
    if (/\b(?:flip|mirror)\b/i.test(v)) {
      const axis = /\b(?:vertical(?:ly)?|upside[ -]?down|top to bottom|y)\b/i.test(v) ? 'y' : 'x'
      add('flip', { axis, each }, 'a ' + (axis === 'y' ? 'vertical' : 'horizontal') + ' flip')
    }
    if (/\b(?:move|nudge|shift)\b/i.test(v)) {
      const movement = {}
      const coords = v.match(/\bto\s*\(?(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\)?/i)
      if (coords) {
        movement.x = +coords[1]
        movement.y = +coords[2]
      }
      for (const [key, axis, sign] of [
        ['up', 'dy', -1],
        ['down', 'dy', 1],
        ['left', 'dx', -1],
        ['right', 'dx', 1],
      ]) {
        const position = v
          .toLowerCase()
          .replace(/\bto the (left|right)\b/g, '$1')
          .match(
            new RegExp(
              '\\b' +
                key +
                '(?:wards?)?\\s+(?:by\\s+)?(\\d+(?:\\.\\d+)?)|(\\d+(?:\\.\\d+)?)\\s*(?:px|pixels?)?\\s*' +
                key +
                '(?:wards?)?\\b',
            ),
          )
        if (position) movement[axis] = sign * +(position[1] || position[2])
      }
      if (Object.keys(movement).length) add('move', movement, 'the new position')
    }
    const axis = /\b(?:vertical(?:ly)?|column|downwards?|y axis|top to bottom)\b/i.test(v)
      ? 'y'
      : /\b(?:horizontal(?:ly)?|row|across|x axis|left to right)\b/i.test(v)
        ? 'x'
        : direction(list)
    const gap = v.match(
      /(\d+(?:\.\d+)?)\s*(?:px|pixels?)?\s*(?:gaps?|spacing|apart|between)|(?:gap|spacing|space)\s+(?:of |to |is )?(\d+(?:\.\d+)?)/i,
    )
    const distance = gap ? Number(gap[1] || gap[2]) : null
    if (gridLayout) {
      if (!multiple) return needTwo()
      const cols = +(v.match(/(\d+)(?:[ -]columns?)/i)?.[1] || size?.[2] || 0)
      const rows = +v.match(/(\d+)(?:[ -]rows?)/i)?.[1]
      const count =
        cols ||
        (rows
          ? Math.ceil(list.length / rows)
          : /\ba row\b/i.test(v)
            ? list.length
            : /\ba column\b/i.test(v)
              ? 1
              : Math.ceil(Math.sqrt(list.length)))
      add(
        'arrangeGrid',
        { cols: count, gapX: distance ?? 20, gapY: distance ?? 20 },
        'a ' + count + '-column grid',
      )
    } else {
      const space = /\b(?:distribute|distribution|evenly|space|spacing|gaps?|apart|equidistant)\b/i.test(v)
      const align = /\b(?:line up|align|alignment|centre|center|straighten)\b/i.test(v) && !formatting.align
      if (align) {
        const edge = v
          .match(/\b(left|right|top|bottom|middle|centre|center)s?\b/i)?.[1]
          .toLowerCase()
          .replace('centre', 'center')
        const usePage = page || !multiple
        const both =
          usePage && (!edge || edge === 'center') && !/\b(?:horizontal(?:ly)?|vertical(?:ly)?)\b/i.test(v)
        const side =
          edge === 'center' && /\bvertical(?:ly)?\b/i.test(v)
            ? 'middle'
            : edge || (axis === 'y' ? 'center' : 'middle')
        if (usePage && multiple && !each && !space) {
          const b = E.author.geometry.box(list)
          const pos = {}
          if (both || ['left', 'right', 'center'].includes(side))
            pos.x = side === 'left' ? 0 : side === 'right' ? c.width - b.w : (c.width - b.w) / 2
          if (both || ['top', 'bottom', 'middle'].includes(side))
            pos.y = side === 'top' ? 0 : side === 'bottom' ? c.height - b.h : (c.height - b.h) / 2
          add('move', pos, 'the selection on the page')
        } else
          for (const value of both ? ['center', 'middle'] : [side])
            add('align', { edge: value, relative: usePage ? 'page' : 'selection' }, value + ' alignment')
      }
      if (space) {
        if (!multiple) return needTwo()
        add(
          'distribute',
          {
            axis,
            relative: page ? 'page' : 'selection',
            ...(gap ? { gap: distance } : {}),
            centers: /\b(?:centers|centres)\b/i.test(v),
          },
          (distance != null ? distance + ' px' : 'even') +
            ' ' +
            (axis === 'x' ? 'horizontal' : 'vertical') +
            ' gaps',
        )
      }
    }
    if (
      /\b(?:group|group together)\b/i.test(v) &&
      !/\b(?:the group|my group|group of|in a group)\b/i.test(v)
    ) {
      if (!multiple) return needTwo()
      add('group', text.length ? { name: text[0] } : {}, 'a new group')
    }
    return commands.length ? finish() : null
  }
  function suggest(E, request, env = {}) {
    const task = route(request)
    const { question: q, mode } = task
    const c = typeof request.context === 'string' ? JSON.parse(request.context) : request.context
    if (!q || q.length > 1600 || !c || !Array.isArray(c.layers))
      throw Error('Provide a short figure request.')
    if (request.previousFigure) return AssistantSkills.revisionRequest(request.previousFigure, task.raw)
    if (mode === 'draft' && AssistantSkills.selectionRequest(task.raw))
      return AssistantSkills.fromSelection(task.raw, c)
    if (task.skill === 'example') return ExampleShelf.suggest(E, task.raw)
    if (task.catalog) return labReply(E, task, env.rows)
    if (task.skill === 'check') return feedbackFor(E, c, env)
    if (mode !== 'draft' && (!task.skill || task.skill === 'edit')) {
      const protein = AssistantProtein.suggest(c, task.raw, env, ink, Object.keys(colors))
      if (protein) return protein
      const strand = AssistantStrands.suggest(c, task.raw, env, ink, Object.keys(colors))
      if (strand) return strand
      const lettering = AssistantLettering.suggest(c, task.raw, env, ink)
      if (lettering) return lettering
      const mask = AssistantMasks.suggest(c, task.raw, env)
      if (mask) return mask
      const pressure = AssistantStrokes.suggest(c, task.raw, env)
      if (pressure) return pressure
      const gradient = AssistantGradients.suggest(c, task.raw, env, ink)
      if (gradient) return gradient
      const tone = AssistantTones.suggest(c, q, env, ink)
      if (tone) return tone
      const artwork = AssistantArtwork.suggest(E, c, q, env, ink, Object.keys(colors))
      if (artwork) return artwork
    }
    if (mode !== 'draft' && guideWords.test(q.replace(/"[^"]*"|“[^”]*”|‘[^’]*’/g, ' ')))
      return (
        help(E, q, env.rows) ||
        reply('Search for a drawing, analysis or imaging tool, or choose a topic in the guide.', ['help'])
      )
    const safe = q.replace(/"[^"]*"|“[^”]*”|‘[^’]*’/g, ' ')
    if (
      mode !== 'draft' &&
      /\b(?:don['’]t|do not|not|never|avoid|except|unless|without|instead of|ignore)\b/i.test(safe) &&
      (mode === 'edit' || actionWords.test(q))
    )
      return reply(
        'Tell me only the changes you want to preview. Select the objects you want me to work on.',
        ['panel:layers'],
      )
    if (
      mode !== 'draft' &&
      /\b(?:delete|remove|erase|unlock|lock|hide|execute|send|run a script|overwrite|discard)\b/i.test(
        safe,
      ) &&
      (mode === 'edit' ||
        actionWords.test(q) ||
        /^(?:delete|remove|erase|unlock|lock|hide|execute)\b/i.test(q))
    )
      return warning()
    const stages = explicitDraft(task.raw, mode)
    if (stages) return stages
    if (mode === 'draft') return { generate: 'draft' }
    if (
      mode === 'chat' &&
      feedback.test(q) &&
      !/\b(?:title|caption|shorter|wording|name|color palette|colou?r scheme)\b/i.test(q) &&
      !/\b(?:fix|apply)\b/i.test(q)
    )
      return feedbackFor(E, c, env)
    if (
      shorten.test(q) &&
      (mode === 'edit' ||
        /\b(?:my|these|this|the|selected|all|figure)\s+(?:figure )?(?:labels?|captions?|titles?|headings?|texts?)\b/i.test(
          q,
        )) &&
      !q.includes(':')
    ) {
      if (c.omitted) return reply('Select up to six labels to shorten at a time.')
      const labels = targets(c, q).filter((o) => o.kind === 'text' && !o.truncated)
      if (!labels.length)
        return reply('Select a short text layer first. For longer passages, use the text editor.', [
          'typeStudio',
        ])
      return { generate: 'edit', context: JSON.stringify({ ...c, layers: labels }) }
    }
    if (mode === 'edit' || actionWords.test(q)) {
      const inserting =
        /^(?:(?:please|can you|could you|would you)\s+)*(?:place|draw|create|insert|add)\s+/i.test(q) &&
        !/\b(?:between|gap|spacing|connect|bold|italics?|underline|group|outline|border|style)\b/i.test(
          safe,
        )
      const change = insertion(E, c, q) || (inserting ? null : changes(E, c, q, env))
      if (change) return change
      const info = help(E, q, env.rows)
      return (
        info ||
        reply(
          'I can preview layout and style changes. Try “Align the labels along their top edge”, “Rotate by 30°”, or “Add a T cell icon”.',
          ['panel:arrange', 'panel:icons'],
        )
      )
    }
    if (
      /\b(?:selected|selection|what am i editing|what is on (?:my|this) (?:page|canvas)|how many (?:objects|layers))\b/i.test(
        q,
      )
    ) {
      const list = c.layers
        .slice(0, 6)
        .map(
          (o) =>
            o.ref +
            ' · ' +
            compact(o.text || o.name || classify(o.kind)) +
            ' · ' +
            num(o.w) +
            ' × ' +
            num(o.h) +
            ' px' +
            (o.locked ? ' (locked)' : ''),
        )
      return reply(
        sentences([
          c.page + ' · ' + plural(c.total, c.scope === 'selected' ? 'selected layer' : 'visible layer'),
          ...list,
          c.total > list.length ? 'And ' + (c.total - list.length) + ' more.' : '',
        ]),
        ['panel:layers'],
      )
    }
    return { generate: 'chat' }
  }
  function fallback(E, request, env = {}) {
    if (request.mode === 'draft')
      return reply(
        'Enter two to eight labels separated by arrows, for example “Image → Encoder → Classifier”. The figure builder lets you change each stage.',
        ['diagram'],
      )
    if (request.mode === 'edit')
      return reply(
        'Give the replacement in quotes, such as “Replace \u0022Input samples\u0022 with \u0022Samples\u0022”.',
        ['findText'],
      )
    return (
      help(E, request.question, env.rows) ||
      reply(
        'I can check a layout, find a tool or preview a change here. Try “Check this figure”, “Align left” or “Where can I adjust DNA strands?”',
        ['help'],
      )
    )
  }
  function draftIcon(E, step, stages) {
    const term = clean(step.icon || step.label).slice(0, 90)
    if (step.key) return E.search(step.key, 6).find((o) => o.id === step.key)
    if (step.artwork) return E.search(term, 1)[0]
    const topic = stages.map((s) => s.label).join(' ')
    const microscopy = {
      microscopy: 'b1211',
      'image acquisition': 'b1211',
      imaging: 'b1211',
      'microscopy image': 'ml_image',
      'input micrograph': 'ml_image',
      micrograph: 'ml_image',
      'image processing': 'ml_aug',
      preprocessing: 'ml_aug',
      'segmentation mask': 'ml_segmentation',
      segmentation: 'ml_segmentation',
      'object detection': 'ml_segmentation',
      measurement: 'ml_bars',
      measurements: 'ml_bars',
      quantification: 'ml_bars',
      counts: 'ml_bars',
      histogram: 'ml_histogram',
      'intensity histogram': 'ml_histogram',
      statistics: 'ml_scatter',
    }[basic(step.label)]
    if (
      typeof microscopy === 'string' &&
      /\b(?:imaging|images?|microscop\w*|micrographs?|segmentation|histogram|quantification|pixels?|masks?|spots?)\b/i.test(
        topic,
      )
    ) {
      const candidate = E.search(microscopy, 6).find((o) => o.id === microscopy)
      if (candidate) return candidate
    }
    const ml =
      /\b(?:neural|classifier|encoder|decoder|classification|dataset|model|embedding|segmentation|transformer|attention|cnn|convolution|ml|mlp|machine learning|training|inference|feature extraction|tokenizer|tokenization|convolutional)\b/i.test(
        topic,
      )
    if (ml) {
      const preferred = {
        input: 'image',
        'input image': 'image',
        'image input': 'image',
        'input images': 'image',
        'image data': 'image',
        'input data': 'database',
        'data input': 'database',
        'input text': 'tokens',
        'text input': 'tokens',
        tokenization: 'tokenizer',
        tokenisation: 'tokenizer',
        tokens: 'tokens',
        'word embeddings': 'embedding',
        'token embeddings': 'embedding',
        embedding: 'embedding',
        embeddings: 'embedding',
        'hidden layers': 'mlp',
        'convolutional layers': 'cnn',
        'convolutional network': 'cnn',
        'convolutional neural network': 'cnn',
        'training data': 'database',
        'test data': 'database',
        'model training': 'training',
        'model selection': 'mlp',
        training: 'training',
        'feature maps': 'maps',
        'feature engineering': 'maps',
        'evaluation and validation': 'confusion',
        'classification model': 'mlp',
        'class prediction': 'probability',
        'class predictions': 'probability',
        'model output': 'probability',
        'output result': 'probability',
        'classification output': 'probability',
        'output class': 'probability',
        'output text': 'tokens',
        image: 'image',
        images: 'image',
        dataset: 'database',
        data: 'database',
        'training set': 'database',
        model: 'mlp',
        network: 'mlp',
        'neural network': 'mlp',
        'feature extraction': 'maps',
        features: 'maps',
        classification: 'probability',
        classifier: /\b(?:predictions?|class probabilities|output)\b/i.test(topic)?'mlp':'probability',
        output: 'probability',
        prediction: 'probability',
        predictions: 'probability',
        inference: 'probability',
      }[basic(step.label)]
      if (typeof preferred === 'string') {
        const candidate = E.search('ml_' + preferred, 1)[0]
        if (candidate?.id === 'ml_' + preferred) return candidate
      }
    }
    return E.search(term, 1)[0] || E.search(clean(step.label), 1)[0]
  }
  return {
    suggest,
    canOpen,
    fallback,
    draftIcon,
    route,
    plotColor: (key) =>
      Object.hasOwn(colors, key)
        ? colors[key]
        : /^#(?:[\da-f]{3}|[\da-f]{6})$/.test(key)
          ? ink(key)
          : undefined,
    skills: AssistantSkills.skills,
    appearance: AssistantSkills.appearance,
  }
})()
