const $ = (s) => document.querySelector(s),
  $$ = (s) => Array.from(document.querySelectorAll(s))
const ico = (n) => '<i data-lucide="' + n + '"></i>',
  sep = '<span class="sep"></span>',
  icons = () => lucide.createIcons()
function btn(a, i, label = '', title = '', cls = '') {
  return (
    '<button data-a="' +
    a +
    '" class="' +
    cls +
    '" ' +
    (title ? 'title="' + esc(title) + '" aria-label="' + esc(title) + '"' : '') +
    '>' +
    (i ? ico(i) : '') +
    label +
    '</button>'
  )
}
let timer
function toast(s) {
  clearTimeout(timer)
  $('#toast').textContent = s
  $('#toast').hidden = false
  timer = setTimeout(() => ($('#toast').hidden = true), 3200)
}
const id = () => crypto.randomUUID(),
  nameOf = (o) =>
    o.label ||
    o.name
      .replaceAll('_', ' ')
      .replaceAll('-', ' ')
      .replace(/^./, (s) => s.toUpperCase())
const priority = [
  'tc',
  'tum',
  'b357',
  'b434',
  'b366',
  'b380',
  'ab_igg',
  'igg',
  'dna',
  'mito',
  'vir',
  'b1223',
  'b1604',
  'b922',
  'b838',
  'b940',
  'b468',
  'b1154',
  'b583',
  'car',
  'ag',
  'gran',
  'cargo',
]
const assets = [...own, ...bio],
  byId = Object.fromEntries(assets.map((o) => [o.id, o]))
const engine = createEngine(assets)
engine.author=createAuthoring(engine,assets)
const ordered = [...priority.map((k) => byId[k]), ...assets.filter((o) => !priority.includes(o.id))]
let packs = {}
async function loadIcon(k) {
  if (art[k]) return art[k]
  const n = byId[k].pack
  if (!packs[n])
    packs[n] = (async () => {
      let r = await fetch('icons/' + n + '.bin')
      if (!r.ok) throw Error('Missing artwork')
      const data = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json()
      for (const [key, svg] of Object.entries(data))
        art[key] =
          'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(framedArtwork(svg, byId[key]?.frame))
    })()
  try {
    await packs[n]
    return art[k]
  } catch (e) {
    delete packs[n]
    throw e
  }
}
const { item, pic, txt, line, template } = engine
let doc = template(0),
  sel = [],
  past = [],
  future = [],
  panel = innerWidth > 900 ? 'icons' : '',
  zoom = 1,
  scale = 1,
  dx = 0,
  dy = 0,
  mode = 'select',
  favs = [],
  uploads = [],
  clip = [],
  drag = null,
  ready = false
try {
  const storedDoc = JSON.parse(localStorage.cellfolio_v1 || 'null')
  if(storedDoc)doc = engine.validate(storedDoc)
  favs = JSON.parse(localStorage.cfFav || '[]')
  uploads = JSON.parse(localStorage.cfUploads || '[]')
} catch {}
const current = () => doc.things.filter((o) => sel.includes(o.id)),
  one = () => current()[0],
  clone = structuredClone
const status = (s) => {
  $('#save').innerHTML = ico(s === 'Saved' ? 'cloud' : 'cloud-off') + s
  $('#save').title = s === 'Saved' ? 'Saved locally on this device' : s==='Saving…'?'Saving on this device':'Export a project file to save'
  icons()
  NativeFiles.render()
}
let saveIteration=0
function largeDraft(value){
  const n=(value.sheets||[]).reduce((a,t)=>a+t.headers.length*t.rows.length,0)
  return n>50000||Artboards.items(value).reduce((a,t)=>a+(t.src?.length||0)+(t.imageLab?.movie?.frames||[]).reduce((sum,f)=>sum+f.length,0)+(t.imageLab?.sources||[]).reduce((sum,im)=>sum+(im.bytes?.length||0),0),0)>1200000
}
function save() {
  if (ready) {
    markEdited()
    if (!FigureTabs.switching()) NativeFiles.mark()
    FigureTabs.render()
  }
  const iteration=++saveIteration
  if(!largeDraft(doc)){
    try {
      localStorage.cellfolio_v1 = JSON.stringify(doc)
      localStorage.removeItem('cfStoredDraft')
      status('Saved')
      return
    }catch{}
  }
  // IndexedDB preserves large editable sources when Web Storage is full.
  const key=activeDraft
  status('Saving…')
  return putDraft(key,doc,edited).then(()=>{
    if(iteration!==saveIteration||activeDraft!==key)return
    localStorage.removeItem('cellfolio_v1')
    localStorage.cfActive=key
    localStorage.cfStoredDraft=key
    status('Saved')
  }).catch(()=>{
    if(iteration!==saveIteration)return
    status('Unsaved')
    toast('Storage full. Download your project to keep changes.')
  })
}
let linkSnapshot=null
function snapshot() {
  past.push(clone(doc))
  linkSnapshot=past.at(-1)
  HistoryUI.captureBranch(linkSnapshot,future)
  const max=largeDraft(doc)?8:60
  if (past.length > max) past.splice(0,past.length-max)
  future = []
}
function finish() {
  if(linkSnapshot && linkSnapshot===past.at(-1)){
    HistoryUI.recordBranch(linkSnapshot)
    if (Artboards.active(linkSnapshot) === Artboards.active(doc) && Insets.preserve(doc.things, linkSnapshot.things))
      toast('A source was removed. Its inset now holds an independent copy.')
    if (LayerClips.releaseMissing(doc.things)) toast('Mask source removed. Its live links were released.')
    LayerPanel.attach(linkSnapshot)
    FigureLinks.sync(linkSnapshot,doc)
    if(Artboards.active(linkSnapshot)===Artboards.active(doc)&&doc.w===linkSnapshot.w&&doc.h===linkSnapshot.h)
      Constraints.sync(linkSnapshot,doc)
  }
  if (doc.masters) {
    try { MasterPages.sync(doc) }
    catch (e) {
      if (linkSnapshot && past.at(-1) === linkSnapshot) {
        doc = past.pop()
        sel = []
      }
      toast(e.message)
    }
  }
  FigureTables.refresh(doc)
  const dataFields = engine.refreshFields(doc, false, DataFields.capture(linkSnapshot))
  if (dataFields.detached) toast('Direct edits detached the affected data fields.')
  if (dataFields.icons) loadDoc(doc).then(canvas).catch(()=>toast('A linked icon could not load.'))
  TypeLayout.refresh(doc,linkSnapshot)
  if (linkSnapshot && !SequenceUI.applying()) {
    const sync = Sequences.sync(Sequences.capture(linkSnapshot), doc)
    if (sync.changed) geo.connect(doc.things)
    if (sync.released) toast(sync.warnings[0] || 'Edited copies are now independent layers.')
  }
  linkSnapshot=null
  const graphNotes = PlotGroups.refresh(doc)
  if (graphNotes.length) toast('Graph matching paused. ' + graphNotes[0])
  if (doc.threads) Review.sync(doc,geo)
  ProofUI.schedule()
  paint()
  save()
  if (panel === 'layers' || panel === 'tools' || panel === 'review') panelUI()
  updateContext()
}
function change(fn) {
  snapshot()
  fn()
  finish()
}
function historyStep(redo) {
  linkSnapshot=null
  let a = redo ? future : past,
    b = redo ? past : future
  if (!a.length) return
  b.push(doc)
  doc = a.pop()
  HistoryUI.switchLink(doc)
  sel = []
  fit()
  finish()
}
function rename() {
  let el = $('#name')
  el.value = doc.name
  el.style.width = Math.max(100, doc.name.length * 8.6 + 25) + 'px'
}
function canvas() {
  LayerPanel.refresh()
  if(drag?.moved&&['move','resize','turn'].includes(drag.mode)&&linkSnapshot)
    Constraints.sync(linkSnapshot,doc,{preview:new Set(sel)})
  geo.connect(doc.things)
  if(drag?.moved&&doc.things.some(v=>v.wrapRule||v.textPin)) TypeLayout.refresh(doc)
  const { clientWidth: w, clientHeight: h } = $('#stage')
  scale =
    Math.max(0.02, Math.min((w - (w < 570 ? 28 : Math.min(124, w * 0.122))) / doc.w, (h - 176) / doc.h)) *
    zoom
  const W = doc.w * scale,
    H = doc.h * scale
  Object.assign($('#paper').style, {
    left: (w - W) / 2 + dx + 'px',
    top: (h - H) / 2 + dy + 7 + 'px',
    width: W + 'px',
    height: H + 'px',
  })
  DrawingAids.frame()
  PlaneUI.refresh()
  const displayed=LayerPanel.contents(Insets.bind(doc.things))
  $('#paper').innerHTML = svgDoc(displayed===doc.things?doc:{...doc,things:displayed}, true)
  if (typeSession) positionEditor()
  $('#percent').textContent = Math.round(100 * scale) + '%'
  $('#stage').style.cursor = mode === 'hand' ? 'grab' : mode === 'select' ? 'default' : 'crosshair'
  $('#stage').className = mode
  ReviewPanel.draw()
  WorkspaceUI.track()
  if(panel==='review')ReviewPanel.checkTarget()
}
function fit() {
  zoom = 1
  dx = dy = 0
  canvas()
}
function paint() {
  if (panel === 'assistant') updateChatScope()
  if (panel === 'brushes') brushPanel()
  if (panel === 'arrange') inspector()
  WorkspaceUI.refresh()
  canvas()
  rename()
  $('[data-a=undo]').disabled = !past.length
  $('[data-a=redo]').disabled = !future.length
  if(typeof boardNavigation==='function')boardNavigation()
  $('#size').innerHTML = ico('scan') + Number(doc.w.toFixed(2)) + ' × ' + Number(doc.h.toFixed(2)) + ' px'
  const o = one()
  $('#options').innerHTML = !o
    ? ''
    : selectionLabel(o) +
      btn(
        'align',
        'sliders-horizontal',
        'Arrange',
        'Position, size and alignment',
        $('#inspector') ? 'active' : '',
      ) +
      sep +
      (sel.length > 1 || !isLine(o)
        ? btn(
            'ratio',
            lockRatio ? 'link' : 'unlink',
            lockRatio ? 'Keep ratio' : 'Free size',
            lockRatio ? 'Proportional resize · switch to free' : 'Free resize · lock proportions',
            'toolCaption ' + (lockRatio ? 'active' : ''),
          )
        : '') +
      (sel.length===1 && InkStudio.shape(o)?btn('inkWidth','move-vertical','Ink','Edit brush and stroke width','toolCaption'):'')+
      (sel.length===1 && o.contents?btn('pageContents','list-ordered','Contents','Change entries, columns and labels','toolCaption'):'')+
      (sel.length===1 && o.running?btn('runningText','panel-bottom','Running text','Edit headers or footers','toolCaption'):'')+
      (sel.length===1 && o.hyperlink?btn('hyperlink','link','Link','Change destination or reference','toolCaption'):'')+
      (sel.length===1 && o.equation?btn('editEquation','sigma','Equation','Edit the expression, math style and size','toolCaption'):'')+
      (sel.length===1 && o.table?btn('editTable','table-2','Edit table','Edit table and cell styles','toolCaption'):'')+
      (sel.length===1 && o.diagram?btn('editDiagram','workflow','Edit steps','Edit diagram layout and content','toolCaption'):'')+
      (sel.length===1 && o.inset?btn('inset','zoom-in','Detail','Edit magnified view','toolCaption'):'')+
      (sel.length===1&&BioDesignUI.isSymbol(o)?btn('editIllustration','shapes','Structure','Edit the structure, colors and groups','toolCaption'):'')+
      (partTargets().length
        ? btn('parts', 'layers', 'Edit parts', 'Edit individual parts', 'toolCaption')
        : '') +
      (sel.length===1&&o.vector?btn('expandArtwork','ungroup','Expand','Expand artwork to curves','toolCaption'):'')+
      (sel.length===1&&o.chemical?btn('editChemical','flask-conical','Structure','Edit chemical structure','toolCaption'):'')+
      (sel.length===1&&(o.trace?.drawing||ProteinArt.fromIcon(o))?btn('editProtein','rotate-3d','3D view','Turn and restyle this protein','toolCaption'):'')+
      (current().some(Turntable.source)?btn('turntable','rotate-3d','Turntable','Play a 3D drawing or its saved models','toolCaption'):'')+
      (sel.length===1&&o.kind==='text'?btn('typeStudio','type','Text','Open Text studio','toolCaption'):'')+
      (o.textPin||(sel.length===2&&current().some(PinUI.frames)&&current().some(PinUI.art))?btn('textPin','pin','Pin','Pin artwork to text','toolCaption'):'')+
      (o.wrapRule||current().some(v=>v.kind==='text')?btn('textWrap','wrap-text','Wrap','Flow text around artwork','toolCaption'):'')+
      (sel.length===2&&current().some(v=>v.kind==='text')&&current().some(PathStudio.shape)?btn('typePath','baseline','Follow curve','','toolCaption'):'')+
      (current().every(v=>v.kind==='text')?btn('textStyles','book-type','Styles','Project text styles','toolCaption'):'')+
      (sel.length>1&&current().every(v=>v.kind==='text')?btn('typeFlow','link','Link frames','','toolCaption'):'')+
      (sel.length===1&&o.parametric?btn('editShape','shapes','Shape','Change shape parameters','toolCaption'):'')+
      (sel.length === 1 && isCurveShape(o)
        ? btn('nodes', 'spline', 'Nodes', 'Edit curve nodes', 'toolCaption')
        : '') +
      (sel.length===1&&isLine(o)&&!o.brush?btn('route','route',o.route?.branch?'Branches':'Line','Edit line, endpoints and label','toolCaption'):'')+
      (sel.length>=3&&sel.length<=33&&!current().some(isLine)?btn('branches','git-fork','Branch','Connect these layers with a branching arrow','toolCaption'):'')+
      (o.sequence || (sel.length>1&&current().every(Sequences.blendable))
        ? btn('sequences','repeat',o.sequence?'Edit series':'Blend','Edit live blends and repetitions','toolCaption') : '')+
      (sel.length > 1 && current().every(PathStudio.shape) ? btn('vectorFill','paint-bucket','Fill','Paint regions between curves','toolCaption') : '')+
      (current().every(PathStudio.shape) ? btn('pathStudio','spline','Curves','Curve studio · contours, compounds and shape builder','toolCaption') : '')+
      btn('appearance', 'blend', '', 'Appearance · fills, strokes, masks & effects') +
      (sel.length > 1
        ? btn(
            'transformSelection',
            'scaling',
            'Transform',
            'Transform together or independently',
            'toolCaption',
          )
        : '') +
      advancedOptions(o) +
      (sel.length === 1 && o.kind === 'chart'
        ? btn(
            'editChart',
            'chart-no-axes-combined',
            o.chart?.composition ? 'Series' : 'Edit data',
            'Edit chart data and style',
            'toolCaption',
          )
        : '') +
      (sel.length===1&&o.chart?.plot ? o.chart.composition
        ? btn('formatSeries','sliders-horizontal','Format','Edit axes, labels, comparisons and graph style','toolCaption')
        : btn('extractSeries','chart-spline','Series','Make a new graph from a worksheet of plotted values','toolCaption') : '')+
      (current().some(v=>v.plotGroup) || current().filter(PlotGroups.eligible).length>1
        ? btn('matchGraphs','align-end-horizontal','Match graphs','Align plot areas and share axis ranges','toolCaption') : '') +
      (sel.length===1&&o.kind==='chart'&&o.chart.type==='scientific'?btn('releaseChart','ungroup','Layers','Turn the graph into editable text and vector layers','toolCaption'):'')+
      (sel.length === 1 && o.kind === 'image' && !o.chemical
        ? btn('inset', 'zoom-in', '', 'Magnify a region') +
          btn('scaleBar', 'ruler', '', 'Calibrate image or add linked scale bar') +
          (LabUI.imageSource(o)
            ? btn('editImageLab', 'scan-line', 'Image Lab', 'Edit and measure this image', 'toolCaption')
            : '')
        : '') +
      (sel.length === 1 && PictureFrames.supported(o)
        ? btn('pictureFrame', 'frame', o.picture ? 'Frame' : '', 'Picture frame · fit or replace artwork', 'toolCaption') : '') +
      (sel.length === 1 && !o.picture && ['icon', 'image'].includes(o.kind)
        ? btn('crop', 'crop', 'Crop', 'Crop or mask artwork', 'toolCaption')
        : '') +
      (BrushPattern.canRepeat(current())
        ? btn('repeatIcon', 'paintbrush', 'Brush', 'Make a pattern brush from this artwork', 'toolCaption')
        : '') +
      (sel.length===1&&o.duplex?btn('strandStudio','dna','Positions','Edit individual positions on strand A or B','toolCaption'):'')+
      (sel.length===1&&o.ribbon?btn('bioBrush','sliders-horizontal','Layers','Edit layers and individual markers','toolCaption'):'')+
      (sel.length === 1 && o.kind === 'strand'
        ? btn('editBrush', 'paintbrush', 'Edit brush', 'Edit points and pattern', 'toolCaption')
        : '') +
      (sel.length === 1 && o.src && !o.trace
        ? btn(
            'reuseImage',
            'palette',
            'Restyle',
            'Change illustration style and save to My icons',
            'toolCaption',
          )
        : '') +
      (sel.length === 1
        ? (o.kind === 'text'
            ? btn('edit', 'pencil', 'Edit text', 'Edit text and formatting', 'toolCaption') +
              '<input title="Font size" id="font" type="number" min="6" max="200" value="' +
              Math.round(o.fs) +
              '">' +
              btn('bold', 'bold', '', 'Bold', o.bold ? 'active' : '')
            : '') +
          (o.color ? '<input id="color" aria-label="Color" type="color" value="' + o.color + '">' : '') +
          (o.key && !o.duplex
            ? btn('info', 'info', '', 'Icon & license') + labeledSlider('hue', 'Hue', o.hue || 0, 360, '°')
            : '') +
          btn(
            'rotate',
            'rotate-cw',
            '<span>Rotate<br>' + Math.round(o.rot % 360) + '°</span>',
            'Rotate 15°',
            'rotateLabeled',
          ) +
          labeledSlider('opacity', 'Opacity', o.opacity * 100, 100, '%') +
          sep
        : '') +
      btn('front', 'bring-to-front', 'Front', 'Bring to front', 'toolCaption') +
      btn('back', 'send-to-back', 'Back', 'Send to back', 'toolCaption') +
      btn('duplicate', 'copy-plus', 'Copy', 'Duplicate', 'toolCaption') +
      btn('delete', 'trash-2', 'Delete', 'Delete', 'toolCaption')
  DrawingAids.measureBar()
  icons()
  WorkspaceUI.overflow($('#options'))
}
function selectionName(o) {
  if(sel.length===1&&o.motif)return o.layerName||o.motif.name
  if(sel.length===1&&o.ribbon)return o.layerName||BrushGallery.name(o)
  if (sel.length === 1 && o.duplex)
    return o.layerName || (o.duplex.single ? 'Single strand' : 'DNA · ' + o.duplex.sites + ' sites')
  const n = sel.length
  const name =
    n > 1
      ? o.group && current().every((v) => v.group === o.group)
        ? 'Group · ' + n
        : n + ' selected'
      : o.layerName ||
        o.iconName ||
        (o.key
          ? (o.kind === 'strand' ? 'Brush · ' : '') + nameOf(byId[o.key])
          : o.text ||
            {
              chart: o.chart?.title || 'Chart',
              contents: o.contents?.title || 'Contents',
              equation: o.equation?.alt || 'Equation',
              table: o.table?.title || 'Table',
              diagram: o.diagram?.title || Diagrams.layouts[o.diagram?.layout],
              rect: 'Rectangle',
              image: 'Image',
              ellipse: 'Ellipse',
              arrow: 'Arrow',
              leader: 'Callout',
              line: o.brush === 'helix' ? 'DNA helix' : o.brush === 'membrane' ? 'Lipid bilayer' : 'Line',
            }[o.kind] ||
            o.kind)
  return name
}
function selectionLabel(o) {
  const name = selectionName(o)
  return '<span class="selectionLabel" title="' + esc(name) + '">' + esc(name) + '</span>'
}
function labeledSlider(key, label, v, max, unit) {
  return (
    '<label class="toolSlider"><span>' +
    label +
    ' <output>' +
    Math.round(v) +
    unit +
    '</output></span><input id="' +
    key +
    '" aria-label="' +
    label +
    '" type="range" min="0" max="' +
    max +
    '" value="' +
    Math.round(v) +
    '" data-unit="' +
    unit +
    '"></label>'
  )
}
$('#options').oninput = (e) => {
  const field = e.target
  if (field.type === 'range')
    field.parentElement.querySelector('output').textContent = field.value + field.dataset.unit
}
const tabs = [
  ['icons', 'blocks', 'Icons'],
  ['arrange', 'sliders-horizontal', 'Arrange'],
  ['assistant', 'sparkles', 'Assistant'],
  ['tools', 'panels-top-left', 'Layout'],
  ['graphs', 'chart-column', 'Graphs'],
  ['text', 'type', 'Text'],
  ['brushes', 'paintbrush', 'Brushes'],
  ['shapes', 'square-dashed', 'Shapes'],
  ['uploads', 'images', 'Images'],
  ['layers', 'layers', 'Layers'],
  ['projects', 'folder-open', 'Projects'],
]
function toolbar() {
  $('#bar').innerHTML =
    btn('mode-select', 'mouse-pointer-2', '', 'Select (V)', mode === 'select' ? 'active' : '') +
    btn('mode-hand', 'hand', '', 'Pan (H)', mode === 'hand' ? 'active' : '') +
    sep +
    [
      ['text', 'type', 'Add text (T)'],
      ['rect', 'square', 'Rectangle (R)'],
      ['ellipse', 'circle', 'Ellipse (O)'],
      ['line', 'minus', 'Line (L)'],
      ['arrow', 'move-up-right', 'Arrow (A)'],
    ]
      .map(([m, i, s]) => btn('mode-' + m, i, '', s, mode === m ? 'active' : ''))
      .join('') +
    sep +
    btn('pen', 'pen-tool', '', 'Draw and edit a vector curve') +
    btn('brushTool', 'paintbrush', '', 'Draw a brush (B)', mode === 'strand' ? 'active' : '') +
    btn('upload', 'image-plus', '', 'Upload image') +
    btn('guides', 'magnet', '', 'Smart guides (hold Ctrl or ⌘ to bypass)', smart ? 'active' : '') +
    btn('grid', 'grid-3x3', '', 'Snap to grid · Right-click for settings', (doc.drafting?.gridSnap||doc.drafting?.visible) ? 'active' : '') +
    btn('rulers','ruler','','Rulers (⌘R) · Right-click for settings',doc.drafting?.rulers?'active':'') +
    sep +
    btn('builder', 'sparkles', '<span>Build</span>', 'Build a figure', 'buildBtn')
  icons()
  WorkspaceUI.overflow($('#bar'))
}
function tool(t) {
  routeHover=null
  mode = t
  sel = []
  paint()
  toolbar()
}
function panelUI() {
  WorkspaceUI.route()
  if ((mode === 'strand' || mode === 'ink') && panel !== 'brushes') {
    const ink = mode === 'ink'
    mode = 'select'
    toolbar()
    if (ink) canvas()
  }
  $('aside').hidden = !panel
  const primary = panel === 'personal' ? 'icons' : panel === 'templates' ? 'tools' : panel
  $('#nav').innerHTML = WorkspaceUI.visibleTabs()
    .map(([key, i, n]) => btn('panel-' + key, i, n, n, primary === key ? 'active' : ''))
    .join('')
  let p = $('#panel')
  if (!panel) {
    p.innerHTML = ''
    WorkspaceUI.setup()
    icons()
    canvas()
    return
  }
  const title =
    primary === 'icons'
      ? '<div class="iconSwitch" role="group" aria-label="Icon library">' +
        [
          ['bio', 'Bio icons'],
          ['ml', 'ML icons'],
          ['personal', 'My icons'],
        ]
          .map(
            ([key, label]) =>
              '<button type="button" data-library="' +
              key +
              '" aria-pressed="' +
              ((panel === 'personal' ? 'personal' : activeLibrary.id) === key) +
              '">' +
              label +
              '</button>',
          )
          .join('') +
        '</div>'
      : panel === 'templates'
        ? btn('panel-tools', 'arrow-left', 'Templates', 'Back to Layout')
        : '<h2>' + (panel==='review'?'Review':tabs.find((a) => a[0] === panel)[2]) + '</h2>'
  p.innerHTML =
    '<div class="row">' + title +
    ((panel === 'arrange' || panel === 'layers') && WorkspaceUI.wide() ? btn('pinPanel', 'panel-right-open', '', 'Dock this panel on the right') : '') +
    btn('collapse', 'panel-left-close', '', 'Collapse sidebar') + '</div>'
  for (const b of p.querySelectorAll('[data-library]'))
    b.onclick = () => {
      if (b.dataset.library === 'personal') return openPanel('personal')
      const next = iconLibraries[b.dataset.library]
      if (panel === 'icons' && next === activeLibrary) return
      panel = 'icons'
      activeLibrary = next
      try {
        localStorage.cfIconLibrary = next.id
      } catch {}
      panelUI()
      p.querySelector('[data-library="' + next.id + '"]').focus({ preventScroll: true })
    }
  if (panel === 'arrange') {
    p.insertAdjacentHTML('beforeend', '<div id="inspector" class="scroll"></div>')
    inspector()
  } else if (panel === 'review') ReviewPanel.render(p)
  else if (panel === 'assistant') chatPanel(p)
  else if (panel === 'icons') iconPanel(p)
  else {
    p.insertAdjacentHTML('beforeend', '<div class="scroll menu" style="margin-top:16px" id="list"></div>')
    const l = $('#list')
    if (panel === 'brushes') brushPanel()
    if (panel === 'tools') figureTools(l)
    if (panel === 'graphs') graphPanel(l)
    if (panel === 'templates') templatesUI(l)
    if (panel === 'projects') projectsUI(l)
    if (panel === 'layers') layerUI(l)
    if (panel === 'personal') personalPanel(l)
    if (panel === 'uploads')
      l.innerHTML =
        btn('imageLab', 'scan-line', 'Image Lab', 'Edit and measure scientific images', 'primary labPanelButton') +
        btn('upload', 'image-plus', 'Upload images', '', 'border') +
        btn('playImage','film','Play in figure','Animate an image stack and link a graph', 'border') +
        btn('resources', 'folder-open', 'Resource manager', 'Inspect image resolution, change credits or replace copies', 'border') +
        btn('newPictureFrame', 'frame', 'Picture frame', 'Place an empty frame or fit an image inside', 'border') +
        btn('developCamera', 'aperture', 'Develop camera RAW') +
        btn('chemistry','flask-conical','Chemical structure') +
        btn('proteinIcon','waypoints','Protein structure') +
        btn('createIcon', 'wand-sparkles', 'Image to icon') +
        '<p class="sub">Drop images on your figure. TIFF, camera files, stacks and layered images open in Image Lab.</p><div class="grid">' +
        uploads
          .map(
            (v, i) =>
              '<div class="tile">' +
              btn('img-' + i, null, '<img alt="Add image" src="' + esc(v.src) + '">') +
              btn('forget-' + i, 'x', '', 'Remove upload', 'star') +
              '</div>',
          )
          .join('') +
        '</div>'
    if (panel === 'shapes')
      l.innerHTML = shapeShortcuts() +
        [
          ['rect', 'square', 'Rectangle'],
          ['ellipse', 'circle', 'Ellipse'],
          ['line', 'minus', 'Line'],
          ['arrow', 'move-up-right', 'Arrow'],
          ['leader', 'git-commit-horizontal', 'Callout line'],
          ['membrane', 'waves', 'Lipid bilayer'],
          ['helix', 'dna', 'DNA double helix'],
        ]
          .map(([a, i, n]) => btn('add-' + a, i, n))
          .join('') + curveCommands()
    if (panel === 'text')
      l.innerHTML =
        btn(
          'mode-text',
          'text-cursor-input',
          'Draw text box',
          'Click or drag on the canvas',
          'border wide',
        ) +
        btn('typeStudio','type','Text studio','Paragraphs, columns, styles and text on curves','primary labPanelButton')+
        btn('addEquation','sigma','Equation','Mathematics, statistics and chemical notation')+
        btn('typeArc','orbit','Curved label')+
        btn('typePath','spline','Text on selection')+
        btn('textStyles','book-type','Project text styles')+
        btn('typeFlow','link','Link text frames')+
        btn('textWrap','wrap-text','Text wrap')+
        btn('textPin','pin','Pin artwork to text')+
        btn('typography', 'baseline', 'Format text boxes') +
        btn('findText', 'search', 'Find and replace') +
        btn('addKey', 'list', 'Add a color key') +
        '<p class="sub">Click or drag on the canvas. Double-click text to edit it in place.</p><h3>Text styles</h3>' +
        [
          ['Heading', 46],
          ['Subheading', 34],
          ['Label', 25],
          ['Caption', 18],
        ]
          .map(([n, s]) =>
            btn(
              'word-' + s,
              null,
              '<span style="font-size:' +
                s * 0.68 +
                'px;font-weight:' +
                (s > 30 ? 650 : 400) +
                '">' +
                n +
                '</span>',
            ),
          )
          .join('')
  }
  WorkspaceUI.setup()
  icons()
  canvas()
}
function iconPanel(p) {
  const lib = activeLibrary
  const { items, group, categories, pins, query, cat, simpleOnly, favOnly } = lib
  const ml = lib.id === 'ml'
  p.insertAdjacentHTML(
    'beforeend',
    '<div class="field">' +
      ico('search') +
      '<input type="search" placeholder="Search ' +
      items.length.toLocaleString('en-US') +
      (ml ? ' ML icons' : ' Bio icons') +
      '" id="search" aria-label="' +
      (ml ? 'Search ML icons' : 'Search Bio icons') +
      '" value="' +
      esc(query) +
      '"></div><div class="row"><select id="category" aria-label="Filter by ' +
      (ml ? 'topic' : 'category') +
      '"><option value="">' +
      (ml ? 'All topics' : 'All categories') +
      '</option>' +
      categories
        .map(
          (c) =>
            '<option value="' +
            esc(c) +
            '" ' +
            (c === cat ? 'selected' : '') +
            '>' +
            esc(c.replaceAll('_', ' ')) +
            '</option>',
        )
        .join('') +
      '</select>' +
      btn('pin', 'pin', '', 'Pin category', 'border') +
      btn('favorites', 'heart', '', 'Favorites', 'border ' + (favOnly ? 'active' : '')) +
      '</div><div class="cellFilter" ' +
      (cat === 'Cells' ? '' : 'hidden') +
      '><button type="button" id="allCells">All cells</button><button type="button" id="simpleCells">Simple cells</button></div><div class="collections">' +
      pins
        .map(
          (key) =>
            '<button data-collection="' +
            esc(key) +
            '" aria-pressed="' +
            (cat === key) +
            '">' +
            esc(key.replaceAll('_', ' ')) +
            ' <small>' +
            items.filter((a) => group(a) === key).length +
            '</small></button>',
        )
        .join('') +
      '</div>' +
      (ml ? modelTools() : btn('illustration','shapes','Illustration studio','Build and customize cells, antibodies and particles','border wide')) +
      '<div id="results"></div><div class="scroll" id="list"></div>',
  )
  $('#search').oninput = (e) => {
    lib.query = e.target.value
    gallery()
  }
  $('#allCells').onclick = () => {
    lib.simpleOnly = false
    gallery()
  }
  $('#simpleCells').onclick = () => {
    lib.simpleOnly = true
    gallery()
  }
  $('#category').onchange = (e) => {
    lib.cat = e.target.value
    gallery()
  }
  for (const b of $$('[data-collection]'))
    b.onclick = () => {
      lib.cat = lib.cat === b.dataset.collection ? '' : b.dataset.collection
      $('#category').value = lib.cat
      lib.query = ''
      $('#search').value = ''
      gallery()
    }
  gallery(lib.scroll)
}
function gallery(scroll = 0) {
  const lib = activeLibrary
  const { items, group, query, cat, simpleOnly, favOnly } = lib
  const ml = lib.id === 'ml'

  pinControls()
  $('.cellFilter').hidden = cat !== 'Cells'
  $('#allCells').classList.toggle('active', !simpleOnly)
  $('#simpleCells').classList.toggle('active', simpleOnly)
  for (const b of $$('[data-collection]'))
    b.setAttribute('aria-pressed', String(cat === b.dataset.collection))
  let fmt = (s) => s.toLowerCase().replace(/[-_ ]+/g, ' ')
  const words = fmt(query).trim().split(' '),
    results = items.filter(
      (o) =>
        (!cat || group(o) === cat) &&
        (cat !== 'Cells' || !simpleOnly || o.simple) &&
        (!favOnly || favs.includes(o.id)) &&
        words.every((w) =>
          fmt(
            [o.name, o.tags, o.category, o.label, o.author, o.sourceCategory, o.mlTopic].join(' '),
          ).includes(w),
        ),
    )
  if (cat === 'Cells' && !simpleOnly)
    results.sort((a, b) => Number(b.simple || false) - Number(a.simple || false))
  if (cat === 'Proteins' || cat === 'Cells')
    results.sort((a, b) => Number(b.sourceCategory === cat) - Number(a.sourceCategory === cat))
  if (query.trim())
    results.sort((a, b) => Number(fmt(nameOf(b)) === fmt(query)) - Number(fmt(nameOf(a)) === fmt(query)))
  let n = 0,
    l = $('#list')
  $('#results').innerHTML =
    '<div class="row"><h3>' +
    (favOnly ? 'Favorites' : query || cat ? 'Results' : ml ? 'ML icons' : 'Featured icons') +
    '</h3><span class="spacer"></span><span class="sub" style="margin-top:7px">' +
    results.length.toLocaleString('en-US') +
    '</span></div>'
  l.innerHTML = results.length
    ? '<div class="grid"></div>'
    : '<p class="sub">' +
      (favOnly
        ? 'Use the heart on an icon to save it here.'
        : 'No matches. Try a different keyword or category.') +
      '</p>' +
      btn('reset', 'refresh-ccw', 'Clear filters')
  l.onscroll = null
  l.scrollTop = 0
  function more(batchSize = 24) {
    if (n >= results.length) return
    const batch = results.slice(n, n + batchSize)
    n += batch.length
    l.querySelector('.grid').insertAdjacentHTML(
      'beforeend',
      batch
        .map(
          (o) =>
            '<div class="tile">' +
            btn(
              'insert-' + o.id,
              null,
              '<img draggable="true" data-icon="' + o.id + '" alt="' + esc(nameOf(o)) + '">',
              nameOf(o) + ' · ' + o.author + ' · ' + o.license,
            ) +
            btn(
              'fav-' + o.id,
              'heart',
              '',
              'Favorite ' + nameOf(o),
              'star ' + (favs.includes(o.id) ? 'active' : ''),
            ) +
            '<span title="' +
            esc(nameOf(o)) +
            '">' +
            esc(nameOf(o)) +
            '</span></div>',
        )
        .join(''),
    )
    icons()
    batch.forEach(async (o) => {
      const el = l.querySelector('[data-icon="' + o.id + '"]')
      el.closest('.tile').oncontextmenu = (e) => {
        e.preventDefault()
        FieldEditor.iconInfo(o)
      }
      try {
        el.src = await loadIcon(o.id)
      } catch {
        el.alt = 'Retry'
      }
    })
  }
  // Restore enough rows in one pass so switching collections preserves the scroll position.
  more(Math.max(36, 3 * Math.ceil((scroll + l.clientHeight + 240) / 100)))
  l.scrollTop = scroll
  lib.scroll = l.scrollTop
  l.onscroll = () => {
    lib.scroll = l.scrollTop
    if (l.scrollTop + l.clientHeight > l.scrollHeight - 240) more()
  }
}
function inserted(...items) {
  if (innerWidth <= 900) {
    panel = ''
    panelUI()
  }
  mode = 'select'
  toolbar()
  change(() => {
    PlaneStudio.place(doc,items)
    doc.things.push(...items)
    sel = items.map((o) => o.id)
  })
}
async function addIcon(k, x = doc.w / 2, y = doc.h / 2) {
  const entry = byId[k]
  try {
    const img = new Image()
    img.src = await loadIcon(k)
    await img.decode()
    const view = decodeURIComponent(art[k].split(',').slice(1).join(','))
      .match(/viewBox=["']([^"']+)/i)?.[1]
      ?.trim()
      .split(/[ ,]+/)
      .map(Number)
    const r = entry.w
      ? entry.w / entry.h
      : view?.[2] / view?.[3] || img.naturalWidth / img.naturalHeight || 1
    const d = 0.22 * Math.min(doc.w, doc.h)
    inserted(pic(k, x, y, d * Math.min(1, r), d * Math.min(1, 1 / r)))
  } catch {
    toast('Could not load this icon. Try another.')
  }
}
function shape(m, x, y, u, v) {
  if (['membrane', 'helix'].includes(m))
    return { ...line(x, y, u, v, 'line', m === 'helix' ? '#6c58c5' : '#3e94ad', 3), brush: m }
  if (['line', 'arrow', 'leader'].includes(m)) return line(x, y, u, v, m, '#343857', 4)
  return item(m, Math.min(x, u), Math.min(y, v), Math.abs(u - x), Math.abs(v - y), {
    color: m === 'rect' ? '#d8dcf9' : '#8ad6d4',
  })
}
function defaultShape(m, x = doc.w / 2, y = doc.h / 2) {
  let d = Math.min(doc.w, doc.h) * 0.105,
    h = m === 'rect' ? d * 0.65 : m === 'ellipse' ? d : 0
  return shape(m, x - d, y - h, x + d, y + h)
}
function pos(e) {
  const b = $('#paper').getBoundingClientRect()
  return [(e.clientX - b.left) / scale, (e.clientY - b.top) / scale]
}
function setSelection(a) {
  sel = a
  paint()
  if (panel === 'layers') panelUI()
  updateContext()
}
const stage = $('#stage')
stage.onpointerdown = (e) => {
  if (drag || typeSession) return
  // macOS may translate Control + primary click to a secondary button event.
  if (e.button === 2) {
    const target = e.target.closest('[data-id]')
    if (e.ctrlKey && target && mode === 'select') {
      e.preventDefault()
      lastClick = null
      selectItem(target.dataset.id, true)
    }
    return
  }
  const [x, y] = pos(e),
    node = e.target.closest('[data-id]'),
    handle = e.target.dataset.h || (e.target.closest('[data-route-label]')&&node&&sel.length===1&&sel.includes(node.dataset.id)?'route:'+e.target.closest('[data-route-label]').dataset.routeLabel:null)
  const d = { x, y, sx: e.clientX, sy: e.clientY, dx, dy, mode }
  if (mode === 'hand' || e.button === 1 || spaceDown) d.mode = 'pan'
  else if (mode === 'select') {
    if (handle?.startsWith('route:')) {
      d.mode='route'
      d.route=handle.slice(6)
    }else if (handle != null) {
      d.mode = handle.startsWith('curve') ? 'curve' : handle === 'turn' ? 'turn' : 'resize'
      d.handle = d.mode === 'curve' ? handle : +handle
    } else if (node) {
      const k = node.dataset.id
      if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) {
        lastClick = null
        d.toggle = k
        d.prior = sel.slice()
      }
      if (!sel.includes(k) && !d.toggle) selectItem(k, false)
      d.mode = 'move'
      d.copy = e.altKey
      const clicked = doc.things.find((o) => o.id === k)
      if(!d.toggle&&lastClick?.id===k&&Date.now()-lastClick.time<370&&clicked?.group&&LayerPanel.enter(clicked)){
        lastClick=null
        return
      }
      if (
        lastClick?.id === k &&
        Date.now() - lastClick.time < 370 &&
        (sel.length === 1 || clicked?.group) &&
        !d.toggle &&
        (['text', 'path', 'chart', 'strand', 'image', 'inset', 'diagram', 'table', 'equation', 'contents'].includes(clicked?.kind) ||
          clicked?.picture || hasParts(clicked) || (clicked && isLine(clicked) && !clicked.brush))
      ) {
        if (sel.length > 1) setSelection([k])
        if (one().contents) acts.pageContents()
        else if (one().running) acts.runningText()
        else if (one().picture) acts.pictureFrame()
        else if(isLine(one()))acts.route()
        else if (one().kind === 'text') editText(one())
        else if (one().kind === 'chart') acts.editChart()
        else if (one().sequence) acts.sequences()
        else if (one().chemical) acts.editChemical()
        else if (one().trace?.drawing||ProteinArt.fromIcon(one())) acts.editProtein()
        else if (one().kind === 'image' && !hasParts(one())) acts.editImageLab()
        else if (one().equation) acts.editEquation()
        else if (one().table) acts.editTable()
        else if (one().diagram) acts.editDiagram()
        else if (one().inset) acts.inset()
        else if (BioDesignUI.isSymbol(one())) acts.editIllustration()
        else if(one().ribbon)acts.bioBrush()
        else if (one().duplex) acts.editBrush()
        else if (PatternUI.isPattern(one())) acts.patternStudio()
        else if (one().parametric) acts.editShape()
        else if (InkStudio.shape(one())) InkUI.open('width')
        else if (one().construction) acts.pathStudio()
        else if (one().kind === 'path') acts.nodes()
        else acts.parts()
        lastClick = null
        return
      }
      lastClick = d.toggle ? null : { id: k, time: Date.now() }
    } else {
      d.mode = 'marquee'
      d.prior = sel.slice()
      d.add = e.shiftKey || e.ctrlKey || e.metaKey
      d.subtract = e.altKey
      if (!d.add && !d.subtract) setSelection([])
    }
  } else if (!e.target.closest('#paper')) return
  if (d.toggle && !sel.includes(d.toggle)) {
    const groupIds = friends(d.toggle)
    d.dragIds = groupIds
    d.orig = clone(doc.things.filter((o) => groupIds.includes(o.id)))
  } else d.orig = clone(current())
  if (d.orig.length) d.box = geo.box(d.orig)
  if (['move','resize','rect','ellipse','line','arrow','leader','text'].includes(d.mode)) {
    const transforming=d.mode==='move'||d.mode==='resize'
    d.targets=Drafting.targets({...doc,things:LayerPanel.contents(doc.things)},geo,transforming?(d.dragIds||sel):[])
    if(!transforming&&!e.ctrlKey&&!e.metaKey){
      const start=Drafting.magnet(doc,[x,y],d.targets,scale,smart)
      d.x=start[0]
      d.y=start[1]
    }
  }
  drag = d
  stage.setPointerCapture(e.pointerId)
}
let lastClick,
  spaceDown = false
stage.onpointermove = (e) => {
  if (!drag) return
  let d = drag,
    [x, y] = pos(e),
    a = x - d.x,
    b = y - d.y
  if (d.mode === 'pan') {
    dx = d.dx + e.clientX - d.sx
    dy = d.dy + e.clientY - d.sy
    canvas()
    return
  }
  if (!d.moved && Math.hypot(e.clientX-d.sx,e.clientY-d.sy) < 3) return
  if(d.targets&&d.mode!=='move'&&d.mode!=='resize'&&!e.ctrlKey&&!e.metaKey){
    const point=Drafting.magnet(doc,[x,y],d.targets,scale,smart)
    x=point[0]
    y=point[1]
    a=x-d.x
    b=y-d.y
  }
  if (d.mode === 'marquee') {
    d.moved = true
    d.end = [x, y]
    sel = geo.marquee(LayerPanel.contents(doc.things), [d.x, d.y], d.end, d.add || d.subtract ? d.prior : [], d.subtract)
    canvas()
    return
  }
  if (d.mode === 'text') {
    let box = $('#textDraft')
    if (!box) {
      box = document.createElement('div')
      box.id = 'textDraft'
      stage.append(box)
    }
    const page = $('#paper')
    Object.assign(box.style, {
      left: page.offsetLeft + Math.min(d.x, x) * scale + 'px',
      top: page.offsetTop + Math.min(d.y, y) * scale + 'px',
      width: Math.abs(x - d.x) * scale + 'px',
      height: Math.abs(y - d.y) * scale + 'px',
    })
    return
  }
  if (!d.moved && d.dragIds) sel = d.dragIds
  if (!d.moved && d.mode !== 'text') {
    d.redo = future
    snapshot()
    d.moved = true
    if (d.copy) {
      const copies = duplicateItems(d.orig)
      doc.things.push(...copies)
      sel = copies.map((o) => o.id)
    }
    if (['move', 'resize', 'turn'].includes(d.mode))
      for (const o of current()) {
        if(o.route?.branch){
          if(!sel.includes(o.from))delete o.from
          BranchArrows.remap(o,new Map(sel.map(k=>[k,k])))
        }else if ((o.from||o.to) && !(sel.includes(o.from) && sel.includes(o.to))) {
          delete o.from
          delete o.to
        }
      }
  }
  const bypass = e.ctrlKey || e.metaKey
  if(d.mode==='resize'){
    d.guides=[]
    if(!bypass&&d.orig.length){
      const p=d.orig.length===1?d.orig[0]:d.box
      const keep=d.handle<4 && (isLine(p)?e.shiftKey:lockRatio!==e.shiftKey)
      const sized=Drafting.size(doc,p,d.targets,d.handle,a,b,scale,smart,keep,geo)
      a=sized.dx
      b=sized.dy
      d.guides=sized.guides
      x=d.x+a
      y=d.y+b
    }
  }
  if (d.mode === 'move') {
    d.guides = []
    if (bypass) {
      if(e.shiftKey){
        if(Math.abs(a)>Math.abs(b))b=0
        else a=0
      }
    } else {
      const snapped=Drafting.move(doc,d.box,d.targets,a,b,scale,smart,e.shiftKey)
      a=snapped.dx
      b=snapped.dy
      d.guides=snapped.guides
    }
    current().forEach((o, i) => {
      if(d.orig[i].textPin) TextPins.move(doc,o,d.orig[i],a,b,sel,d.pinViews??=new Map())
      o.x = d.orig[i].x + a
      o.y = d.orig[i].y + b
    })
  } else if (d.mode==='route'){
    moveRoute(d,x,y,e)
  } else if (d.mode === 'curve') {
    shapeBrush(d, x, y)
  } else if (d.mode === 'turn' || (d.mode === 'resize' && d.orig.length > 1)) {
    transformDrag(d, x, y, e.shiftKey)
  } else if (d.mode === 'resize') {
    const o = one(),
      p = d.orig[0]
    const proportional = d.handle < 4 && (isLine(p) ? e.shiftKey : lockRatio !== e.shiftKey)
    Object.assign(o, geo.resizedBox(p, d.handle, a, b, proportional))
    if (p.plane?.depth && proportional) o.plane = {...p.plane,depth:Math.min(5000,p.plane.depth*o.w/(p.w||1))}
    if(p.textPin?.heightEm) o.textPin={...p.textPin,heightEm:Math.max(.1,Math.min(50,p.textPin.heightEm*o.h/p.h))}
    if (p.unit) o.unit = proportional ? Math.max(1, Math.min(1000, (p.unit * o.w) / p.w)) : p.unit
    if (p.fs) {
      o.fs = proportional ? (p.fs * o.w) / p.w : p.fs
      if (!proportional) reflowText(o)
      else o.lines = p.lines
    }
  } else if (d.mode !== 'text') {
    if (e.shiftKey) {
      if (['line', 'arrow', 'leader', 'membrane', 'helix'].includes(d.mode)) {
        const theta = (Math.round((Math.atan2(b, a) * 4) / Math.PI) * Math.PI) / 4
        x = d.x + Math.cos(theta) * Math.hypot(a, b)
        y = d.y + Math.sin(theta) * Math.hypot(a, b)
      } else {
        const side = Math.max(Math.abs(a), Math.abs(b))
        x = d.x + Math.sign(a || 1) * side
        y = d.y + Math.sign(b || 1) * side
      }
    }
    const frame = ['rect','ellipse'].includes(d.mode) ? PlaneStudio.frame(doc,[d.x,d.y],[x,y]) : null
    const tmp = frame ? shape(d.mode,...frame) : shape(d.mode, d.x, d.y, x, y)
    PlaneStudio.place(doc,[tmp])
    if (d.tmp) doc.things.pop()
    if(isLine(tmp)&&!tmp.brush)attachDrawnLine(tmp,d,x,y,e)
    d.tmp = tmp
    doc.things.push(tmp)
  }
  canvas()
}
stage.onpointercancel = stage.onpointerup = (e) => {
  const d = drag
  if (!d) return
  routeHover=null
  if (e.type === 'pointercancel') return cancelDrag()
  drag = null
  if (d.toggle && !d.moved) {
    selectItem(d.toggle, true)
    return
  }
  if (d.mode === 'marquee') {
    setSelection(sel)
    return
  }
  if (d.mode === 'pan') return
  if (d.mode === 'text') {
    tool('select')
    const [u, v] = e.ctrlKey||e.metaKey?pos(e):Drafting.magnet(doc,pos(e),d.targets,scale,smart)
    $('#textDraft')?.remove()
    if (Math.abs(u - d.x) * scale >= 10)
      editText(null, Math.min(u, d.x), Math.min(v, d.y), 28, { w: Math.abs(u - d.x), h: Math.abs(v - d.y) })
    else editText(null, d.x, d.y, 28, { w: Math.min(300, doc.w * 0.5), h: 0 })
    return
  }
  if(d.mode==='route'&&!d.moved)return tapRoute(d,e)
  if (!['move', 'resize', 'turn', 'curve','route'].includes(d.mode)) {
    if (!d.tmp) {
      inserted(defaultShape(d.mode, d.x, d.y))
      return
    }
    sel = [d.tmp.id]
    mode = 'select'
    toolbar()
  }
  if (d.moved) {
    lastClick = null
    finish()
  }
}
document.addEventListener('dragstart', (e) => {
  if (e.target.dataset.icon) e.dataTransfer.setData('text/cellfolio', e.target.dataset.icon)
})
stage.ondragover = (e) => e.preventDefault()
stage.ondrop = (e) => {
  e.preventDefault()
  let k = e.dataTransfer.getData('text/cellfolio')
  if (PictureFrameUI.drop(e,k)) return
  if (byId[k]) addIcon(k, ...pos(e))
  else if (e.dataTransfer.files.length===1 && ChemicalFiles.fileType(e.dataTransfer.files[0].name)) ChemicalUI.file(e.dataTransfer.files[0])
  else if (e.dataTransfer.files.length===1 && (SessionUI.supports(e.dataTransfer.files[0]) || /\.(pdb|ent|mmcif|cif)(\.gz)?$/i.test(e.dataTransfer.files[0].name))) ProteinUI.file(e.dataTransfer.files[0])
  else if (WorkbookUI.dataFile(e.dataTransfer.files[0])) openDataLab({file:e.dataTransfer.files[0],view:'data'})
  else if (e.dataTransfer.files.length === 1 && /\.svg$/i.test(e.dataTransfer.files[0].name)) importSVGFile(e.dataTransfer.files[0])
  else if (e.dataTransfer.files.length) upload(e.dataTransfer.files)
}
stage.onwheel = (e) => {
  e.preventDefault()
  zoom = Math.max(0.2, Math.min(5, zoom * Math.exp(-e.deltaY * 0.0015)))
  canvas()
}
const dialog = $('#dialog'),
  popup = $('#popup')
function modal(title, body, ok, fn) {
  dialog.innerHTML =
    '<form><div class="row"><h2>' +
    esc(title) +
    '</h2><button type="button" data-a="close" title="Close">' +
    ico('x') +
    '</button></div>' +
    body +
    (ok ? '<button class="primary">' + ok + '</button>' : '') +
    '</form>'
  dialog.querySelector('form').onsubmit = (e) => {
    e.preventDefault()
    fn?.()
    dialog.close()
  }
  icons()
  dialog.showModal()
}
function download(data, type, ext, name = doc.name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }))
  a.download = (name.replace(/[^\w -]/g, '').trim() || 'Figure') + '.' + ext
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}
async function output(kind, ratio, bg, figure = doc, dpi) {
  try {
    if (kind === 'json')
      return download(JSON.stringify(figure), 'application/json', 'cellfolio', figure.name)
    if (kind === 'credits') return download(credits(figure), 'text/plain', 'txt', figure.name)
    await loadDoc(figure)
    if (kind === 'affinity') return affinityDialog(figure)
    if (kind === 'layered')
      return download(await layeredSVG(figure, bg), 'image/svg+xml', 'svg', figure.name)
    const svg = exportSvg(figure, bg)
    if (kind === 'svg') return download(svg, 'image/svg+xml', 'svg', figure.name)
    const image = new Image()
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
    await image.decode()
    const can = document.createElement('canvas')
    can.width = Math.round(figure.w * ratio)
    can.height = Math.round(figure.h * ratio)
    const ctx = can.getContext('2d')
    ctx.drawImage(image, 0, 0, can.width, can.height)
    const blob = await new Promise((r) => can.toBlob(r))
    if (!blob) throw Error()
    download(dpi ? await pngResolution(blob, dpi) : blob, 'image/png', 'png', figure.name)
  } catch {
    toast('Export failed. Try SVG or a lower resolution.')
  }
}
async function loadDoc(d) {
  await Promise.all(Insets.artwork(d.things).filter((o) => o.key).map((o) => loadIcon(o.key)))
}
async function replaceDoc(d, draftId = id(), previous = null) {
  return FigureTabs.open(d, draftId, previous)
}
function valid(d) {
  const supported = new Set(engine.author.description().objectKinds)
  const num = (n) => Number.isFinite(n) && Math.abs(n) < 100000
  return (
    d &&
    typeof d.name === 'string' &&
    d.name.length <= 100 &&
    [d.w, d.h].every((n) => num(n) && n >= 200 && n <= 5000) &&
    Array.isArray(d.things) &&
    d.things.length < 5000 &&
    d.things.every(
      (o) =>
        o &&
        supported.has(o.kind) &&
        [o.x, o.y, o.w, o.h, o.rot, o.opacity].every(num) &&
        o.w >= 0 &&
        o.h >= 0 &&
        (!o.key || Object.hasOwn(byId, o.key)) &&
        (o.kind !== 'icon' || !!o.key) &&
        (o.kind !== 'image' || (o.src==null && (!!o.trace?.illustration || !!o.chemical || !!o.vector?.paths)) || /^data:image\/(?:png|webp|jpeg);base64,/.test(o.src)) &&
        (o.kind !== 'text' || (num(o.fs) && typeof o.text === 'string')) &&
        (o.hue === undefined || num(o.hue)) &&
        (o.weight === undefined || num(o.weight)) &&
        (o.color === undefined || /^#[a-fA-F0-9]{6}$/.test(o.color)),
    )
  )
}
$('#open').onchange = async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  await openProjectFile(file)
}
async function openProjectFile(file) {
  try {
    if (!file) return
    if (StackReader.storeName(file.name)) return openImageLab({ files: [file] })
    if (ChemicalFiles.fileType(file.name)) return ChemicalUI.file(file)
    if (SessionUI.supports(file) || /\.(pdb|ent|mmcif|cif)(\.gz)?$/i.test(file.name)) return ProteinUI.file(file)
    if (WorkbookUI.dataFile(file)) return openDataLab({file,view:'data'})
    if (/\.pdf$/i.test(file.name)) return await importPdfFile(file)
    if (/\.pptx$/i.test(file.name)) return await importSlideFile(file)
    if (/\.svg$/i.test(file.name)) return await importSVGFile(file)
    if (/\.(psd|ora)$/i.test(file.name)) return await importLayerFile(file)
    if (/\.af(design|photo|pub)?$/i.test(file.name)) return affinityDialog(doc, file)
    const d = engine.validate(ProjectPackage.supported(file) ? await ProjectPackage.fromFile(file) : JSON.parse(await file.text()))
    if (!valid(d)) throw Error()
    // A project opens in its own document. Preserve IDs so references across
    // artboards, image sources and linked worksheets survive a file round-trip.
    return await replaceDoc(d)
  } catch {
    toast('Choose a valid Cellfolio project file.')
  }
}
function placeImage(i) {
  const { src, w, h, name } = uploads[i],
    s = Math.min((doc.w * 0.45) / w, (doc.h * 0.45) / h)
  inserted(item('image', (doc.w - w * s) / 2, (doc.h - h * s) / 2, w * s, h * s, { src, ...(name ? {resource: {name}, iconName:name.slice(0,100)} : {}) }))
}
async function upload(files) {
  const local = [...files]
  if (local.length===1 && /\.pdf$/i.test(local[0].name)) return importPdfFile(local[0],true)
  if (local.some(f => !/\.(?:png|jpe?g|webp|bmp|svg)$/i.test(f.name) || (f.size > 10000000 && !/\.svg$/i.test(f.name))))
    return openImageLab({ files: local })
  for (const f of local) {
    try {
      if (f.size > 10000000) throw Error()
      const im = new Image()
      im.src = URL.createObjectURL(f)
      try { await im.decode() } finally { URL.revokeObjectURL(im.src) }
      const w=im.naturalWidth,h=im.naturalHeight
      if(!w||!h||w*h>16000000) {
        await openImageLab({files:[f]})
        continue
      }
      const name=f.name.slice(0,180)
      let src
      if (/\.(?:png|jpe?g|webp)$/i.test(f.name)) {
        const mime=f.name.toLowerCase().split('.').pop().replace('jpg','jpeg')
        const raw='data:image/'+mime+';base64,'+await LabUI.fileBytes(f)
        const dims=Preflight.header(raw)
        if(dims?.[0]===w&&dims[1]===h)src=raw
      }
      if(!src){
        const c = document.createElement('canvas')
        c.width = w
        c.height = h
        c.getContext('2d').drawImage(im, 0, 0)
        src=c.toDataURL()
      }
      uploads.unshift({src,w,h,name})
      placeImage(0)
      try {
        localStorage.cfUploads = JSON.stringify(uploads)
      } catch {
        toast('Image added for this session. Save your project file.')
      }
    } catch {
      toast('Choose an image under 10 MB.')
    }
  }
  if (panel === 'uploads') panelUI()
}
$('#upload').onchange = (e) => {
  upload(e.target.files)
  e.target.value = ''
}
function pasteItems(arr) {
  if (arr.length) inserted(...duplicateItems(arr))
}
const acts = {
  file: () => {
    const group = (title, items) => '<section><h3>' + title + '</h3>' + items.join('') + '</section>'
    popup.innerHTML =
      '<div class="fileMenu"><div>' +
      group('Project', [
        btn('new', 'file-plus', 'New figure'),
        btn('open', 'folder-open', 'Open file…'),
        NativeFiles.menu(),
        btn('saveCopy', 'folder-plus', 'Save copy to Projects'),
        btn('history', 'history', 'History & snapshots'),
        btn('review', 'message-square-text', 'Review comments'),
      ]) +
      group('Publish', [
        btn('export', 'download', 'Export…'),
        btn('print', 'printer', 'Print / Save PDF'),
        btn('figureSteps','clapperboard','Figure steps…'),
        btn('presentFigure','presentation','Present figure'),
        btn('preflight', 'scan-eye', 'Publication proof'),
        btn('credits', 'book-open', 'Artwork credits'),
        btn('packageFigure','package','Collect project…'),
      ]) +
      '</div><div>' +
      group('Import & edit', [
        btn('openPdf', 'file-input', 'Import PDF…'),
        btn('openSlides', 'presentation', 'Import PowerPoint…'),
        btn('affinity', 'layers-3', 'Layered drawings…'),
        btn('chemistry', 'flask-conical', 'Chemical structure…'),
        btn('dataLab', 'chart-spline', 'Data & graphs'),
        btn('pasteData', 'clipboard-paste', 'Paste data…'),
        btn('imageLab', 'scan-line', 'Image Lab'),
      ]) +
      group('Figure', [
        btn('builder', 'sparkles', 'Build a figure'),
        btn('publication', 'book-open', 'Pages & references'),
        btn('artboards', 'panels-top-left', 'Artboards & slices'),
        btn('resources','folder-open','Resource manager'),
        btn('links', 'component', 'Symbols & colors'),
        btn('pages', 'scan', 'Canvas size'),
        btn('help', 'circle-help', 'Guide and shortcuts'),
      ]) +
      '</div></div>'
    popup.style.top = '53px'
    popup.hidden = false
    popup.style.left = Math.max(6, Math.min($('#file').getBoundingClientRect().left, innerWidth - popup.offsetWidth - 8)) + 'px'
    popup.scrollTop = 0
    icons()
  },
  new: () => replaceDoc(template(3)),
  open: () => NativeFiles.enabled ? NativeFiles.open() : $('#open').click(),
  project: () => NativeFiles.enabled ? NativeFiles.save() : output('json'),
  projectAs: () => NativeFiles.enabled ? NativeFiles.save(true) : output('json'),
  showFile: () => NativeFiles.show(),
  credits: () =>
    modal(
      'Artwork credits',
      '<textarea readonly>' +
        esc(credits()) +
        '</textarea><p class="sub">Illustrations from <a href="https://bioicons.com" target="_blank" rel="noopener">Bioicons</a> carry their individual licenses. Include the relevant attribution when sharing.</p>',
      'Download credits',
      () => output('credits'),
    ),
  rename: () => $('#name').select(),
  close: () => dialog.close(),
  undo: () => historyStep(false),
  redo: () => historyStep(true),
  export: exportBox,
  upload: () => $('#upload').click(),
  collapse: () => {
    panel = ''
    panelUI()
  },
  reset: () => {
    Object.assign(activeLibrary, { simpleOnly: false, query: '', cat: '', favOnly: false, scroll: 0 })
    panelUI()
  },
  favorites: () => {
    activeLibrary.favOnly = !activeLibrary.favOnly
    activeLibrary.scroll = 0
    panelUI()
  },
  fit,
  in: () => {
    zoom = Math.min(5, zoom * 1.14)
    canvas()
  },
  out: () => {
    zoom = Math.max(0.2, zoom / 1.14)
    canvas()
  },
  delete: () => {
    if (sel.length)
      change(() => {
        doc.things = doc.things.filter((o) => !sel.includes(o.id))
        for(const entry of [...(doc.sheets||[]),...Artboards.items(doc).map(o=>o.chart).filter(Boolean)])
          if(entry.imageResult&&sel.includes(entry.imageResult.image))delete entry.imageResult
        sel = []
      })
  },
  duplicate: () => pasteItems(current()),
  bold: () => changeEmphasis('bold'),
  edit: () => editText(one()),
  rotate: () => change(() => (one().rot = (one().rot + 15) % 360)),
  front: () =>
    change(() => (doc.things = [...doc.things.filter((o) => !sel.includes(o.id)), ...current()])),
  back: () => change(() => (doc.things = [...current(), ...doc.things.filter((o) => !sel.includes(o.id))])),
  info: () =>
    modal(
      nameOf(byId[one().key]),
      '<p class="sub" style="overflow-wrap:anywhere">' + esc(credit(byId[one().key])) + '</p>',
      'View all credits',
      () => setTimeout(acts.credits, 1),
    ),
}
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('#popup,#file')) popup.hidden = true
})
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]')
  if (!b) return
  const a = b.dataset.a
  if (a === 'file' && !popup.hidden) {
    popup.hidden = true
    return
  }
  if (b.closest('#popup')) popup.hidden = true
  if (a === 'copy' || a === 'cut') return acts[a](e.isTrusted)
  if (acts[a]) return acts[a]()
  let k = a.slice(a.indexOf('-') + 1)
  switch (a.split('-')[0]) {
    case 'panel':
      if (k === 'brushes' && panel !== k) {
        if (sel.length === 1 && InkStudio.shape(one())) InkUI.open('width')
        else if (activeBrush()) openPanel(k)
        else startBrush()
        break
      }
      if (mode === 'strand') {
        mode = 'select'
        toolbar()
      }
      panel = panel === k ? '' : k
      panelUI()
      break
    case 'mode':
      tool(k)
      break
    case 'tpl':
      replaceDoc(template(+k))
      break
    case 'insert':
      addIcon(k)
      break
    case 'img':
      placeImage(+k)
      break
    case 'forget':
      uploads.splice(+k, 1)
      try {
        localStorage.cfUploads = JSON.stringify(uploads)
      } catch {}
      panelUI()
      break
    case 'fav':
      favs = favs.includes(k) ? favs.filter((x) => x !== k) : [...favs, k]
      try {
        localStorage.cfFav = JSON.stringify(favs)
      } catch {}
      if (activeLibrary.favOnly) gallery()
      else b.classList.toggle('active')
      break
    case 'pick':
      setSelection([k])
      break
    case 'add':
      if (['membrane', 'helix'].includes(k)) {
        tool(k)
        toast('Drag to draw. Hold Shift to constrain the angle.')
        break
      }
      inserted(defaultShape(k))
      break
    case 'word':
      editText(null, doc.w / 2, doc.h / 2, +k)
      break
  }
})
$('#name').onchange = (e) => change(() => (doc.name = e.target.value.trim() || 'Untitled figure'))
$('#name').onkeydown = (e) => {
  if (e.key === 'Enter') e.target.blur()
}
$('#options').onchange = (e) => {
  const el = e.target,
    o = one()
  if (!o) return
  change(() => {
    if (el.id === 'font') {
      o.fs = Math.max(6, Math.min(200, +el.value))
      reflowText(o, true)
    } else if (el.id === 'weight') o.weight = Math.max(1, Math.min(30, Number(el.value)))
    else if (el.id === 'color') {
      o.color = el.value
      if (o.gradient) o.gradient.fill = o.color
    } else if (el.id === 'hue') o.hue = +el.value
    else if (el.id === 'opacity') o.opacity = +el.value / 100
  })
}
document.addEventListener('keydown', (e) => {
  if (typeSession||$('dialog[open]') || e.target.closest?.('#figureTabs')) return
  if (!home.hidden && e.key === 'Escape' && !dialog.open && e.target.tagName !== 'INPUT') {
    if (closeFigureMenu(true)||HomeLibrary.escape()) return
    closeHome()
    return
  }
  if (e.key === 'Escape' && !popup.hidden) {
    popup.hidden = true
    return
  }
  if (drag && e.key === 'Escape') {
    cancelDrag()
    return
  }
  if (!home.hidden || dialog.open || drag || e.target.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return
  if((e.key==='PageUp'||e.key==='PageDown')&&doc.artboards&&!e.ctrlKey&&!e.metaKey){
    e.preventDefault();return boardJump(e.key==='PageUp'?-1:1)
  }
  const k = e.key.toLowerCase(),
    mod = e.ctrlKey || e.metaKey
  if (mod) {
    let fn = {
      r: acts.rulers,
      x: () => acts.cut(e.isTrusted),
      g: e.shiftKey?acts.ungroup:toggleGroup,
      '[': e.shiftKey ? acts.back : acts.lower,
      ']': e.shiftKey ? acts.front : acts.raise,
      a: acts.all,
      c: e.altKey ? acts.copyStyle : () => acts.copy(e.isTrusted),
      v: e.altKey ? acts.pasteStyle : null,
      s: e.shiftKey ? acts.saveCopy : e.altKey ? acts.projectAs : acts.project,
      0: acts.fit,
      o: acts.open,
      e: acts.export,
      d: acts.duplicate,
      z: e.shiftKey ? acts.redo : acts.undo,
      y: acts.redo,
    }[k]
    if (fn) {
      e.preventDefault()
      fn()
    }
    return
  }
  if (k === 'enter' && sel.length === 1 && one()?.kind === 'text') {
    e.preventDefault()
    editText(one())
    return
  }
  if (k === ' ') {
    e.preventDefault()
    spaceDown = true
  }
  if (k === 'escape') {
    popup.hidden = true
    if(mode==='select'&&LayerPanel.exit())return
    tool('select')
  }
  if (k === 'delete' || k === 'backspace') acts.delete()
  if(k==='m')return acts.measure()
  if (k === 'b') {
    startBrush()
    return
  }
  let m = { v: 'select', h: 'hand', a: 'arrow', l: 'line', r: 'rect', o: 'ellipse', t: 'text' }[k]
  if (m) tool(m)
  if (k.startsWith('arrow') && sel.length) {
    e.preventDefault()
    const step = e.shiftKey ? 10 : 1
    change(() =>
      current().forEach((o) => {
        o.x += step * ((k === 'arrowright') - (k === 'arrowleft'))
        o.y += step * ((k === 'arrowdown') - (k === 'arrowup'))
      }),
    )
  }
})
document.addEventListener('keyup', (e) => {
  if (e.key === ' ') spaceDown = false
})
window.onblur = () => (spaceDown = false)
window.onresize = () => WorkspaceUI.onResize()
function startStudio() {
  panelUI()
  toolbar()
  paint()
  save()
  ready = true
  loadDoc(doc)
    .then(canvas)
    .catch(() => toast('Some artwork could not load. Reload to retry.'))
}
