// Native slide conversion is shared by the import preview and local MCP.
// Transport values are ordinary document data. They are validated again by
// the same figure engine that opens a saved Cellfolio project.
const SlideDocuments = (() => {
  function shape(o) {
    if (!o.shapePreset) return o
    const { shapePreset, mirrorPreset, ...layer } = o
    const spec = Parametric.geometry(shapePreset, o)
    if (mirrorPreset?.[0]) layer.flip = true
    if (mirrorPreset?.[1]) layer.flipY = true
    return { ...layer, ...spec }
  }
  function project(answer, filename) {
    if (!Array.isArray(answer?.pages) || !answer.pages.length)
      throw Error('Choose at least one PowerPoint slide.')
    const name =
      String(filename || '')
        .replace(/\.pptx$/i, '')
        .trim()
        .slice(0, 100) || 'Imported slides'
    const records = answer.pages.map(({ hidden, counts, number, ...p }) => ({
      ...p,
      things: p.things.map(shape),
    }))
    const [active, ...rest] = records
    const project = {
      name,
      w: active.w,
      h: active.h,
      paper: active.paper,
      things: active.things,
      board: active.id,
      artboards: [{ id: active.id, name: active.name }, ...rest],
    }
    const notes = [...(answer.notes || [])]
    for (const [i, page] of records.entries())
      for (const item of page.things) {
        if (!item.chart?.plot) continue
        let chart = ScienceData.chart(item.chart)
        try {
          ScientificDrawing.render(chart)
        } catch (e) {
          const { ratio, tones } = chart.style
          chart = ScienceData.chart({
            ...chart,
            style: {
              ratio,
              ...(tones ? { tones: tones.map(({ color }) => (color ? { color } : {})) } : {}),
            },
          })
          ScientificDrawing.render(chart)
          if (notes.length < 60)
            notes.push(
              'Slide ' +
                answer.pages[i].number +
                ' · Rebuilt incompatible chart axes from the plotted values. ' +
                e.message,
            )
        }
        item.chart = chart
        try {
          const result = SeriesGraph.capture(
            project,
            chart,
            chart.plot.title || page.name + ' · Graph ' + ((project.sheets?.length || 0) + 1),
          )
          item.chart = result.chart
          ;(project.sheets ||= []).push(result.table)
        } catch (e) {
          if (notes.length < 60)
            notes.push(
              'Slide ' + answer.pages[i].number + ' · Retained the plot as a snapshot. ' + e.message,
            )
        }
      }
    return {
      project,
      notes,
      slides: answer.pages.map(({ number, name, id, counts }) => ({ number, name, id, counts })),
    }
  }
  function selection(value, n) {
    const out = []
    for (const chunk of value.trim().split(',')) {
      const m = /^\s*(\d{1,4})\s*(?:[-–]\s*(\d{1,4}))?\s*$/.exec(chunk)
      if (!m || +m[1] < 1 || +m[1] > n || +(m[2] || m[1]) < 1 || +(m[2] || m[1]) > n)
        throw Error('Choose slides between 1 and ' + n + ', for example 1, 3–5.')
      const a = +m[1],
        b = +(m[2] || m[1])
      for (let i = a; ; i += a < b ? 1 : -1) {
        if (!out.includes(i)) out.push(i)
        if (out.length > 64) throw Error('Choose up to 64 slides at a time.')
        if (i === b) break
      }
    }
    return out
  }
  function label(numbers) {
    const items = []
    for (let j = 0; j < numbers.length;) {
      const k = j
      while (j + 1 < numbers.length && numbers[j + 1] === numbers[j] + 1) j++
      items.push(k === j ? String(numbers[k]) : numbers[k] + '–' + numbers[j])
      j++
    }
    return items.join(', ')
  }
  return { project, selection, label }
})()
