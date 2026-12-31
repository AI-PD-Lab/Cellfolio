// Crossing from an image to a graph is a read operation until the user
// accepts a result. Only the local worksheet renderer sees the measurements.
const ChatMeasurements = (() => {
  const cache = new WeakMap()
  function request(last, intent, clicked) {
    if (!['plot', 'stats'].includes(intent.skill) || !intent.catalog) return
    if (clicked) {
      return { image: last.image, index: clicked.index }
    }
    const fields = AssistantData.parse(intent.raw)
    if (fields.sheetName || /^(?:how|why|which|where|explain|what)\b/i.test(intent.raw)) return
    const d = last?.image
    if (d?.outcome?.tables?.length && !d.receipt) return { image: d }
    if (ChatPlot.pending(last) && PlotRevision.intent(intent.raw) && !fields.fields) return
    const prior = last?.data || last?.plotEdit
    if (prior?.measurements && !prior.receipt && tracks(prior.measurements, prior.sample))
      return {
        source: prior.measurements,
        index: !fields.fields ? prior.measurements.sheets.indexOf(prior.sample) : undefined,
      }
  }
  async function read({ image, index, source }, signal) {
    if (!source) {
      const { input, ref, name } = ChatImage.measured(image)
      source = cache.get(input)
      if (!source) {
        const result = await LabUI.request(
          'image',
          { ...input, export: 'png', includeRegions: false, thresholdPreview: false },
          signal,
        )
        if (signal.aborted) return
        if (image.input !== input || !ChatImage.same(ref))
          throw Error('The image changed. Preview the measurements again.')
        const { preview, engine, images, image: at, volume, sequence, tables } = result
        const title = String(name || images[at].name || 'Image').replace(
          /\.(?:png|jpe?g|bmp|tiff?|webp|gif|stk|lsm)$/i,
          '',
        )
        const names = (doc.sheets || []).map((t) => t.name)
        const unique = Worksheets.unique([...names, ...tables.map((t) => t.name)]).slice(names.length)
        const example = input.sources.some((s) => s.sample)
        const planned = id()
        const sheets = tables.map((t, i) =>
          Worksheets.asSheet(t, unique[i], id(), {
            origin: 'Image Lab · ' + title,
            example,
            imageResult: Worksheets.imageLink(planned, result, i),
          }),
        )
        if (!sheets.length) throw Error('The image did not return any measurement tables.')
        const data = {
          preview,
          engine,
          images,
          image: at,
          volume: volume && { size: volume.size },
          sequence: sequence && { size: sequence.size },
          tables: tables.map((t) => ({ name: t.name })),
        }
        source = { ref, input, sheets, title, data }
        cache.set(input, source)
      }
    }
    if (!ready(source)) throw Error('Reselect the original image, then ask for this graph again.')
    return { measurements: source, index }
  }
  const tracks = (source, t) => !!(source && t && source.sheets.includes(t))
  const ready = (source) => !source || ChatImage.same(source.ref)
  function fresh(source, t) {
    return tracks(source, t) && !doc.sheets?.some((s) => s.id === t.id)
  }
  function note(source, t, root) {
    if (!fresh(source, t)) return
    const label = document.createElement('small')
    label.className = 'cd-order cm-origin'
    label.textContent =
      (t.example ? 'Simulated · ' : '') +
      source.title +
      ' · ' +
      t.rows.length +
      (t.rows.length === 1 ? ' row. ' : ' rows. ') +
      'Inserts ' +
      (source.ref.object ? 'a copy of the image' : 'the image') +
      ', original data and linked worksheet.'
    root.append(label)
  }
  // This works on a fresh page object only. Validation and one history entry
  // cover the original pixels, recipe, measurement link and plotted layer.
  function place(source, t, chart) {
    const attach = fresh(source, t)
    if (attach && !ready(source)) throw Error('The source changed. Reselect the image and preview again.')
    const page = { ...doc }
    const ids = []
    if (t && !doc.sheets?.some((s) => s.id === t.id)) {
      let sheet = t
      if (attach) {
        const { data, input, title, sheets } = source
        const o = LabUI.placeImage(page, data, { ...input, iconName: title })
        ids.push(o.id)
        sheet = { ...t, imageResult: Worksheets.imageLink(o.id, data, sheets.indexOf(t)) }
      }
      page.sheets = [...(doc.sheets || []), sheet]
    }
    const obj = engine.author.insertChart(page, chart)
    page.things = [...page.things, obj]
    ids.push(obj.id)
    if (attach && !doc.things.length) Object.assign(page, ScienceData.pairedPanels(page, ids[0], obj.id))
    return { next: engine.validate(page), ids, obj, attached: attach }
  }
  return { request, read, tracks, ready, fresh, note, place }
})()
