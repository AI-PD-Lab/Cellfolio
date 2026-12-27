// Original, self-contained ML illustrations. Reuse the editor's SVG primitives.
function machineLearningArt() {
  const ink = '#354b72',
    blue = '#538bdd',
    teal = '#25a596',
    purple = '#885ecb',
    coral = '#e77970',
    gold = '#ecaa43',
    pale = '#e6edfb',
    lav = '#e9e1fa',
    mint = '#d2f3ee',
    white = '#ffffff',
    colors = [blue, teal, purple, coral, gold],
    shades = [pale, mint, lav, '#ffe2dc', '#fff0cb']
  const times = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('')
  const rect = (x, y, w, h, fill = pale, stroke = ink, rx = 4, sw = 2) =>
    '<rect x="' +
    x +
    '" y="' +
    y +
    '" width="' +
    w +
    '" height="' +
    h +
    '" rx="' +
    rx +
    '" fill="' +
    fill +
    '" stroke="' +
    stroke +
    '" stroke-width="' +
    sw +
    '"/>'
  const line = (d, c = ink, w = 2.7) => path(d, 'none', c, w)
  const text = (s, x, y, fs = 15, c = ink) =>
    '<text x="' +
    x +
    '" y="' +
    y +
    '" font-size="' +
    fs +
    '" font-family="Arial,sans-serif" text-anchor="middle" fill="' +
    c +
    '" font-weight="600">' +
    s +
    '</text>'
  const arrow = (x, y, u, v, c = ink) =>
    group(
      'translate(' + x + ' ' + y + ') rotate(' + (Math.atan2(v - y, u - x) * 180) / Math.PI + ')',
      line('M0 0H' + (Math.hypot(u - x, v - y) - 4), c, 2.4) +
        path('M-8 -4L0 0L-8 4Z', c).replace(
          '<path ',
          '<path transform="translate(' + Math.hypot(u - x, v - y) + ' 0)" ',
        ),
    )
  const move = (x, y, s, b) => group('translate(' + x + ' ' + y + ') scale(' + s + ')', b)
  const grid = (m, n, x, y, s, fn, gap = 1) =>
    times(m * n, (i) =>
      rect(
        x + (i % n) * s,
        y + Math.floor(i / n) * s,
        s - gap,
        s - gap,
        fn(Math.floor(i / n), i % n, i),
        'none',
        1,
      ),
    )
  const tile = (n, x, y, s, c = blue) =>
    rect(x - 2, y - 2, n * s + 3, n * s + 3, white, ink, 3, 1.6) +
    grid(n, n, x, y, s, (a, b, i) => [pale, c, shades[1], c, lav][(i * 7 + a * 3 + b * b) % 5])
  let topic
  function add(id, name, body, tags = '') {
    addArt(
      'ml_' + id,
      name,
      'Machine learning',
      112,
      100,
      body,
      'ml ai machine learning deep learning ' + topic + ' ' + tags,
    )
    Object.assign(own.at(-1), { mlTopic: topic, label: name })
  }
  const nodes = (sizes, mask = () => true) => {
    const cols = sizes.map((n, i) =>
      Array.from({ length: n }, (_, j) => [
        12 + (88 * i) / (sizes.length - 1),
        50 + (j - (n - 1) / 2) * Math.min(27, 76 / (n - 1)),
      ]),
    )
    let links = '',
      dots = ''
    cols.forEach((col, i) =>
      col.forEach(([x, y], j) => {
        if (i)
          cols[i - 1].forEach(([a, b], k) => {
            if (mask(i, j, k)) links += line('M' + a + ' ' + b + 'L' + x + ' ' + y, '#8294ba', 1.45)
          })
        dots += cir(x, y, Math.min(7, 28 / col.length), shades[i % 5], colors[i % 5], 2.3)
      }),
    )
    return links + dots
  }
  const stack = (n = 3, c = blue, side = pale) =>
    times(n, (i) =>
      group(
        'translate(' + (11 + i * 12) + ' ' + (21 - i * 3) + ')',
        path('M0 13L51 1V57L0 69Z', side, c, 2.5) + line('M11 18L40 11M11 30L40 23M11 42L40 35', c, 2),
      ),
    )
  const tokens = (n = 5, y = 40) =>
    times(n, (i) => rect(5 + (i * 102) / n, y, 102 / n - 3, 20, shades[i % 5], colors[i % 5], 4, 1.8))
  const dotGraph = (coords, edges, active = 0) =>
    edges
      .map(([a, b]) => line('M' + coords[a].join(' ') + 'L' + coords[b].join(' '), '#8395b8', 3))
      .join('') +
    coords
      .map(([x, y], i) =>
        cir(x, y, 8, i === active ? coral : shades[i % 3], i === active ? '#ba504d' : colors[i % 3], 2.4),
      )
      .join('')
  const graph = dotGraph(
    [
      [50, 48],
      [20, 27],
      [45, 13],
      [89, 20],
      [96, 67],
      [59, 86],
      [15, 72],
    ],
    [
      [0, 1],
      [0, 2],
      [0, 3],
      [0, 5],
      [0, 6],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
    ],
  )
  const axes = line('M13 10V86H105', ink, 2.3)
  const curve = (d, c = blue) => axes + line(d, c, 4)
  const bars = (a, clr = blue) =>
    a
      .map((v, i) =>
        rect(
          19 + i * (85 / a.length),
          84 - v,
          68 / a.length,
          v,
          Array.isArray(clr) ? clr[i % clr.length] : clr,
          'none',
          2,
        ),
      )
      .join('')
  const matrix = (fn, n = 6) => rect(13, 7, 86, 86, white, ink, 6, 2) + grid(n, n, 17, 11, 79 / n, fn, 1.7)
  topic = 'Architectures'
  add(
    'mlp',
    'Multilayer perceptron',
    nodes([3, 5, 4, 2]),
    'MLP dense fully connected neural network feedforward artificial neurons',
  )
  add(
    'cnn',
    'Convolutional network',
    move(0, 9, 0.72, stack()) +
      move(49, 20, 0.47, stack(2, teal, mint)) +
      times(4, (i) => cir(100, 27 + i * 15, 5, lav, purple, 2)),
    'CNN image classifier convolution neural network',
  )
  add(
    'transformer',
    'Transformer',
    tokens(5, 73) +
      times(3, (i) => rect(13, 49 - i * 20, 86, 15, shades[i], colors[i], 4)) +
      line('M5 77V16H11M100 36H107V77H102', ink, 2),
    'LLM attention encoder decoder language model',
  )
  add('autoencoder', 'Autoencoder', nodes([5, 3, 1, 3, 5]), 'AE bottleneck reconstruction encoder decoder')
  add(
    'vae',
    'Variational autoencoder',
    nodes([4, 2, 2, 4]) +
      rect(44, 30, 24, 40, white, purple, 5) +
      text('μ', 56, 45, 14) +
      text('σ', 56, 62, 14),
    'VAE latent variable gaussian',
  )
  add(
    'unet',
    'U-Net',
    times(
      3,
      (i) =>
        rect(5 + 16 * i, 9 + i * 24, 13, 26 - i * 3, shades[i], colors[i], 2) +
        rect(94 - 16 * i, 9 + i * 24, 13, 26 - i * 3, shades[i], colors[i], 2) +
        arrow(21 + 16 * i, 20 + 24 * i, 91 - 16 * i, 20 + 24 * i),
    ) + rect(46, 79, 20, 14, lav, purple),
    'segmentation skip connection unet',
  )
  add(
    'rnn',
    'Recurrent network',
    times(
      3,
      (i) =>
        rect(5 + i * 37, 37, 27, 26, mint, teal, 7) +
        arrow(18 + 37 * i, 87, 18 + 37 * i, 66) +
        arrow(18 + 37 * i, 34, 18 + 37 * i, 12),
    ) +
      arrow(32, 50, 42, 50) +
      arrow(69, 50, 79, 50),
    'RNN sequence recurrent hidden state',
  )
  add(
    'lstm',
    'LSTM cell',
    rect(9, 17, 94, 64, mint, teal, 12) +
      line('M3 32H109M3 65H109M30 32V65M57 32V65M82 32V65') +
      times(
        3,
        (i) =>
          cir(30 + 26 * i, 32, 8, white, ink, 1.6) +
          text(i === 1 ? '+' : '×', 30 + 26 * i, 37, 15) +
          rect(20 + i * 26, 53, 20, 21, white, teal, 5) +
          text('σ', 30 + i * 26, 68, 13),
      ),
    'long short term memory gates',
  )
  add(
    'gnn',
    'Graph neural network',
    graph,
    'GNN graph convolution neighbors graph nodes edges message passing',
  )
  add(
    'gan',
    'Adversarial network',
    rect(7, 15, 39, 34, lav, purple, 8) +
      text('G', 26, 38, 19) +
      rect(66, 51, 39, 34, mint, teal, 8) +
      text('D', 85, 74, 19) +
      line('M47 29H85V37M65 70H27V65') +
      arrow(85, 36, 85, 49) +
      arrow(27, 67, 27, 51),
    'GAN generator discriminator',
  )
  add(
    'diffusion',
    'Diffusion model',
    times(4, (k) =>
      grid(
        6,
        5,
        3 + k * 27,
        31,
        5,
        (a, b, i) =>
          i % 4 < k ? ((a - 2.5) ** 2 + (b - 2) ** 2 < 5 ? purple : lav) : colors[(i * 11 + a * a + k) % 5],
        0.4,
      ),
    ) + arrow(10, 73, 102, 73),
    'denoising generative noise',
  )
  add(
    'moe',
    'Mixture of experts',
    rect(33, 7, 46, 22, lav, purple) +
      times(
        3,
        (i) =>
          arrow(56, 30, 18 + 38 * i, 48) +
          rect(5 + i * 38, 50, 26, 23, shades[i], colors[i]) +
          line('M' + (18 + i * 38) + ' 74L56 90', ink, 2),
      ) +
      cir(56, 89, 6, white, ink, 2),
    'MoE expert routing router',
  )
  add(
    'siamese',
    'Siamese network',
    move(4, 0, 0.49, nodes([3, 4, 2])) +
      move(4, 50, 0.49, nodes([3, 4, 2])) +
      arrow(57, 26, 87, 48) +
      arrow(57, 74, 87, 52) +
      cir(95, 50, 10, lav, purple, 2),
    'contrastive twin shared weights',
  )
  add(
    'resnet',
    'Residual network',
    rect(6, 43, 32, 29, pale, blue) +
      rect(47, 43, 31, 29, mint, teal) +
      line('M3 58H6M38 58H47M78 58H86M4 57V24H95V44') +
      cir(95, 57, 11, lav, purple, 2) +
      text('+', 95, 63, 18),
    'ResNet residual block skip',
  )
  add(
    'tree',
    'Decision tree',
    dotGraph(
      [
        [56, 14],
        [30, 46],
        [82, 46],
        [13, 82],
        [43, 82],
        [70, 82],
        [99, 82],
      ],
      [
        [0, 1],
        [0, 2],
        [1, 3],
        [1, 4],
        [2, 5],
        [2, 6],
      ],
    ),
    'classification regression CART',
  )
  const tree = () =>
    line('M55 17L22 48L9 81M22 48L39 81M55 17L88 48L71 81M88 48L103 81', ink, 5) +
    [
      [55, 17],
      [22, 48],
      [88, 48],
      [9, 81],
      [39, 81],
      [71, 81],
      [103, 81],
    ]
      .map(([x, y], i) => cir(x, y, 8, colors[i % 4]))
      .join('')
  add(
    'forest',
    'Random forest',
    move(0, 8, 0.52, tree()) + move(54, 8, 0.52, tree()) + move(27, 45, 0.52, tree()),
    'ensemble trees bagging',
  )
  add(
    'svm',
    'Support vector machine',
    axes +
      line('M21 71L79 13M44 84L101 27', teal, 1.7) +
      line('M29 81L94 16', ink, 3) +
      times(10, (i) =>
        cir(
          ...[
            [25, 30],
            [28, 49],
            [35, 22],
            [49, 29],
            [48, 44],
            [70, 58],
            [67, 74],
            [91, 54],
            [90, 69],
            [82, 76],
          ][i],
          4.7,
          i < 5 ? purple : coral,
        ),
      ),
    'SVM classification boundary margin',
  )
  add(
    'encoder',
    'Encoder',
    path('M12 9L99 34V66L12 91Z', pale, blue, 3) + arrow(32, 50, 78, 50, blue),
    'compression latent',
  )
  add(
    'decoder',
    'Decoder',
    path('M100 9L13 34V66L100 91Z', mint, teal, 3) + arrow(32, 50, 78, 50, teal),
    'reconstruction generation',
  )
  topic = 'Attention & language'
  add(
    'tokens',
    'Token sequence',
    tokens() + times(5, (i) => text(String(i + 1), 14 + i * 20.4, 54, 11)),
    'NLP tokenizer tokenization subwords',
  )
  add(
    'tokenizer',
    'Tokenizer',
    rect(8, 16, 96, 23, pale, blue) + text('AUGCU', 56, 33, 16) + arrow(56, 41, 56, 60) + tokens(5, 65),
    'NLP sequence vocabulary split',
  )
  add(
    'embedding',
    'Token embeddings',
    tokens(5, 8) +
      times(
        5,
        (i) =>
          line('M' + (14 + i * 20.4) + ' 29v12', ink, 1.6) +
          grid(5, 2, 6 + i * 20.4, 43, 8.5, (a, b) => [shades[i], colors[i]][(a + b + i * a) % 2]),
      ),
    'word vector embedding lookup NLP',
  )
  add(
    'position',
    'Positional encoding',
    times(4, (i) =>
      line(
        'M' +
          Array.from({ length: 60 }, (_, j) =>
            [6 + j * 1.7, 19 + 21 * i + 8 * Math.sin(j * (i + 1) * 0.1)].join(' '),
          ).join('L'),
        colors[i],
        2.6,
      ),
    ),
    'sinusoidal position frequency',
  )
  add(
    'attention',
    'Self-attention',
    tokens(5, 70) +
      times(4, (i) =>
        line(
          'M14 69Q' + (25 + i * 10) + ' ' + (39 - i * 14) + ' ' + (35 + i * 20.4) + ' 69',
          colors[i],
          2.2 + i * 0.45,
        ),
      ),
    'self attention transformer token weights',
  )
  add(
    'cross',
    'Cross-attention',
    tokens(4, 7) +
      tokens(5, 72) +
      times(4, (i) =>
        times(5, (j) =>
          line(
            'M' + (16 + i * 25.5) + ' 28L' + (14 + j * 20.4) + ' 71',
            i === 1 ? purple : '#92a4bb',
            i === 1 ? 2.4 : 1,
          ),
        ),
      ),
    'cross attention queries keys',
  )
  add(
    'heads',
    'Multi-head attention',
    times(3, (i) => move(6 + 17 * i, 25 - i * 10, 0.66, tile(4, 0, 0, 16, colors[i]))) +
      line('M27 72V85H92M62 50V85') +
      arrow(89, 85, 106, 85),
    'MHA multihead attention',
  )
  for (const [id, title, fn] of [
    [
      'attnmap',
      'Attention map',
      (a, b) => [pale, lav, '#c7bbea', purple, '#6346a6'][(a * b + b + a * a) % 5],
    ],
    ['mask', 'Causal mask', (a, b) => (b > a ? '#e1e6f0' : purple)],
    ['pad', 'Padding mask', (a, b) => (b > 3 ? '#d8dfeb' : teal)],
    [
      'similarity',
      'Similarity matrix',
      (a, b) => ['#42387e', purple, '#c6b8eb', lav, pale, white][Math.abs(a - b)],
    ],
    ['sparse', 'Sparse attention', (a, b) => (a === b || !(b % 3) ? blue : pale)],
  ])
    add(id, title, matrix(fn), 'transformer attention heatmap weights')
  for (const [i, t] of ['Query', 'Key', 'Value'].entries())
    add(
      ['query', 'key', 'value'][i],
      t + ' projection',
      grid(5, 3, 14, 13, 15, (a, b) => [shades[i], colors[i]][(a + b) % 2]) +
        rect(57, 29, 44, 42, white, colors[i], 8) +
        text('QKV'[i], 79, 57, 25, colors[i]),
      'QKV transformer attention linear',
    )
  add(
    'prompt',
    'Text prompt',
    rect(8, 16, 96, 59, pale, blue, 12) +
      path('M23 70V88L44 70', pale, blue, 2) +
      line('M24 33H86M24 46H70M24 59H56', blue, 4),
    'chat language input text prompt',
  )
  add(
    'context',
    'Context window',
    times(7, (i) => rect(3 + i * 15, 38, 12, 23, i < 2 ? pale : mint, i < 2 ? blue : teal, 2)) +
      line('M34 30V20H105V30M34 69V79H105V69', purple, 3),
    'LLM token context length',
  )
  add(
    'retrieval',
    'Retrieval',
    tile(4, 9, 13, 15) + cir(72, 59, 20, white, teal, 4) + line('M86 74L101 89', teal, 7),
    'RAG retrieval augmented generation similarity search',
  )
  add(
    'vit',
    'Image patches',
    grid(3, 3, 11, 5, 25, (a, b) => shades[(a + b) % 3], 3) +
      tokens(6, 80).replaceAll('height="20"', 'height="14"'),
    'ViT vision transformer patch embedding',
  )
  topic = 'Data & tensors'
  add('tensor', 'Tensor', stack(4), 'rank 3D feature maps channel')
  add('maps', 'Feature maps', stack(4, teal, mint), 'CNN convolutional channels activation')
  add(
    'matrix',
    'Matrix',
    matrix((a, b) => [mint, teal, pale, blue][(a * a + 2 * b + a * b) % 4], 5),
    'array 2D',
  )
  add(
    'vector',
    'Feature vector',
    grid(1, 8, 4, 43, 13, (a, b) => colors[b % 5], 1.5),
    '1D latent vector',
  )
  add(
    'scalar',
    'Scalar',
    rect(31, 25, 50, 50, pale, blue, 9) + text('x', 56, 59, 30, blue),
    'number rank zero',
  )
  add(
    'batch',
    'Mini-batch',
    times(3, (i) => move(8 + i * 14, 28 - 10 * i, 0.71, tile(4, 0, 0, 23, colors[i]))),
    'batch dataset samples',
  )
  add(
    'table',
    'Data table',
    grid(5, 4, 9, 12, 16, (a, b) => (!a ? blue : !b ? mint : pale)) +
      grid(5, 2, 73, 12, 16, (a, b) => (!a ? purple : lav)),
    'tabular dataset features columns',
  )
  add(
    'database',
    'Dataset',
    times(3, (i) =>
      group(
        'translate(0 ' + i * 23 + ')',
        path('M16 16V35C16 50 96 50 96 35V16Z', shades[2 - i], ink, 2) +
          '<ellipse cx="56" cy="16" rx="40" ry="10" fill="' +
          shades[2 - i] +
          '" stroke="' +
          ink +
          '" stroke-width="2"/>',
      ),
    ),
    'storage database corpus training data',
  )
  add(
    'split',
    'Train validation test split',
    rect(6, 12, 100, 20, pale, blue) +
      times(
        3,
        (i) =>
          arrow(56, 36, 21 + 35 * i, 59) +
          rect(6 + 35 * i, 62, 30, 24, shades[i], colors[i]) +
          text(['Tr', 'V', 'Te'][i], 21 + 35 * i, 79, 12),
      ),
    'dataset partition evaluation',
  )
  add(
    'folds',
    'Cross-validation',
    grid(5, 5, 16, 10, 16, (a, b) => (a === b ? purple : mint), 2),
    'k fold CV split validation',
  )
  add(
    'missing',
    'Missing values',
    matrix((a, b) => ([7, 10, 16].includes(a * 5 + b) ? white : pale), 5) +
      text('?', 56, 40, 14, coral) +
      text('?', 25, 56, 14, coral) +
      text('?', 41, 72, 14, coral),
    'imputation NaN',
  )
  add(
    'noise',
    'Noise',
    matrix(
      (a, b) => [ink, blue, lav, white, teal, pale][(a * 7 + b * 11 + a * b * b + Math.floor(b / 3)) % 6],
      12,
    ),
    'random gaussian diffusion',
  )
  add(
    'image',
    'Image input',
    rect(8, 13, 96, 74, pale, blue, 7) +
      cir(77, 34, 10, gold) +
      path('M12 77L38 39L60 66L73 50L99 77Z', teal),
    'computer vision picture pixels',
  )
  add(
    'rgb',
    'RGB channels',
    times(3, (i) =>
      rect(9 + i * 18, 33 - i * 13, 57, 54, shades[[3, 1, 0][i]], colors[[3, 1, 0][i]], 5, 2.4),
    ),
    'image red green blue channels',
  )
  add(
    'segmentation',
    'Segmentation mask',
    rect(12, 9, 88, 82, lav, purple, 7) +
      path('M14 19Q41 58 57 34T98 55V83Q98 89 92 89H18Q14 89 14 84Z', teal) +
      cir(41, 58, 18, gold),
    'mask pixel classification',
  )
  add(
    'bbox',
    'Object detection',
    rect(7, 12, 98, 76, pale, blue) +
      cir(37, 39, 14, gold) +
      cir(75, 61, 17, teal) +
      rect(19, 22, 36, 35, 'none', coral, 1, 3) +
      rect(53, 40, 44, 42, 'none', purple, 1, 3),
    'bounding boxes YOLO',
  )
  add(
    'audio',
    'Waveform',
    times(19, (i) => {
      const h = 5 + 33 * Math.abs(Math.sin(0.56 * i) * Math.cos(0.17 * i))
      return line('M' + (7 + i * 5.4) + ' ' + (50 - h) + 'v' + 2 * h, colors[Math.floor(i / 5)], 3)
    }),
    'audio speech signal time series',
  )
  add(
    'sequence',
    'Sequence data',
    times(4, (i) => grid(1, 8 - i, 10, 16 + i * 19, 12, (a, b) => colors[(i + b) % 4])),
    'variable length padding DNA protein',
  )
  add(
    'onehot',
    'One-hot encoding',
    matrix((a, b) => ([2, 0, 3, 1, 4][a] === b ? teal : pale), 5),
    'categorical binary labels',
  )
  add(
    'graphdata',
    'Graph input',
    dotGraph(
      [
        [18, 53],
        [51, 17],
        [94, 39],
        [74, 82],
        [39, 75],
      ],
      [
        [0, 1],
        [0, 4],
        [1, 2],
        [1, 4],
        [2, 3],
        [3, 4],
      ],
      2,
    ),
    'node edge graph data',
  )
  topic = 'Layers & operators'
  add('dense', 'Dense layer', nodes([4, 5]), 'fully connected linear weights')
  add(
    'dropout',
    'Dropout',
    nodes([3, 5, 3], (i, j, k) => (i === 1 ? !(j % 2) : !(k % 2))) +
      line('M50 25L62 37M50 37L62 25M50 63L62 75M50 75L62 63', coral, 3),
    'regularization neural network',
  )
  add(
    'conv',
    'Convolution',
    tile(5, 9, 16, 13) +
      rect(22, 29, 39, 39, 'none', coral, 1, 3) +
      line('M61 29L91 42M61 68L91 58', coral, 1.8) +
      rect(90, 41, 16, 18, '#ffe2dc', coral),
    'kernel sliding window conv2d',
  )
  add(
    'kernel',
    'Convolution kernel',
    matrix((a, b) => (a === 1 && b === 1 ? purple : lav), 3) + text('1', 56, 56, 17, white),
    'filter 3x3 CNN',
  )
  for (const [id, title, sign] of [
    ['maxpool', 'Max pooling', 'max'],
    ['avgpool', 'Average pooling', 'avg'],
    ['upsample', 'Upsampling', '2×'],
    ['stride', 'Strided convolution', 's2'],
  ]) {
    const up = id === 'upsample'
    add(
      id,
      title,
      move(5, up ? 35 : 22, 1, tile(up ? 2 : 4, 0, 0, 13)) +
        move(up ? 54 : 79, up ? 22 : 35, 1, tile(up ? 4 : 2, 0, 0, 13, teal)) +
        arrow(up ? 35 : 60, 48, up ? 49 : 74, 48) +
        text(sign, 56, 92, 14),
      'pool downsample scale',
    )
  }
  add(
    'flatten',
    'Flatten',
    tile(4, 9, 18, 14) + arrow(70, 46, 87, 46) + grid(8, 1, 92, 9, 10, (a) => colors[a % 4]),
    'reshape vector',
  )
  add(
    'concat',
    'Concatenate',
    tokens(4, 12) + tokens(4, 65) + line('M15 34V49H98V34M55 49V63', purple, 3) + text('∥', 56, 45, 17),
    'concat merge channels',
  )
  add(
    'norm',
    'Layer normalization',
    axes +
      line('M17 81Q24 77 36 42T60 44T101 81', purple, 3) +
      line('M17 81C44 81 53 71 60 33S76 79 102 81', teal, 3),
    'LayerNorm normalization distribution',
  )
  add(
    'batchnorm',
    'Batch normalization',
    grid(5, 5, 16, 10, 16, (a, b) => shades[b]) + rect(48, 9, 15, 81, 'none', purple, 2, 3),
    'batchnorm BN',
  )
  add(
    'depthwise',
    'Depthwise convolution',
    times(
      3,
      (i) =>
        rect(6, 12 + i * 28, 37, 17, shades[i], colors[i]) +
        arrow(46, 21 + i * 28, 70, 21 + i * 28, colors[i]) +
        rect(73, 12 + i * 28, 31, 17, shades[i], colors[i]),
    ),
    'separable convolution',
  )
  add(
    'skip',
    'Skip connection',
    rect(21, 51, 65, 28, pale, blue) + line('M4 64H21M87 64H105M9 64V23H99V39') + arrow(99, 38, 99, 59),
    'residual connection bypass',
  )
  for (const [id, label, mark, tag] of [
    ['sum', 'Elementwise sum', '+', 'add residual'],
    ['product', 'Elementwise product', '×', 'multiply Hadamard'],
    ['matmul', 'Matrix product', 'AB', 'matrix multiplication matmul'],
    ['dot', 'Dot product', 'a·b', 'scalar'],
    ['sigma', 'Summation', 'Σ', 'sum reduce'],
    ['mean', 'Mean', 'μ', 'average aggregate'],
    ['std', 'Standard deviation', 'σ', 'variance'],
    ['gradient', 'Gradient', '∇', 'gradient descent'],
    ['transpose', 'Transpose', 'Aᵀ', 'matrix'],
    ['softmax', 'Softmax', 'σ(z)', 'probabilities logits'],
    ['bias', 'Bias', '+ b', 'bias additive'],
    ['argmax', 'Argmax', 'max', 'decision output'],
    ['loss', 'Loss function', 'ℒ', 'objective cost'],
    ['weights', 'Weights', 'W', 'parameter matrix'],
    ['rescale', 'Scaling', '÷', 'scale divide'],
    ['latent', 'Latent variable', 'z', 'hidden state vector'],
  ]) {
    const idx = ['sum', 'product', 'dot', 'mean', 'std', 'argmax'].includes(id)
      ? 1
      : ['bias', 'gradient', 'loss', 'latent'].includes(id)
        ? 2
        : 0
    add(
      id,
      label,
      cir(56, 50, 37, shades[idx], colors[idx], 3) +
        text(mark, 56, mark.length > 1 ? 58 : 62, mark.length > 1 ? 25 : 38, colors[idx]),
      tag,
    )
  }
  topic = 'Activations'
  for (const [id, name, f] of [
    ['relu', 'ReLU', (x) => Math.max(0, x)],
    ['leaky', 'Leaky ReLU', (x) => Math.max(0.24 * x, x)],
    ['sigmoid', 'Sigmoid', (x) => 2 / (1 + Math.exp(-2 * x))],
    ['tanh', 'Tanh', (x) => 1.5 * Math.tanh(x)],
    ['gelu', 'GELU', (x) => 0.5 * x * (1 + Math.tanh(0.797885 * (x + 0.044715 * x ** 3)))],
    ['swish', 'SiLU', (x) => x / (1 + Math.exp(-x))],
    ['softplus', 'Softplus', (x) => Math.log(1 + Math.exp(x))],
    ['elu', 'ELU', (x) => (x >= 0 ? x : Math.expm1(x))],
    ['step', 'Step function', (x) => (x < 0 ? 0 : 1.75)],
    ['rbf', 'Gaussian RBF', (x) => 2 * Math.exp(-x * x)],
    ['linear', 'Linear activation', (x) => 0.8 * x],
    ['softsign', 'Softsign', (x) => (2 * x) / (1 + Math.abs(x))],
  ]) {
    const sy = ['sigmoid', 'step', 'rbf', 'softplus', 'relu'].includes(id) ? 77 : 55
    add(
      id,
      name,
      line('M7 ' + sy + 'H105M56 8V93', '#8494b3', 2) +
        line(
          'M' +
            Array.from({ length: 73 }, (_, i) => [
              8 + (i * 4) / 3,
              +(sy - f((i - 36) / 12) * (sy === 77 ? 20 : 14)).toFixed(2),
            ]).join('L'),
          purple,
          4.2,
        ),
      'activation function ' + (id === 'swish' ? 'swish' : ''),
    )
  }
  topic = 'Training & evaluation'
  add(
    'training',
    'Training loss',
    curve('M19 15C24 46 36 71 99 78') + line('M19 19Q43 73 99 56', coral, 3.3),
    'train validation learning curve epochs',
  )
  add(
    'roc',
    'ROC curve',
    curve('M14 85Q16 18 98 12', teal) + line('M15 84L99 13', '#9aacc6', 1.8),
    'receiver operating characteristic AUROC AUC',
  )
  add('pr', 'Precision–recall', curve('M14 14C78 14 92 25 99 79', purple), 'PR AUPRC')
  add(
    'confusion',
    'Confusion matrix',
    matrix((a, b) => (a === b ? blue : Math.abs(a - b) === 1 ? mint : pale), 4),
    'classification TP FP',
  )
  add(
    'heatmap',
    'Heatmap',
    matrix((a, b) => [purple, lav, teal, mint, blue, pale, coral][(a * a + b * 2 + a * b) % 7], 8),
    'heat map chart',
  )
  add('bars', 'Bar chart', axes + bars([36, 66, 21, 48, 56], colors), 'bar plot comparison')
  add(
    'histogram',
    'Histogram',
    axes + bars([5, 12, 30, 51, 69, 55, 26, 10, 4], teal),
    'distribution frequency',
  )
  add(
    'probability',
    'Class probabilities',
    axes + bars([6, 13, 62, 12], [blue, blue, coral, blue]),
    'softmax logits output scores',
  )
  add(
    'calibration',
    'Calibration',
    curve('M15 84L98 14', '#9aacc6') + line('M16 82L36 74L55 52L77 44L98 18', purple, 3.6),
    'reliability diagram',
  )
  add(
    'regression',
    'Linear regression',
    curve('M19 73L98 18', coral) +
      times(12, (i) => cir(22 + i * 6.5, 72 - 4.4 * i + 9 * Math.sin(i * 2), 3.7, blue)),
    'prediction scatter fit',
  )
  add(
    'scatter',
    'Scatter plot',
    axes +
      times(28, (i) =>
        cir(22 + i * 2.7, 50 - 19 * Math.sin(i * 4.1) + 12 * Math.cos(i), 3.4, colors[i % 2]),
      ),
    'correlation chart',
  )
  const clusters = times(3, (j) =>
    times(11, (i) =>
      cir(
        [32, 76, 53][j] + 14 * Math.cos(i * 2.3) * (0.5 + i / 18),
        [26, 45, 74][j] + 13 * Math.sin(i * 2.3),
        3.6,
        colors[j],
      ),
    ),
  )
  add(
    'clusters',
    'Embedding clusters',
    clusters,
    'UMAP t-SNE tsne latent space k-means dimensionality reduction',
  )
  add(
    'pca',
    'Principal components',
    clusters + arrow(55, 51, 99, 69) + arrow(55, 51, 71, 12),
    'PCA projection',
  )
  add(
    'distribution',
    'Normal distribution',
    axes + path('M15 85C45 85 34 15 56 15S69 85 101 85Z', mint, teal, 3),
    'probability gaussian',
  )
  add(
    'optimization',
    'Gradient descent',
    curve('M17 19Q59 142 101 19', purple) +
      times(4, (i) => cir([20, 34, 44, 55][i], [28, 59, 73, 80][i], 4, coral)),
    'optimization learning rate minimum',
  )
  add(
    'backprop',
    'Backpropagation',
    move(0, 20, 0.89, nodes([2, 3, 2])) + arrow(99, 13, 14, 13, coral),
    'backward gradients',
  )
  add(
    'finetune',
    'Fine-tuning',
    times(
      3,
      (i) =>
        rect(8, 13 + i * 27, 96, 19, i === 1 ? lav : pale, i === 1 ? purple : blue) +
        cir(30 + 25 * i, 22 + i * 27, 6, i === 1 ? purple : blue),
    ),
    'hyperparameters optimizer settings sliders LoRA',
  )
  add(
    'frozen',
    'Frozen weights',
    line('M37 45V31A19 19 0 0 1 75 31V45', ink, 6) +
      rect(22, 42, 68, 46, pale, blue, 9, 3) +
      cir(56, 60, 6, blue) +
      line('M56 61V72', blue, 5),
    'lock freeze transfer learning',
  )
  add(
    'target',
    'Target label',
    times(4, (i) => cir(56, 50, 42 - i * 11, i % 2 ? white : coral)),
    'ground truth goal supervision',
  )
  add(
    'checkpoint',
    'Model checkpoint',
    rect(15, 9, 82, 82, lav, purple, 7) +
      rect(32, 10, 46, 25, white, purple) +
      rect(31, 51, 50, 39, white, purple) +
      line('M41 63H70M41 75H65', purple, 3),
    'save parameters disk',
  )
  topic = 'Compute & deployment'
  const chip = (label, c = blue, bg = pale) =>
    times(4, (i) =>
      group(
        'rotate(' + i * 90 + ' 56 50)',
        times(5, (j) => line('M' + (34 + 11 * j) + ' 6V16', ink, 3.7)),
      ),
    ) +
    rect(21, 15, 70, 70, bg, c, 9, 3) +
    rect(29, 23, 54, 54, white, c, 5) +
    text(label, 56, 56, 17, c)
  for (const name of ['GPU', 'CPU', 'TPU', 'NPU'])
    add(
      name.toLowerCase(),
      name,
      chip(name, name === 'CPU' ? teal : blue),
      'hardware processor compute accelerator',
    )
  add(
    'cluster',
    'Compute cluster',
    times(4, (i) => move(2 + (i % 2) * 52, 2 + Math.floor(i / 2) * 49, 0.48, chip('GPU'))),
    'distributed training GPUs',
  )
  add(
    'server',
    'Model server',
    times(
      3,
      (i) =>
        rect(12, 9 + i * 29, 88, 23, pale, ink, 4) +
        cir(25, 21 + i * 29, 4, teal) +
        line('M44 ' + (21 + i * 29) + 'h42', blue, 4),
    ),
    'inference deployment serving',
  )
  add(
    'cloud',
    'Cloud compute',
    path('M24 79C1 79 1 44 24 42C22 14 63 8 73 34C109 24 117 79 87 79Z', pale, blue, 3) +
      arrow(56, 70, 56, 38, blue),
    'cloud deployment upload',
  )
  add(
    'code',
    'Source code',
    rect(6, 14, 100, 72, pale, ink, 6) +
      line('M7 30H104M36 45L21 57L36 69M77 45L92 57L77 69M62 39L51 75', ink, 3) +
      times(3, (i) => cir(17 + i * 10, 22, 3, colors[i])),
    'script notebook terminal programming',
  )
  add(
    'api',
    'Model API',
    rect(18, 27, 76, 46, mint, teal, 8) +
      text('API', 56, 57, 22, teal) +
      arrow(4, 19, 76, 19) +
      arrow(108, 81, 36, 81),
    'endpoint request response',
  )
  add(
    'device',
    'Edge device',
    rect(28, 6, 56, 88, pale, ink, 9, 3) +
      rect(35, 17, 42, 59, white, blue, 3) +
      move(37, 30, 0.33, nodes([2, 3, 2])) +
      cir(56, 85, 4, blue),
    'mobile phone inference deployment',
  )
  add(
    'pipeline',
    'Pipeline',
    times(3, (i) => rect(4 + 40 * i, 36, 24, 28, shades[i], colors[i], 6)) +
      arrow(29, 50, 43, 50) +
      arrow(69, 50, 83, 50),
    'workflow DAG stages',
  )
  add(
    'monitor',
    'Monitoring',
    rect(7, 11, 98, 63, pale, ink, 7, 3) +
      line('M18 45H37L45 26L57 62L69 38L76 45H95', teal, 4) +
      line('M56 75V88M35 89H77', ink, 4),
    'dashboard metrics drift',
  )
  add(
    'edge',
    'Edge list',
    times(
      3,
      (i) =>
        cir(19, 20 + 30 * i, 8, shades[i], colors[i], 2) +
        arrow(31, 20 + 30 * i, 80, 20 + 30 * i) +
        cir(92, 20 + 30 * i, 8, shades[2 - i], colors[2 - i], 2),
    ),
    'graph directed edge',
  )
  add(
    'ensemble',
    'Ensemble',
    times(3, (i) => rect(9, 8 + 31 * i, 34, 22, shades[i], colors[i]) + arrow(46, 19 + i * 31, 81, 50)) +
      cir(94, 50, 12, lav, purple, 2) +
      text('Σ', 94, 55, 14),
    'aggregation voting',
  )
  // Reusable motifs for the parts of an architecture, independent of any paper's layout.
  const mini = (key, x = 0, y = 0, s = 1) =>
    move(
      x,
      y,
      s,
      decodeURIComponent(art['ml_' + key].split(',').slice(1).join(',')).replace(
        /^<svg[^>]*>|<\/svg>$/g,
        '',
      ),
    )
  const pair = (a, b) => mini(a, 0, 30, 0.4) + arrow(45, 50, 67, 50) + mini(b, 67, 30, 0.4)
  const badge = (body, mark, c = purple) =>
    body + rect(60, 64, 48, 29, white, c, 7, 2.4) + text(mark, 84, 84, Math.min(17, 63 / mark.length), c)
  const sequence = (marks) =>
    marks
      .map(
        (k, i) =>
          rect(
            5 + (i * 102) / marks.length,
            34,
            102 / marks.length - 3,
            32,
            shades[i % 5],
            colors[i % 5],
            5,
          ) +
          text(
            k,
            5 + ((i + 0.5) * 102) / marks.length - 1,
            55,
            Math.min(15, (100 / marks.length / k.length) * 1.35),
          ),
      )
      .join('')
  const stages = (list, col = 0) =>
    list
      .map((s, i) => {
        const h = 84 / list.length
        return (
          rect(12, 9 + i * h, 88, h - 5, shades[(i + col) % 5], colors[(i + col) % 5], 4, 1.8) +
          text(s, 56, 9 + i * h + (h - 5) / 2 + 4, Math.min(13, 126 / s.length))
        )
      })
      .join('')
  const symbol = (s, i = 0) =>
    rect(9, 22, 94, 56, shades[i], colors[i], 13, 3) +
    text(s, 56, 58, Math.min(25, 138 / s.length), colors[i])
  topic = 'Vision & feature maps'
  for (const [id, title, n, side] of [
    ['plane', 'Single feature plane', 1, 54],
    ['pairmap', 'Paired channels', 2, 48],
    ['volume', 'Feature volume', 5, 42],
    ['bottleneck', 'Bottleneck features', 7, 25],
  ]) {
    add(
      id,
      title,
      times(n, (i) =>
        group(
          'translate(' +
            (56 - side / 2 - (n - 1) * 4 + i * 8) +
            ' ' +
            (50 - side * 0.64 + (n - 1) * 2 - i * 4) +
            ')',
          path(
            'M0 10L' + side + ' 0v' + side * 1.2 + 'l-' + side + ' 10Z',
            i === n - 1 ? mint : pale,
            ink,
            1.8,
          ),
        ),
      ),
      'feature maps stack tensor U-Net channel',
    )
  }
  add(
    'pyramid',
    'Feature pyramid',
    times(4, (i) => rect(9 + i * 11, 74 - i * 21, 94 - i * 22, 16, shades[i], colors[i], 2, 2)),
    'FPN multi scale',
  )
  add('patchprojection', 'Patch projection', pair('vit', 'embedding'), 'ViT linear projection')
  add('patchmerge', 'Patch merging', pair('vit', 'avgpool'), 'Swin transformer')
  add(
    'maskedpatch',
    'Masked patches',
    matrix((a, b) => ((a + b * b) % 3 ? '#e3e7ed' : teal), 5),
    'MAE masked autoencoder',
  )
  add(
    'shiftwindow',
    'Shifted windows',
    matrix((a, b) => [mint, pale, lav, '#ffe2dc'][(a < 3 ? 0 : 1) + (b < 3 ? 0 : 2)]) +
      rect(30, 24, 39, 39, 'none', purple, 1, 3),
    'Swin local attention',
  )
  add(
    'window',
    'Window attention',
    matrix((a, b) => (a < 3 && b < 3 ? purple : lav)) + rect(16, 10, 40, 40, 'none', ink, 2),
    'Swin',
  )
  add('patchify', 'Patch extraction', pair('image', 'vit'), 'ViT image split')
  add('pixelshuffle', 'Pixel shuffle', pair('tensor', 'matrix'), 'subpixel channels depth to space')
  add(
    'bilinear',
    'Bilinear interpolation',
    matrix(
      (a, b) => ['#efdffe', '#d5d9fa', '#b0d1ef', '#7ec0dc', '#4aa0d0', '#2370a1'][Math.round((a + b) / 2)],
    ),
    'resize upsample',
  )
  add(
    'padding',
    'Zero padding',
    matrix((a, b) => (a * b === 0 || a === 5 || b === 5 ? pale : teal)),
    'padded convolution',
  )
  add(
    'dilated',
    'Dilated convolution',
    matrix((a, b) => (a % 2 || b % 2 ? pale : purple), 5),
    'atrous dilation',
  )
  add(
    'pointwise',
    'Pointwise convolution',
    matrix((a, b) => (a === 2 && b === 2 ? coral : pale), 5) + text('1', 56, 55, 12, white),
    '1x1 conv',
  )
  add(
    'receptive',
    'Receptive field',
    tile(6, 7, 9, 10) +
      rect(16, 17, 42, 42, 'none', coral, 1, 2.5) +
      line('M16 59L89 83L57 18', coral, 2) +
      cir(89, 83, 8, coral),
    'CNN field of view',
  )
  add(
    'roi',
    'Region of interest',
    mini('image') + rect(19, 31, 34, 34, 'none', coral, 2, 3),
    'RoI align crop',
  )
  add(
    'saliency',
    'Saliency map',
    matrix(
      (a, b) =>
        ['#de493e', '#f38846', '#f7ca55', '#acd8cb', '#739ad4', '#3d5d91'][
          Math.min(5, Math.round(Math.hypot(a - 3, b - 4)))
        ],
      9,
    ),
    'Grad-CAM attribution',
  )
  add('globalpool', 'Global average pooling', pair('maps', 'vector'), 'GAP pooling')
  add('pixelwise', 'Pixel classifier', pair('maps', 'segmentation'), 'segmentation head')
  add('downconv', 'Down-convolution', pair('volume', 'bottleneck'), 'downsample contracting')
  add('upconv', 'Up-convolution', pair('bottleneck', 'volume'), 'transposed convolution deconvolution')
  add('detectionhead', 'Detection head', pair('maps', 'bbox'), 'DETR YOLO anchors')
  add(
    'aug',
    'Image augmentation',
    move(0, 8, 0.74, group('rotate(-10 56 50)', mini('image'))) +
      move(33, 27, 0.67, group('rotate(10 56 50)', mini('image'))),
    'crop rotate views',
  )
  add(
    'lightnoise',
    'Light image noise',
    mini('image') +
      times(64, (i) =>
        rect(
          12 + ((i * 17 + i * i * 3) % 87),
          17 + ((i * 19 + i * i * 7) % 65),
          3,
          3,
          [purple, white, blue, ink, coral][i % 5],
          'none',
          0,
        ),
      ),
    'noising diffusion perturbation',
  )
  add('cropview', 'Random crop', mini('image') + line('M27 8V68H107M6 29H83V92', ink, 4), 'augmentation')
  add(
    'mixup',
    'Mixup',
    mini('image', 0, 2, 0.43) +
      mini('rgb', 63, 2, 0.43) +
      text('+', 55, 29, 18) +
      arrow(56, 38, 56, 52) +
      mini('image', 31, 52, 0.45).replaceAll(teal, purple).replaceAll(pale, mint),
    'data augmentation',
  )
  add(
    'cutmix',
    'CutMix',
    mini('image') + grid(4, 4, 50, 22, 10, (a, b) => [lav, purple][(a + b) % 2]),
    'data augmentation patch',
  )
  add(
    'flipview',
    'Horizontal flip',
    mini('image', 1, 20, 0.46) +
      group('translate(111 20) scale(-.46 .46)', mini('image')) +
      arrow(23, 78, 87, 78),
    'augmentation mirror',
  )
  topic = 'Graphs & molecules'
  const six = Array.from({ length: 6 }, (_, i) => [
    56 + 38 * Math.cos((i * Math.PI) / 3),
    50 + 38 * Math.sin((i * Math.PI) / 3),
  ])
  const cycle = six.map((_, i) => [i, (i + 1) % 6])
  add('cycle', 'Cycle graph', dotGraph(six, cycle), 'ring topology')
  add(
    'clique',
    'Complete graph',
    dotGraph(
      six,
      six.flatMap((_, i) => six.slice(i + 1).map((_, j) => [i, i + j + 1])),
    ),
    'clique fully connected graph',
  )
  add(
    'star',
    'Star graph',
    dotGraph(
      [...six, [56, 50]],
      six.map((_, i) => [i, 6]),
      6,
    ),
    'hub star neighborhood',
  )
  add('bipartite', 'Bipartite graph', nodes([3, 4]), 'two sets heterogeneous')
  add(
    'directed',
    'Directed graph',
    times(4, (i) =>
      group(
        'rotate(' + 90 * i + ' 56 50)',
        cir(29, 23, 8, shades[i], colors[i], 2) + arrow(39, 23, 72, 23),
      ),
    ),
    'digraph',
  )
  add(
    'adjacency',
    'Adjacency matrix',
    matrix((i, j) => ([1, 5].includes(Math.abs(i - j)) ? blue : pale)),
    'graph edges A',
  )
  add(
    'diagonal',
    'Degree matrix',
    matrix((i, j) => (i === j ? teal : mint)),
    'diagonal D',
  )
  add(
    'laplacian',
    'Graph Laplacian',
    matrix((i, j) => (i === j ? purple : [1, 5].includes(Math.abs(i - j)) ? coral : pale)),
    'spectral GCN',
  )
  add(
    'selfloop',
    'Self-loop',
    cir(56, 60, 21, mint, teal, 3) + line('M42 43C15 -6 99 -5 76 35', ink, 3) + arrow(78, 31, 71, 42),
    'node identity',
  )
  add(
    'broadcast',
    'Broadcast messages',
    times(6, (i) =>
      group('rotate(' + 60 * i + ' 56 50)', arrow(67, 50, 87, 50, teal) + cir(96, 50, 6, mint, teal, 2)),
    ) + cir(56, 50, 10, coral),
    'graph message passing send',
  )
  add(
    'aggregate',
    'Aggregate neighbors',
    times(6, (i) =>
      group('rotate(' + 60 * i + ' 56 50)', arrow(88, 50, 67, 50, purple) + cir(96, 50, 6, lav, purple, 2)),
    ) +
      cir(56, 50, 10, mint, teal, 2) +
      text('Σ', 56, 55, 14),
    'GraphSAGE message passing aggregation',
  )
  add('readout', 'Graph readout', pair('gnn', 'vector'), 'global graph pooling')
  add('nodefeatures', 'Node features', pair('graphdata', 'matrix'), 'graph attributes')
  add(
    'edgefeatures',
    'Edge features',
    line('M17 53H93', ink, 3) +
      cir(15, 53, 10, mint, teal, 2) +
      cir(95, 53, 10, pale, blue, 2) +
      grid(1, 4, 30, 46, 13, (a, b) => colors[b]),
    'edge embedding bond features',
  )
  add(
    'gat',
    'Graph attention',
    times(5, (i) =>
      group(
        'rotate(' + 72 * i + ' 56 50)',
        line('M56 50H93', colors[i], i + 1.6) + cir(94, 50, 7, shades[i], colors[i], 2),
      ),
    ) + cir(56, 50, 11, ink),
    'GAT attention coefficients',
  )
  add(
    'link',
    'Link prediction',
    dotGraph(six, cycle.slice(1)) +
      '<path d="M92 56L79 77" stroke="#e6796b" stroke-dasharray="4 3" stroke-width="3"/>' +
      text('?', 56, 57, 25),
    'predict missing edge',
  )
  add(
    'subgraph',
    'Subgraph sampling',
    graph + cir(33, 32, 27, 'none', coral, 3),
    'neighborhood sampling GraphSAGE',
  )
  add('poolgraph', 'Graph coarsening', pair('clique', 'graphdata'), 'graph pooling hierarchical clustering')
  add(
    'molecule',
    'Molecular graph',
    line('M24 28L55 13L86 29V65L55 83L24 65ZM55 13L55 5M86 29L102 19', ink, 3) +
      [
        [24, 28],
        [55, 13],
        [86, 29],
        [86, 65],
        [55, 83],
        [24, 65],
        [102, 19],
      ]
        .map(([x, y], i) => cir(x, y, 7, [ink, blue, ink, ink, coral, ink, coral][i]))
        .join(''),
    'cheminformatics atom bond',
  )
  add(
    'contact',
    'Contact map',
    matrix((i, j) => (i === j ? ink : Math.abs(i - j) < 2 || (i * j) % 7 === 3 ? teal : pale), 10),
    'protein residue pair matrix',
  )
  add(
    'distance',
    'Distance matrix',
    matrix(
      (i, j) =>
        ['#265893', '#619eda', '#a3ccdd', '#e4f0f7', '#fce0b1', '#f6ad77', '#e06e57'][Math.abs(i - j)],
      7,
    ),
    'pairwise distances',
  )
  add(
    'msa',
    'Sequence alignment',
    times(5, (i) =>
      times(8, (j) =>
        rect(
          5 + j * 13,
          14 + i * 15,
          11,
          13,
          j === 3 || j === 6 ? teal : (i + j) % 5 ? shades[(i + j) % 4] : white,
          'none',
          2,
        ),
      ),
    ),
    'MSA multiple sequence alignment',
  )
  add(
    'coords',
    '3D point cloud',
    times(29, (i) =>
      cir(55 + Math.sin(i * 1.3) * (16 + i), 50 + Math.cos(i * 0.9) * 32, 2 + (i % 4), colors[i % 3]),
    ),
    'coordinates geometric equivariant',
  )
  add(
    'neighbors',
    'Nearest neighbors',
    clusters + cir(32, 26, 21, 'none', ink, 2) + cir(32, 26, 4, coral),
    'kNN radius search',
  )
  topic = 'Transformers & generation'
  for (const [id, label, mark, tag] of [
    ['cls', 'Class token', '[CLS]', 'BERT ViT pooling'],
    ['sep', 'Separator token', '[SEP]', 'BERT sentence boundary'],
    ['masktoken', 'Mask token', '[MASK]', 'masked language modeling'],
    ['bos', 'Start token', 'BOS', 'decoder beginning sequence'],
    ['eos', 'End token', 'EOS', 'stop sequence'],
    ['padtoken', 'Padding token', 'PAD', 'batch'],
    ['unk', 'Unknown token', 'UNK', 'vocabulary'],
    ['patchtoken', 'Patch token', 'P₁', 'vision'],
    ['contexttoken', 'Context token', 'CTX', 'prompt'],
  ])
    add(id, label, symbol(mark, 2), tag)
  add(
    'qkv',
    'Q K V projections',
    times(
      3,
      (i) =>
        rect(6 + i * 35, 14, 29, 39, shades[i], colors[i]) +
        text('QKV'[i], 20 + i * 35, 40, 16) +
        arrow(55, 83, 20 + i * 35, 56),
    ),
    'query key value attention',
  )
  add('qk', 'Attention scores', symbol('QKᵀ', 0), 'scaled dot product attention query key')
  add(
    'scale',
    'Attention scaling',
    rect(9, 22, 94, 56, mint, teal, 13, 3) + text('1/√d', 56, 57, 18, teal),
    'scaled dot product attention',
  )
  add('weighted', 'Weighted values', symbol('AV', 2), 'attention values')
  add(
    'rotary',
    'Rotary position',
    cir(50, 53, 34, pale, blue, 2) +
      arrow(50, 53, 88, 24, teal) +
      arrow(50, 53, 78, 73, purple) +
      line('M66 41Q80 52 67 65', gold, 3),
    'RoPE embeddings',
  )
  add(
    'kv',
    'KV cache',
    times(3, (i) => rect(10 + i * 7, 10 + i * 7, 74, 60, pale, blue)) +
      grid(2, 4, 32, 35, 15, (a, b) => (a ? mint : lav)) +
      text('K', 61, 47, 12) +
      text('V', 61, 62, 12),
    'key value decoder cache',
  )
  add(
    'gqa',
    'Grouped-query attention',
    times(
      2,
      (i) =>
        rect(11 + 50 * i, 9, 39, 21, mint, teal) +
        text('KV', 31 + i * 50, 24, 12) +
        times(
          3,
          (j) =>
            line('M' + (31 + 50 * i) + ' 31L' + (15 + 50 * i + j * 16) + ' 68', ink, 1.6) +
            cir(15 + 50 * i + j * 16, 75, 7, lav, purple, 2),
        ),
    ),
    'GQA transformer',
  )
  add(
    'mqa',
    'Multi-query attention',
    rect(34, 9, 44, 21, mint, teal) +
      text('KV', 56, 24, 13) +
      times(5, (i) => arrow(56, 32, 16 + i * 20, 64) + cir(16 + i * 20, 75, 7, pale, blue, 2)),
    'MQA transformer',
  )
  add(
    'localmask',
    'Sliding window mask',
    matrix((a, b) => (a >= b && a - b < 3 ? teal : pale), 8),
    'local attention causal',
  )
  add(
    'alibi',
    'Linear attention bias',
    matrix((a, b) => (b > a ? pale : [purple, '#a180cf', '#bfa9df', '#cfc0e7', '#ded5f2', lav][a - b])),
    'ALiBi relative position',
  )
  add(
    'blockmask',
    'Block sparse mask',
    matrix((i, j) => (Math.floor(i / 2) === Math.floor(j / 2) ? blue : pale), 8),
    'block diagonal attention',
  )
  add('prefix', 'Prefix tokens', sequence(['P', 'P', 'x', 'y']), 'prefix tuning soft prompt')
  add(
    'next',
    'Next token',
    sequence(['A', 'B', 'C', '?']) + arrow(24, 22, 93, 22, purple),
    'autoregressive prediction',
  )
  add(
    'beam',
    'Beam search',
    nodes([1, 3, 4, 2], (i, j, k) => i === 1 || (i === 2 && k === j % 3) || (i === 3 && k === j)) +
      line('M12 50L41 23L71 36L100 64', coral, 3),
    'decoding tree pruning',
  )
  add(
    'topk',
    'Top-k selection',
    axes +
      bars([72, 60, 42, 22, 12, 8], [purple, purple, purple, pale, pale, pale]) +
      line('M12 53H101', coral, 2),
    'sampling',
  )
  add(
    'temperature',
    'Temperature',
    axes + line('M15 83C35 83 48 78 54 28S66 81 100 82', purple, 3) + line('M15 83Q55 13 100 83', teal, 3),
    'sampling logits',
  )
  add(
    'router',
    'Expert router',
    times(
      4,
      (i) =>
        line('M56 30L' + (17 + i * 26) + ' 65', i % 2 ? pale : teal, 3) +
        rect(6 + i * 26, 65, 21, 21, i % 2 ? pale : mint, i % 2 ? blue : teal),
    ) +
      rect(29, 9, 54, 23, lav, purple) +
      text('Top k', 56, 25, 13),
    'MoE gate sparse mixture',
  )
  add(
    'lora',
    'Low-rank adapter',
    rect(7, 24, 39, 52, pale, blue) +
      text('W', 26, 55, 16) +
      path('M60 75L72 52H87L101 75Z', mint, teal, 2) +
      path('M60 24L72 47H87L101 24Z', lav, purple, 2) +
      line('M26 23V10H81V23M26 77V90H81V77', ink, 2),
    'LoRA PEFT adapter frozen',
  )
  add(
    'adapter',
    'Bottleneck adapter',
    stages(['Up projection', 'Activation', 'Down projection']),
    'parameter efficient fine-tuning',
  )
  add(
    'ssm',
    'State space model',
    sequence(['h₁', 'h₂', 'h₃']) +
      times(3, (i) => arrow(20 + i * 34, 91, 20 + i * 34, 69) + arrow(20 + i * 34, 31, 20 + i * 34, 9)),
    'SSM Mamba recurrent state',
  )
  add(
    'mamba',
    'Selective state space',
    stages(['SSM', 'SiLU', 'Conv1D'], 1) + line('M8 87H3V10H9', purple, 2),
    'Mamba selective scan',
  )
  add('swi', 'SwiGLU', stages(['Gate × value', 'SiLU', 'Linear'], 2), 'gated feed forward')
  add('ffn', 'Feed-forward block', stages(['Linear', 'GELU', 'Linear'], 0), 'FFN MLP transformer')
  add('prerm', 'Pre-norm', stages(['Attention', 'LayerNorm'], 2), 'pre LN')
  add('postrm', 'Post-norm', stages(['LayerNorm', 'Attention'], 1), 'post LN')
  topic = 'Adaptation & objectives'
  for (const [id, title, mark, tag] of [
    ['ce', 'Cross-entropy', 'CE', 'classification loss'],
    ['bce', 'Binary cross-entropy', 'BCE', 'binary loss'],
    ['mse', 'Mean squared error', 'MSE', 'regression L2 loss'],
    ['mae', 'Mean absolute error', 'MAE', 'regression L1 loss'],
    ['rmse', 'Root mean squared error', 'RMSE', 'regression error'],
    ['kl', 'KL divergence', 'Dₖₗ', 'Kullback Leibler loss'],
    ['info', 'Contrastive objective', 'InfoNCE', 'contrastive loss'],
    ['elbo', 'Evidence lower bound', 'ELBO', 'VAE variational inference'],
    ['dice', 'Dice loss', 'Dice', 'segmentation'],
    ['iou', 'Intersection over union', 'IoU', 'segmentation detection'],
    ['ctc', 'CTC loss', 'CTC', 'speech recognition alignment'],
    ['huber', 'Huber loss', 'Huber', 'robust regression'],
    ['focal', 'Focal loss', 'Focal', 'class imbalance'],
    ['l1', 'L1 regularization', '‖w‖₁', 'lasso sparsity'],
    ['l2', 'L2 regularization', '‖w‖₂', 'ridge regularizer'],
    ['cosine', 'Cosine similarity', 'cos θ', 'similarity embeddings'],
    ['entropy', 'Entropy', 'H(X)', 'information theory'],
    ['nll', 'Negative log likelihood', 'NLL', 'loss probability'],
    ['gradstop', 'Stop gradient', 'stop ∇', 'detach'],
    ['trainable', 'Trainable parameters', 'ΔW', 'updated weights'],
  ])
    add(id, title, symbol(mark, 3), tag)
  add('teacher', 'Teacher model', nodes([4, 5, 5, 3, 2]), 'distillation large')
  add('student', 'Student model', nodes([3, 3, 2]), 'distillation compact')
  add('distill', 'Knowledge distillation', pair('teacher', 'student'), 'teacher student')
  add(
    'positive',
    'Positive pair',
    cir(32, 50, 20, mint, teal, 3) +
      cir(80, 50, 20, mint, teal, 3) +
      line('M20 50l8 7l13 -16M68 50l8 7l13 -16', teal, 3),
    'contrastive learning',
  )
  add(
    'negative',
    'Negative pair',
    cir(30, 50, 20, pale, blue, 3) +
      cir(82, 50, 20, '#ffe2dc', coral, 3) +
      line('M23 43l14 14m0 -14l-14 14M75 43l14 14m0 -14l-14 14', ink, 2),
    'contrastive learning',
  )
  add(
    'triplet',
    'Triplet loss',
    dotGraph(
      [
        [22, 45],
        [46, 27],
        [91, 72],
      ],
      [
        [0, 1],
        [0, 2],
      ],
      2,
    ) +
      text('a', 21, 70, 15) +
      text('+', 61, 28, 16) +
      text('−', 91, 53, 16),
    'anchor positive negative',
  )
  add(
    'contrastive',
    'Contrastive views',
    mini('image', 1, 27, 0.44) +
      arrow(46, 45, 65, 21) +
      arrow(46, 55, 65, 78) +
      mini('image', 68, 2, 0.38) +
      mini('aug', 68, 58, 0.38),
    'SimCLR paired augmentation',
  )
  add(
    'dual',
    'Dual encoder',
    mini('image', 0, 5, 0.43) +
      mini('prompt', 0, 53, 0.43) +
      move(45, 10, 0.37, mini('encoder')) +
      move(45, 58, 0.37, mini('encoder')) +
      line('M83 29L99 50L83 76', purple, 3) +
      cir(99, 50, 7, lav, purple, 2),
    'CLIP multimodal image text',
  )
  add(
    'alignment',
    'Pair alignment',
    times(
      4,
      (i) =>
        cir(17, 17 + i * 22, 7, pale, blue, 2) +
        rect(86, 10 + i * 22, 14, 14, mint, teal) +
        line('M25 ' + (17 + i * 22) + 'L85 ' + [39, 17, 83, 61][i], colors[i], 2.6),
    ),
    'matching bipartite',
  )
  add(
    'ema',
    'Exponential moving average',
    axes +
      line('M18 65L27 27L39 49L51 22L67 72L79 59L95 20', '#86b2cd', 2) +
      line('M18 65Q39 22 60 49T98 37', purple, 4),
    'EMA momentum',
  )
  add(
    'gradclip',
    'Gradient clipping',
    axes + bars([20, 62, 60, 27, 42, 61]) + line('M13 24H102', coral, 3),
    'gradient norm',
  )
  add(
    'prune',
    'Weight pruning',
    nodes([3, 4, 3], (i, j, k) => (i + j * 2 + k) % 3 === 0),
    'sparsity pruning',
  )
  add(
    'quant',
    'Quantization',
    curve('M17 77H37V55H57V35H77V15H98', teal) + line('M18 77L97 12', purple, 1.8),
    'int8 compression',
  )
  add('schedule', 'Learning rate decay', curve('M14 82L31 12Q52 69 99 79'), 'schedule warmup optimizer')
  add('cosdecay', 'Cosine annealing', curve('M15 13C62 13 52 79 100 79', purple), 'learning rate decay')
  add(
    'early',
    'Early stopping',
    mini('training') + line('M71 10V83', gold, 3) + cir(71, 56, 5, gold),
    'validation checkpoint',
  )
  topic = 'Generative models'
  add('denoise', 'Denoiser', pair('noise', 'image'), 'diffusion reverse process')
  add('noising', 'Forward diffusion', pair('image', 'noise'), 'noise schedule forward process')
  add(
    'latentnoise',
    'Noisy latent',
    matrix((i, j) => [purple, lav, blue, mint][(i + j * i + Math.floor(i / 2)) % 4], 9),
    'denoising latent diffusion',
  )
  add(
    'timestep',
    'Timestep',
    cir(56, 50, 38, pale, blue, 3) + line('M56 19V50L78 62', blue, 4) + cir(56, 50, 5, ink),
    'time embedding diffusion',
  )
  add(
    'condition',
    'Conditioning',
    rect(14, 42, 85, 32, lav, purple) +
      arrow(56, 8, 56, 39) +
      arrow(2, 58, 14, 58) +
      arrow(98, 58, 110, 58) +
      text('c', 56, 64, 18),
    'conditional input guidance',
  )
  add(
    'guidance',
    'Guidance',
    arrow(15, 77, 92, 68, teal) + arrow(15, 77, 59, 15, blue) + arrow(15, 77, 98, 25, purple),
    'classifier free diffusion',
  )
  add(
    'sample',
    'Latent sampling',
    mini('distribution') +
      line('M46 35V84M68 39V84', coral, 2.4) +
      cir(46, 35, 5, coral) +
      cir(68, 39, 5, coral),
    'reparameterization VAE',
  )
  add(
    'codebook',
    'Vector codebook',
    times(5, (i) =>
      grid(1, 6, 12, 10 + 17 * i, 15, (a, b) => (i === 2 ? colors[b % 5] : shades[(i + b) % 5]), 1),
    ) + rect(10, 42, 92, 18, 'none', ink, 2, 2),
    'VQ-VAE discrete latent',
  )
  add('generator', 'Generator', pair('noise', 'decoder'), 'GAN synthesis')
  add('discriminator', 'Discriminator', pair('encoder', 'probability'), 'GAN real fake')
  add(
    'invertible',
    'Invertible flow',
    rect(29, 31, 54, 38, mint, teal) +
      text('f', 56, 57, 20) +
      arrow(14, 18, 98, 18) +
      arrow(98, 82, 14, 82),
    'normalizing flow bijection',
  )
  add('reparam', 'Reparameterization', symbol('μ + σε', 1), 'VAE noise sample')
  add(
    'inpaint',
    'Inpainting',
    mini('image') + rect(44, 23, 37, 43, white, purple, 4, 2) + text('?', 63, 51, 20, purple),
    'generative masking',
  )
  add(
    'latentdiff',
    'Latent diffusion',
    stages(['Decoder', 'Denoise', 'Encoder'], 2),
    'autoencoder compress',
  )
  add('multiscale', 'Multiscale denoising', pair('latentnoise', 'unet'), 'diffusion U-Net')
  topic = 'Retrieval & agents'
  const paper = (x, y, c) =>
    rect(x, y, 46, 57, white, c, 5) +
    times(4, (i) => line('M' + (x + 9) + ' ' + (y + 12 + i * 10) + 'h' + (i === 3 ? 17 : 28), c, 2.6))
  add('document', 'Document', paper(33, 21, blue), 'text file passage')
  add(
    'corpus',
    'Document corpus',
    times(3, (i) => paper(17 + i * 16, 9 + i * 12, colors[i])),
    'knowledge base collection',
  )
  add(
    'chunks',
    'Document chunks',
    paper(6, 23, blue) + times(3, (i) => rect(64, 14 + i * 27, 40, 19, shades[i], colors[i])),
    'chunking passages',
  )
  add(
    'vecdb',
    'Vector database',
    mini('database') + grid(1, 6, 23, 54, 11, (a, b) => colors[b % 5]),
    'index dense retrieval',
  )
  add(
    'rank',
    'Reranker',
    times(
      4,
      (i) =>
        rect(6, 13 + i * 21, 25, 15, colors[i], 'none') +
        line('M31 ' + (20 + i * 21) + 'L81 ' + [61, 19, 82, 40][i], colors[i], 2) +
        rect(81, [54, 12, 75, 33][i], 24, 15, colors[i], 'none'),
    ),
    'rank passages',
  )
  add('queryenc', 'Query encoder', pair('prompt', 'encoder'), 'retrieval search')
  add('docenc', 'Document encoder', pair('document', 'encoder'), 'retrieval passages')
  add(
    'result',
    'Retrieved passages',
    times(
      3,
      (i) =>
        rect(16, 12 + i * 27, 83, 22, shades[i], colors[i]) +
        text(String(i + 1), 28, 27 + i * 27, 13) +
        line('M42 ' + (23 + i * 27) + 'h45', colors[i], 3),
    ),
    'top k context',
  )
  add('rag', 'Retrieval pipeline', pair('retrieval', 'transformer'), 'RAG retrieval augmented generation')
  add(
    'memory',
    'Memory bank',
    times(
      4,
      (i) =>
        rect(10, 9 + i * 22, 92, 17, shades[i], colors[i]) +
        grid(1, 6, 20, 12 + i * 22, 11, (a, b) => colors[(i + b) % 5]),
    ),
    'external storage',
  )
  add('tools', 'Tool use', pair('prompt', 'api'), 'function calling agent')
  add(
    'feedback',
    'Feedback loop',
    line('M20 44V20H89V44M89 58V82H20V58', teal, 3) +
      arrow(89, 30, 89, 52, teal) +
      arrow(20, 68, 20, 46, teal) +
      text('↻', 55, 59, 27, teal),
    'iterative refinement',
  )
  add(
    'reward',
    'Reward',
    path('M56 7L69 34L100 40L78 62L82 91L56 77L30 91L34 62L12 40L43 34Z', '#ffedb9', gold, 3) +
      text('r', 56, 61, 24, ink),
    'reinforcement learning RL',
  )
  add('policy', 'Policy', symbol('π(a|s)', 2), 'reinforcement learning RL action')
  add('valuefn', 'Value function', symbol('V(s)', 0), 'RL critic state')
  add('actionvalue', 'Action value', symbol('Q(s,a)', 1), 'Q learning RL')
  add('environment', 'Environment', mini('image') + arrow(12, 94, 98, 94, teal), 'agent RL observation')
  add(
    'replay',
    'Replay buffer',
    mini('memory', 0, 0, 0.81) + arrow(97, 74, 97, 18, coral) + line('M80 74H97M79 18H97', coral, 2),
    'reinforcement learning experience',
  )
  topic = 'Diagram symbols'
  for (const [id, name, mark] of [
    ['plus', 'Residual addition', '+'],
    ['multiply', 'Gated product', '×'],
    ['hadamard', 'Hadamard product', '⊙'],
    ['join', 'Channel concatenation', 'C'],
    ['merge', 'Merge junction', 'M'],
    ['soft', 'Softmax node', 'S'],
    ['gate', 'Sigmoid gate', 'σ'],
    ['activation', 'Activation node', 'f'],
    ['minus', 'Difference', '−'],
    ['normnode', 'Normalize', 'N'],
    ['inner', 'Inner product', '·'],
    ['maximum', 'Maximum', 'max'],
    ['sampleop', 'Sampling node', '~'],
    ['repeat', 'Repeat block', '×N'],
    ['ellipsis', 'Repeated stages', '···'],
  ]) {
    add(
      id,
      name,
      cir(56, 50, 34, white, ink, 3.2) +
        text(mark, 56, mark.length === 1 ? 61 : 57, mark.length === 1 ? 34 : 22),
      'operator node schematic',
    )
  }
  add(
    'fork',
    'Branch',
    line('M11 50H50V20H82M50 50V80H82') +
      arrow(72, 20, 100, 20) +
      arrow(72, 80, 100, 80) +
      cir(50, 50, 5, ink),
    'fan out split',
  )
  add(
    'fanin',
    'Merge branches',
    line('M11 20H50V80H11') + arrow(50, 50, 100, 50) + cir(50, 50, 5, ink),
    'fan in join',
  )
  add(
    'bypass',
    'Residual bypass',
    line('M10 80V22H102V66') + arrow(102, 63, 102, 83),
    'shortcut route skip',
  )
  add(
    'twoway',
    'Bidirectional flow',
    arrow(6, 37, 105, 37, blue) + arrow(105, 63, 6, 63, teal),
    'forward reverse arrows',
  )
  add(
    'dotted',
    'Optional path',
    '<path d="M7 50H91" stroke="' +
      ink +
      '" stroke-dasharray="7 6" stroke-width="3"/>' +
      arrow(90, 50, 106, 50),
    'dashed arrow',
  )
  add(
    'frozenmark',
    'Frozen marker',
    times(6, (i) => group('rotate(' + 60 * i + ' 56 50)', line('M56 50V11M45 21L56 32L67 21', blue, 4))),
    'snowflake freeze',
  )
  add(
    'fire',
    'Trainable marker',
    path('M54 8Q28 43 37 53L24 40Q8 86 55 94Q104 90 84 41L74 57Q83 29 54 8Z', '#feac58', coral, 3) +
      path('M54 49Q32 86 55 89Q79 84 54 49Z', '#fff4cc'),
    'flame updated parameters',
  )
  add(
    'shared',
    'Shared parameters',
    rect(8, 28, 34, 44, pale, blue) +
      rect(70, 28, 34, 44, pale, blue) +
      line('M25 25V12H86V25M25 73V88H86V73', purple, 2.5) +
      text('W', 25, 56, 17) +
      text('W', 87, 56, 17),
    'tied weights siamese',
  )
  add('detach', 'Detached branch', line('M8 50H43M69 50H100M45 27V73M66 27V73', coral, 4), 'stop gradient')
}
machineLearningArt()
