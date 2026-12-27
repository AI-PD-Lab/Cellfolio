let blockSettings = engine.styleOptions()
try {
  blockSettings = engine.styleOptions(JSON.parse(localStorage.cfBlockSettings || 'null'))
} catch {}
const blockLooks = { paper: 'Paper', solid: 'Solid color', soft: 'Soft tint', bare: 'No box' }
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
      '</select></label><div class="plotRow"><label>Corners<select id="boxRadius"><option value="0">Square</option><option value="6">Subtle</option><option value="14">Rounded</option><option value="24">Round</option></select></label><label>Border<select id="boxWeight"><option value="0">None</option><option value="1.5">Fine</option><option value="2.5">Regular</option><option value="4">Bold</option></select></label></div><label>Apply to<select id="boxScope">' +
      scopes +
      '</select></label><label class="saveLook"><input type="checkbox" id="rememberLook">Use for new blocks and templates</label><p class="iconError" role="status"></p></div></div>',
    'Apply style',
  )
  const scope = $('#boxScope'),
    mode = $('#boxMode'),
    r = $('#boxRadius'),
    w = $('#boxWeight'),
    save = $('#rememberLook')
  r.value = blockSettings.radius
  w.value = blockSettings.weight
  save.checked = !boxes.length
  const notes = {
    paper: 'White blocks with crisp outlines. Workflow steps have no background.',
    solid: 'Opaque colors distinguish model stages. Labels stay dark.',
    soft: 'Pale, opaque fills with a matching border.',
    bare: 'Hide backgrounds and borders. Labels, illustrations and connectors stay in place.',
  }
  liveEditor(
    () => {
      const pref = engine.styleOptions({ mode: mode.value, radius: +r.value, weight: +w.value })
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
          for (const o of scope.value === 'selected' ? boxes : all) engine.styleBlock(o, pref)
        })
      if (panel === 'models' || panel === 'templates') panelUI()
    },
  )
}

let mlTopic = '',
  mlQuery = ''
function modelPanel(el) {
  el.className = 'scroll modelPanel'
  const catalog = assets.filter((o) => o.category === 'Machine learning')
  el.innerHTML =
    '<div class="modelActions">' +
    btn('moduleBlock', 'box', 'Block') +
    btn('network', 'network', 'Network') +
    btn('newChart', 'chart-no-axes-combined', 'Chart') +
    '</div>' +
    '<button data-a="blockStyle" id="blockStyle">' +
    ico('square') +
    'Block style <span>' +
    blockLooks[blockSettings.mode] +
    '</span></button>' +
    '<button id="modelGallery">' +
    ico('panels-top-left') +
    'Model templates' +
    ico('chevron-right') +
    '</button>' +
    '<div class="field">' +
    ico('search') +
    '<input type="search" id="modelSearch" aria-label="Search ML icons" placeholder="Search ML icons"></div><select aria-label="Filter ML icons" id="modelTopic"><option value="">All ML icons</option>' +
    [...new Set(catalog.map((o) => o.mlTopic || 'Other'))]
      .map((v) => '<option>' + esc(v) + '</option>')
      .join('') +
    '</select><div id="mlCount"></div><div class="grid" id="modelIcons"></div>'
  const input = $('#modelSearch'),
    select = $('#modelTopic'),
    list = $('#modelIcons')
  input.value = mlQuery
  select.value = mlTopic
  function draw() {
    mlQuery = input.value
    mlTopic = select.value
    const terms = mlQuery
      .toLowerCase()
      .split(/[\s_-]+/)
      .filter(Boolean)
    const data = catalog.filter(
      (o) =>
        (!mlTopic || mlTopic === (o.mlTopic || 'Other')) &&
        terms.every((w) => (o.name + ' ' + o.tags + ' ' + (o.mlTopic || '')).toLowerCase().includes(w)),
    )
    $('#mlCount').textContent = data.length + ' icons'
    list.innerHTML = data
      .map(
        (o) =>
          '<div class="tile">' +
          btn(
            'insert-' + o.id,
            null,
            '<img alt="' + esc(nameOf(o)) + '" draggable="true" data-icon="' + o.id + '">',
            nameOf(o),
          ) +
          '<span>' +
          esc(nameOf(o)) +
          '</span></div>',
      )
      .join('')
    if (!data.length) list.innerHTML = '<p class="sub">No matches. Try a different topic or keyword.</p>'
    list.querySelectorAll('img').forEach(async (img) => {
      try {
        img.src = await loadIcon(img.dataset.icon)
      } catch {
        img.alt = 'Unavailable'
      }
    })
  }
  input.oninput = select.onchange = draw
  $('#modelGallery').onclick = () => {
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
  draw()
  icons()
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
const chartSamples = {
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
function openChart(target) {
  const c = target?.chart
  modal(
    c ? 'Edit chart' : 'Build a chart',
    '<div class="modelStudio"><div><div id="plotPreview"></div><p class="sub" id="dataHelp"></p></div><div class="chartFields"><div class="plotRow"><label>Chart type<select id="plotType"><option value="line">Line</option><option value="scatter">Scatter</option><option value="bar">Grouped bar</option><option value="matrix">Heatmap</option></select></label><label>Palette<select id="plotPalette"><option value="ocean">Ocean</option><option value="forest">Forest</option><option value="violet">Violet</option><option value="ember">Ember</option></select></label></div><label>Title<input id="plotTitle" maxlength="48"></label><label><span id="yCaption">Y-axis label</span><input id="plotY" maxlength="32"></label><label>Data with column headers<textarea id="plotData" rows="8" spellcheck="false"></textarea></label><div class="plotRow"><button type="button" class="border" id="loadData">Open CSV / TSV</button><button type="button" class="border" id="sampleData">Use example</button></div><input hidden type="file" id="plotFile" accept=".csv,.tsv,.txt"><p class="iconError" role="status"></p></div></div>',
    c ? 'Update chart' : 'Add chart',
  )
  const type = $('#plotType'),
    data = $('#plotData'),
    title = $('#plotTitle'),
    y = $('#plotY'),
    palette = $('#plotPalette')
  function sample() {
    ;[title.value, y.value, data.value] = chartSamples[type.value]
  }
  if (c) {
    type.value = c.type
    palette.value = c.palette
    title.value = c.title
    y.value = c.y
    data.value = [c.headers, ...c.rows].map((r) => r.join('\t')).join('\n')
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
      $('#dataHelp').textContent =
        (type.value === 'matrix'
          ? 'Use row and column names with up to 12 × 12 numeric values.'
          : type.value === 'bar'
            ? 'Use one category per row with up to four value columns.'
            : 'First column = numeric x. Add up to four series, with one value per column.') +
        ' Paste a table or use comma-separated values. Examples use synthetic data.'
      const t = data.value.trim(),
        delimiter = t.includes('\t') ? '\t' : t.includes(';') ? ';' : ','
      const [headers, ...raw] = t
        .split(/\r?\n/)
        .map((l) => l.split(delimiter).map((s) => s.trim().replace(/^"(.*)"$/, '$1')))
      const rows = raw.map((r) =>
        r.map((v, i) => (!i && ['matrix', 'bar'].includes(type.value) ? v : v !== '' ? Number(v) : NaN)),
      )
      const result = engine.chartData({
        type: type.value,
        title: title.value,
        y: y.value,
        palette: palette.value,
        headers,
        rows,
      })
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
