// File access always originates from the user's picker or the open project.
function batchDialog(ui, { recipe, sources, meta, send, canPlace, needsPlacement, adaptive }) {
  const { button: b, field: f, help, request } = LabUI
  const files = meta.formats.map((k) => '.' + k).join(',')
  const active = doc.things.filter((o) => o.kind === 'image' && (o.imageLab || o.src))
  const jobs = []
  const steps = (adaptive?.sample || recipe).steps.filter((s) => s.enabled !== false)
  const names = new Map(meta.commands.map((op) => [op.id, op.name]))
  const hasMeasurements = steps.some((s) => /^(analyze|regions|tracking|morpho)\./.test(s.op))
  let busy = false,
    controller = null,
    response = null
  ui.overlay(
    'Batch processing',
    '<div class="il-batch"><div class="il-queue-main"><div class="lab-row lab-wrap">' +
      b('add', 'folder-open', 'Choose files', '', 'border') +
      b('current', 'image', 'Open sources', 'Process the open sources independently') +
      (active.length
        ? b('art', 'layers', 'Artboard images', 'Use the original sources of images on this artboard')
        : '') +
      '<div class="spacer"></div>' +
      b('empty', 'list-x', 'Clear') +
      '<input type="file" id="batchFiles" multiple hidden accept="' +
      esc(files) +
      '"></div>' +
      '<div class="il-jobs"></div><div class="il-progress" aria-live="polite"></div></div>' +
      '<div class="il-plan">' +
      (adaptive
        ? '<h4>' + esc(adaptive.title) + '</h4><div data-preflight></div><div data-plan></div>'
        : '<h4>Current recipe</h4>' +
          (steps.length
            ? '<ol>' + steps.map((s) => '<li>' + esc(names.get(s.op) || s.op) + '</li>').join('') + '</ol>'
            : help(
                'The current display settings apply to each image. Add processing steps in Image Lab first if needed.',
              ))) +
      f('batchAsset', 'Include in ZIP', 'png', 'select', {
        choices: [
          ['png', 'PNG views'],
          ['tiff', 'Processed OME-TIFFs'],
          ['rois', 'Fiji ROI sets'],
          ['frames', 'PNG sequences'],
          ['none', 'Data only'],
        ],
      }) +
      f('batchMeasure', 'Measure the final selection or plane', !hasMeasurements, 'check') +
      (adaptive?.readings
        ? f('batchReadings', 'Include recorder readings as a table', true, 'check')
        : '') +
      f('batchContinue', 'Continue if a file fails', true, 'check') +
      help(
        adaptive
          ? 'Uses the original inputs. Check the steps for each file before running. The ZIP includes a separate recipe per result.'
          : 'Every ZIP includes a run log, the recipe and any measurements. A source must match the recipe’s channels and dimensions.',
      ) +
      '<div class="lab-row lab-wrap">' +
      (adaptive ? b('checkFiles', 'list-checks', 'Check steps', '', 'border') : '') +
      b('standard', 'play', 'Run batch', '', 'primary') +
      b('halt', 'square', 'Stop', '', 'border', 'hidden') +
      '</div>' +
      '</div></div><div class="il-delivery lab-row lab-wrap" hidden></div>',
    'Done',
    () => {
      if (busy) return false
    },
  )
  const layer = ui.query('#labOverlay'),
    root = layer.querySelector('.lab-pop')
  const q = (k) => root.querySelector(k),
    all = (k) => [...root.querySelectorAll(k)],
    get = (k) => q('[data-bind="' + k + '"]')
  const err = q('.lab-error'),
    main = q('.il-jobs'),
    out = q('.il-delivery'),
    progress = q('.il-progress'),
    group = (j) => jobs[j]?.group || ''
  const alive = () => ui.alive() && root.isConnected
  function state(active) {
    busy = active
    for (const node of all('.il-batch button,.il-batch select,.il-batch input,button[type=submit]'))
      node.disabled = active
    q('[data-cmd=halt]').hidden = !active
    q('[data-cmd=halt]').disabled = !active
    q('[data-cmd=standard]').hidden = active
    q('[data-cmd=standard]').disabled = !jobs.length || (!!adaptive && !response?.completed)
    if (adaptive) {
      q('[data-cmd=checkFiles]').hidden = active
      q('[data-cmd=checkFiles]').disabled = !jobs.length
    }
    q('[data-cmd=empty]').disabled = !jobs.length
  }
  function forget() {
    response = null
    if (adaptive) {
      q('[data-preflight]').replaceChildren()
      q('[data-plan]').innerHTML = help(
        'The recording adjusts to each image’s dimensions, channels and calibration.',
      )
      q('[data-cmd=standard]').disabled = true
    }
    err.textContent = ''
    out.innerHTML = ''
    out.hidden = true
    for (const row of all('[data-job]')) {
      row.className = ''
      row.querySelector('output').value = 'Ready'
      row.querySelector('output').title = ''
    }
    progress.textContent = jobs.length
      ? jobs.length + ' inputs · optional groups will be included in the data tables.'
      : ''
  }
  function list() {
    main.innerHTML = jobs.length
      ? '<div class="il-queue-head"><span>Source</span><span>Group</span><span>Status</span><span></span></div>' +
        jobs
          .map(
            (item, i) =>
              '<div data-job="' +
              i +
              '"><span title="' +
              esc(item.label) +
              '">' +
              (i + 1) +
              ' · ' +
              esc(item.label) +
              '</span><input aria-label="Group for image ' +
              (i + 1) +
              '" maxlength="100" data-index="' +
              i +
              '" placeholder="Optional" value="' +
              esc(group(i)) +
              '"><output></output>' +
              b('remove:' + i, 'x', '', 'Remove ' + item.label) +
              '</div>',
          )
          .join('')
      : '<div class="il-no-files">' +
        ico('files') +
        '<h4>Choose images to process together</h4>' +
        help(
          'Cellfolio processes each file separately. Original files stay unchanged. You can group replicates and inspect any failures here.',
        ) +
        '</div>'
    icons()
    forget()
    state(false)
  }
  function add(next) {
    if (jobs.length + next.length > 200) throw Error('Choose up to 200 inputs at once.')
    jobs.push(...next)
    list()
    main.scrollTop = main.scrollHeight
  }
  const load = async (job) => {
    if (!job.file) return job.sources
    if (job.file.size > meta.maxBytes) throw Error('File exceeds the individual image size limit.')
    return [{ name: job.file.name, bytes: await LabUI.fileBytes(job.file) }]
  }
  function log(row, n) {
    const target = q('[data-job="' + (row.number - 1) + '"]')
    if (!target || !alive()) return
    const status = target.querySelector('output')
    status.value = row.status
    status.title = row.error || row.notes.join(' · ')
    target.className = 'job-' + row.status.toLowerCase()
    progress.innerHTML =
      '<progress value="' +
      n +
      '" max="' +
      jobs.length +
      '"></progress><span>' +
      n +
      ' / ' +
      jobs.length +
      ' images</span>'
    if (row.status === 'Running' && target.offsetTop > main.offsetHeight)
      main.scrollTop = Math.max(0, target.offsetTop - main.clientHeight * 0.65)
  }
  function showPlan(id) {
    const row = response?.report[Number(id)]
    if (!row) return
    const plan = row.recording?.recipe
    const list = q('[data-plan]')
    if (!plan) {
      list.textContent = row.error || 'No steps.'
      return
    }
    const size = row.image.shape
    const dims = size.x + ' × ' + size.y + ' px · ' + size.c + ' C × ' + size.z + ' Z × ' + size.t + ' T'
    list.innerHTML =
      help(dims) +
      (row.recording.reads || []).map((r) => recordedReading(r)).join('') +
      '<ol>' +
      plan.steps
        .map((s) => {
          const details = recordedStepInfo(s)
          return '<li>' + esc(names.get(s.op) || s.op) + details + '</li>'
        })
        .join('') +
      '</ol>'
    if (!plan.steps.length) list.innerHTML += help('Image settings only.')
    const state = recordedStepInfo(plan)
    if (state) list.innerHTML += state
  }
  function review(data) {
    const rows = data.report
    progress.innerHTML = '<span>' + data.completed + ' checked · ' + data.failed + ' failed</span>'
    q('[data-preflight]').innerHTML =
      '<label class="lab-field"><span>Review steps for</span><select data-view-plan>' +
      rows
        .map((r, i) => '<option value="' + i + '">' + esc(i + 1 + ' · ' + r.label) + '</option>')
        .join('') +
      '</select></label>'
    q('[data-view-plan]').onchange = (e) => showPlan(e.target.value)
    showPlan(0)
    out.innerHTML = help(
      'Check the steps, channels and readings for each input. Previews use local copies. No output files have been created.',
    )
    out.hidden = false
  }
  async function run(checkRecording = false) {
    if (!jobs.length || busy) return
    forget()
    state(true)
    controller = new AbortController()
    try {
      const data = await ImageBatch.run(
        {
          jobs,
          ...(adaptive ? { recording: adaptive.recording, checkRecording } : { recipe }),
          assets: get('batchAsset').value,
          measure: get('batchMeasure').checked,
          includeReadings: !!adaptive?.readings && get('batchReadings').checked,
          continueOnError: get('batchContinue').checked,
          includeArchive: true,
        },
        {
          load,
          process: (input) => request('image', input, controller.signal),
          codec: await publication(),
          signal: controller.signal,
          progress: log,
        },
      )
      if (!alive()) return
      response = data
      progress.innerHTML =
        '<span>' +
        data.completed +
        ' complete · ' +
        data.failed +
        ' failed · ' +
        data.tables.length +
        ' combined tables</span>'
      const errors = data.report.filter((r) => r.error)
      if (errors.length)
        err.textContent =
          errors
            .slice(0, 2)
            .map((r) => r.label + ' · ' + r.error)
            .join(' / ') + (errors.length > 2 ? ' · More failures in the run log.' : '')
      if (checkRecording) {
        review(data)
        return
      }
      if (adaptive && data.completed) {
        q('[data-plan]').innerHTML = help(
          'Each completed image has a recipe in the Steps folder in the ZIP.',
        )
      }
      if (data.completed) {
        out.innerHTML =
          b(
            'zip',
            'download',
            'Save ZIP',
            'Download processed outputs, tables, recipe and report',
            'border',
          ) +
          (data.tables.length
            ? '<div class="spacer"></div>' +
              (canPlace
                ? f('placeBatchImage', 'Keep current image in figure', needsPlacement, 'check')
                : '') +
              b(
                'tables',
                'table-2',
                'Open tables',
                'Add these results as worksheets and open Data & graphs',
                'primary',
              )
            : '')
        out.hidden = false
        icons()
        if (!data.tables.length && get('batchAsset').value === 'none')
          err.textContent =
            'No measurements were returned. Enable the final measurement or add an analysis step.'
      }
    } catch (error) {
      if (alive()) {
        err.textContent = controller.signal.aborted
          ? 'Batch stopped. No files were written.'
          : error.message
        progress.textContent = ''
      }
    } finally {
      if (alive()) state(false)
    }
  }
  const footer = q('button[type=submit]').parentElement
  footer.querySelector('button[data-cmd=dismiss]').hidden = true
  q('button[type=submit]').className = 'border'
  const choose = q('#batchFiles')
  choose.onchange = () => {
    try {
      if (choose.files.length) add([...choose.files].map((file) => ({ file, label: file.name })))
    } catch (e) {
      err.textContent = e.message
    }
    choose.value = ''
  }
  root.addEventListener('input', (e) => {
    e.stopPropagation()
    if (e.target.matches('[data-view-plan]')) return
    if (e.target.dataset.index != null) jobs[+e.target.dataset.index].group = e.target.value
    if (e.target !== choose && e.target !== get('placeBatchImage')) forget()
  })
  root.addEventListener('change', (e) => e.stopPropagation())
  root.addEventListener('click', async (e) => {
    const button = e.target.closest('[data-cmd]')
    if (!button || button.dataset.cmd === 'dismiss') return
    e.stopPropagation()
    const [cmd, arg] = button.dataset.cmd.split(':')
    if (cmd === 'halt') return controller?.abort()
    if (busy) return
    try {
      if (cmd === 'add') choose.click()
      if (cmd === 'current')
        add(sources.map((s) => ({ label: s.name || meta.examples[s.sample], sources: [s] })))
      if (cmd === 'art')
        add(
          active.map((o) => ({
            label: o.layerName || o.iconName || o.id,
            sources: o.imageLab?.sources || [
              {
                name: 'Image.' + (o.src.match(/^data:image\/(jpeg|png|webp);/i)?.[1] || 'png'),
                bytes: o.src,
              },
            ],
          })),
        )
      if (cmd === 'empty') {
        jobs.length = 0
        list()
      }
      if (cmd === 'remove') {
        jobs.splice(+arg, 1)
        list()
      }
      if (cmd === 'checkFiles') await run(true)
      if (cmd === 'standard') await run()
      if (cmd === 'zip' && response)
        download(response.archive, 'application/zip', 'zip', doc.name + ' batch')
      if (cmd === 'tables' && response) {
        state(true)
        button.disabled = true
        try {
          await send(response, !!get('placeBatchImage')?.checked)
        } finally {
          if (alive()) {
            state(false)
            button.disabled = false
          }
        }
      }
    } catch (error) {
      if (alive()) err.textContent = error.message
    }
  })
  const observer = new MutationObserver(() => {
    if (!alive()) {
      controller?.abort()
      observer.disconnect()
    }
  })
  observer.observe(ui.root, { subtree: true, childList: true })
  list()
}
