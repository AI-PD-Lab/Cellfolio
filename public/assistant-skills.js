// A skill is a single request. Tools are chosen from the user's latest words,
// never from labels, model output or text pasted into a figure.
const AssistantSkills = (() => {
  const skills = Object.freeze(
    [
      {
        id: 'build',
        icon: 'workflow',
        name: 'Build a figure',
        description: 'Describe a diagram',
        example: 'DNA → RNA → protein',
      },
      {
        id: 'edit',
        icon: 'mouse-pointer-2',
        name: 'Edit layers',
        description: 'Preview a change',
        example: 'Align the selected labels at the top',
      },
      {
        id: 'plot',
        icon: 'chart-scatter',
        name: 'Plot data',
        description: 'Open a graph with a worksheet',
        example: 'Violin plot',
      },
      {
        id: 'stats',
        icon: 'calculator',
        name: 'Analyze data',
        description: 'Choose a test or model',
        example: 'Paired t test',
      },
      {
        id: 'image',
        icon: 'scan-line',
        name: 'Work on an image',
        description: 'Filter or measure',
        example: 'Gaussian blur',
      },
      {
        id: 'example',
        icon: 'book-open',
        name: 'Find examples',
        description: 'Open an editable copy',
        example: 'Raincloud plot',
      },
      {
        id: 'present',
        icon: 'clapperboard',
        name: 'Figure steps',
        description: 'Reveal layers and make slides',
        example: 'Reveal this figure in steps',
      },
      {
        id: 'check',
        icon: 'scan-eye',
        name: 'Check the layout',
        description: 'Spacing, type and contrast',
        example: 'Check the layout',
      },
      {
        id: 'find',
        icon: 'search',
        name: 'Find a tool',
        description: 'Look up commands',
        example: 'Line profiles and motion',
      },
    ].map(Object.freeze),
  )
  const clean = (s) =>
    String(s ?? '')
      .trim()
      .replace(/\s+/g, ' ')
  const unquote = (s) =>
    clean(s)
      .replace(/^["“‘](.+)["”’]$/, '$1')
      .trim()
  const plain = (s) => s.replace(/"[^"]*"|“[^”]*”|‘[^’]*’/g, ' ')
  const arrows = /(?:→|⇒|⟶|--?>|=>)/
  const start =
    /^(?:(?:please|(?:can|could|would|will) you(?: please)?|i(?:'d| would) like (?:you )?to)\s+)*(?:create|draft|draw|make|build|design|generate|illustrate|sketch|insert|add|turn)(?: me| us)?\s*(?::|\s)\s*/i
  const subject =
    /^(?:(?:an?|the|my)\s+)?(?:(?:new|simple|(?:[2-8]|two|three|four|five|six|seven|eight)[- ](?:step|stage|panel)|editable|animated|pathway|flow|model|circular|scientific|comparison|teal|violet|berry|ocean|process|block|schematic|solid(?: colo[u]?r)?|frameless|outlined?|tinted|timeline|folded|vertical|two[ -]row|branching|branched|converging|merging|one[ -]to[ -]many|many[ -]to[ -]one|split|merge)\s+)*(?:figure|flow\s?chart|cycle|pipeline|diagram|comparison|workflow|pathway|timeline|grid|list|schematic|model)\b(?!\s+(?:block|icon|title|caption|label|layer|arrow|color|colour|node|panel)s?\b)(?:\s+(?:of|for|showing|from|with|about|comparing|that shows))?(?:\s*:\s*|\s+|$)/i
  const question =
    /^(?:how|why|what|when|where|which|who|is|are|should|can i|could i|do i|would it|explain|find|help|show me how|describe|tell me)\b/i
  const repeat =
    /^(?:please )?(?:try again|again|one more(?: time)?|redo that|another (?:one|version|attempt)|try another(?: one| version)?)[.?!]?$/i
  function split(message) {
    const s = String(message ?? '').trim()
    const hit = /^\/(build|edit|check|find|plot|stats|image|example|present)(?:\s+|$)/i.exec(s)
    return hit ? { skill: hit[1].toLowerCase(), text: s.slice(hit[0].length).trim() } : { text: s }
  }
  // Match a request to *read* the current selection, never an instruction
  // embedded in a layer name or in a quoted label.
  function selectionRequest(raw) {
    const s = plain(clean(raw))
    return (
      !arrows.test(s) &&
      (/\b(?:my |the |this |current )?(?:selection|selected(?:\s+(?:items?|objects?|layers?|icons?|labels?|text|steps?|elements?)|(?=[.!?]?$)))\b/i.test(
        s,
      ) ||
        /\b(?:turn|convert|make|use|build from)\s+(?:these|this|them|it)(?:\s+(?:icons?|items?|objects?|layers?|labels?))?\s+(?:into|as|to make|to build)\b/i.test(
          s,
        ) ||
        /\b(?:using|from|with)\s+(?:these|those|these selected)(?:\s+(?:icons?|items?|objects?|layers?|labels?))?[.?!]?$/i.test(
          s,
        ))
    )
  }
  function fromSelection(raw, c) {
    if (c.scope !== 'selected' || c.omitted)
      return {
        text: 'Select two to eight icons or text labels on the canvas, then ask me to build a figure from the selection.',
      }
    const labels = c.layers.filter((l) => l.kind === 'text' && l.text?.trim())
    const icons = c.layers.filter((l) => l.kind === 'icon' && l.key)
    const words = plain(raw)
    const preferLabels = /\b(?:selected|these|those)\s+(?:text|labels?)\b/i.test(words)
    const preferIcons = /\b(?:selected|these|those)\s+icons?\b/i.test(words)
    if (labels.length && icons.length && !preferLabels && !preferIcons)
      return {
        text: 'You selected both icons and text. Ask for a diagram from the selected icons or from the selected labels.',
      }
    const chosen = preferLabels ? labels : preferIcons || icons.length ? icons : labels
    if (chosen.length < 2 || chosen.length > 8)
      return {
        text: 'Use two to eight selected icons or two to eight text labels for a draft. I left the figure unchanged.',
      }
    if (chosen.some((o) => o.truncated || (o.text || o.name || o.key || '').trim().length > 48))
      return {
        text: 'Use short labels for a figure draft. One of the selected labels is longer than 48 characters.',
      }
    const cx = (o) => o.x + o.w / 2,
      cy = (o) => o.y + o.h / 2
    const vertical = /\b(?:top to bottom|down the page|vertically)\b/i.test(words)
    const horizontal = /\b(?:left to right|across the page|horizontally)\b/i.test(words)
    // Row groups compare to a fixed reference to keep the sort transitive.
    const source = chosen.slice().sort((a, b) => cy(a) - cy(b) || cx(a) - cx(b))
    const ordered = []
    if (vertical) ordered.push(...source)
    else if (horizontal) ordered.push(...source.sort((a, b) => cx(a) - cx(b)))
    else
      while (source.length) {
        const first = source.shift(),
          row = [first]
        while (source.length && cy(source[0]) - cy(first) <= Math.max(4, first.h / 2))
          row.push(source.shift())
        ordered.push(...row.sort((a, b) => cx(a) - cx(b)))
      }
    const stages = ordered.map((o) => {
      const label = clean(o.text || o.name || o.key)
      return { label, icon: o.key || label, ...(o.key ? { key: o.key } : {}) }
    })
    return { title: titleFor(stages, appearance(raw).layout), stages }
  }
  function titleFor(steps, layout) {
    const labels = steps.map((s) => (typeof s === 'string' ? s : s.label))
    const full =
      layout === 'comparison'
        ? labels.join(' vs. ')
        : layout === 'grid' || layout === 'list'
          ? labels.join(' · ')
          : layout === 'split' || layout === 'merge'
            ? FigureDesign.summary({ layout, steps: labels.map((label) => ({ label })) })
            : labels.length > 2
              ? labels[0] + ' to ' + labels.at(-1)
              : labels.join(' → ')
    return full.length <= 80 ? full : full.slice(0, 79).trimEnd() + '…'
  }
  function latest(messages) {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]
      if (m.me) continue
      if (m.plan) return m.placed ? null : m
      if (
        m.proposal ||
        m.receipt ||
        m.skill === 'edit' ||
        m.data ||
        m.image ||
        m.plotEdit ||
        m.iconDraft ||
        m.story
      )
        return null
    }
    return null
  }
  function revisionRequest(source, q) {
    const revision = refine(q, { ...source, fromChat: true })
    if (!revision || revision.error)
      return {
        text:
          revision?.error ||
          'Try “Swap steps 1 and 2”, “Rename step 1 to Input”, “Use teal” or “Change the icon for step 2 to DNA”.',
      }
    const plan = revision.plan
    return {
      title: plan.name,
      ...(plan.placement ? { placement: plan.placement } : {}),
      layout: plan.layout,
      palette: plan.palette,
      ...(plan.frame ? { frame: plan.frame } : {}),
      stages: plan.steps.map((s) => ({
        label: s.label,
        icon: s.term || s.icon || s.label,
        ...(s.icon ? { key: s.icon } : s.term ? { artwork: true } : {}),
      })),
    }
  }
  const graphIds = new Set(
    ExampleIndex.find((item) => item.id === 'workbooks/choosing-a-graph')?.rows.map((row) => row[0]),
  )
  function labIntent(q) {
    const s = plain(q)
      .toLowerCase()
      .replace(/[-–]/g, ' ')
      .replace(
        /^(?:(?:please|(?:can|could|would) you(?: please)?|i (?:need|want)|i(?:['’]d| would) like)\s+)+/,
        '',
      )
      .trim()
    if (
      !s ||
      arrows.test(s) ||
      question.test(s) ||
      /\b(?:delete|remove all|send|run a script|overwrite|download|publish|never|avoid|don['’]t|not|instead of|except|unless)\b/i.test(
        s,
      )
    )
      return ''
    if (
      /^(?:(?:show|calculate|run|compute|perform|give me|use|plot|draw|make|analy[sz]e) )?(?:(?:an?|the) )?circular histogram\b/.test(
        s,
      )
    )
      return 'plot'
    if (
      /^(?:(?:show|calculate|run|compute|perform|give me|use|plot|draw|make|analy[sz]e) )?(?:(?:an?|the) )?(?:(?:circular|directional|axial) (?:statistics|summary|mean|analysis)|(?:rayleigh|kuiper)(?:'s)? (?:uniformity )?test|mean direction|direction summary)\b/.test(
        s,
      )
    )
      return 'stats'
    if (OverlayTools.request(q) || ImageTables.request(q) || RegionSeries.request(q)) return 'image'
    const method = s.match(/^data:[a-z0-9_]+(?=\s|$)/)?.[0]
    if (method) return graphIds.has(method) ? 'plot' : 'stats'
    if (
      /^(?:(?:image|effect):[\w.]+(?:\s|$)|(?:(?:3d )?gaussian blur(?: 3d)?|median filter|image histogram|analy[sz]e particles|subtract background|otsu threshold|rolling ball|brightness (?:and|&) contrast)\s+(?:by|of|to|with|at|using|sigma|radius|\d))/i.test(
        s,
      ) ||
      /^(?:kymograph|line (?:scan|profile)|intensity profile|analy[sz]e particles|subtract background|gaussian blur(?: 3d)?|z (?:stack )?projection|image histogram|median filter|local contrast|otsu threshold|brightness (?:and|&) contrast)[.!?]?$/.test(
        s,
      )
    )
      return 'image'
    if (
      /^(?:(?:one sample|paired|unpaired|independent|welch(?:['’]s)?|student(?:['’]s)?) t ?test|(?:one way |two way |three way |repeated measures )?anova|pca|cox regression|principal component analysis|descriptive statistics|linear regression|mann whitney(?: u)?(?: test)?|wilcoxon signed rank(?: test)?|survival analysis|chi square(?: test)?)[.!?]?$/.test(
        s,
      )
    )
      return 'stats'
    if (
      /^(?:add|build|make|apply|use|plot|draw|create|run|change|set|enhance|measure|extract|show|generate|calculate|get|process|adjust|edit|analy[sz]e|filter|crop|sharpen|blur|denoise|threshold|subtract|count|detect|segment|align|invert|increase|reduce|decrease)\b/.test(
        s,
      ) &&
      /\b(?:kymograph|line (?:scan|profile)|particles?|z (?:stack )?projection|histogram of (?:(?:this|the|my|a|an|selected|current) )*(?:image|photo|stack)|image histogram|intensity profile|selected (?:image|micrograph|stack)|(?:blur|denoise|sharpen) (?:my |the |this |an )?(?:photo|image)|brightness (?:and|&) contrast|gaussian blur|local contrast|median filter|subtract background|rolling ball|otsu threshold|detection mask|(?:bright|fluorescent) spots|(?:invert|threshold) (?:my |the |this |an )?(?:photo|image)|(?:brightness|contrast) (?:of (?:the )?image|(?:by|to) [ +]*\d+))\b/.test(
        s,
      ) &&
      !/\b(?:border|frame|position|place|left|right|center|centre|top|bottom|align selected|group|ungroup|layer name|label|opacity|width|height|rotate|flip|resize)\b/.test(
        s,
      )
    )
      return 'image'
    if (
      /^(?:run|calculate|perform|do|use|compute|fit|carry out|conduct|analy[sz]e|test|compare|give me|a|an)\b/.test(
        s,
      ) &&
      /\b(?:t ?test|z ?test|mann whitney|wilcoxon|anova|analysis of variance|ancova|kruskal|fisher|regression|kaplan meier|cox model|normality|survival analysis|correlation|pca|principal component|log rank|chi square|roc curve|fine gray|paired test|confidence intervals?|descriptive statistics|linear model|dose response|mixed model)\b/.test(
        s,
      ) &&
      !/\b(?:graph|plot|biplot|icon|block|layer)\b/.test(s)
    )
      return 'stats'
    if (
      /^(?:plot|graph|chart|visuali[sz]e)\s+\S+/.test(s) &&
      !/\b(?:style|font|change|color|colour|move|resize|legend|title|axis|ticks?|background|width|height)\b/.test(
        s,
      )
    )
      return 'plot'
    if (
      /^(?:(?:build|make|draw|generate|prepare|create|add|give me|use|show)\s+)?(?:me )?(?:(?:a|an|the|new|simple|paired|grouped|stacked|color|colour|horizontal|vertical|3d)\s+){0,5}(?:bar|bars|line|bubble|scatter|xy|box|box and whisker|density|paired|dot|violin|raincloud|ridge|forest|volcano|sankey|venn|network|alluvial|chord|correlation|strip|pie|donut|pca|ternary|survival|waterfall|radar|biplot|upset|quantile|gantt|area|polar|beeswarm|dumbbell|heat ?map|histogram|boxplot|scatterplot)\s*(?:plots?|charts?|graphs?|diagrams?|biplot|curves?)\b/.test(
        s,
      ) ||
      /^(?:(?:build|make|draw|generate|prepare|create|add|give me|show)\s+)?(?:me )?(?:a |an |the )?(?:heat ?map|histogram|boxplot|scatterplot|biplot|piechart|barplot|treemap|correlogram)\b/.test(
        s,
      )
    )
      return 'plot'
    return ''
  }
  function parse(message, { skill, mode, previous } = {}) {
    const input = split(message)
    const raw = input.text,
      q = clean(raw)
    const forced = skill || input.skill || (mode === 'edit' ? 'edit' : mode === 'draft' ? 'build' : '')
    if (forced && !skills.some((s) => s.id === forced)) throw Error('Choose a listed assistant skill.')
    if (input.skill && skill && input.skill !== skill) throw Error('Use one shortcut per message.')
    let key = forced
    if (!key && previous && repeat.test(q)) key = previous
    if (!key && ExampleShelf.request(q) != null) key = 'example'
    if (!key && (AssistantGradients.intent(raw) || AssistantStrokes.intent(raw))) key = 'edit'
    if (
      !key &&
      (AssistantLettering.intent(raw) || AssistantMasks.intent(raw) || AssistantStrands.intent(raw))
    )
      key = 'edit'
    if (!key && AssistantMovie.intent(q)) key = 'present'
    if (!key && AssistantStory.intent(q, previous === 'present')) key = 'present'
    if (
      !key &&
      AssistantTones.intent(raw) &&
      (/\b(?:live|display|adjustment|gradient overlay|effects?|curve|levels|s-curve|selected (?:layers?|artwork))\b/i.test(
        raw,
      ) ||
        /\b(?:contrast|brightness|saturation)\b.*\d\s*%/i.test(raw))
    )
      key = 'edit'
    if (!key) key = labIntent(q)
    if (!key && !/\b(?:never|avoid|don['’]t|not|instead of|except|unless)\b/i.test(q)) {
      const parsed = AssistantData.parse(q)
      if (parsed.fields || parsed.sheetName) {
        const intent = labIntent(parsed.subject)
        if (intent === 'plot' || intent === 'stats') key = intent
      }
    }
    if (!key) {
      const base = plain(q)
      const tail = q.replace(start, '')
      const intent = /^(?:i (?:need|want)|i['’]d like|i would like|please give me|show me)\s+/i
      const generating = tail !== q || intent.test(q)
      const after = tail !== q ? tail : q.replace(intent, '')
      const query = question.test(base) || (/\?$/.test(q) && !generating)
      if (
        !query &&
        ((selectionRequest(raw) &&
          /^(?:(?:please|(?:can|could|would) you(?: please)?) )?(?:turn|convert|use|build|create|make|draw|arrange|design|generate)\b/i.test(
            base,
          ) &&
          /\b(?:diagram|figure|flowchart|cycle|pipeline|workflow|pathway|schematic)\b/i.test(base) &&
          /\b(?:into|using|from|as|with|to build|to create|to draw|to make)\b/i.test(base) &&
          !/\b(?:title|caption|annotation|alignment|colour|color|font|space|spacing)\b/i.test(base)) ||
          (arrows.test(base) && !/\b(?:rename|replace|label|text|caption|change)\b/i.test(base)) ||
          (generating &&
            (subject.test(after) ||
              /^(?:this|that|it|these|the selection)\s+(?:into|as)\s+(?:an?\s+)?(?:figure|diagram|workflow|cycle|grid|pipeline|schematic)\b/i.test(
                after,
              ) ||
              /\b(?:a|an|the|my)\b.{0,68}\b(?:diagram|flowchart|workflow|pipeline|schematic)\b(?:\s+(?:of|for|showing|from|with|about|comparing)|[.:?]|$)/i.test(
                after,
              ))) ||
          /^(?:please )?(?:draft|illustrate|sketch)\s+/i.test(q) ||
          /^(?:figure|diagram|workflow|pathway|flowchart|cycle|grid|comparison|timeline)\s*:/i.test(q))
      )
        key = 'build'
      else if (
        /^(?:please )?(?:check|review|critique|proof|inspect|evaluate|audit)\b.*\b(?:layout|figure|spacing|alignment|selection|contrast|page|canvas)\b/i.test(
          base,
        )
      )
        key = 'check'
      else if (
        /^(?:where|find|how (?:to|do i|can i|would i|should i)|show me how|which tool|what (?:command|menu|tool))\b/i.test(
          base,
        )
      )
        key = 'find'
    }
    const prompt =
      key === 'find' && forced
        ? 'Find a tool for ' + q
        : key === 'check' && forced
          ? 'Check the layout' + (q ? ' · ' + q : '')
          : q
    return {
      question: prompt,
      raw,
      skill: key || '',
      catalog: ['plot', 'stats', 'image'].includes(key),
      forced: !!forced,
      mode: key === 'build' ? 'draft' : key === 'edit' ? 'edit' : 'chat',
    }
  }
  function appearance(q, layout = 'pathway', palette = 'violet', frame) {
    if (/\b(?:loop|cycle|cyclic|circular|circle)\b/i.test(q)) layout = 'cycle'
    else if (/\b(?:one[ -]to[ -]many|branched|branching|split(?: layout| diagram))\b/i.test(q))
      layout = 'split'
    else if (/\b(?:many[ -]to[ -]one|converging|merging|merge(?: layout| diagram))\b/i.test(q))
      layout = 'merge'
    else if (/\b(?:list layout|a list|vertical list)\b/i.test(q)) layout = 'list'
    else if (/\bgrid\b/i.test(q)) layout = 'grid'
    else if (/\b(?:compar\w*|side.by.side|versus|vs\.?)\b/i.test(q)) layout = 'comparison'
    else if (/\b(?:timeline|time line)\b/i.test(q)) layout = 'timeline'
    else if (/\b(?:folded|two[ -]rows?|2[ -]rows?|switchback)\b/i.test(q)) layout = 'folded'
    else if (/\b(?:vertical(?:ly)?|top[ -]to[ -]bottom)\b/i.test(q)) layout = 'vertical'
    else if (/\b(?:pathway|linear|horizontal|row)\b/i.test(q)) layout = 'pathway'
    palette = /\b(violet|teal|berry|ocean)\b/i.exec(q)?.[1]?.toLowerCase() || palette
    if (
      /\b(?:no (?:icon )?(?:frames?|boxes|backgrounds?)|frameless|unframed|remove (?:the )?(?:icon )?frames?)\b/i.test(
        q,
      )
    )
      frame = 'none'
    else if (/\b(?:outlined?|outlines)(?: frames?)?\b/i.test(q)) frame = 'outline'
    else if (/\bsolid(?: colo[u]?r)?\b/i.test(q)) frame = 'solid'
    else if (/\b(?:light fill|tinted|pale (?:fill|frames?))\b/i.test(q)) frame = 'tint'
    return { layout, palette, ...(frame ? { frame } : {}) }
  }
  function steps(raw) {
    let s = String(raw)
      .trim()
      .replace(start, '')
      .replace(/^(?:i (?:need|want)|i['’]d like|i would like|please give me|show me)\s+/i, '')
    s = s.replace(subject, '').replace(/^(?:from|comparing|showing)\s+/i, '')
    const cleanEnd = (x) =>
      unquote(
        x
          .trim()
          .replace(/[,.;!?]\s*$/, '')
          .replace(/^\s*(?:\d+[.)]|[•*-])\s+/, ''),
      )
    // An arrow or a newline always wins over a comma within a label.
    let parts = arrows.test(s) ? s.split(arrows) : s.split(/\n+|\s+(?:then|followed by|versus|vs\.?)\s+/i)
    if (parts.length < 2 && /[,;]/.test(s)) parts = s.split(/\s*[,;]\s*(?:and\s+)?|\s+and\s+/i)
    if (parts.length < 2 && /\bfrom\s+.+\s+to\s+/i.test(raw))
      parts = s.replace(/^.*?\bfrom\s+/i, '').split(/\s+to\s+/i)
    if (parts.length < 2 && /\bcompar\w*\b/i.test(raw)) parts = s.split(/\s+and\s+/i)
    return parts.length < 2 ? null : parts.map(cleanEnd)
  }
  function refine(raw, source) {
    if (!source?.fromChat) return null
    const q = clean(raw)
      .replace(/^(?:(?:please|can you|could you|would you|now|and|also)\s+)+/i, '')
      .replace(/[.!?]$/, '')
    if (question.test(q) || /\b(?:don['’]t|not|never|without|instead of|except|unless)\b/i.test(plain(q)))
      return null
    const { designSet, ...base } = source
    const plan = { ...base, steps: source.steps.map((s) => ({ ...s })) }
    const candidate = q.match(
      /^(?:(?:use|pick|take|choose|try|preview|go with|switch to|show(?: me)?)\s+)?(?:the )?(?:(?:design|layout|version|option|choice|alternative)\s*#?\s*([1-3]|one|two|three)|([1-3]|first|second|third|last)(?:st|nd|rd)?\s+(?:one|design|layout|version|option|choice|alternative))$/i,
    )
    if (candidate) {
      const token = (candidate[1] || candidate[2]).toLowerCase()
      const i =
        { first: 0, second: 1, third: 2, last: 2, one: 0, two: 1, three: 2 }[token] ?? Number(token) - 1
      const preferred = designSet?.[i]
      return {
        plan: preferred
          ? { ...plan, layout: preferred.layout, frame: preferred.frame }
          : FigureDesign.select(plan, i),
      }
    }
    const placement = DraftPlacement.request(q)
    if (placement) return { plan: { ...plan, placement } }
    const list = plan.steps
    const ordinal = {
      first: 0,
      second: 1,
      third: 2,
      fourth: 3,
      fifth: 4,
      sixth: 5,
      seventh: 6,
      eighth: 7,
      last: list.length - 1,
    }
    const missing = 'Name a stage in the draft or use its number.'
    function index(value) {
      const target = unquote(value.replace(/^the /i, '')).toLowerCase()
      const exact = list.reduce((a, s, i) => (s.label.toLowerCase() === target ? [...a, i] : a), [])
      if (exact.length === 1) return exact[0]
      const n = target
        .replace(/^(?:stage|step|label|icon)\s*#?/, '')
        .replace(/ (?:stage|step|label|icon)$/, '')
      return Object.hasOwn(ordinal, n) ? ordinal[n] : /^[1-8]$/.test(n) ? Number(n) - 1 : -1
    }
    let m
    if (
      (m = q.match(
        /^(?:swap|switch|exchange)(?: the)?\s+(?:stages? |steps? )?(.{1,68}?)\s+(?:and|with)\s+(.+)$/i,
      ))
    ) {
      const a = index(m[1]),
        b = index(m[2])
      if (!list[a] || !list[b]) return /\b(?:stage|step)s?\b/i.test(q) ? { error: missing } : null
      const first = list[a]
      list[a] = list[b]
      list[b] = first
    } else if ((m = q.match(/^(?:move|place|put)\s+(.{1,68}?)\s+(before|after)\s+(.+)$/i))) {
      const a = index(m[1]),
        b = index(m[3])
      if (!list[a] || !list[b]) return /\b(?:stage|step)s?\b/i.test(q) ? { error: missing } : null
      if (a === b) return { error: 'Choose two different stages for the move.' }
      const item = list.splice(a, 1)[0]
      list.splice(b - (a < b ? 1 : 0) + (m[2].toLowerCase() === 'after' ? 1 : 0), 0, item)
    } else if (
      (m = q.match(
        /^(?:change|replace|set|switch)\s+(?:the )?(?:icon|artwork|symbol)\s+(?:of|for|on|in)\s+(.{1,68}?)\s+(?:to|with)\s+(.+)$/i,
      ))
    ) {
      const i = index(m[1])
      if (!list[i]) return { error: missing }
      const term = unquote(m[2])
        .replace(/^(?:an?|the)\s+/i, '')
        .replace(/\s+icon$/i, '')
        .trim()
      if (!term || term.length > 80) return { error: 'Name the artwork using a short search term.' }
      list[i] = { label: list[i].label, term }
    } else if (
      /^(?:(?:make|use|switch|change|set|turn|arrange|show|try|put|display|as|in|a|an|the|it|this|into|to|is|layout|draft|figure|diagram|palette|color|colou?r|scheme|version|as|on|in|with|and|style|please|that|them|stages|steps)\s+){0,12}(?:cycle|loop|cyclic|circle|circular|grid|comparison|side.by.side|pathway|linear|row|violet|teal|berry|ocean|timeline|time line|vertical(?:ly)?|top[ -]to[ -]bottom|two[ -]rows?|2[ -]rows?|folded|switchback|a list|list layout|one[ -]to[ -]many|many[ -]to[ -]one|branching|branched|converging|merging|split layout|merge layout|frameless|unframed|outlined?|outlines|solid|tinted|light fill|no (?:icon )?(?:frames?|boxes)|remove (?:the )?(?:icon )?frames?)\b/i.test(
        q,
      ) &&
      !/\b(?:brush|labels?|layers?|selection|selected|background|text|stroke|all|nodes?|panels?)\b/i.test(q)
    ) {
      const prefs = appearance(q, source.layout, source.palette, source.frame)
      if (
        prefs.layout === source.layout &&
        prefs.palette === source.palette &&
        prefs.frame === source.frame
      )
        return null
      Object.assign(plan, prefs)
    } else if (
      (m = q.match(
        /^(?:change (?:the )?(?:draft )?title to|title (?:it|the draft)|call (?:it|the draft)|rename (?:the draft|it) to)\s+(.+)$/i,
      ))
    ) {
      const title = unquote(m[1])
      if (!title || title.length > 80) return { error: 'Use a draft title of 1–80 characters.' }
      plan.name = title
    } else if ((m = q.match(/^(?:rename|change|replace)\s+(.{1,68}?)\s+(?:to|with)\s+(.+)$/i))) {
      const i = index(m[1])
      if (!list[i]) return /stage|step|draft/i.test(m[1]) ? { error: missing } : null
      const label = unquote(m[2])
      list[i] = { label, icon: list[i].icon, keepIcon: true }
    } else if (
      (m = q.match(
        /^(?:add|insert|append)\s+(?:(?:a |an )?(?:stage|step)(?: (?:called|named))?\s+)?(.+?)\s+(?:to (?:the )?(?:draft|steps)|at the end|(?:(before|after)\s+(.+)))$/i,
      ))
    ) {
      const i = m[2] ? index(m[3]) : list.length
      if (i < 0 || i > list.length || (m[2] && !list[i])) return { error: missing }
      list.splice(i + (m[2]?.toLowerCase() === 'after' ? 1 : 0), 0, { label: unquote(m[1]) })
    } else if ((m = q.match(/^(?:remove|drop|delete) (?:the )?(.+)$/i))) {
      const i = index(m[1])
      if (!list[i]) return /\b(?:stage|step|draft)\b/i.test(m[1]) ? { error: missing } : null
      list.splice(i, 1)
    } else if (/^(?:reverse|invert)(?: the)?(?: order| steps?| stages?| sequence| draft){1,2}$/i.test(q))
      list.reverse()
    else return null
    if (list.length < 2 || list.length > 8 || list.some((s) => !s.label || s.label.length > 48))
      return { error: 'Keep two to eight steps, with 1–48 characters per label.' }
    if (plan.name === source.name && source.name === titleFor(source.steps, source.layout))
      plan.name = titleFor(plan.steps, plan.layout)
    return { plan }
  }
  return {
    skills,
    split,
    parse,
    steps,
    appearance,
    titleFor,
    refine,
    fromSelection,
    selectionRequest,
    latest,
    revisionRequest,
  }
})()
