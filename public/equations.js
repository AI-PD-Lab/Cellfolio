// Equations travel with their original TeX and an immutable numerical drawing.
// Opening a document or exporting it never interprets the TeX source.
const EquationArt = (() => {
  const check = (v, m) => {
    if (!v) throw Error(m)
  }
  const examples = [
    [
      'Attention',
      'Machine learning',
      String.raw`\operatorname{Attention}(Q,K,V) = \operatorname{softmax}\!\left(\frac{QK^\mathsf{T}}{\sqrt{d_k}}\right)V`,
    ],
    [
      'Cross-entropy',
      'Machine learning',
      String.raw`\mathcal{L} = -\frac{1}{N}\sum_{i=1}^{N}\sum_{c=1}^{C} y_{ic}\log \hat{p}_{ic}`,
    ],
    ['Convolution', 'Machine learning', String.raw`(X*K)_{ij}=\sum_{m,n}X_{i-m,j-n}\,K_{mn}`],
    [
      'Update rule',
      'Machine learning',
      String.raw`\theta_{t+1}=\theta_t-\eta\,\nabla_\theta\mathcal{L}(\theta_t)`,
    ],
    [
      'Radial basis',
      'Machine learning',
      String.raw`k(x,y)=\exp\!\left(-\frac{\lVert x-y\rVert^2}{2\ell^2}\right)`,
    ],
    ['ReLU', 'Machine learning', String.raw`f(x)=\begin{cases}x & x>0\\ 0 & x\leq 0\end{cases}`],
    [
      'Multivariate normal',
      'Statistics',
      String.raw`\mathbf{x}\sim\mathcal{N}(\boldsymbol{\mu},\boldsymbol{\Sigma})`,
    ],
    [
      'Mean and SE',
      'Statistics',
      String.raw`\bar{x}=\frac{1}{n}\sum_{i=1}^{n} x_i,\qquad \mathrm{SE}=\frac{s}{\sqrt{n}}`,
    ],
    ['Bayes rule', 'Statistics', String.raw`P(A\mid B)=\frac{P(B\mid A)P(A)}{P(B)}`],
    ['Simple regression', 'Statistics', String.raw`y_i=\beta_0+\beta_1 x_i+\epsilon_i`],
    [
      'Coefficient of determination',
      'Statistics',
      String.raw`R^2=1-\frac{\sum_i(y_i-\hat{y}_i)^2}{\sum_i(y_i-\bar{y})^2}`,
    ],
    ['Hazard ratio', 'Statistics', String.raw`\mathrm{HR}=\frac{h_1(t)}{h_0(t)}`],
    ['Michaelis–Menten', 'Life sciences', String.raw`v=\frac{V_{\max}[S]}{K_m+[S]}`],
    ['Hill function', 'Life sciences', String.raw`f(x)=\frac{x^n}{K^n+x^n}`],
    ['Half-life', 'Life sciences', String.raw`N(t)=N_0\,\mathrm{e}^{-kt},\quad t_{1/2}=\frac{\ln 2}{k}`],
    [
      'Dissociation constant',
      'Life sciences',
      String.raw`K_\mathrm{d}=\frac{[\mathrm{A}][\mathrm{B}]}{[\mathrm{AB}]}`,
    ],
    ['Equilibrium', 'Life sciences', String.raw`\ce{H2O <=> H+ + OH-}`],
    ['Concentration', 'Life sciences', String.raw`c=\frac{n}{V}\quad [\mathrm{mol}\,\mathrm{L}^{-1}]`],
    ['Matrix', 'Mathematics', String.raw`A=\begin{bmatrix}a_{11}&a_{12}\\ a_{21}&a_{22}\end{bmatrix}`],
    ['Aligned steps', 'Mathematics', String.raw`\begin{aligned}y&=(a+b)^2\\ &=a^2+2ab+b^2\end{aligned}`],
    [
      'Fourier transform',
      'Mathematics',
      String.raw`\hat{f}(\nu)=\int_{-\infty}^{\infty}f(t)\,\mathrm{e}^{-2\pi\mathrm{i}\nu t}\,\mathrm{d}t`,
    ],
    [
      'Real vector space',
      'Mathematics',
      String.raw`\mathbf{x}\in\mathbb{R}^{d},\quad W\in\mathbb{R}^{d\times k}`,
    ],
    ['Eigenproblem', 'Mathematics', String.raw`A\mathbf{v}=\lambda\mathbf{v}`],
    [
      'Inner product',
      'Mathematics',
      String.raw`\langle \mathbf{x},\mathbf{y}\rangle=\sum_{i=1}^{n}\overline{x_i}\,y_i`,
    ],
  ].map(([label, group, tex]) => ({ label, group, tex }))
  function job(v) {
    check(v && typeof v === 'object' && typeof v.tex === 'string', 'Enter the TeX for an equation.')
    let tex = v.tex.trim()
    const wrap =
      tex.match(/^\$\$([\s\S]*)\$\$$/) ||
      tex.match(/^\$([^$]*)\$$/) ||
      tex.match(/^\\\[([\s\S]*)\\\]$/) ||
      tex.match(/^\\\(([\s\S]*)\\\)$/)
    if (wrap) tex = wrap[1].trim()
    check(
      tex.length && tex.length <= 3200 && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(tex),
      'Enter 1–3,200 characters of TeX.',
    )
    check(
      !/\\(?:require|include|input|includegraphics|href|url|html\w*|cssId|class|style|def|gdef|let|newcommand|renewcommand|newenvironment|csname|catcode|write|read|openout|special|label|tag|ref|eqref)\b/i.test(
        tex,
      ),
      'Use mathematical TeX without links, macros, document commands or numbering.',
    )
    let depth = 0
    for (const s of tex.match(/\\.|[{}]/g) || []) {
      if (s === '{') check(++depth <= 48, 'Use fewer nested expressions.')
      if (s === '}') depth--
    }
    check(v.display == null || typeof v.display === 'boolean', 'Choose display or inline math.')
    const alt = v.alt ?? ''
    check(
      typeof alt === 'string' && alt.length <= 500,
      'Use up to 500 characters for the accessible label.',
    )
    return { tex, display: v.display ?? true, ...(alt.trim() ? { alt: alt.trim() } : {}) }
  }
  function validate(v) {
    const source = job(v)
    const { view, d } = v
    check(
      Array.isArray(view) &&
        view.length === 4 &&
        view.every((n) => Number.isFinite(n) && Math.abs(n) < 1e7) &&
        view[2] >= 0.01 &&
        view[3] >= 0.01,
      'Invalid equation dimensions.',
    )
    check(
      typeof d === 'string' && d.length > 1 && d.length < 1e6 && /^M[MLQCZ0-9. ,+-]+$/.test(d),
      'Invalid equation contours.',
    )
    return { ...source, view: [...view], d }
  }
  const size = (o) => (1000 * o.h) / o.equation.view[3]
  function dimensions(v, em = 28) {
    check(
      Number.isFinite(em) && em >= 0.01 && em <= 5000,
      'Use a positive type size up to 5,000 page pixels.',
    )
    return [(v.view[2] * em) / 1000, (v.view[3] * em) / 1000]
  }
  function matrix(v) {
    const [x, y, w, h] = v.view
    return [1 / w, 0, 0, 1 / h, -x / w, -y / h]
  }
  function draw(o) {
    const { tex, alt, view, d } = o.equation
    const [x, y, w, h] = view
    const label = (alt || tex).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    return (
      '<g><title>' +
      label +
      '</title><path fill="' +
      o.color +
      '" transform="scale(' +
      o.w / w +
      ' ' +
      o.h / h +
      ') translate(' +
      -x +
      ' ' +
      -y +
      ')" d="' +
      d +
      '"/></g>'
    )
  }
  function describe(o) {
    const v = o.equation
    return {
      ...job(v),
      baseline: (-v.view[1] / v.view[3]) * o.h,
      proportional: Math.abs((o.w * v.view[3]) / (o.h * v.view[2]) - 1) < 0.001,
      size: size(o),
    }
  }
  function curves(o) {
    check(!o.symbol && !o.locked && o.equation, 'Choose an unlocked equation detached from any symbol.')
    Object.assign(o, { kind: 'path', d: o.equation.d, matrix: matrix(o.equation) })
    if (!o.layerName) o.layerName = (o.equation.alt || 'Equation outlines').slice(0, 100)
    delete o.equation
  }
  async function prepare(commands, compile, signal) {
    if (!Array.isArray(commands)) return
    const queue = commands.filter((c) => c?.op === 'equation' && c.options?.action !== 'curves')
    if (!queue.length) return
    check(compile, 'To typeset an equation use the Cellfolio app or its local MCP server.')
    check(queue.length <= 36, 'Typeset up to 36 equations in a batch.')
    const list = await compile(
      queue.map((c) => job(c.options)),
      signal,
    )
    return new Map(queue.map((c, i) => [c.options, validate(list[i])]))
  }
  function guide() {
    return {
      actions: ['new', 'replace', 'curves'],
      usage:
        'Insert with tex, display (true for display math, false for inline), color, size in page px and optional alt text. The local typesetter supports mathematical TeX, AMS, matrices, cases, mhchem, braket and boldsymbol. Use action replace and ids to revise an equation, including the complete new TeX. Use curves to detach the formula and edit its vector outline.',
      examples,
      example: { op: 'equation', options: { tex: examples[0].tex, size: 28, color: '#2a2941' } },
    }
  }
  return { examples, job, validate, size, dimensions, matrix, draw, curves, describe, prepare, guide }
})()
