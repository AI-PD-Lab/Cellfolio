// A skill is a single request. Tools are chosen from the user's latest words,
// never from labels, model output or text pasted into a figure.
const AssistantSkills = (() => {
  const skills = Object.freeze(
    [
      {
        id: 'build',
        icon: 'workflow',
        name: 'Build a figure',
        description: 'Describe a diagram or list its steps',
        example: 'DNA → RNA → protein',
      },
      {
        id: 'edit',
        icon: 'mouse-pointer-2',
        name: 'Edit layers',
        description: 'Preview changes to the current figure',
        example: 'Align the selected labels at the top',
      },
      {
        id: 'check',
        icon: 'scan-eye',
        name: 'Check the layout',
        description: 'Review spacing, type and contrast',
        example: 'Check the layout',
      },
      {
        id: 'find',
        icon: 'search',
        name: 'Find a tool',
        description: 'Locate a command or learn how to use it',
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
    /^(?:(?:an?|the|my)\s+)?(?:(?:new|simple|(?:[2-8]|two|three|four|five|six|seven|eight)[- ](?:step|stage|panel)|editable|pathway|flow|model|circular|scientific|comparison|teal|violet|berry|ocean|process|block|schematic)\s+)*(?:figure|flow\s?chart|cycle|pipeline|diagram|comparison|workflow|pathway|timeline|grid|schematic|model)\b(?!\s+(?:block|icon|title|caption|label|layer|arrow|color|colour|node|panel)s?\b)(?:\s+(?:of|for|showing|from|with|about|comparing|that shows))?(?:\s*:\s*|\s+|$)/i
  const question =
    /^(?:how|why|what|when|where|which|who|is|are|should|can i|could i|do i|would it|explain|find|help|show me how|describe|tell me)\b/i
  const repeat =
    /^(?:please )?(?:try again|again|one more(?: time)?|redo that|another (?:one|version|attempt)|try another(?: one| version)?)[.?!]?$/i
  function split(message) {
    const s = String(message ?? '').trim()
    const hit = /^\/(build|edit|check|find)(?:\s+|$)/i.exec(s)
    return hit ? { skill: hit[1].toLowerCase(), text: s.slice(hit[0].length).trim() } : { text: s }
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
    if (!key) {
      const base = plain(q)
      const tail = q.replace(start, '')
      const intent = /^(?:i (?:need|want)|i['’]d like|i would like|please give me|show me)\s+/i
      const generating = tail !== q || intent.test(q)
      const after = tail !== q ? tail : q.replace(intent, '')
      const query = question.test(base) || (/\?$/.test(q) && !generating)
      if (
        !query &&
        ((arrows.test(base) && !/\b(?:rename|replace|label|text|caption|change)\b/i.test(base)) ||
          (generating &&
            (subject.test(after) ||
              /^(?:this|that|it|these|the selection)\s+(?:into|as)\s+(?:an?\s+)?(?:figure|diagram|workflow|cycle|grid|pipeline|schematic)\b/i.test(
                after,
              ) ||
              /\b(?:a|an|the|my)\b.{0,68}\b(?:diagram|flowchart|workflow|pipeline|schematic)\b(?:\s+(?:of|for|showing|from|with|about|comparing)|[.:?]|$)/i.test(
                after,
              ))) ||
          /^(?:please )?(?:draft|illustrate|sketch)\s+/i.test(q) ||
          /^(?:figure|diagram|workflow|pathway|flowchart|cycle|grid|comparison)\s*:/i.test(q))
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
      forced: !!forced,
      mode: key === 'build' ? 'draft' : key === 'edit' ? 'edit' : 'chat',
    }
  }
  function appearance(q, layout = 'pathway', palette = 'violet') {
    if (/\b(?:loop|cycle|cyclic|circular|circle)\b/i.test(q)) layout = 'cycle'
    else if (/\b(?:compar\w*|side.by.side|versus|vs\.?)\b/i.test(q)) layout = 'comparison'
    else if (/\bgrid\b/i.test(q)) layout = 'grid'
    else if (/\b(?:pathway|linear|horizontal|row)\b/i.test(q)) layout = 'pathway'
    palette = /\b(violet|teal|berry|ocean)\b/i.exec(q)?.[1]?.toLowerCase() || palette
    return { layout, palette }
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
    const plan = { ...source, steps: source.steps.map((s) => ({ ...s })) }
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
      /^(?:(?:make|use|switch|change|set|turn|arrange|show|try|put|display|as|in|a|an|the|it|this|into|to|is|layout|draft|figure|diagram|palette|color|colou?r|scheme|version|as|on|in|with|and|style|please|that|them|stages|steps)\s+){0,12}(?:cycle|loop|cyclic|circle|circular|grid|comparison|side.by.side|pathway|linear|row|violet|teal|berry|ocean)\b/i.test(
        q,
      ) &&
      !/\b(?:brush|labels?|layers?|selection|selected|background|text|stroke|all|nodes?|panels?)\b/i.test(q)
    ) {
      const prefs = appearance(q, source.layout, source.palette)
      if (prefs.layout === source.layout && prefs.palette === source.palette) return null
      Object.assign(plan, prefs)
    } else if (
      (m = q.match(
        /^(?:change (?:the )?title to|title (?:it|the draft)|call (?:it|the draft)|rename (?:the draft|it) to)\s+(.+)$/i,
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
    return { plan }
  }
  return { skills, split, parse, steps, appearance, refine }
})()
