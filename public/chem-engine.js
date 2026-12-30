// Same code runs inside bounded workers in the editor and local MCP.
// The only library interface available here is the bundled Molecule class.
function chemicalAnalysis(C, M, job) {
  const notes = [...(job.notes || [])]
  const types = {
    single: M.cBondTypeSingle,
    double: M.cBondTypeDouble,
    triple: M.cBondTypeTriple,
    up: M.cBondTypeUp,
    down: M.cBondTypeDown,
    cross: M.cBondTypeCross,
    dative: M.cBondTypeMetalLigand,
    aromatic: M.cBondTypeDelocalized,
  }
  const keys = new Map(Object.entries(types).map(([k, v]) => [v, k]))
  function requireValue(test, message) {
    if (!test) throw Error(message)
  }
  function check(m) {
    requireValue(m && m.getAllAtoms() > 0, 'No atoms found. Check the structure or choose another record.')
    requireValue(
      m.getAllAtoms() <= C.MAX_ATOMS && m.getAllBonds() <= C.MAX_BONDS,
      'Use up to ' + C.MAX_ATOMS + ' atoms and ' + C.MAX_BONDS + ' bonds per sketch.',
    )
    requireValue(
      !m.isFragment(),
      'Query fragments cannot be represented as a single molecule. Choose a defined structure.',
    )
  }
  // An explicitly delocalized MDL bond is not a formal bond order. Assign
  // alternating bonds before asking the library for valence or formula.
  // Limit the matching to common, neutral, carbon and aza aromatic rings.
  function assign(g) {
    if (!g.bonds.some((b) => b.type === 'aromatic')) return g
    const adj = C.adjacent(g),
      active = new Set(),
      picked = new Set()
    const fail = 'Use explicit single and double bonds for this aromatic system.'
    for (const [i, a] of g.atoms.entries()) {
      const bonds = adj[i].map((e) => g.bonds[e.i])
      if (!bonds.some((b) => b.type === 'aromatic')) continue
      requireValue(
        !a.charge &&
          !a.radical &&
          !a.valence &&
          bonds.filter((b) => b.type === 'aromatic').length >= 2 &&
          bonds.every((b) => ['aromatic', 'single', 'up', 'down'].includes(b.type)),
        fail,
      )
      if ((a.element === 'C' && bonds.length <= 3) || (a.element === 'N' && bonds.length === 2 && !a.h))
        active.add(i)
      else
        requireValue(
          (['S', 'O'].includes(a.element) && bonds.length === 2) ||
            (a.element === 'N' && (bonds.length === 3 || a.h === 1)),
          fail,
        )
    }
    let trials = 0
    function match() {
      if (++trials > 4000) throw Error(fail)
      if (!active.size) return true
      const start = active.values().next().value
      active.delete(start)
      for (const { v, i } of adj[start])
        if (g.bonds[i].type === 'aromatic' && active.delete(v)) {
          picked.add(i)
          if (match()) return true
          active.add(v)
          picked.delete(i)
        }
      active.add(start)
      return false
    }
    requireValue(match(), fail)
    notes.push('Delocalized bonds were drawn with alternating single and double bonds.')
    return {
      ...g,
      bonds: g.bonds.map((b, i) =>
        b.type === 'aromatic' ? { ...b, type: picked.has(i) ? 'double' : 'single' } : b,
      ),
    }
  }
  function molecule(g) {
    const m = new M(Math.max(8, g.atoms.length), Math.max(8, g.bonds.length))
    for (const a of g.atoms) {
      const i = m.addAtom(C.elements.indexOf(a.element) + 1)
      m.setAtomX(i, a.x / C.unit)
      m.setAtomY(i, a.y / C.unit)
      if (a.isotope) m.setAtomMass(i, a.isotope)
      if (a.charge) m.setAtomCharge(i, a.charge)
      if (a.radical) m.setAtomRadical(i, a.radical * 16)
      if (a.valence != null) m.setAtomAbnormalValence(i, a.valence)
      if (a.map) m.setAtomMapNo(i, a.map, false)
    }
    for (const b of g.bonds) {
      const i = m.addBond(b.from, b.to)
      requireValue(i >= 0, 'Check the connected atoms.')
      m.setBondType(i, types[b.type])
    }
    for (const [i, a] of g.atoms.entries())
      if (a.stereo) m.setAtomESR(i, a.stereo === 'or' ? M.cESRTypeOr : M.cESRTypeAnd, a.group - 1)
    return m
  }
  function graph(m, style) {
    check(m)
    m.ensureHelperArrays(M.cHelperCIP)
    const atoms = [],
      bonds = []
    for (let i = 0; i < m.getAllAtoms(); i++) {
      const element = C.elements[m.getAtomicNo(i) - 1]
      requireValue(
        element && !m.getAtomCustomLabel(i),
        'Use explicit element symbols instead of atom aliases or query groups.',
      )
      const a = {
        element,
        x: m.getAtomX(i),
        y: m.getAtomY(i),
        charge: m.getAtomCharge(i),
        isotope: m.getAtomMass(i),
        radical: m.getAtomRadical(i) / 16,
        map: m.getAtomMapNo(i),
        h: m.getImplicitHydrogens(i),
      }
      if (m.getAtomAbnormalValence(i) >= 0) a.valence = m.getAtomAbnormalValence(i)
      if (m.getAtomESRType(i) !== M.cESRTypeAbs) {
        a.stereo = m.getAtomESRType(i) === M.cESRTypeOr ? 'or' : 'and'
        a.group = m.getAtomESRGroup(i) + 1
      }
      atoms.push(a)
    }
    for (let i = 0; i < m.getAllBonds(); i++) {
      const type = keys.get(m.getBondType(i))
      requireValue(
        type && m.getBondESRType(i) === M.cESRTypeAbs,
        'A bond type or enhanced bond stereo group cannot be represented in this drawing.',
      )
      bonds.push({ from: m.getBondAtom(0, i), to: m.getBondAtom(1, i), type })
    }
    return assign(C.normalize(C.standardize({ atoms, bonds, style })))
  }
  function read(job) {
    if (job.type === 'graph') return assign(C.normalize(job.chemical))
    let source
    if (job.type === 'smiles') {
      requireValue(
        typeof job.text === 'string' &&
          job.text.length > 0 &&
          job.text.length <= 4096 &&
          /^[A-Za-z0-9@+.:#+%=/\\()[\]\-]+$/.test(job.text) &&
          !job.text.includes('..'),
        'Enter a single SMILES string, without a name or reaction arrow.',
      )
      // A dangling open branch can otherwise be accepted as a shorter structure.
      const stack = []
      for (const token of job.text) {
        if (token === '(' || token === '[') stack.push(token)
        if (token === ')' || token === ']')
          requireValue(
            stack.pop() === (token === ')' ? '(' : '['),
            'Check the parentheses or brackets in the SMILES string.',
          )
      }
      requireValue(
        !stack.length && !job.text.includes('()') && !job.text.includes('[]'),
        'Complete the parentheses or brackets in this SMILES string.',
      )
      try {
        source = M.fromSmiles(job.text, { noCactvs: true })
      } catch {
        throw Error('Check the element symbols, parentheses and ring numbers in this SMILES string.')
      }
    } else {
      requireValue(
        job.type === 'mol' && typeof job.text === 'string' && job.text.length <= 1000000,
        'Choose a MOL, SDF, SMILES, CDX or CDXML structure.',
      )
      try {
        source = M.fromMolfile(job.text)
      } catch {
        throw Error('Could not read the MDL structure block. Check its atom and bond counts.')
      }
    }
    check(source)
    const is3d = source.is3D()
    if (is3d || (source.getAllBonds() && source.getAverageBondLength(false) < 1e-6)) {
      source.ensureHelperArrays(M.cHelperCIP)
      source.inventCoordinates({ keepHydrogens: true, seed: 42 })
      notes.push(
        is3d
          ? 'Converted three-dimensional coordinates to a two-dimensional drawing. Check the stereo bonds.'
          : 'Generated missing atom positions.',
      )
    }
    return graph(source, job.style)
  }
  const action = job.action || 'inspect'
  requireValue(
    ['inspect', 'clean', 'expand', 'condense'].includes(action),
    'Choose inspect, clean, expand or condense.',
  )
  let g = read(job),
    m = molecule(g)
  const map = Array.from(m.getHandleHydrogenMap())
  m.ensureHelperArrays(M.cHelperCIP)
  if (action !== 'inspect') {
    const initial = m.toIsomericSmiles({ includeMapping: true })
    if (action === 'expand') m.addImplicitHydrogens()
    if (action === 'condense') m.removeExplicitHydrogens(false)
    check(m)
    if (action === 'clean' || action === 'expand') m.inventCoordinates({ keepHydrogens: true, seed: 42 })
    const after = graph(m, g.style)
    const previous = {}
    for (const [i, id] of map.entries()) previous[id] = g.atoms[i]
    // The engine moves explicit, non-isotopic H atoms to the end. Use its
    // mapping when carrying manual paint and hydrogen positions forward.
    const bonds = new Map(g.bonds.map((b) => [[map[b.from], map[b.to]].sort((a, b) => a - b).join(':'), b]))
    for (const [i, a] of after.atoms.entries()) {
      const old = previous[i]
      if (old && old.element === a.element)
        for (const k of ['color', 'highlight', 'hSide']) if (old[k]) a[k] = old[k]
    }
    for (const b of after.bonds) {
      const old = bonds.get([b.from, b.to].sort((a, b) => a - b).join(':'))
      if (old) for (const k of ['color', 'highlight']) if (old[k]) b[k] = old[k]
    }
    g = after
    m = molecule(g)
    m.ensureHelperArrays(M.cHelperCIP)
    requireValue(
      initial === m.toIsomericSmiles({ includeMapping: true }),
      'This layout would change the structure or its stereochemistry. Your original drawing is unchanged.',
    )
  } else {
    for (const [i, id] of map.entries()) g.atoms[i].h = m.getImplicitHydrogens(id)
  }
  const invalid = []
  for (let i = 0; i < m.getAllAtoms(); i++) if (m.getFreeValence(i) < 0) invalid.push(i + 1)
  if (invalid.length) notes.push('Check the valence at atom ' + invalid.slice(0, 8).join(', ') + '.')
  try {
    m.validate()
  } catch (e) {
    const detail = String(e.message || '')
      .replace(/^Class\$\w+:\s*/, '')
      .slice(0, 145)
    if (!/unbalanced atom charge|valence exceeded/i.test(detail))
      notes.push('Check the drawing' + (detail ? ' · ' + detail : '.'))
  }
  const relative = g.atoms.some((a) => a.stereo)
  if (relative) notes.push('This structure contains enhanced stereo groups. Use MOL V3000 to retain them.')
  const charge = g.atoms.reduce((v, a) => v + (a.charge || 0), 0)
  const formula = m.getMolecularFormula()
  const smiles = m.toIsomericSmiles({ includeMapping: true })
  const result = {
    chemical: C.normalize(g),
    notes: [...new Set(notes)],
    counts: { atoms: g.atoms.length, bonds: g.bonds.length, components: C.fragments(g).length },
    properties: {
      charge,
      formula: invalid.length ? '' : formula.formula,
      smiles: invalid.length || relative ? '' : smiles,
      molarMass: invalid.length || !Number.isFinite(formula.relativeWeight) ? null : formula.relativeWeight,
      exactMass: invalid.length || !Number.isFinite(formula.absoluteWeight) ? null : formula.absoluteWeight,
    },
    valid: !invalid.length,
  }
  if (job.format) {
    requireValue(!invalid.length, 'Correct the indicated valence before exporting a structure file.')
    const format = job.format
    requireValue(
      !relative || format === 'mol3' || format === 'sdf',
      'Use MOL V3000 for enhanced stereochemistry.',
    )
    if (format === 'smiles') result.text = smiles
    else if (['mol', 'mol3', 'sdf'].includes(format)) {
      const title = String(job.name || 'Cellfolio')
        .replace(/[\u0000-\u001f\u007f]/g, ' ')
        .slice(0, 80)
      const block = (format === 'mol' || (format === 'sdf' && !relative) ? m.toMolfile() : m.toMolfileV3())
        .replace(/^[^\n]*\n/, title + '\n')
        .trimEnd()
      result.text = block + '\n' + (format === 'sdf' ? '$$$$\n' : '')
    } else requireValue(['cdx', 'cdxml'].includes(format), 'Choose a known structure file format.')
  }
  return result
}
