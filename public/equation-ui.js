const EquationUI = (() => {
  const Q = EquationArt
  // The angle quotes identify text that can be replaced when a template is inserted.
  const snippets = {
    Structure: [
      ['a⁄b', String.raw`\frac{«a»}{b}`, 'Fraction'],
      ['√x', String.raw`\sqrt{«x»}`, 'Square root'],
      ['xⁿ', '{«x»}^{n}', 'Superscript'],
      ['xᵢ', '{«x»}_{i}', 'Subscript'],
      ['(x)', String.raw`\left(«x»\right)`, 'Scalable parentheses'],
      ['∑', String.raw`\sum_{i=1}^{n} «x_i»`, 'Sum'],
      ['∏', String.raw`\prod_{i=1}^{n} «x_i»`, 'Product'],
      ['∫', String.raw`\int_a^b «f(x)»\,\mathrm{d}x`, 'Integral'],
      ['lim', String.raw`\lim_{x\to 0} «f(x)»`, 'Limit'],
      ['∂', String.raw`\frac{\partial «f»}{\partial x}`, 'Partial derivative'],
      ['[⋯]', String.raw`\begin{bmatrix}«a»&b\\ c&d\end{bmatrix}`, 'Matrix'],
      ['{⋮', String.raw`\begin{cases}«x» & x>0\\ 0 & x\leq0\end{cases}`, 'Cases'],
      ['⫶', String.raw`\begin{aligned}y&=«x»\\ &=z\end{aligned}`, 'Aligned equations'],
      ['⇌', String.raw`\ce{«A» <=> B}`, 'Chemical reaction'],
      ['T', String.raw`\text{«text»}`, 'Text in an equation'],
    ],
    Greek: Array.from('αβγδεζηθικλμνξοπρστυφχψωΓΔΘΛΞΠΣΥΦΨΩ').map((s) => [s, s, 'Insert ' + s]),
    Symbols: [
      ['±', 'pm'],
      ['×', 'times'],
      ['·', 'cdot'],
      ['≤', 'leq'],
      ['≥', 'geq'],
      ['≠', 'ne'],
      ['∼', 'sim'],
      ['≈', 'approx'],
      ['≡', 'equiv'],
      ['∝', 'propto'],
      ['∞', 'infty'],
      ['∇', 'nabla'],
      ['∈', 'in'],
      ['∉', 'notin'],
      ['∪', 'cup'],
      ['∩', 'cap'],
      ['⊂', 'subset'],
      ['⊆', 'subseteq'],
      ['∅', 'emptyset'],
      ['∀', 'forall'],
      ['∃', 'exists'],
      ['→', 'to'],
      ['←', 'leftarrow'],
      ['⇒', 'Rightarrow'],
      ['↔', 'leftrightarrow'],
      ['⊗', 'otimes'],
      ['⊕', 'oplus'],
      ['…', 'ldots'],
      ['⋮', 'vdots'],
    ].map(([glyph, cmd]) => [glyph, '\\' + cmd + ' ', 'Insert ' + glyph]),
    Style: [
      ['𝐱', String.raw`\mathbf{«x»}`, 'Bold'],
      ['𝑥', String.raw`\mathit{«x»}`, 'Italic'],
      ['x', String.raw`\mathrm{«x»}`, 'Upright'],
      ['𝓛', String.raw`\mathcal{«L»}`, 'Calligraphic'],
      ['ℝ', String.raw`\mathbb{«R»}`, 'Blackboard bold'],
      ['𝛃', String.raw`\boldsymbol{«\beta»}`, 'Bold symbol'],
      ['𝖠', String.raw`\mathsf{«A»}`, 'Sans serif'],
      ['x̂', String.raw`\hat{«x»}`, 'Hat'],
      ['x̃', String.raw`\tilde{«x»}`, 'Tilde'],
      ['x̄', String.raw`\overline{«x»}`, 'Overline'],
      ['x⃗', String.raw`\vec{«x»}`, 'Vector'],
      ['‖x‖', String.raw`\lVert «x»\rVert`, 'Norm'],
      ['▣', String.raw`\boxed{«x»}`, 'Box'],
      ['f(x)', String.raw`\operatorname{«softmax»}`, 'Named operator'],
    ],
  }
  function chip(key, glyph, label, plain = false) {
    return `<button type="button" class="border" data-eq="${key}" title="${esc(label)}" aria-label="${esc(label)}">${ico(glyph)}${plain ? '' : esc(label)}</button>`
  }
  const preview = (data, color) => {
    const [x, y, w, h] = data.view
    const gap = h * 0.06
    return `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="${x - gap} ${y - gap} ${w + gap * 2} ${h + gap * 2}"><path fill="${color}" d="${data.d}"/></svg>`
  }
  function open(source) {
    if (drag || document.querySelector('dialog[open]')) return
    if (source && (!source.equation || source.locked)) return toast('Select an unlocked equation.')
    const project = doc,
      draft = activeDraft
    const root = document.createElement('dialog')
    root.id = 'eqStudio'
    root.setAttribute('aria-labelledby', 'eqTitle')
    root.innerHTML = `<div class="eq-head">${ico('sigma')}<h2 id="eqTitle">${source ? 'Edit equation' : 'Insert equation'}</h2><span class="eq-note">TeX · Editable vector</span><div class="spacer"></div>${chip('close', 'x', 'Close', true)}</div>
   <div class="eq-body">
    <div class="eq-presets"><div class="eq-choose"><h3>Examples</h3><input id="eqQuery" type="search" placeholder="Search examples" aria-label="Search equation examples"></div><div id="eqGrid"></div></div>
    <div class="eq-main">
     <div class="eq-line">
      <div class="eq-switch"><button type="button" data-eq="display" title="Large operators and stacked limits">Display</button><button type="button" data-eq="inline" title="Compact math for running text">Inline</button></div>
      <div class="spacer"></div><label class="eq-line">Size <input id="eqSize" type="number" step="any" min=".01" max="5000"> px</label>
      <input id="eqInk" type="color" aria-label="Equation color">
     </div>
     <div id="eqPreview"></div>
     <div class="eq-line eq-fine"><span id="eqStatus" role="status"></span><div class="spacer"></div>${chip('fit', 'shrink', 'Fit to page')}</div>
     <div class="eq-line eq-cats">${Object.keys(snippets)
       .map((s) => ' <button type="button" data-eq="cat-' + s + '">' + s + '</button>')
       .join('')}<div class="spacer"></div>${chip('copy', 'copy', 'Copy TeX', true)}</div>
     <div id="eqSymbols"></div>
     <label class="eq-source">TeX source<textarea id="eqInput" rows="4" spellcheck="false" autocorrect="off" autocomplete="off" autocapitalize="off" maxlength="3200"></textarea></label>
     <label class="eq-alt">Accessible label<input id="eqAlt" type="text" maxlength="500" placeholder="Describe the expression for readers"></label>
     <p class="eq-note">Select text to wrap it in a fraction, root or style. Use <b>\\ce{…}</b> for chemistry. Press ⌘ or Ctrl + Enter to apply.</p>
    </div>
   </div>
   <div class="eq-foot">${chip('reset', 'rotate-ccw', 'Reset')}${source ? chip('curves', 'spline', 'Convert to curves') : ''}<div class="spacer"></div><span id="eqError" role="alert"></span><button type="button" data-eq="apply" class="primary" disabled>${source ? 'Update equation' : 'Add equation'}</button></div>`
    document.body.append(root)
    const el = (k) => root.querySelector('#eq' + k),
      cmd = (k) => root.querySelector('[data-eq="' + k + '"]')
    const input = el('Input'),
      ink = el('Ink'),
      size = el('Size'),
      alt = el('Alt'),
      panel = el('Preview'),
      grid = el('Grid')
    const initial = source?.equation || Q.examples[0]
    const originalSize = source ? Q.size(source) : 28
    let worker = null,
      timer,
      timeout,
      seq = 0,
      current = null,
      display = true,
      category = 'Structure',
      loaded = false
    const tiles = new Map()
    function error(s) {
      el('Error').textContent = s
      cmd('apply').disabled = true
      if (source) cmd('curves').disabled = true
    }
    function draw() {
      if (!current) return
      const color = ink.value
      panel.style.background = previewBackground(color)
      panel.innerHTML = preview(current, color)
      const n = Number(size.value)
      if (!(n >= 0.01 && n <= 5000)) return error('Use a type size between 0.01 and 5,000 px.')
      const [w, h] = Q.dimensions(current, n)
      const pt = n * 72 * (doc.printWidth ? doc.printWidth / 25.4 / doc.w : 1 / 96)
      el('Status').textContent =
        Math.round(w) + ' × ' + Math.round(h) + ' px · ' + Number(pt.toFixed(2)) + ' pt at print size'
      cmd('fit').disabled = false
      if (w > 50000 || h > 50000) return error('Use Fit to page or reduce the type size.')
      el('Error').textContent = w > doc.w || h > doc.h ? 'This equation extends beyond the page.' : ''
      cmd('apply').disabled = false
      if (source) cmd('curves').disabled = false
    }
    function previewBackground(color) {
      const [r, g, b] = color
        .slice(1)
        .match(/../g)
        .map((s) => parseInt(s, 16))
      return r * 0.21 + g * 0.72 + b * 0.07 > 196 ? '#293147' : 'white'
    }
    function stop() {
      clearTimeout(timeout)
      if (worker) worker.terminate()
      worker = null
      loaded = false
    }
    function start() {
      if (worker) return
      worker = new Worker(new URL('equation-worker.js', location.href))
      worker.onmessage = ({ data: { id, result, error: message } }) => {
        if (typeof id === 'string') {
          const tile = tiles.get(id)
          if (tile && result) tile.innerHTML = preview(Q.validate(result), '#34364c')
          return
        }
        if (id !== seq || !root.open) return
        clearTimeout(timeout)
        if (!loaded) {
          loaded = true
          Q.examples.forEach((v, i) => worker.postMessage({ id: 'mini' + i, job: v }))
        }
        if (message) {
          el('Status').textContent = 'Check the expression'
          return error(message)
        }
        current = Q.validate(result)
        draw()
      }
      worker.onerror = () => {
        stop()
        error('Could not load the local equation editor. Reopen this window.')
      }
    }
    function refresh(now = false) {
      const id = ++seq
      current = null
      clearTimeout(timer)
      clearTimeout(timeout)
      for (const k of ['inline', 'display'])
        cmd(k).setAttribute('aria-pressed', String((k === 'display') === display))
      cmd('fit').disabled = cmd('apply').disabled = true
      if (source) cmd('curves').disabled = true
      el('Status').textContent = 'Typesetting…'
      el('Error').textContent = ''
      panel.replaceChildren()
      timer = setTimeout(
        () => {
          try {
            const job = Q.job({ tex: input.value, display })
            start()
            worker.postMessage({ id, job })
            timeout = setTimeout(() => {
              if (id === seq) {
                stop()
                el('Status').textContent = ''
                error('Use a shorter or simpler expression.')
              }
            }, 6000)
          } catch (e) {
            el('Status').textContent = ''
            error(e.message)
          }
        },
        now ? 0 : 160,
      )
    }
    function reset() {
      input.value = initial.tex
      alt.value = initial.alt || ''
      size.value = String(Number(originalSize.toFixed(4)))
      ink.value = source?.color || '#27324c'
      display = initial.display ?? true
      refresh(true)
    }
    function library() {
      const query = el('Query').value.toLowerCase().trim()
      let group = ''
      grid.replaceChildren()
      Q.examples.forEach((ex, i) => {
        if (![ex.group, ex.label, ex.tex].join(' ').toLowerCase().includes(query)) return
        if (group !== ex.group) {
          const section = document.createElement('h4')
          section.textContent = group = ex.group
          grid.append(section)
        }
        const option = document.createElement('button')
        option.type = 'button'
        option.dataset.eq = 'example-' + i
        option.title = ex.label
        const name = document.createElement('span')
        name.textContent = ex.label
        const key = 'mini' + i,
          thumb = tiles.get(key) || document.createElement('div')
        tiles.set(key, thumb)
        option.append(name, thumb)
        grid.append(option)
      })
      if (!grid.children.length) grid.textContent = 'No matching examples.'
      grid.scrollTop = 0
    }
    function symbols() {
      Object.keys(snippets).forEach((k) =>
        cmd('cat-' + k).setAttribute('aria-pressed', String(k === category)),
      )
      el('Symbols').innerHTML = snippets[category]
        .map(
          ([label, tex, title], i) =>
            `<button type="button" title="${esc(title)}" aria-label="${esc(title)}" data-eq="sym-${i}">${esc(label)}</button>`,
        )
        .join('')
    }
    function insert(value, all = false) {
      const from = all ? 0 : input.selectionStart,
        to = all ? input.value.length : input.selectionEnd
      const match = value.match(/«([^»]*)»/)
      const pick = all ? '' : input.value.slice(from, to)
      const replace = match ? value.replace(match[0], () => pick || match[1]) : value
      input.focus()
      input.setRangeText(replace, from, to, 'end')
      if (match && !pick) input.setSelectionRange(from + match.index, from + match.index + match[1].length)
      refresh(true)
    }
    function apply(curves = false) {
      if (project !== doc || activeDraft !== draft)
        return error('Return to the same figure and reopen the editor.')
      if (cmd('apply').disabled || !current) return
      try {
        const options = {
          action: source ? 'replace' : 'new',
          ...Q.job({ tex: input.value, display, alt: alt.value }),
          size: Number(size.value),
          color: ink.value,
        }
        const prepared = new Map([[options, { ...current, alt: options.alt }]])
        const commands = [{ op: 'equation', ids: source ? [source.id] : [], options }]
        if (curves) commands.push({ op: 'equation', ids: [source.id], options: { action: 'curves' } })
        const r = engine.author.edit(doc, commands, [], undefined, prepared)
        root.close()
        mode = 'select'
        toolbar()
        change(() => {
          doc = r.doc
          sel = r.selection
        })
      } catch (e) {
        error(e.message)
      }
    }
    root.onclick = async (e) => {
      const k = e.target.closest('[data-eq]')?.dataset.eq
      if (!k) return
      if (k === 'close') return root.close()
      if (k === 'apply') return apply()
      if (k === 'curves') return apply(true)
      if (k === 'reset') return reset()
      if (k === 'inline' || k === 'display') {
        display = k === 'display'
        return refresh(true)
      }
      if (k.startsWith('cat-')) {
        category = k.slice(4)
        return symbols()
      }
      if (k.startsWith('sym-')) return insert(snippets[category][Number(k.slice(4))][1])
      if (k.startsWith('example-')) return insert(Q.examples[Number(k.slice(8))].tex, true)
      if (k === 'fit' && current) {
        const [w, h] = Q.dimensions(current, 1)
        size.value = String(
          Number(Math.max(0.01, Math.min(5000, (doc.w * 0.84) / w, (doc.h * 0.84) / h)).toFixed(3)),
        )
        draw()
      }
      if (k === 'copy') {
        try {
          await navigator.clipboard.writeText(input.value)
          el('Status').textContent = 'TeX copied'
        } catch {
          input.focus()
          input.select()
          el('Status').textContent = 'Press ⌘ C or Ctrl C to copy'
        }
      }
    }
    root.onkeydown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault()
        apply()
      }
    }
    input.oninput = () => refresh()
    ink.oninput = size.oninput = alt.oninput = draw
    el('Query').oninput = library
    root.onclose = () => {
      seq++
      clearTimeout(timer)
      stop()
      root.remove()
    }
    root.showModal()
    icons()
    library()
    symbols()
    reset()
    input.focus()
    input.select()
  }
  return { open }
})()
acts.addEquation = () => EquationUI.open()
acts.editEquation = () => EquationUI.open(one())
