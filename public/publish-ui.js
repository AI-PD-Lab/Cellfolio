let pressReady
function pressLibrary() {
  if (!pressReady)
    pressReady = new Promise((res, rej) => {
      if (typeof PressLib !== 'undefined') return res(PressLib)
      const script = document.createElement('script')
      script.src = 'press-lib.js'
      script.addEventListener('load', () => res(PressLib))
      script.addEventListener('error', () => {
        pressReady = null
        rej(Error('The export library could not be loaded.'))
      })
      document.head.appendChild(script)
    })
  return pressReady
}
async function artBitmap(figure, width, transparent, proof = 'normal') {
  const height = Math.round((width * figure.h) / figure.w)
  if (
    !Number.isInteger(width) ||
    width < 1 ||
    width > 15000 ||
    height < 1 ||
    height > 15000 ||
    width * height > 64000000
  )
    throw Error('Reduce the scale to stay within 15,000 pixels per side and 64 million pixels.')
  await loadDoc(figure)
  const source = Preflight.proofSvg(exportSvg(figure, transparent), proof)
  const img = new Image()
  const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, width, height)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}
const pressFonts = new Map()
async function publication() {
  return createPress(
    await pressLibrary(),
    {
      svg: async (d, t) => {
        await loadDoc(d)
        return exportSvg(d, t)
      },
      credits,
      plotPalettes,
      png: async (d, { width, transparent }) => {
        const c = await artBitmap(d, width, transparent)
        const bytes = c.toDataURL('image/png').split(',')[1]
        if (!bytes) throw Error('Choose a smaller export size.')
        return { width: c.width, height: c.height, bytes }
      },
    },
    async (name) => {
      if (!['DejaVuSans.ttf', 'DejaVuSans-Bold.ttf'].includes(name)) throw Error('Unknown font.')
      if (!pressFonts.has(name)) {
        const r = await fetch(name)
        if (!r.ok) throw Error('The publication font could not be loaded.')
        pressFonts.set(name, new Uint8Array(await r.arrayBuffer()))
      }
      return pressFonts.get(name)
    },
  )
}
function exportBox(figure = doc, format = 'png') {
  const selection = figure !== doc,
    B = Artboards,
    pages = B.list(figure),
    allSlices = pages.flatMap((p) => (p.slices || []).map((s) => ({ ...s, board: p.id, parent: p.name })))
  const crossLinks=!selection&&(B.records(figure).some(p=>p.section)||B.items(figure).some(o=>o.hyperlink||o.contents||o.heading))
  const externalLinks=crossLinks&&B.items(figure).some(o=>Publication.external(o.hyperlink))
  let active = B.active(figure),
    viewIndex = 0,
    render = 0,
    working = false
  const picker = document.createElement('dialog')
  picker.id = 'publish'
  picker.setAttribute('aria-labelledby', 'publishTitle')
  const options = (values) =>
    values.map(([k, label]) => '<option value="' + esc(k) + '">' + esc(label) + '</option>').join('')
  const field = (title, id, values) =>
    '<label>' + title + '<select id="' + id + '">' + options(values) + '</select></label>'
  const tick = (id, label, state = false) =>
    '<label class="bdInline"><input type="checkbox" id="' +
    id +
    '" ' +
    (state ? 'checked' : '') +
    '>' +
    label +
    '</label>'
  const reveal = !selection && Storyboard.content(figure).length
  const sequence = reveal && figure.storyboard?.length
  const formats = [
    ['png', 'PNG image'],
    ['print', 'Publication PNG · mm and dpi'],
    ...(!selection && PrintProof.available()
      ? [['profiles', 'Print profiles · CMYK, TIFF, separations']]
      : []),
    ['pdf', 'PDF · vector pages'],
    ['pptx', 'PPTX · editable slides'],
    ...(reveal ? [['steps','Figure steps · animation or slides']] : []),
    ['svg', 'SVG vector'],
    ['layered', 'Layered SVG · editable paths'],
    ['psd', 'PSD · pixel layers'],
    ['ora', 'OpenRaster · pixel layers'],
    ['zip', 'Batch export · ZIP'],
    ['affinity', 'Affinity document · .af'],
    ['json', 'Editable Cellfolio project'],
    ['credits', 'Artwork credits (.txt)'],
  ]
  const scopes = [
    ['one', selection ? 'Selection' : 'One artboard'],
    ['all', 'All artboards'],
    ['custom', 'Choose artboards'],
    ['slice', 'One slice'],
    ['only', 'All slices'],
    ['also', 'All artboards and slices'],
  ]
  const chosen = new Set(pages.map((p) => p.id))
  const notes = {
    png: 'Use a transparent background to place this image on another figure. Include the artwork credits with your publication.',
    svg: 'Keep text and lines as vectors. This file includes artwork credits.',
    psd: 'Visible objects become named pixel layers. Keep a Cellfolio copy for editable text and charts. Layers can reveal covered content.',
    ora: 'Visible objects become named pixel layers. Keep a Cellfolio copy to edit vectors and charts.',
    layered: 'Use this file to edit individual icon shapes in another vector editor.',
    steps: sequence
      ? 'Export the ' + sequence + ' steps on this artboard as an MP4 video, animated GIF, PNG or WebP, slides, PDF pages or individual files.'
      : 'Review suggested steps for the current artboard, adjust timing and export an animation or a set of slides. Your drawing stays editable.',
    pptx: 'Text, basic shapes, straight lines and simple tables stay editable. Graphs, icons and complex tables use pictures. Slide size follows the first artboard.',
    pdf: 'Keeps text searchable and embeds the DejaVu Sans font. Filtered objects render as images. Blended pages keep their exact appearance.',
    json: 'Includes all artboards, worksheets, recipes and any original images retained in Image Lab.',
    credits: 'Artwork sources, authors and license information for the selected area.',
    affinity: 'Save editable artwork and labels in an Affinity 3 document. Review the layers and pages before saving.',
    print: 'Set the final print width and resolution in the next step.',
    profiles: 'Proof in the printer’s ICC profile and save flattened TIFF, JPEG, PDF or grayscale plates.',
    zip: 'Separate named files plus an index and artwork credits. Each slice uses its own boundaries.',
  }
  picker.innerHTML =
    '<div class="bdHead"><strong id="publishTitle">' +
    ico('download') +
    (selection ? 'Export selection' : 'Export figure') +
    '</strong><div class="spacer"></div><button title="Close" type="button" data-pub="close">' +
    ico('x') +
    '</button></div>' +
    '<div class="pbBody"><section class="pbLeft"><div id="pbPreview"></div><div class="bdLine"><button data-pub="prev" title="Previous preview">' +
    ico('chevron-left') +
    '</button><span class="clip" id="pbCaption"></span><button data-pub="next" title="Next preview">' +
    ico('chevron-right') +
    '</button></div></section>' +
    '<section class="pbSettings">' +
    field('File format', 'format', formats) +
    (sequence?'<button type="button" class="border" data-pub="steps">'+ico('clapperboard')+'Export '+sequence+(sequence===1?' figure step':' figure steps')+'</button>':'')+
    field('Export area', 'pbScope', scopes) +
    field(
      'Artboard',
      'pbBoard',
      pages.map((p) => [p.id, p.name]),
    ) +
    field(
      'Slice',
      'pbSlice',
      allSlices.map((s, i) => [i, (pages.length > 1 ? s.parent + ' / ' : '') + s.name]),
    ) +
    '<div id="pbPages">' +
    pages.map((p) => tick('pb-' + p.id, esc(p.name), true)).join('') +
    '</div>' +
    field('Include', 'pbAssets', [
      ['both', 'SVG and PNG'],
      ['svg', 'SVG only'],
      ['png', 'PNG only'],
    ]) +
    field('Layers', 'pbLayers', [
      ['auto', 'Automatic'],
      ['objects', 'One per object'],
      ['groups', 'Keep groups together'],
    ]) +
    field('Output scale', 'ratio', [
      [1, '1×'],
      [2, '2×'],
      [3, '3×'],
      [4, '4×'],
    ]) +
    tick('pbBleed', 'Include bleed') +
    tick('bg', 'Transparent background') +
    tick('pbFlat', 'Preserve exact appearance') +
    tick('pbCharts', 'Editable charts and plotted data') +
    tick('pbInteractive','Keep links and navigation') +
    '<p class="sub" id="pbShareLinks" hidden></p>'+
    tick('pbEmbed', 'Attach complete editable project') +
    '<p class="sub" id="pbPrivate" hidden>Anyone with this PDF can open the original data, image sources, hidden layers and comments, even in a flattened export. Leave this off for publication.</p>' +
    '<p class="sub" id="pbExplanation"></p></section></div>' +
    '<div class="bdFoot">' +
    (selection ? '' : '<button class="border" data-pub="proof">Check figure</button>') +
    '<span id="pbStatus" role="status"></span><div class="spacer"></div><button class="border" data-pub="close">Cancel</button><button class="primary" data-pub="publish">Download</button></div>'
  document.body.appendChild(picker)
  const q = (s) => picker.querySelector(s)
  q('#format').value = format
  q('#pbBoard').value = active
  q('#ratio').value = '2'
  picker.onclose = () => {
    render++
    picker.remove()
  }
  picker.oncancel = (e) => {
    if (working) e.preventDefault()
  }
  picker.onkeydown = (e) => e.stopPropagation()
  const multi = (fmt) => ['pptx', 'pdf', 'zip'].includes(fmt)
  const settings = () => {
    const format = q('#format').value,
      scope = q('#pbScope').value,
      region = allSlices[+q('#pbSlice').value]
    const boards =
      scope === 'one'
        ? [active]
        : scope === 'slice'
          ? [region.board]
          : pages.filter((p) => scope !== 'custom' || chosen.has(p.id)).map((p) => p.id)
    return {
      format,
      boards,
      slice: scope === 'slice' ? region.id : undefined,
      slices: ['only', 'also'].includes(scope) ? scope : undefined,
      transparent: !q('#bg').parentElement.hidden && q('#bg').checked,
      assets: q('#pbAssets').value,
      ...(['psd', 'ora'].includes(format) ? { layerMode: q('#pbLayers').value } : {}),
      ratio: +q('#ratio').value,
      flatten: q('#pbFlat').checked,
      ...(q('#pbInteractive').checked&&!q('#pbInteractive').parentElement.hidden?{interactive:true}:{}),
      ...(format === 'pdf' && !selection && !q('#pbEmbed').parentElement.hidden && q('#pbEmbed').checked
        ? { embedProject: true }
        : {}),
      ...(format === 'pptx' && q('#pbCharts').checked && !q('#pbFlat').checked
        ? { editableCharts: true }
        : {}),
      bleed: !q('#pbBleed').parentElement.hidden && q('#pbBleed').checked,
    }
  }
  const msg = (s, error = false) => {
    q('#pbStatus').textContent = s
    q('#pbStatus').className = error ? 'bdError' : ''
  }
  const produce = (a) => {
    const targets = []
    for (const id of a.boards) {
      const fig = B.page(figure, id)
      if (a.slices !== 'only') targets.push([id, a.slice, fig.name])
      if (a.slices) for (const cut of fig.slices || []) targets.push([id, cut.id, cut.name])
    }
    return targets
  }
  const area = (target, a) => B.cropped(B.page(figure, target[0]), target[1], a.bleed)
  const update = async (reset = false) => {
    if (working) return
    const stamp = ++render,
      fmt = q('#format').value,
      isBatch = multi(fmt),
      scope = q('#pbScope')
    const stepping = fmt === 'steps'
    if (stepping) {
      active=B.active(figure)
      q('#pbBoard').value=active
      scope.value='one'
    }
    const stepLink=q('[data-pub=steps]')
    if(stepLink)stepLink.hidden=stepping || !['pptx','pdf','png','zip','svg'].includes(fmt)
    const project = fmt === 'json',
      flat = ['pptx', 'pdf'].includes(fmt)
    for (const option of scope.options) {
      const name = option.value
      option.hidden = option.disabled =
        name !== 'one' &&
        ((name !== 'slice' && !isBatch) ||
          (['custom', 'all'].includes(name) && pages.length === 1) ||
          (['slice', 'only', 'also'].includes(name) && !allSlices.length) ||
          (name === 'slice' && fmt === 'affinity'))
    }
    if (project) scope.value = 'all'
    else if (reset || scope.selectedOptions[0].disabled)
      scope.value = isBatch && pages.length > 1 ? 'all' : 'one'
    const show = (id, state) => (q(id).closest('label').hidden = !state)
    show('#pbScope', !stepping && !project && scope.querySelectorAll('option:not(:disabled)').length > 1)
    show('#pbBoard', !stepping && !project && scope.value === 'one' && pages.length > 1)
    show('#pbSlice', scope.value === 'slice')
    q('#pbPages').hidden = scope.value !== 'custom'
    const bitmap = ['png', 'psd', 'ora'].includes(fmt)
    show('#pbLayers', ['psd', 'ora'].includes(fmt))
    show('#pbAssets', fmt === 'zip')
    show('#pbFlat', flat)
    show('#pbCharts', fmt === 'pptx' && !q('#pbFlat').checked)
    const canLink=crossLinks&&['pdf','pptx'].includes(fmt)&&['one','all','custom'].includes(scope.value)
    if(!canLink)q('#pbInteractive').checked=false
    show('#pbInteractive',canLink)
    q('#pbShareLinks').hidden=!q('#pbInteractive').checked
    q('#pbShareLinks').textContent=(fmt==='pdf'?'Include bookmarks and printed page numbers. ':'Internal links jump to the destination slide. ')+(externalLinks?'External addresses are included. ':'')+'Links to omitted pages are skipped.'
    const canEmbed =
      fmt === 'pdf' &&
      !selection &&
      (scope.value === 'all' ||
        (pages.length === 1 && scope.value === 'one') ||
        (scope.value === 'custom' && chosen.size === pages.length))
    if (!canEmbed) q('#pbEmbed').checked = false
    show('#pbEmbed', canEmbed)
    q('#pbPrivate').hidden = !q('#pbEmbed').checked
    show(
      '#ratio',
      bitmap || (fmt === 'zip' && q('#pbAssets').value !== 'svg') || (flat && q('#pbFlat').checked),
    )
    show('#bg', bitmap || ['svg', 'layered', 'zip', 'pdf'].includes(fmt))
    show(
      '#pbBleed',
      !project &&
        !['only', 'slice'].includes(scope.value) &&
        pages.some((p) => p.bleed) &&
        !['affinity', 'credits', 'steps'].includes(fmt),
    )
    const a = settings(),
      targets = produce(a)
    if (reset) viewIndex = 0
    viewIndex = Math.max(0, Math.min(viewIndex, targets.length - 1))
    q('[data-pub=prev]').disabled = !viewIndex
    q('[data-pub=next]').disabled = viewIndex >= targets.length - 1
    q('#pbExplanation').textContent =
      flat && a.flatten
        ? 'Each page will be one high-resolution image. Text and individual layers will be flattened.'
        : fmt === 'pptx' && a.editableCharts
          ? 'The file includes plotted values for compatible graphs. Fonts, axis ticks and spacing can change. Complex plots stay as pictures.'
          : notes[fmt]
    q('[data-pub=publish]').textContent = stepping ? 'Review steps' : ['affinity', 'print', 'profiles'].includes(fmt)
      ? 'Continue'
      : a.embedProject
        ? 'Download with project'
        : 'Download'
    q('[data-pub=publish]').disabled = !targets.length
    q('#pbPreview').classList.toggle('pbClear', !q('#bg').parentElement.hidden && a.transparent)
    if (!targets.length) {
      q('#pbPreview').innerHTML = ''
      q('#pbCaption').textContent = 'No pages selected'
      msg('Choose at least one artboard.', true)
      return
    }
    const d = area(targets[viewIndex], a)
    q('#pbCaption').textContent =
      (targets.length > 1 ? viewIndex + 1 + ' / ' + targets.length + '  ·  ' : '') + d.name
    const ratio = bitmap || fmt === 'zip' ? a.ratio : 1
    const dimensions = Math.round(d.w * ratio) + ' × ' + Math.round(d.h * ratio) + ' px'
    const details =
      fmt === 'pdf'
        ? (d.printWidth || (d.w * 25.4) / 96).toFixed(1) +
          ' × ' +
          (((d.printWidth || (d.w * 25.4) / 96) * d.h) / d.w).toFixed(1) +
          ' mm'
        : dimensions
    msg(
      (targets.length > 1 ? targets.length + (fmt === 'pptx' ? ' slides' : ' pages') + '  ·  ' : '') +
        details,
    )
    if (['ora', 'psd'].includes(fmt)) {
      try {
        const plan = LayerDocuments.plan(d, { ...a, width: Math.round(d.w * ratio) })
        msg(
          details +
            ' · ' +
            plan.layers.length +
            ' layers' +
            (plan.complex ? ' · Check grouped blends' : ''),
        )
      } catch (e) {
        msg(e.message, true)
        q('[data-pub=publish]').disabled = true
      }
    }
    for (const el of q('#ratio').options)
      el.textContent =
        el.value +
        '×' +
        (bitmap ? '   ·   ' + Math.round(d.w * el.value) + ' × ' + Math.round(d.h * el.value) + ' px' : '')
    try {
      await loadDoc(d)
      if (stamp !== render) return
      q('#pbPreview').innerHTML = svgDoc(d, false, q('#pbPreview').classList.contains('pbClear')).replace(
        /width="[^"]+" height="[^"]+"/,
        'width="100%" height="100%"',
      )
    } catch {
      if (stamp === render) msg('Could not load the artwork.', true)
    }
  }
  picker.onchange = (e) => {
    if (e.target.id === 'pbBoard') active = e.target.value
    if (e.target.closest('#pbPages')) {
      const key = e.target.id.slice(3)
      if (e.target.checked) chosen.add(key)
      else chosen.delete(key)
    }
    if (e.target.id === 'pbScope' || e.target.id === 'pbBoard') viewIndex = 0
    update(e.target.id === 'format')
  }
  picker.onclick = async (e) => {
    if (working) return
    const key = e.target.closest('button')?.dataset.pub
    if (!key) return
    if (key === 'close') return picker.close()
    if(key==='steps' || (key==='publish'&&q('#format').value==='steps')){
      const f=q('#format').value
      picker.close()
      return StoryUI.open({export:!!sequence,ids:[],format:['pptx','pdf','zip'].includes(f)?f:undefined})
    }
    if (key === 'proof') {
      const board = q('#pbBoard').value
      picker.close()
      return ProofUI.open({ board: board || active })
    }
    if (key !== 'publish') {
      viewIndex += key === 'prev' ? -1 : 1
      return update()
    }
    const a = settings(),
      target = produce(a)[0]
    const d = area(target, a),
      fmt = a.format
    if (fmt === 'profiles') {
      const board = q('#pbBoard').value
      picker.close()
      return ProofUI.open({
        board: target[0] || board || active,
        tab: 'print',
        area: a.slice ? 'slice-' + a.slice : a.bleed ? 'bleed' : '',
      })
    }
    if (['print', 'affinity'].includes(fmt)) {
      picker.close()
      return fmt === 'print' ? printDialog(d) : affinitySaveDialog(figure, {boards: a.boards})
    }
    working = true
    const disabled = [...picker.querySelectorAll('button:enabled,input:enabled,select:enabled')]
    for (const el of disabled) el.disabled = true
    try {
      if (multi(fmt)) {
        msg('Preparing export…')
        const press = await publication()
        const result = await press.publish(figure, {
          ...a,
          progress: (i, n, name) => msg(i + 1 + ' / ' + n + '  ·  ' + name),
        })
        download(result.data, result.mimeType, fmt, figure.name)
        if (result.report.skippedLinks)
          toast(result.report.links+' links included · '+result.report.skippedLinks+' outside the export')
        else if (result.report.rasterPages && !a.flatten)
          toast('Pages with blend modes were exported as images.')
        else if (a.editableCharts)
          toast(
            result.report.charts +
              ' editable charts · ' +
              result.report.chartPictures +
              ' graphs as pictures',
          )
      } else if (['psd', 'ora'].includes(fmt)) {
        const result = await LayerDocuments.encode(
          d,
          {
            ...a,
            width: Math.round(d.w * a.ratio),
            label: (o) => engine.author.layerInfo(o).name,
            credits: credits({ ...d, things: d.things.filter((o) => !o.hidden && o.opacity !== 0) }),
          },
          async (fig, w, transparent) => {
            const canvas = await artBitmap(fig, w, transparent)
            try {
              const blob = await new Promise((r) => canvas.toBlob(r))
              if (!blob) throw Error('Choose a smaller output scale.')
              return await LabUI.fileBytes(blob)
            } finally {
              canvas.width = canvas.height = 1
            }
          },
          (payload) => LabUI.request('layer_document', payload),
          (i, n) =>
            msg(i === n ? 'Writing ' + fmt.toUpperCase() + '…' : 'Preparing layer ' + (i + 1) + ' of ' + n),
        )
        LabUI.binary(result.file.bytes, result.file.type, fmt, d.name)
      } else if (fmt === 'png') {
        const can = await artBitmap(d, Math.round(d.w * a.ratio), a.transparent)
        const blob = await new Promise((r) => can.toBlob(r))
        if (!blob) throw Error('Choose a lower export resolution.')
        download(blob, 'image/png', 'png', d.name)
      } else await output(fmt, a.ratio, a.transparent, fmt === 'json' ? figure : d)
      picker.close()
    } catch (error) {
      msg(error.message || 'Try fewer pages or a smaller resolution.', true)
    } finally {
      working = false
      for (const el of disabled) el.disabled = false
    }
  }
  picker.showModal()
  icons()
  update(true)
}
