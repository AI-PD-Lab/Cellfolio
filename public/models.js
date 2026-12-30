let blockSettings = engine.styleOptions()
try {
  blockSettings = engine.styleOptions(JSON.parse(localStorage.cfBlockSettings || 'null'))
} catch {}
const blockLooks = {
  paper: 'Paper',
  bold: 'Solid color',
  solid: 'Light color',
  soft: 'Soft tint',
  bare: 'No box',
}
const blockOptions = () =>
  Object.entries(blockLooks)
    .map(
      ([v, s]) =>
        '<option value="' + v + '"' + (blockSettings.mode === v ? ' selected' : '') + '>' + s + '</option>',
    )
    .join('')
acts.blockStyle = () => {
  const boxes = current().filter((o) => o.kind === 'rect' && !o.locked && !o.hidden)
  const all = doc.things.filter((o) => engine.blockTone(o) >= 0 && !o.locked && !o.hidden)
  const scopes =
    (boxes.length ? '<option value="selected">Selected rectangles (' + boxes.length + ')</option>' : '') +
    (all.length
      ? '<option value="figure">All model boxes in this figure (' + all.length + ')</option>'
      : '') +
    '<option value="new">New blocks and templates only</option>'
  modal(
    'Block style',
    '<div class="modelStudio boxSettings"><div><div id="plotPreview"></div><p class="sub" id="lookNote"></p></div><div><label>Fill<select id="boxMode">' +
      blockOptions() +
      '</select></label><div id="solidControls" class="plotRow"><label class="saveLook"><input type="checkbox" id="oneColor">One color</label><input type="color" aria-label="Solid fill color" id="blockColor" value="#1853ad"></div><div class="plotRow"><label>Corners<select id="boxRadius"><option value="0">Square</option><option value="6">Subtle</option><option value="14">Rounded</option><option value="24">Round</option></select></label><label>Border<select id="boxWeight"><option value="0">None</option><option value="1.5">Fine</option><option value="2.5">Regular</option><option value="4">Bold</option></select></label></div><label>Apply to<select id="boxScope">' +
      scopes +
      '</select></label><label class="saveLook"><input type="checkbox" id="rememberLook">Use for new blocks and templates</label><p class="iconError" role="status"></p></div></div>',
    'Apply style',
  )
  const scope = $('#boxScope'),
    mode = $('#boxMode'),
    r = $('#boxRadius'),
    w = $('#boxWeight'),
    save = $('#rememberLook')
  $('#oneColor').checked = !!blockSettings.custom
  $('#blockColor').value = blockSettings.custom || '#1853ad'
  r.value = blockSettings.radius
  w.value = blockSettings.weight
  save.checked = !boxes.length
  const notes = {
    paper: 'White blocks with crisp outlines. Workflow steps have no background.',
    bold: 'Saturated fills with automatic black or white labels. Choose a single color or keep each stage distinct.',
    solid: 'Light fills with dark text.',
    soft: 'Pale, opaque fills with a matching border.',
    bare: 'Hide backgrounds and borders. Labels, illustrations and connectors stay in place.',
  }
  liveEditor(
    () => {
      $('#solidControls').hidden = mode.value !== 'bold'
      $('#blockColor').disabled = !$('#oneColor').checked
      const pref = engine.styleOptions({
        custom: $('#oneColor').checked ? $('#blockColor').value : null,
        mode: mode.value,
        radius: +r.value,
        weight: +w.value,
      })
      r.disabled = w.disabled = pref.mode === 'bare'
      save.parentElement.hidden = scope.value === 'new'
      $('#lookNote').textContent = notes[pref.mode]
      const things = [
        ...engine.moduleParts('Encoder', '256 × 64', 0, 3, 200, 94, 126, 109, pref),
        ...engine.moduleParts('Projection', '64 → 16', 1, 1, 200, 94, 400, 109, pref),
      ]
      $('#plotPreview').innerHTML = miniSvg({ things, w: 526, h: 208 }).replace(
        '</svg>',
        '<path d="M253 109H284M274 103L284 109L274 115" fill="none" stroke="#394863" stroke-width="2.5"/></svg>',
      )
      return pref
    },
    (pref) => {
      if (scope.value === 'new' || save.checked) {
        blockSettings = pref
        try {
          localStorage.cfBlockSettings = JSON.stringify(pref)
        } catch {
          toast('Style saved for this session only')
        }
      }
      if (scope.value !== 'new')
        change(() => {
          engine.styleBlocks(scope.value === 'selected' ? boxes : all, doc.things, pref)
        })
      if ((panel === 'icons' && activeLibrary.id === 'ml') || panel === 'templates') panelUI()
    },
  )
}

function modelTools() {
  return (
    '<div class="modelTools"><div class="modelActions">' +
    btn('moduleBlock', 'box', 'Block') +
    btn('network', 'network', 'Network') +
    btn('newChart', 'chart-no-axes-combined', 'Chart') +
    '</div><div class="modelActions">' +
    btn('blockStyle', 'square', 'Block style', 'Block style · ' + blockLooks[blockSettings.mode]) +
    btn('modelGallery', 'panels-top-left', 'Templates', 'Model templates') +
    '</div></div>'
  )
}
acts.modelGallery = () => {
  modal(
    'Model templates',
    '<p class="sub">Open a new figure. Your current draft stays in the gallery.</p><div class="modelGallery"></div>',
  )
  for (const t of engine.templates.filter((t) => t.ml)) {
    const d = engine.fromTemplate(t.id, undefined, blockSettings),
      b = document.createElement('button')
    b.type = 'button'
    b.innerHTML = miniSvg(d) + '<strong>' + esc(t.name) + '</strong>'
    b.onclick = () => {
      dialog.close()
      replaceDoc(d)
    }
    $('.modelGallery').append(b)
  }
}
function liveEditor(render, commit) {
  const form = $('#dialog form'),
    submit = form.querySelector('button.primary'),
    error = form.querySelector('.iconError')
  let value
  const update = () => {
    try {
      value = render()
      error.textContent = ''
      submit.disabled = false
    } catch (e) {
      value = null
      error.textContent = e.message
      submit.disabled = true
    }
  }
  form.oninput = update
  form.onsubmit = (e) => {
    e.preventDefault()
    update()
    if (value) {
      commit(value)
      dialog.close()
    }
  }
  update()
}
acts.network = () => {
  modal(
    'Build a neural network',
    '<div class="modelStudio"><div id="plotPreview"></div><div><label>Nodes per layer<input id="layersInput" value="4, 6, 6, 3"></label><p class="sub">Separate layers with commas. Use 2–8 layers, with up to 12 nodes in each.</p><label>Hidden layer outline<input id="netColor" type="color" value="#6654c7"></label><p class="sub" id="netSize"></p><p class="sub">Ungroup to move individual neurons. Connections follow their endpoints.</p><p class="iconError" role="status"></p></div></div>',
    'Add network',
  )
  liveEditor(
    () => {
      const d = engine.neuralDiagram(
        $('#layersInput')
          .value.trim()
          .split(/[,\s]+/)
          .map(Number),
        $('#netColor').value,
      )
      if (d.things.length + doc.things.length > 1500) throw Error('Use fewer nodes to fit in this figure.')
      geo.connect(d.things)
      $('#plotPreview').innerHTML = miniSvg(d)
      const n = d.things.filter((o) => o.kind === 'ellipse').length
      $('#netSize').textContent = n + ' neurons · ' + (d.things.length - n) + ' connections'
      return d
    },
    (d) => {
      const f = Math.min((0.76 * doc.w) / d.w, (0.67 * doc.h) / d.h)
      const g = id()
      for (const o of d.things) {
        o.x = (doc.w - d.w * f) / 2 + o.x * f
        o.y = (doc.h - d.h * f) / 2 + o.y * f
        o.w *= f
        o.h *= f
        o.weight *= f
        o.group = g
      }
      inserted(...d.things)
    },
  )
}
const chartNames = {
  line: 'Line',
  scatter: 'Scatter',
  bar: 'Grouped bar',
  matrix: 'Heatmap',
  box: 'Box plot',
  strip: 'Strip plot',
  paired: 'Paired',
  error: 'Error bars',
  stacked: 'Stacked bar',
  band: 'Interval band',
}
const observations =
  'Condition,Signal\nA,21\nA,25\nA,18\nA,32\nA,30\nA,23\nA,21\nA,39\nB,34\nB,30\nB,28\nB,38\nB,29\nB,35\nB,36\nB,32\nC,49\nC,35\nC,36\nC,43\nC,44\nC,38\nC,42\nC,41'
const chartSamples = {
  box: ['Signal distribution', 'Signal (a.u.)', observations],
  strip: ['Individual observations', 'Signal (a.u.)', observations],
  paired: [
    'Paired observations',
    'Signal (a.u.)',
    'Sample,Before,After\n1,12,23\n2,16,19\n3,18,29\n4,10,14\n5,24,21\n6,22,32\n7,14,26',
  ],
  error: ['Signal by condition', 'Signal (a.u.)', 'Condition,Mean ± SD,SD\nA,14,3\nB,19,4\nC,27,6\nD,24,3'],
  stacked: [
    'Composition',
    'Share (%)',
    'Group,Class I,Class II,Class III\nA,55,30,15\nB,38,35,27\nC,22,30,48\nD,18,39,43',
  ],
  band: [
    'Signal over time',
    'Signal (a.u.)',
    'Time (min),Mean,Lower,Upper\n0,9,7,11\n1,12,10,14\n2,22,17,26\n3,29,25,34\n4,32,28,37\n5,31,26,36\n6,32,28,35',
  ],
  line: [
    'Training curves',
    'Loss',
    'Epoch,Training,Validation\n1,0.94,1.02\n2,0.65,0.74\n3,0.43,0.58\n4,0.32,0.49\n5,0.24,0.46\n6,0.21,0.48\n7,0.18,0.52\n8,0.15,0.57',
  ],
  scatter: [
    'Predicted and observed',
    'Prediction',
    'Observed,Model A,Model B\n0.1,0.14,0.23\n0.2,0.22,0.13\n0.3,0.28,0.4\n0.4,0.51,0.49\n0.6,0.55,0.71\n0.7,0.68,0.57\n0.8,0.88,0.73\n0.95,0.92,0.89',
  ],
  bar: [
    'Model comparison',
    'Score',
    'Model,Precision,Recall\nBaseline,0.68,0.59\nCNN,0.78,0.74\nTransformer,0.86,0.79',
  ],
  matrix: [
    'Confusion matrix',
    'Actual rows · predicted columns',
    'Class,A,B,C\nA,83,4,3\nB,6,79,7\nC,1,6,91',
  ],
}
function parsePlot(type, title, y, palette, table, options = {}) {
  const t = table.trim(),
    del = t.includes('\t') ? '\t' : t.includes(';') ? ';' : ','
  const [headers, ...raw] = t.split(/\r?\n/).map((line) => {
    let inside = false,
      cell = ''
    const fields = []
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]
      if (ch === '"') {
        if (inside && line[i + 1] === '"') {
          cell += '"'
          i++
        } else inside = !inside
      } else if (ch === del && !inside) {
        fields.push(cell.trim())
        cell = ''
      } else cell += ch
    }
    if (inside) throw Error('Close the quotation marks in each row.')
    return [...fields, cell.trim()]
  })
  const rows = raw.map((r) =>
    r.map((v, i) => (!i && !['line', 'scatter', 'band'].includes(type) ? v : v !== '' ? Number(v) : NaN)),
  )
  return engine.chartData({ type, title, y, palette, headers, rows, ...options })
}
function samplePlot(type, palette = 'ocean') {
  const [title, y, table] = chartSamples[type]
  return parsePlot(type, title, y, palette, table)
}
const plotHelp = {
  matrix: 'Use row and column names with up to 12 × 12 numeric values.',
  bar: 'Use a category and up to four value columns.',
  stacked: 'Use a category and up to four nonnegative values per row.',
  error:
    'Use group, estimate and symmetric error. Identify the error in the estimate header (e.g. mean ± SD).',
  box: 'Use group and one observation per row. Boxes show linearly interpolated quartiles. Whiskers reach the outermost values within 1.5 IQR. Outliers stay visible.',
  strip: 'Use group and one observation per row. Horizontal lines mark medians.',
  band: 'Use increasing x, estimate, lower and upper limits. The shaded band uses your supplied bounds.',
  paired:
    'Use one row per subject. Enter ID and two to four measurements in order. Column headers label the stages.',
}
function openChart(target, startType = 'line') {
  if (target?.chart?.composition) return SeriesEditor.open(target)
  if (target?.chart?.type === 'scientific') return openDataLab({ target })
  const c = target?.chart
  modal(
    c ? 'Edit chart' : 'Build a chart',
    '<div class="modelStudio"><div><div id="plotPreview"></div><p class="sub" id="dataHelp"></p><div class="plotStyle"><div class="plotRow" id="plotScale"><label>Y minimum<input id="plotMin" type="number" step="any" placeholder="Auto"></label><label>Y maximum<input id="plotMax" type="number" step="any" placeholder="Auto"></label></div><div class="plotRow">' +
      numericField('plotFont', 'Type size', c?.fontSize ?? 14, 10, 20) +
      numericField('plotWeight', 'Stroke', c?.thickness ?? 3, 1, 6, 0.5) +
      '<label>Colors<span id="plotPaint"></span></label></div><div id="plotChecks">' +
      ['grid', 'legend', 'dots', 'values']
        .map((k) => '<label><input id="plot-' + k + '" type="checkbox"><span></span></label>')
        .join('') +
      '</div></div></div><div class="chartFields"><div class="plotRow"><label>Chart type<select id="plotType">' +
      Object.entries(chartNames)
        .map(([v, n]) => '<option value="' + v + '">' + n + '</option>')
        .join('') +
      '</select></label><label>Palette<select id="plotPalette"><option value="ocean">Ocean</option><option value="forest">Forest</option><option value="violet">Violet</option><option value="ember">Ember</option></select></label></div><label>Title<input id="plotTitle" maxlength="48"></label><label><span id="yCaption">Y-axis label</span><input id="plotY" maxlength="32"></label><label>Data with column headers<textarea id="plotData" rows="8" spellcheck="false"></textarea></label><div class="plotRow"><button type="button" class="border" id="loadData">Open CSV / TSV</button><button type="button" class="border" id="sampleData">Use example</button></div><input hidden type="file" id="plotFile" accept=".csv,.tsv,.txt"><p class="iconError" role="status"></p></div></div>',
    c ? 'Update chart' : 'Add chart',
  )
  const type = $('#plotType'),
    data = $('#plotData'),
    title = $('#plotTitle'),
    y = $('#plotY'),
    palette = $('#plotPalette')
  type.value = c?.type || startType
  if (c) palette.value = c.palette
  const paint = (colors) =>
    ($('#plotPaint').innerHTML = colors
      .map((v, i) => '<input type="color" aria-label="Series color ' + (i + 1) + '" value="' + v + '">')
      .join(''))
  paint(c?.colors || plotPalettes[palette.value])
  palette.oninput = () => paint(plotPalettes[palette.value])
  function defaults(settings = {}) {
    $('#plotMin').value = settings.yMin ?? ''
    $('#plotMax').value = settings.yMax ?? ''
    for (const k of ['grid', 'legend', 'dots', 'values'])
      $('#plot-' + k).checked =
        settings[k] ??
        (k === 'values'
          ? type.value === 'matrix'
          : k === 'dots' && settings.rows
            ? settings.rows.length <= 40 || type.value === 'box'
            : true)
  }
  defaults(c)
  function sample() {
    defaults()
    ;[title.value, y.value, data.value] = chartSamples[type.value]
  }
  if (c) {
    type.value = c.type
    palette.value = c.palette
    title.value = c.title
    y.value = c.y
    data.value = [c.headers, ...c.rows]
      .map((r) =>
        r
          .map((v) => (typeof v === 'string' && v.includes('"') ? '"' + v.replaceAll('"', '""') + '"' : v))
          .join('\t'),
      )
      .join('\n')
  } else sample()
  const refresh = () => data.dispatchEvent(new Event('input', { bubbles: true }))
  let previous = type.value
  type.onchange = () => {
    if (
      data.value === chartSamples[previous][2] &&
      title.value === chartSamples[previous][0] &&
      y.value === chartSamples[previous][1]
    )
      sample()
    previous = type.value
    refresh()
  }
  $('#sampleData').onclick = () => {
    sample()
    refresh()
  }
  const file = $('#plotFile')
  $('#loadData').onclick = () => file.click()
  file.onchange = async () => {
    const f = file.files[0]
    if (!f) return
    if (f.size > 150000) {
      $('.iconError').textContent = 'Use a file smaller than 150 KB.'
      return
    }
    data.value = await f.text()
    refresh()
  }
  liveEditor(
    () => {
      $('#plotPreview').replaceChildren()
      $('#yCaption').textContent = type.value === 'matrix' ? 'Caption' : 'Y-axis label'
      const t = type.value
      $('#dataHelp').textContent =
        (plotHelp[t] || 'Use numeric x and up to four series.') +
        ' Include a header row. Examples use synthetic data.'
      $('#plotScale').hidden = t === 'matrix'
      $('#plotWeight').parentElement.hidden = t === 'matrix'
      const options = {
        colors: Array.from($('#plotPaint').children, (el) => el.value),
        fontSize: fieldNumber('plotFont'),
        thickness: fieldNumber('plotWeight'),
      }
      for (const [k, label] of Object.entries({
        grid: t !== 'matrix' && 'Grid',
        legend: !['matrix', 'paired', 'box', 'strip'].includes(t) && 'Legend',
        dots: ['line', 'box', 'band'].includes(t) && 'Points',
        values:
          ['matrix', 'bar', 'stacked', 'box', 'strip', 'error'].includes(t) &&
          (['box', 'strip'].includes(t) ? 'Medians' : 'Values'),
      })) {
        const control = $('#plot-' + k)
        control.parentElement.hidden = !label
        if (label) {
          control.nextElementSibling.textContent = label
          options[k] = control.checked
        }
      }
      for (const key of ['Min', 'Max'])
        if (t !== 'matrix' && $('#plot' + key).value !== '')
          options['y' + key] = $('#plot' + key).valueAsNumber
      const result = parsePlot(t, title.value, y.value, palette.value, data.value, options)
      $('#plotPreview').innerHTML = '<svg viewBox="0 0 640 400">' + chartDrawing(result) + '</svg>'
      return result
    },
    (chart) => {
      if (target)
        change(() => {
          target.chart = chart
        })
      else {
        const w = Math.min(doc.w * 0.64, doc.h * 1.03)
        inserted(item('chart', (doc.w - w) / 2, (doc.h - w * 0.625) / 2, w, w * 0.625, { chart }))
      }
    },
  )
}
acts.newChart = () => openChart()
acts.editChart = () => openChart(one())

// Editable text presets for architecture figures. Never executable model code.
const blockLibrary = {
  'Attention & language':
    'Multi-head attention|Self-attention|Cross-attention|Masked attention|Scaled dot product|Attention weights|Q projection|K projection|V projection|Output projection|Relative position bias|Rotary embedding|Sinusoidal encoding|Key/value cache|Grouped-query attention|Sliding window attention|Linear attention|FlashAttention|Softmax|Multi-query attention|Causal mask|Padding mask|Attention dropout|Add & Norm|Feed-forward|Transformer encoder|Transformer decoder|Tokenizer|Token embedding|Position embedding|Segment embedding|Vocabulary projection|Next-token prediction|Language model head|Logits|Top-k sampling|Nucleus sampling|Beam search',
  'Vision & convolution':
    'Conv1D|Conv2D|Conv3D|1 × 1 convolution|3 × 3 convolution|5 × 5 convolution|Dilated convolution|Depthwise convolution|Pointwise convolution|Grouped convolution|Transposed convolution|Deformable convolution|Depthwise separable conv|Residual block|Bottleneck block|Dense block|Patch embedding|Patch merging|Window partition|Shifted window|Multi-scale fusion|Feature pyramid|Squeeze & excitation|Channel attention|Spatial attention|Max pooling|Average pooling|Global average pooling|Adaptive pooling|Downsampling|Upsampling|Bilinear interpolation|Nearest neighbor|Pixel shuffle|ROIAlign|Region proposals|Object queries|Bounding box head|Segmentation head|Non-maximum suppression',
  'Layers & transforms':
    'Linear|Fully connected|MLP|Projection head|Embedding lookup|Encoder|Decoder|Flatten|Unflatten|Reshape|Transpose|Permute|Concatenate|Stack|Split|Chunk|Broadcast|Repeat|Gather|Scatter|Padding|Crop|Mask|Matrix multiply|Batch matrix multiply|Dot product|Outer product|Kronecker product|Hadamard product|Elementwise add|Weighted sum|Mean reduction|Max reduction|Residual connection|Skip connection|Gating|Soft gating|Top-k routing|Router|Expert|Shared expert|Mixture of experts',
  'Activation & normalization':
    'ReLU|Leaky ReLU|PReLU|GELU|SiLU|Swish|SwiGLU|GLU|GEGLU|ELU|SELU|Softplus|Sigmoid|Tanh|LogSoftmax|BatchNorm|LayerNorm|RMSNorm|GroupNorm|InstanceNorm|L2 normalization|Weight normalization|Spectral normalization|Dropout|DropPath|Stochastic depth',
  'Graphs & molecules':
    'Node features|Edge attributes|Adjacency matrix|Distance encoding|Neighborhood sampling|Message passing|Graph convolution|Graph attention|GraphSAGE|Graph isomorphism layer|Edge update|Node update|Graph update|Neighborhood aggregation|Graph pooling|Graph readout|Global sum pooling|Global mean pooling|Equivariant layer|Radial basis expansion|Atom embedding|Bond embedding|Residue embedding|Pair representation|Sequence encoder|Structure encoder|Contact map|Coordinate update|Property head|Link prediction|Node classification|Graph classification',
  'Sequence & state':
    'Recurrent layer|LSTM|Bidirectional LSTM|GRU|Input gate|Forget gate|Reset gate|Update gate|Output gate|Cell state|Hidden state|State space model|Selective scan|Temporal convolution|Causal convolution|Sequence pooling|Sequence decoder|State update',
  'Generative & multimodal':
    'Latent encoder|Latent decoder|Latent space|Posterior|Prior|Reparameterization|Vector quantization|Codebook lookup|Generator|Discriminator|Noise injection|Denoising U-Net|Noise predictor|Time embedding|Conditioning|Scheduler|Diffusion step|Reverse process|Classifier-free guidance|Flow matching|Image encoder|Text encoder|Audio encoder|Visual projection|Text projection|Contrastive alignment|Similarity logits|Fusion block|Query encoder|Document encoder|Vector index|Retriever|Reranker|Context assembly|Prompt template|Response generation',
  'Training & evaluation':
    'Training data|Validation data|Test data|Data loader|Augmentation|Mini-batch|Forward pass|Loss|Backward pass|Gradient clipping|Optimizer step|Learning rate schedule|SGD|Adam|AdamW|Momentum|Exponential moving average|Weight decay|Early stopping|Cross-entropy|Binary cross-entropy|Focal loss|Dice loss|Contrastive loss|InfoNCE|Triplet loss|KL divergence|MSE|MAE|Huber loss|Distillation loss|Teacher|Student|Frozen backbone|Low-rank adapter|Down projection|Up projection|Fine-tuning|Classifier head|Regression head|Accuracy|Precision|Recall|F1 score|AUROC|AUPRC|Calibration|Confusion matrix',
  'Reinforcement learning':
    'Agent|Environment|Observation|Action|State|Reward|Policy network|Value network|Actor|Critic|Advantage|Replay buffer|Target network|Policy update|Reward model|Preference pairs|Reference policy',
}
acts.moduleBlock = () => {
  const groups = Object.entries(blockLibrary).map(([name, s]) => [name, s.split('|')])
  const n = groups.reduce((sum, [, items]) => sum + items.length, 0)
  modal(
    'Add a model block',
    '<div class="modelStudio blocksStudio"><div class="partsList"><div class="field">' +
      ico('search') +
      '<input type="search" aria-label="Find a block" id="findBlock" placeholder="Search ' +
      n +
      ' block labels"></div><div id="blockMatches"></div></div><div><div id="plotPreview"></div><label>Layer or operation<input id="blockName" maxlength="48" value="Multi-head attention"></label><label>Dimensions or notes<input id="blockCaption" maxlength="48" placeholder="e.g. 8 heads · d = 512"></label><div class="plotRow"><label>Color<select id="blockTint"><option>Blue</option><option>Teal</option><option>Violet</option><option>Peach</option><option>Slate</option><option>Rose</option></select></label><label>Stack depth<input type="number" id="blockDepth" min="1" max="8" value="1"></label></div><label>Fill<select id="blockLook">' +
      blockOptions() +
      '</select></label><p class="sub">Ungroup on the canvas to edit the label and shapes separately.</p><p class="iconError" role="status"></p></div></div>',
    'Add block',
  )
  const search = $('#findBlock'),
    results = $('#blockMatches'),
    name = $('#blockName'),
    caption = $('#blockCaption')
  function show() {
    results.replaceChildren()
    for (const [group, list] of groups) {
      const match = list.filter((v) =>
        (v + ' ' + group).toLowerCase().includes(search.value.trim().toLowerCase()),
      )
      if (!match.length) continue
      const h = document.createElement('h3')
      h.textContent = group
      results.append(h)
      for (const label of match) {
        const b = document.createElement('button')
        b.type = 'button'
        b.textContent = label
        b.onclick = () => {
          name.value = label
          name.dispatchEvent(new Event('input', { bubbles: true }))
        }
        results.append(b)
      }
    }
    if (!results.children.length) results.textContent = 'No matches. Enter a custom label on the right.'
    results.scrollTop = 0
  }
  search.oninput = show
  show()
  liveEditor(
    () => {
      const depth = +$('#blockDepth').value
      if (!Number.isInteger(depth) || depth < 1 || depth > 8 || !name.value.trim())
        throw Error('Enter a label and a stack depth from 1 to 8.')
      $('#blockTint').disabled = $('#blockLook').value === 'bold' && !!blockSettings.custom
      const shapes = engine.moduleParts(
        name.value.trim(),
        caption.value.trim(),
        $('#blockTint').selectedIndex,
        depth,
        Math.max(230, Math.min(400, 14 * name.value.length)),
        92,
        0,
        0,
        { ...blockSettings, mode: $('#blockLook').value },
      )
      const b = geo.box(shapes)
      for (const o of shapes) {
        o.x += 20 - b.x
        o.y += 20 - b.y
      }
      $('#plotPreview').innerHTML = miniSvg({ things: shapes, w: b.w + 40, h: b.h + 40 })
      return shapes
    },
    (shapes) => {
      const b = geo.box(shapes)
      geo.transform(shapes, clone(shapes), b, Math.min(1, (doc.w * 0.8) / b.w, (doc.h * 0.8) / b.h), 0, [
        doc.w / 2,
        doc.h / 2,
      ])
      inserted(...shapes)
    },
  )
}

acts.releaseChart = () => {
  const source = one()
  let counts
  try {
    counts = ChartLayers.preview(source)
  } catch (e) {
    return toast(e.message)
  }
  const free = 1500 - doc.things.length
  const chartName = source.chart.title || source.layerName || 'Graph'
  const note =
    counts.compact > free
      ? 'This artboard has room for ' + free + ' layers. Reduce the number of points or use a new artboard.'
      : 'Compact mode combines consecutive marks of the same style into editable paths.'
  modal(
    'Release graph layers',
    '<div class="graph-release"><div class="graph-release-thumb">' +
      ScientificDrawing.svg(source.chart) +
      '</div><strong>' +
      esc(chartName) +
      '</strong>' +
      '<p>Turn this view into a snapshot with editable text and shapes. Released layers stay independent of future data changes.</p>' +
      '<label>Detail<select id="graphDetail"><option value="auto">Automatic</option><option value="separate">Individual marks · ' +
      counts.objects +
      ' layers</option><option value="compact">Compact · ' +
      counts.compact +
      ' layers</option></select></label>' +
      '<label><input id="graphKeep" type="checkbox" checked>Keep the linked graph as a hidden layer</label>' +
      '<label><input id="graphGroup" type="checkbox">Group the released layers</label>' +
      (!source.chart.style.transparent
        ? '<label><input id="graphBg" type="checkbox" checked>Include the background</label>'
        : '') +
      '<p>' +
      esc(note) +
      '</p></div>',
    'Release layers',
    () => {
      try {
        const result = engine.author.edit(doc, [
          {
            op: 'releaseChart',
            ids: [source.id],
            options: {
              detail: $('#graphDetail').value,
              keepSource: $('#graphKeep').checked,
              grouped: $('#graphGroup').checked,
              background: !!$('#graphBg')?.checked,
            },
          },
        ])
        change(() => {
          doc = result.doc
          sel = result.selection
        })
        toast('Created ' + result.selection.length + ' editable layers.')
      } catch (e) {
        toast(e.message)
      }
    },
  )
}
