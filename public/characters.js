// Character names and the face bitset are compiled from the bundled outlines.
// Search and insertion work offline in a figure and in the project server.
const CharacterCatalog = (() => {
  const fonts = ['sans', 'serif', 'mono', 'inter']
  const groups = {
    common: 'Common',
    units: 'Units',
    greek: 'Greek',
    math: 'Mathematics',
    arrows: 'Arrows',
    scripts: 'Super & subscript',
    shapes: 'Shapes & marks',
    punctuation: 'Punctuation',
    phonetic: 'Phonetics',
    latin: 'Latin',
    other: 'Other letters',
    all: 'All characters',
  }
  const quick = Array.from(
    '±×÷−≈≠≤≥∞∑∫∂√∇ΔµαβγδεηθκλμπρστφχψωΓΘΛΣΦΩ°Å′″←→↔↑↓⇌⇄↗•·…†‡©®™‰∝∈∩∪⊕≤×⁺⁻¹²³⁰₀₁₂₃₄₅',
  )
  const aliases = {
    '±': 'plus minus standard deviation error bar',
    µ: 'micro micrometre micrometer mu',
    μ: 'mu greek micro mean population',
    σ: 'sigma standard deviation population',
    Σ: 'summation sum sigma',
    '∑': 'sum sigma',
    '∫': 'integrate',
    π: 'pi circle',
    Δ: 'delta change difference',
    λ: 'lambda wavelength',
    Λ: 'lambda',
    η: 'eta efficiency',
    ϕ: 'phi',
    φ: 'phi',
    Ω: 'ohm resistance omega',
    ψ: 'psi wavefunction',
    '∇': 'nabla gradient del',
    '∂': 'partial derivative',
    '∝': 'proportion proportional',
    ρ: 'rho density correlation',
    χ: 'chi square',
    '∞': 'infinite infinity',
    '†': 'dagger footnote',
    '‡': 'double dagger footnote',
    '…': 'ellipsis dots',
    '′': 'prime minutes',
    '″': 'double prime seconds',
    '·': 'middle dot multiplication',
    '×': 'times cross fold multiplication',
    '÷': 'divide',
    '°': 'degree temperature',
    Å: 'angstrom length',
    '≈': 'almost equal approximate approximately similar',
    '≠': 'not equal unequal',
    '≤': 'less than or equal to lte',
    '≥': 'greater than or equal to gte',
    '−': 'minus negative',
    '→': 'arrow right reaction forward',
    '←': 'arrow left reverse',
    '↔': 'arrow left right reversible',
    '⇌': 'equilibrium reversible arrows',
    '⟶': 'long arrow right reaction',
    '↦': 'map to maps to',
    '↓': 'arrow down decrease',
    '↑': 'arrow up increase',
    ' ': 'nonbreaking space nbsp',
    ' ': 'thin space',
    ' ': 'narrow nonbreaking space',
  }
  const units = [
    ['µm', 'Micrometre', 'micrometer microns um mum'],
    ['nm', 'Nanometre', 'nanometer'],
    ['mm', 'Millimetre', 'millimeter'],
    ['µL', 'Microlitre', 'microliter ul'],
    ['mL', 'Millilitre', 'milliliter'],
    ['µg', 'Microgram', 'ug'],
    ['ng', 'Nanogram'],
    ['mg', 'Milligram'],
    ['kDa', 'Kilodalton', 'mass molecular weight'],
    ['Da', 'Dalton', 'mass molecular weight'],
    ['°C', 'Degrees Celsius', 'temperature centigrade'],
    ['°F', 'Degrees Fahrenheit', 'temperature'],
    ['µM', 'Micromolar', 'concentration'],
    ['nM', 'Nanomolar', 'concentration'],
    ['mM', 'Millimolar', 'concentration'],
    ['pmol', 'Picomole'],
    ['nmol', 'Nanomole'],
    ['µmol', 'Micromole', 'umol'],
    ['mmol', 'Millimole'],
    ['mol L⁻¹', 'Moles per litre', 'mol/L molarity'],
    ['µg mL⁻¹', 'Micrograms per millilitre', 'ug/ml µg/ml'],
    ['mg mL⁻¹', 'Milligrams per millilitre', 'mg/ml'],
    ['ng mL⁻¹', 'Nanograms per millilitre', 'ng/ml'],
    ['µs', 'Microsecond', 'us'],
    ['ms', 'Millisecond'],
    ['s⁻¹', 'Per second', 'inverse second'],
    ['cm⁻¹', 'Inverse centimetre', 'inverse centimeter wavenumber'],
    ['m s⁻¹', 'Metres per second', 'm/s meters per second velocity'],
    ['µm²', 'Square micrometre', 'area um2'],
    ['µm³', 'Cubic micrometre', 'volume um3'],
    ['mm²', 'Square millimetre', 'area mm2'],
    ['mm³', 'Cubic millimetre', 'volume mm3'],
    ['Hz', 'Hertz', 'frequency'],
    ['kHz', 'Kilohertz', 'frequency'],
    ['MHz', 'Megahertz', 'frequency'],
    ['mV', 'Millivolt', 'voltage'],
    ['pA', 'Picoampere', 'current'],
    ['kPa', 'Kilopascal', 'pressure'],
    ['eV', 'Electronvolt', 'energy'],
    ['a.u.', 'Arbitrary units', 'intensity'],
  ]
  const check = (v, s) => {
    if (!v) throw Error(s)
  }
  const unicode = (c) => 'U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')
  const clean = (s) =>
    s
      .toLowerCase()
      .replace(/metre/g, 'meter')
      .replace(/litre/g, 'liter')
      .replace(/μ/g, 'µ')
      .replace(/[-_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  function groupOf(n, name) {
    if (
      n === 178 ||
      n === 179 ||
      n === 185 ||
      (n >= 0x2070 && n <= 0x209f) ||
      /^(SUPER|SUB)SCRIPT /.test(name)
    )
      return 'scripts'
    if ((n >= 0x370 && n <= 0x3ff) || (n >= 0x1f00 && n <= 0x1fff)) return 'greek'
    if (/ARROW|HARPOON/.test(name)) return 'arrows'
    if ((n >= 0x250 && n <= 0x2ff) || (n >= 0x1d00 && n <= 0x1dbf) || /PHONETIC/.test(name))
      return 'phonetic'
    if (
      (n >= 0x2200 && n <= 0x22ff) ||
      (n >= 0x27c0 && n <= 0x2aff && !(n >= 0x2800 && n <= 0x28ff)) ||
      /MATHEMATICAL|INTEGRAL|EQUAL|PLUS|MINUS|MULTIPLICATION|DIVISION|FRACTION|SQUARED|DIGIT|NUMBER|INFINITY/.test(
        name,
      )
    )
      return 'math'
    if (/^(LATIN|COMBINING LATIN)/.test(name)) return 'latin'
    if (n < 192 || (n >= 0x2000 && n <= 0x206f) || /SPACE|PUNCTUATION/.test(name)) return 'punctuation'
    if ((n >= 0x2100 && n <= 0x2bff) || n >= 0x1f300 || /SYMBOL|MARK|CIRCLE|STAR/.test(name))
      return 'shapes'
    return 'other'
  }
  let index
  function entries() {
    if (index) return index
    const map = new Map()
    const rows = []
    for (const line of CharacterNames.split('\n')) {
      const [hex, flags, ...words] = line.split(' ')
      const n = parseInt(hex, 16),
        text = String.fromCodePoint(n),
        code = unicode(text)
      const label = words.join(' ')
      const name = label[0] + label.slice(1).toLowerCase()
      const category = groupOf(n, label)
      map.set(text, {
        text,
        name,
        code,
        category,
        flags: Number(flags),
        terms: clean(label + ' ' + (aliases[text] || '')),
      })
    }
    const add = (o) => {
      if (o && !rows.includes(o)) rows.push(o)
    }
    for (const c of quick) add(map.get(c))
    for (const [text, name, alias] of units) {
      const parts = Array.from(text).map((c) => map.get(c))
      if (parts.some((c) => !c)) continue
      const flags = parts.reduce((mask, c) => mask & c.flags, 255)
      const row = {
        text,
        name,
        code: Array.from(text, unicode).join(' '),
        category: 'units',
        flags,
        terms: clean(name + ' ' + text + ' ' + (alias || '')),
      }
      map.set(text, row)
      add(row)
    }
    const common = new Set(quick)
    for (const item of map.values())
      if (item.category !== 'units' && !common.has(item.text)) rows.push(item)
    index = { rows, map, common }
    return index
  }
  function faceOf(c, font = 'sans', bold = false) {
    const row = entries().map.get(c)
    if (!row) return
    return [font, ...fonts].find((k) => row.flags & (1 << (2 * fonts.indexOf(k) + Number(bold))))
  }
  const details = (o) => ({
    text: o.text,
    name: o.name,
    code: o.code,
    category: o.category,
    regular: fonts.filter((k, i) => o.flags & (1 << (2 * i))),
    bold: fonts.filter((k, i) => o.flags & (1 << (2 * i + 1))),
  })
  function find(
    { query = '', category = 'all', font = 'any', bold = false, offset = 0, limit = 36 } = {},
    within,
  ) {
    check(
      typeof query === 'string' && query.length <= 160,
      'Search by character, Unicode number, name or unit up to 160 characters.',
    )
    check(typeof category === 'string' && Object.hasOwn(groups, category), 'Choose a character group.')
    check(font === 'any' || fonts.includes(font), 'Choose sans, serif, mono or inter.')
    check(typeof bold === 'boolean', 'Choose regular or bold.')
    check(
      Number.isSafeInteger(offset) && offset >= 0 && Number.isInteger(limit) && limit >= 1 && limit <= 120,
      'Use an offset starting at 0 and a limit of 1–120.',
    )
    const { map, rows, common } = entries()
    const q = query.trim() || query
    const hex = q.match(/^(?:U\+|0x)([0-9a-f]{1,6})$/i)
    const n = hex ? parseInt(hex[1], 16) : 0
    const shortcuts = {
      um: 'µm',
      um2: 'µm²',
      um3: 'µm³',
      uM: 'µM',
      ug: 'µg',
      us: 'µs',
      uL: 'µL',
      ul: 'µL',
      umol: 'µmol',
    }
    const match =
      hex && n <= 0x10ffff
        ? String.fromCodePoint(n)
        : Object.hasOwn(shortcuts, q)
          ? shortcuts[q]
          : q.length > 1
            ? q.replace(/μ/g, 'µ')
            : q
    const terms = clean(q).split(' ').filter(Boolean)
    const exact = map.get(match)
    const bit = font === 'any' ? 0 : 1 << (fonts.indexOf(font) * 2 + Number(bold))
    const result = []
    const single = Array.from(q).length === 1
    const library = within ? within.map((ch) => map.get(ch)).filter(Boolean) : rows
    for (const item of library) {
      if (
        category !== 'all' &&
        (category === 'common' ? !common.has(item.text) : category !== item.category)
      )
        continue
      if (font !== 'any' && !(bit & item.flags)) continue
      let score = 0
      if (q) {
        if (item === exact) score = 12
        else if (hex || single || !terms.length) continue
        else if (item.text.toLowerCase() === q.toLowerCase()) score = 10
        else if (q.length < 3 && !item.terms.split(' ').includes(clean(q))) continue
        else if (!terms.every((t) => item.terms.includes(t))) continue
        else if (
          item.category === 'greek' &&
          item.name.toLowerCase().replace(/^greek (small|capital) letter /, '') === clean(q)
        )
          score = 9
        else if (terms.every((t) => item.terms.split(' ').includes(t)))
          score =
            common.has(item.text) || item.category === 'units'
              ? 8
              : item.terms.startsWith(terms.join(' '))
                ? 7
                : 6
        else if (q.length < 3) continue
        else if (item.terms.startsWith(terms.join(' '))) score = 4
      }
      result.push({ item, score })
    }
    if (q) result.sort((a, b) => b.score - a.score)
    return {
      total: result.length,
      offset,
      limit,
      categories: { ...groups },
      results: result.slice(offset, offset + limit).map((r) => details(r.item)),
    }
  }
  const get = (text) => {
    const row = entries().map.get(text)
    return row ? details(row) : null
  }
  return { find, groups, fonts, get, faceOf }
})()
