// Batch jobs see only their own inputs. The editor loads one file at a time.
// The server uses this exact runner with provided bytes or an explicit project.
const ImageBatch = (() => {
  function check(condition, message) {
    if (!condition) throw Error(message)
  }
  const safe = (s) =>
    String(s || '')
      .replace(/[^\p{L}\p{N} ()+_.-]/gu, ' ')
      .trim()
      .slice(0, 68) || 'Image'
  const shortLabel = (s, k) =>
    String(s || '')
      .replace(/[\x00-\x1f]/g, ' ')
      .trim()
      .slice(0, k)
  const base = (i, label) =>
    String(i + 1).padStart(3, '0') + ' ' + safe(label).replace(/\.([a-z0-9]{1,6})$/i, '')
  function measure(recipe) {
    const { steps = [], overlays, cutout, presentation, layers, ...final } = recipe
    return {
      steps: [...steps, { ...final, op: 'analyze.measure' }],
      ...(overlays != null ? { overlays } : {}),
      ...(layers ? { layers } : {}),
      ...(cutout ? { cutout } : {}),
      ...(presentation ? { presentation } : {}),
    }
  }
  function output(result, files, codec, recipe) {
    const archive = codec.archive()
    const csv = (t) => '\uFEFF' + Worksheets.delimited([t.headers, ...t.rows], ',', true)
    const log = result.report.map((r) => [
      r.number,
      r.label,
      r.group,
      r.status,
      r.image?.shape?.x,
      r.image?.shape?.y,
      r.image?.shape?.c,
      r.image?.shape?.z,
      r.image?.shape?.t,
      r.image?.dtype,
      r.image?.calibration?.unit,
      r.file || '',
      r.error || r.notes.join(' · '),
    ])
    archive.put(
      'Run log.csv',
      csv({
        headers: [
          'Run',
          'Image',
          'Group',
          'Status',
          'Width',
          'Height',
          'Channels',
          'Slices',
          'Time points',
          'Type',
          'Units',
          'File',
          'Notes',
        ],
        rows: log,
      }),
    )
    if (recipe)
      archive.put(
        'Recipe.cfrecipe',
        JSON.stringify({ format: 'cellfolio.image.v1', engine: result.engine, recipe }, null, 2),
      )
    archive.put(
      'Processing report.json',
      JSON.stringify({ version: 1, engine: result.engine, report: result.report }, null, 2),
    )
    result.tables.forEach((t, i) => archive.put('Tables/' + base(i, t.name) + '.csv', csv(t)))
    for (const entry of files) archive.put(entry.filename, entry.bytes, 0)
    return archive.finish()
  }
  // Keep the measurements that guided a choice separate from the final image.
  // Stable columns let differently branched runs share one sheet per unit.
  function readingsTable(records) {
    const fields = {
      line: 'Line',
      call: 'Reading',
      after: 'After step',
      c: 'Channel',
      z: 'Slice',
      t: 'Frame',
      pixels: 'Pixels',
      area: 'Area',
      areaUnit: 'Area unit',
      mean: 'Mean',
      sd: 'SD',
      min: 'Min',
      max: 'Max',
      lower: 'Lower',
      upper: 'Upper',
      x: 'X',
      y: 'Y',
      value: 'Value',
      column: 'Column',
      row: 'Row (index)',
      samples: 'Samples',
      bins: 'Bins',
      peak: 'Peak bin',
      item: 'Annotation index',
      width: 'Width (px)',
      height: 'Height (px)',
      label: 'Name',
      count: 'Matches',
    }
    const keys = Object.keys(fields)
    return {
      name: 'Recorder readings',
      compact: true,
      headers: Object.values(fields),
      rows: records.map((item) => keys.map((key) => item[key] ?? null)),
    }
  }
  async function run(spec, { load, process, codec, progress = () => {}, signal }) {
    const { jobs, recording, checkRecording = false, continueOnError = true } = spec
    const assets = checkRecording ? 'none' : (spec.assets ?? 'none')
    const includeArchive = !checkRecording && (spec.includeArchive ?? assets !== 'none')
    if (recording != null) {
      check(
        typeof recording === 'object' &&
          typeof recording.source === 'string' &&
          recording.source.trim() &&
          recording.source.length <= 65536,
        'Supply an image recording of up to 64 KiB.',
      )
      check(spec.recipe == null, 'Choose a recording or a fixed recipe.')
    }
    check(!checkRecording || recording, 'Choose a recording to check.')
    check(!spec.includeReadings || recording, 'Choose a recording to collect readings.')
    check(Array.isArray(jobs) && jobs.length && jobs.length <= 200, 'Choose between 1 and 200 input sets.')
    check(
      ['none', 'png', 'tiff', 'rois', 'frames'].includes(assets),
      'Choose PNG, OME-TIFF, Fiji regions, PNG frames or tables only.',
    )
    check(assets === 'none' || includeArchive, 'Enable ZIP export to return processed files.')
    check(!includeArchive || codec, 'The export library is unavailable.')
    const recipe = recording ? null : spec.measure ? measure(spec.recipe || {}) : spec.recipe || {}
    const settings = recording
      ? { recording: { ...recording, measure: spec.measure ?? recording.measure ?? false }, checkRecording }
      : { recipe }
    let planSize = 0
    const merged = new Map(),
      files = []
    let cells = 0,
      bytes = 0
    const result = { report: [], engine: '', tables: [], completed: 0, failed: 0, example: false }
    function guard() {
      if (signal?.aborted) throw Error('Batch cancelled.')
    }
    for (const [i, job] of jobs.entries()) {
      guard()
      check(job && typeof job === 'object', 'Provide each job as a set of sources.')
      const number = i + 1,
        label =
          shortLabel(job.label || job.sources?.[0]?.name || job.sources?.[0]?.sample, 120) ||
          'Image ' + number,
        group = shortLabel(job.group, 100)
      const row = { number, label, group, status: 'Running', notes: [] }
      progress(row, i)
      let response
      try {
        const sources = load ? await load(job, i) : job.sources
        guard()
        check(Array.isArray(sources) && sources.length, 'Choose one or more files per job.')
        response = await process({
          sources,
          ...settings,
          returnPreview: assets === 'png',
          includeRegions: false,
          thresholdPreview: false,
          export: assets === 'none' ? 'preview' : assets,
        })
        result.example ||= sources.some((s) => !!s.sample)
        check(response?.images?.[response.image], 'Image processor returned no image.')
      } catch (error) {
        guard()
        row.status = 'Failed'
        row.error = shortLabel(error.message, 400)
        result.failed++
        result.report.push(row)
        progress(row, number)
        check(continueOnError, 'Image ' + number + ' · ' + row.error)
        continue
      }
      guard()
      result.engine = response.engine
      row.notes = response.notes || []
      const { name, shape, dtype, calibration } = response.images[response.image]
      row.image = { name, shape, dtype, calibration }
      row.inputs = (response.sources || []).map(({ name, sample, bytes, sha256, shape, dtype }) => ({
        name,
        sample,
        bytes,
        sha256,
        shape,
        dtype,
      }))
      row.status = checkRecording ? 'Checked' : 'Complete'
      if (recording) {
        check(response.recording?.recipe, 'The processor did not return the resolved steps.')
        const { recipe: plan, ...summary } = response.recording
        row.recording = { ...summary, count: plan.steps.length }
        const file = JSON.stringify({ format: 'cellfolio.image.v1', engine: result.engine, recipe: plan })
        planSize += file.length
        check(
          planSize <= 12e6,
          'The expanded recordings exceed 12 million characters. Choose fewer images.',
        )
        if (checkRecording) row.recording.recipe = plan
        else if (includeArchive) {
          row.stepsFile = 'Steps/' + base(i, label) + '.cfrecipe'
          files.push({ filename: row.stepsFile, bytes: file })
        }
      }
      const tables =
        spec.includeReadings && !checkRecording && row.recording?.reads?.length
          ? [...response.tables, readingsTable(row.recording.reads)]
          : response.tables
      row.tables = tables.map((t) => ({ name: t.name, rows: t.rows.length }))
      const seen = new Map()
      for (const t of tables) {
        // Keep different units, column orders, and repeated tables separate.
        const unit = calibration?.unit || 'px'
        const signature = JSON.stringify([
          t.name,
          t.headers,
          unit,
          calibration?.value_unit || '',
          calibration?.time_unit || '',
        ])
        const seenCount = seen.get(signature) || 0
        seen.set(signature, seenCount + 1)
        const key = signature + ' ' + seenCount
        if (!merged.has(key)) {
          const headers = Worksheets.unique([
            'Batch index',
            'Source file',
            'Batch group',
            'Spatial unit',
            ...t.headers,
          ])
          check(
            headers.length <= 256 && merged.size < 100,
            'Choose fewer measurements or tables for a batch.',
          )
          merged.set(key, { name: t.name, headers, rows: [], ...(t.compact ? { compact: true } : {}) })
        }
        const table = merged.get(key)
        cells += table.headers.length * t.rows.length
        check(
          table.rows.length + t.rows.length <= 100000 &&
            table.headers.length * (table.rows.length + t.rows.length) <= 1000000 &&
            cells <= 2000000,
          'Combined measurements exceed worksheet limits. Run fewer images at once.',
        )
        for (const values of t.rows) table.rows.push([number, label, group, unit, ...values])
      }
      if (assets !== 'none') {
        const data = assets === 'png' ? response.preview?.split(',')[1] : response.file?.bytes
        const ext = assets === 'png' ? 'png' : assets === 'tiff' ? 'ome.tif' : 'zip'
        check(data, 'A requested image result could not be exported.')
        bytes += Math.floor(data.length * 0.75)
        check(
          bytes <= 90 * 1024 * 1024,
          'Processed files exceed 90 MiB. Choose fewer images or export only the tables.',
        )
        row.file = 'Images/' + base(i, label) + '.' + ext
        files.push({ filename: row.file, bytes: codec.bytes(data) })
      }
      result.completed++
      result.report.push(row)
      progress(row, number)
    }
    guard()
    result.tables = [...merged.values()].map((table) => {
      if (!table.compact) return table
      const { name, headers, rows } = table
      const indices = headers.map((_, i) => i).filter((i) => i < 4 || rows.some((row) => row[i] != null))
      return {
        name,
        headers: indices.map((i) => headers[i]),
        rows: rows.map((row) => indices.map((i) => row[i])),
      }
    })
    const names = Worksheets.unique(result.tables.map((t) => t.name))
    result.tables.forEach((t, i) => {
      t.name = names[i]
    })
    if (includeArchive && result.completed) {
      const zipped = output(result, files, codec, recipe)
      check(zipped.byteLength <= 110 * 1024 * 1024, 'Export fewer items in this batch.')
      result.archive = zipped
    }
    return result
  }
  return { run, measure }
})()
