// Turn worker values into validated artboards. PDF fonts are never installed
// or sent through the renderer. Fit local face metrics to each source baseline.
const PdfDocuments = (() => {
  function fitText(layer, notes) {
    if (!layer.fitPDF) return layer
    const { fitPDF, ...o } = layer
    const font = o.family === 'Courier New' ? 'mono' : o.family === 'Times New Roman' ? 'serif' : 'sans'
    const typeset = TypeLayout.validate(
      { mode: 'frame', font, vertical: 'middle', clip: false },
      o.text.length,
    )
    const v = TypeLayout.layout({ ...o, w: 49999, typeset })
    const final = v.glyphs.at(-1)
    if (!final || v.rows !== 1 || v.missing.length) {
      notes.add('Some characters need system fonts. Check special symbols.')
      return o
    }
    const width = final.x + final.width
    const factor = (o.w * 0.997) / width
    if (!Number.isFinite(factor) || factor < 0.25 || factor > 4) {
      notes.add('Some labels have unusual spacing. Check their text width.')
      return o
    }
    const test = { ...o, typeset, glyphWidth: factor * 100 }
    const line = TypeLayout.layout(test)
    if (line.rows !== 1 || line.overflow || !line.glyphs.length) {
      notes.add('Some labels use ordinary text frames to avoid wrapping.')
      return o
    }
    const y = o.fs * 0.345 + o.h / 2 - line.glyphs[0].y
    const angle = ((o.rot || 0) * Math.PI) / 180
    test.x -= Math.sin(angle) * y
    test.y += Math.cos(angle) * y
    return test
  }
  const title = (name) =>
    String(name || '')
      .replace(/\.pdf$/i, '')
      .trim()
      .slice(0, 100) || 'Imported PDF'
  function convert(answer, name) {
    if (!Array.isArray(answer?.pages) || !answer.pages.length) throw Error('Choose a page from the PDF.')
    const notes = new Set(answer.notes || [])
    const pages = answer.pages.map((page) => {
      const { id, name, w, h, printWidth } = page
      const things = page.things.map((o) => fitText(o, notes))
      return { id, name, w, h, things, ...(printWidth ? { printWidth } : {}) }
    })
    const [active, ...rest] = pages
    const project = {
      name: title(name),
      w: active.w,
      h: active.h,
      things: active.things,
      board: active.id,
      artboards: [{ id: active.id, name: active.name }, ...rest],
      ...(active.printWidth ? { printWidth: active.printWidth } : {}),
    }
    return {
      project,
      notes: [...notes],
      pages: answer.pages.map(({ number, name, id, counts, crop }) => ({ number, name, id, counts, crop })),
    }
  }
  function place(engine, current, project, options = {}) {
    const target = options.target || 'new'
    project = engine.validate(project)
    if (target === 'new') return { doc: project, selection: [] }
    if (!current) throw Error('Open a figure first.')
    const pages = Artboards.records(project)
    if (target === 'add') {
      if (Artboards.records(current).length + pages.length > 64)
        throw Error('A project can have up to 64 artboards.')
      const result = Artboards.combine(current, [...Artboards.records(current), ...pages], project.board)
      return { doc: engine.validate(result), selection: [] }
    }
    if (target !== 'group' || pages.length !== 1)
      throw Error('Choose one page to place on the active artboard.')
    const first = pages[0]
    if (!first.things.length) throw Error('Choose a page with visible content.')
    if (current.things.length + first.things.length > 1500)
      throw Error('Choose a smaller area or a new artboard.')
    const things = structuredClone(first.things)
    const scale =
      options.width == null
        ? 0.9 * Math.min(current.w / first.w, current.h / first.h)
        : options.width / first.w
    if (!Number.isFinite(scale) || scale <= 0 || scale * first.w > 50000)
      throw Error('Choose a positive placement width.')
    const w = first.w * scale,
      h = first.h * scale
    const x = options.x ?? (current.w - w) / 2,
      y = options.y ?? (current.h - h) / 2
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw Error('Choose page coordinates.')
    createGeometry().transform(things, first.things, { x: 0, y: 0, w: first.w, h: first.h }, scale, 0, [
      x + w / 2,
      y + h / 2,
    ])
    if (things.length > 1)
      LayerTree.wrap(things, { id: first.id, name: (project.name + ' · ' + first.name).slice(0, 100) })
    const doc = engine.validate({ ...current, things: [...current.things, ...things] })
    return { doc, selection: things.map((t) => t.id) }
  }
  function restore(engine, answer) {
    const text = answer?.embeddedProject?.json
    if (typeof text !== 'string' || text.length > 24 * 1024 ** 2)
      throw Error('Choose a PDF with an attached Cellfolio project.')
    let data
    try {
      data = JSON.parse(text, (key, value) => {
        if (key === '__proto__' || key === 'prototype' || key === 'constructor') throw Error()
        return value
      })
    } catch {
      throw Error('The attached project could not be read. You can still import the PDF pages.')
    }
    return engine.validate(data)
  }
  return { convert, place, restore }
})()
