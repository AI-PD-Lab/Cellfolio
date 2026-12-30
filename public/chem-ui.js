// An editing session is isolated from the document until Place or Update.
// Worker responses are tied to the exact sketch revision that requested them.
const ChemicalUI = (() => {
  const C = Chemistry,
    F = ChemicalFiles,
    S = ChemSketch
  const e = esc
  const shape = (path) =>
    `<svg class="chSymbol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`
  const glyphs = {
    single: 'M3 17 21 7',
    double: 'M2 15 20 5 M4 19 22 9',
    triple: 'M3 17 21 7 M1 14 19 4 M5 20 23 10',
    down: 'M3 17l.36.64 M6.2 14.5l1 1.8 M9.3 12l1.7 3.1 M12.6 9.5l2.4 4.3 M15.7 7l3.2 5.6 M18.9 4.6l3.8 6.8',
    cross: 'M2 15 22 9M4 19 20 5',
    dative: 'M3 17 21 7 M14 5 21 7 19 14',
    ring3: 'M2.5 19 12 3 21.5 19Z',
    ring4: 'M4.5 4.5H19.5V19.5H4.5Z',
    ring5: 'M12 2.5 21.8 9.7 18 21 6 21 2.2 9.7Z',
    ring6: 'M2 12 7 3.4H17L22 12 17 20.6H7Z',
    ring7: 'M12 2 20 6 22 14 16.4 21H7.6L2 14 4 6Z',
    ring8: 'M8 3H16L21 8V16L16 21H8L3 16V8Z',
    benzene: 'M2 12 7 3.4H17L22 12 17 20.6H7Z M9 6.9H15M18 12 15 17 M9 17 6 12',
  }
  const glyph = (k) =>
    k === 'up'
      ? shape('<path d="M2 18 18.8 3.8 23 11.4Z" fill="currentColor" stroke="none"/>')
      : glyphs[k]
        ? shape('<path d="' + glyphs[k] + '"/>')
        : ico(k)
  const button = (key, title, icon, label = '', cls = '') =>
    `<button type="button" class="${cls}" data-ch="${key}" title="${e(title)}" aria-label="${e(title)}">${icon ? glyph(icon) : ''}${label}</button>`
  const options = (data, value) =>
    Object.entries(data)
      .map(([v, s]) => `<option value="${e(v)}"${v === String(value) ? ' selected' : ''}>${e(s)}</option>`)
      .join('')
  const select = (key, label, choices, value) =>
    `<label class="chField"><span>${label}</span><select data-ch-field="${key}">${options(choices, value)}</select></label>`
  const input = (key, label, type, value, extra = '') =>
    `<label class="chField"><span>${label}</span><input type="${type}" data-ch-field="${key}" value="${e(String(value))}" ${extra}></label>`
  const range = (key, label, s, min, max, step = 1) =>
    `<label class="chRange"><span>${label}</span><output>${s[key]}</output><input aria-label="${label}" type="range" min="${min}" max="${max}" step="${step}" value="${s[key]}" data-ch-field="style.${key}"></label>`
  const toggle = (key, label, s) =>
    `<label class="chToggle"><input type="checkbox" data-ch-field="style.${key}" ${s[key] ? 'checked' : ''}>${label}</label>`
  const toolNames = {
    select: 'Select or move · V',
    hand: 'Pan · Space',
    single: 'Single bond · 1',
    double: 'Double bond · 2',
    triple: 'Triple bond · 3',
    up: 'Solid wedge · 4',
    down: 'Hashed wedge · 5',
    cross: 'Unspecified double bond',
    dative: 'Coordinate bond',
    erase: 'Erase · E',
    benzene: 'Benzene ring · R',
    ring3: 'Triangle',
    ring4: 'Four-membered ring',
    ring5: 'Five-membered ring',
    ring6: 'Six-membered ring',
    ring7: 'Seven-membered ring',
    ring8: 'Eight-membered ring',
    positive: 'Add positive charge · +',
    negative: 'Add negative charge · −',
  }
  const toolIcons = {
    select: 'mouse-pointer-2',
    hand: 'hand',
    erase: 'eraser',
    positive: 'plus',
    negative: 'minus',
  }
  const tool = (k) => button('tool-' + k, toolNames[k], toolIcons[k] || k)
  const downloadNames = {
    mol: 'MOL · V2000',
    mol3: 'MOL · V3000',
    sdf: 'SDF',
    smiles: 'SMILES',
    cdxml: 'CDXML',
    cdx: 'CDX',
    svg: 'SVG drawing',
  }
  const quick = ['C', 'N', 'O', 'S', 'P', 'F', 'Cl', 'Br', 'I']
  const strip = () => `<div class="chStrip" role="toolbar" aria-label="Drawing tools">
   ${['select', 'hand'].map(tool).join('')}<i></i>
   ${['single', 'double', 'triple', 'up', 'down', 'cross', 'dative'].map(tool).join('')}<i></i>
   ${['benzene', 'ring6', 'ring5'].map(tool).join('')}
   ${button('rings', 'More ring sizes', 'chevron-down', '', 'chSmall')}<i></i>${tool('erase')}
 </div>
 <div class="chStrip chAtoms" role="toolbar" aria-label="Atoms and charges">
   ${quick.map((k) => button('atom-' + k, 'Draw ' + k, null, `<span style="color:${C.palette[k] || '#26354b'}">${k}</span>`)).join('')}
   ${button('elements', 'All elements', 'grid-3x3', 'All')}<i></i>${tool('positive')}${tool('negative')}
 </div>`
  const trial = {
    atoms: [
      { x: 0, y: 20, element: 'C' },
      { x: 34.64, y: 0, element: 'C' },
      { x: 69.28, y: 20, element: 'O', h: 1 },
      { x: 34.64, y: -40, element: 'O', h: 0 },
    ],
    bonds: [
      { from: 0, to: 1, type: 'single' },
      { from: 1, to: 2, type: 'single' },
      { from: 1, to: 3, type: 'double' },
    ],
  }
  const templates = [
    ['Draw', 'Build'],
    ['style', 'Style'],
    ['edit', 'Selection'],
  ]
  function stylePanel(s) {
    return `<div class="chLooks">${Object.entries(C.looks)
      .map(
        ([k, v]) =>
          `<button type="button" title="${e(v.name)}" aria-pressed="${s.look === k}" data-ch="look-${k}">${C.draw({ ...trial, style: { look: k } }).svg}<span>${v.name}</span></button>`,
      )
      .join('')}</div>
    <div class="chStack">
    ${input('style.ink', 'Bond color', 'color', s.ink)}
    ${range('line', 'Line width', s, 0.6, 6, 0.1)}
    ${range('gap', 'Bond spacing', s, 3, 10, 0.5)}
    ${range('font', 'Label size', s, 9, 24, 0.5)}
    ${select('style.labels', 'Carbons', { skeletal: 'Skeletal', terminal: 'Terminal', all: 'All' }, s.labels)}
    ${select('style.numbers', 'Numbers', { off: 'None', index: 'Atom index', map: 'Atom map' }, s.numbers)}
    </div><div class="chChecks">${toggle('colors', 'Element colors', s)}${toggle('hydrogens', 'Hydrogens', s)}${toggle('bold', 'Bold labels', s)}${toggle('vertices', 'Dot vertices', s)}</div>
    ${button('look-' + s.look, 'Reset this look', 'rotate-ccw', 'Reset style', 'chFull')}`
  }
  function elementsPanel(k) {
    const mapping = [
      [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2],
      [3, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 6, 7, 8, 9, 10],
      [11, 12, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 13, 14, 15, 16, 17, 18],
      Array.from({ length: 18 }, (_, i) => i + 19),
      Array.from({ length: 18 }, (_, i) => i + 37),
      [55, 56, -1, ...Array.from({ length: 15 }, (_, i) => i + 72)],
      [87, 88, -2, ...Array.from({ length: 15 }, (_, i) => i + 104)],
      [0, 0, 0, ...Array.from({ length: 15 }, (_, i) => i + 57)],
      [0, 0, 0, ...Array.from({ length: 15 }, (_, i) => i + 89)],
    ]
    return `<div class="chBetween"><strong>Choose an element</strong>${button('close-pop', 'Close elements', 'x')}</div>
  <div class="chPeriodic">${mapping.map((row, i) => row.map((z) => (z > 0 ? `<button type="button" title="${z} · ${C.elements[z - 1]}" aria-pressed="${k === C.elements[z - 1]}" data-ch="atom-${C.elements[z - 1]}" style="color:${C.palette[C.elements[z - 1]] || '#2e3751'}"><small>${z}</small>${C.elements[z - 1]}</button>` : '<span>' + (z === -1 ? '*' : z === -2 ? '**' : '') + '</span>')).join('')).join('')}</div>`
  }
  function frame(layer) {
    return `<div id="chem">
    <div class="chActions">${button('undo', 'Undo · Ctrl or ⌘ Z', 'undo-2')}${button('redo', 'Redo · Ctrl or ⌘ Shift Z', 'redo-2')}
      <i></i>${button('clean', 'Arrange bonds and labels', 'wand-sparkles', 'Clean up')}
      ${button('clear', 'Clear drawing', 'trash-2', 'Clear')}<i></i>
      ${button('open', 'Open a local structure file', 'folder-open', 'Open file', 'border')}
      <input id="chOpen" type="file" accept=".smi,.smiles,.mol,.mol3,.sd,.sdf,.cdxml,.cdx" hidden>
    </div>
    <div class="chGrid">
      <div class="chPaper">
        <div class="chTools">${strip()}</div>
        <div id="chCanvas" tabindex="0" role="application" aria-label="Chemical drawing. Select a tool and draw here.">
          <div class="chEmpty" id="chEmpty"><div>${glyph('benzene')}</div><strong>Draw your first bond</strong><span>Click or drag here, or open a structure.</span></div>
          <svg id="chView" xmlns="http://www.w3.org/2000/svg"><g id="chMarks"></g><g id="chArt"></g><g id="chHover"></g></svg>
          <div class="chFloat">${button('zoom-out', 'Zoom out', 'minus')}${button('fit', 'Fit drawing in window', 'maximize')}${button('zoom-in', 'Zoom in', 'plus')}<span id="chZoom"></span></div>
          <div class="chRotate">${button('rotate-l', 'Rotate 15° left', 'rotate-ccw')}${button('rotate-r', 'Rotate 15° right', 'rotate-cw')}${button('mirror', 'Mirror coordinates and reverse wedges', 'flip-horizontal-2')}</div>
        </div>
        <div id="chHint"></div>
        <div id="chPopover" hidden></div>
      </div>
      <div class="chRight"><div class="chTabs">${templates.map(([k, label]) => button('tab-' + k, label, null, label)).join('')}</div><div id="chPane"></div></div>
    </div>
    <div class="chInfo" id="chStats"></div>
    <div role="status" id="chError" hidden></div>
    <div class="chFoot">
      <input type="text" id="chTitle" aria-label="Structure name" maxlength="90" value="${e(layer?.iconName || '')}" placeholder="Structure name">
      <label class="chToggle"><input type="checkbox" id="chLibrary">Save to My icons</label>
      <span></span>
      <div><select id="chFormat" aria-label="File type">${options(downloadNames, 'mol')}</select>${button('export', 'Download structure', 'download', '', 'border')}</div>
      ${button('apply', layer ? 'Update structure' : 'Place in figure', layer ? 'check' : 'plus', layer ? 'Update structure' : 'Place in figure', 'primary')}
    </div>
  </div>`
  }
  function open({ layer, file } = {}) {
    if (layer && (!layer.chemical || layer.locked)) throw Error('Choose an unlocked chemical structure.')
    if (dialog.open) dialog.close()
    modal(layer ? 'Edit chemical structure' : 'Chemical structure', frame(layer))
    const el = $('#chem'),
      form = el.closest('form'),
      q = (key) => el.querySelector('#ch' + key)
    const control = (key) => el.querySelector('[data-ch="' + key + '"]')
    const pane = q('Pane'),
      scene = q('Canvas'),
      view = q('View'),
      pop = q('Popover'),
      status = q('Error')
    form.onsubmit = (event) => event.preventDefault()
    const active = () => dialog.open && el.isConnected
    let g = layer ? C.normalize(layer.chemical) : C.normalize({ atoms: [], bonds: [] }, true)
    let ids = [],
      bond = -1,
      modeKey = layer ? 'select' : 'single',
      tab = 'Draw',
      hover = null,
      gesture = null,
      pan = false,
      copy = null
    let focus = { x: 0, y: 0, zoom: 1.75 },
      stamp = 0,
      last = null,
      pending = 0,
      worker = null,
      workerKey = 0,
      delay = null,
      finish = false,
      record = null,
      values = ''
    const past = [],
      future = [],
      requests = new Map()
    function note(text = '', warning = false) {
      status.hidden = !text
      status.textContent = text
      status.classList.toggle('isWarning', warning)
    }
    function stop(reason) {
      clearTimeout(delay)
      worker?.terminate()
      worker = null
      for (const entry of requests.values()) {
        clearTimeout(entry.time)
        entry.reject(Error(reason))
      }
      requests.clear()
    }
    async function ask(input) {
      const job = F.prepare(input, DOMParser)
      if (!worker) {
        worker = new Worker(new URL('chem-worker.js', location.href))
        worker.onerror = () => stop('The drawing engine could not start. Reopen this panel to try again.')
        worker.onmessage = ({ data }) => {
          const entry = requests.get(data.id)
          if (!entry) return
          clearTimeout(entry.time)
          requests.delete(data.id)
          if (data.error) entry.reject(Error(data.error))
          else entry.resolve(data.result)
        }
      }
      const result = await new Promise((resolve, reject) => {
        const id = ++workerKey
        const time = setTimeout(
          () => stop('This structure took too long to analyze. Try a simpler drawing.'),
          10000,
        )
        requests.set(id, { resolve, reject, time })
        worker.postMessage({ id, job })
      })
      return F.finish(result, job)
    }
    function disabled() {
      const busy = finish || pending > 0,
        blank = !g.atoms.length
      for (const k of ['clean', 'clear', 'rotate-l', 'rotate-r', 'mirror', 'export'])
        control(k).disabled = blank || busy
      control('apply').disabled = blank || busy || last?.valid === false
      control('undo').disabled = !past.length || busy
      control('redo').disabled = !future.length || busy
      control('open').disabled = busy
      el.classList.toggle('chBusy', busy)
      el.setAttribute('aria-busy', String(busy))
    }
    function stats() {
      const p = last?.properties,
        v = last?.counts
      const formula = p?.formula ? e(p.formula).replace(/\d+/g, (k) => '<sub>' + k + '</sub>') : ''
      const mass = p?.molarMass
      q('Stats').innerHTML = `<div><span>Formula</span><strong>${formula || '–'}</strong></div>
      <div><span>Molar mass</span><strong>${mass ? mass.toFixed(3) + ' <small>g/mol</small>' : '–'}</strong></div>
      <div><span>Charge</span><strong>${p ? (p.charge > 0 ? '+' + p.charge : p.charge) : '–'}</strong></div>
      <div><span>Atoms</span><strong>${v?.atoms ?? g.atoms.length}</strong></div>
      <div><span>Bonds</span><strong>${v?.bonds ?? g.bonds.length}</strong></div>
      ${button('copy-smiles', 'Copy the current SMILES', 'copy', 'SMILES')}`
      control('copy-smiles').disabled = !p?.smiles
      lucide.createIcons({ root: q('Stats') })
      disabled()
    }
    function analyze() {
      const revision = ++stamp
      last = null
      stats()
      clearTimeout(delay)
      if (!g.atoms.length) return
      delay = setTimeout(async () => {
        try {
          const result = await ask({ type: 'graph', chemical: g })
          if (!active() || stamp !== revision) return
          g = result.chemical
          last = result
          if (!gesture) redraw()
          if (q('Smiles') && document.activeElement !== q('Smiles') && !values)
            q('Smiles').value = result.properties.smiles
          if (result.notes.length) note(result.notes.join(' '), true)
          stats()
        } catch (err) {
          if (!active() || stamp !== revision) return
          note(err.message, true)
        }
      }, 75)
    }
    function snapshot() {
      return { g, ids: [...ids], bond, name: q('Title').value, focus: { ...focus }, record, values }
    }
    function changeGraph(next, selection = [], chosen = -1, options = {}) {
      const normal = C.normalize(next, true)
      past.push(snapshot())
      if (past.length > 80) past.shift()
      future.length = 0
      g = normal
      ids = selection
      bond = chosen
      hover = null
      values = ''
      if (options.name != null) q('Title').value = options.name
      if (options.record !== undefined) record = options.record
      if (options.fit) fit()
      note()
      if (options.result) {
        ++stamp
        clearTimeout(delay)
        last = options.result
        note(last.notes.join(' '), true)
        stats()
      } else analyze()
      redraw()
      if (!options.keep) side()
    }
    function back(from, to) {
      if (!from.length) return
      to.push(snapshot())
      const prev = from.pop()
      ;({ g, ids, bond, focus, record, values } = prev)
      q('Title').value = prev.name
      note()
      analyze()
      redraw()
      side()
    }

    function buildPanel() {
      const available = g.atoms.length
      const text = values || last?.properties.smiles || ''
      return `<div class="chBetween"><strong>SMILES</strong>${button('from-smiles', 'Load this SMILES', 'arrow-right', 'Load', 'chLink')}</div>
      <textarea id="chSmiles" aria-label="SMILES string" spellcheck="false" placeholder="Paste a SMILES string">${e(text)}</textarea>
      ${record ? `<div class="chFile"><span>${e(record.name)}</span>${record.count > 1 ? `<label>Record <input data-ch-field="record" type="number" min="1" max="${record.count}" value="${record.index}"> of ${record.count}</label>` : ''}</div>` : ''}
      <div class="chSeparator"></div>
      <div class="chBetween"><strong>Start from a structure</strong></div>
      <div class="chExamples">${S.presets
        .slice(0, 6)
        .map(([label], i) => button('example-' + i, 'Open ' + label, null, label))
        .join('')}</div>
      <select id="chExamples" aria-label="More examples">${options(Object.fromEntries([['', 'More examples…'], ...S.presets.slice(6).map(([label], i) => ['e' + (i + 6), label])]), '')}</select>
      <div class="chSeparator"></div>
      <div class="chBetween"><strong>Hydrogens</strong></div>
      <div class="chPair"><button type="button" data-ch="expand" ${available ? '' : 'disabled'}>Expand</button><button type="button" data-ch="condense" ${available ? '' : 'disabled'}>Condense</button></div>
      <p class="chCaption">Open a local MOL, SDF, SMILES, CDX or CDXML file, or drop it on the canvas.</p>`
    }
    function selectionPanel() {
      if (!ids.length && bond < 0)
        return `<div class="chGuide">${ico('mouse-pointer-2')}<strong>Choose an atom or bond</strong><p>Use Select, then click a bond or drag a box around atoms. Hold Shift, Option or Control to change the selection.</p>
    ${button('tool-select', 'Use selection tool', 'mouse-pointer-2', 'Select', 'border')}${button('all', 'Select every atom', 'square-dashed', 'Select all')}</div>`
      const b = g.bonds[bond],
        a = ids.length === 1 ? g.atoms[ids[0]] : null,
        first = b || a || g.atoms[ids[0]]
      let content = ''
      if (b)
        content = `<strong>Bond ${bond + 1}</strong><p class="chCaption">Atom ${b.from + 1} to atom ${b.to + 1}</p>
      ${select('bond.type', 'Type', C.types, b.type)}
      ${b.type === 'double' ? select('bond.side', 'Second line', { auto: 'Automatic', center: 'Center', left: 'Left', right: 'Right' }, b.side || 'auto') : ''}
      ${button('reverse', 'Reverse this bond', 'arrow-left-right', 'Reverse ends', 'chFull border')}`
      else if (a)
        content = `<div class="chBetween"><strong>Atom ${ids[0] + 1} · ${a.element}</strong>${button('replace-element', 'Choose a different element', 'grid-3x3', 'Change', 'chLink')}</div>
      ${input('atom.charge', 'Charge', 'number', a.charge ?? 0, 'min="-8" max="8"')}
      ${input('atom.isotope', 'Isotope', 'number', a.isotope ?? '', 'min="0" max="400" placeholder="Natural"')}
      ${input('atom.map', 'Map number', 'number', a.map ?? '', 'min="0" max="9999" placeholder="Off"')}
      ${select('atom.radical', 'Radical', { 0: 'None', 1: 'Singlet', 2: 'Doublet', 3: 'Triplet' }, a.radical || 0)}
      ${select('atom.hSide', 'H position', { auto: 'Auto', left: 'Left', right: 'Right', up: 'Above', down: 'Below' }, a.hSide || 'auto')}
      ${button('component', 'Select whole connected structure', 'network', 'Select fragment', 'chFull border')}`
      else
        content = `<div class="chBetween"><strong>${ids.length} atoms</strong>${button('all', 'Select every atom', 'square-dashed', 'Select all', 'chLink')}</div><p class="chCaption">Drag the selected atoms or use the arrow keys to move. Rotate them with the controls on the canvas.</p>`
      return `<div class="chStack">${content}<div class="chSeparator"></div>
      ${input('paint.color', 'Color', 'color', first.color || C.palette[first.element] || g.style.ink)}
      <div class="chBetween"><strong>Highlight</strong>
        <div class="chDots">${['#ffe69b', '#bfeee4', '#c9deff', '#f9c2ce', '#dbd1ff'].map((v) => button('highlight-' + v, 'Highlight ' + v, null, `<i style="background:${v}"></i>`)).join('')}</div>
      </div>
      ${input('paint.highlight', 'Custom highlight', 'color', first.highlight || '#ffe69b')}
      ${button('remove-ink', 'Clear individual paint overrides', 'rotate-ccw', 'Reset colors', 'chFull')}
      <div class="chPair">${button('duplicate', 'Duplicate selection', 'copy', 'Copy')}${button('remove', 'Remove selection', 'trash-2', 'Delete')}</div></div>`
    }
    function side() {
      const scroll = tab === pane.dataset.tab ? pane.scrollTop : 0
      pane.innerHTML =
        tab === 'Draw' ? buildPanel() : tab === 'style' ? stylePanel(g.style) : selectionPanel()
      for (const [k] of templates) control('tab-' + k).setAttribute('aria-pressed', String(tab === k))
      pane.dataset.tab = tab
      pane.scrollTop = scroll
      tools()
      lucide.createIcons({ root: pane })
    }
    function tools() {
      for (const b of el.querySelectorAll('.chTools [data-ch]')) {
        const key = b.dataset.ch
        b.setAttribute(
          'aria-pressed',
          String(
            key === 'tool-' + modeKey ||
              key === modeKey ||
              (key === 'elements' && modeKey.startsWith('atom-') && !quick.includes(modeKey.slice(5))) ||
              (key === 'rings' && ['ring3', 'ring4', 'ring7', 'ring8'].includes(modeKey)),
          ),
        )
      }
      const label = modeKey.startsWith('atom-')
        ? 'Place ' + modeKey.slice(5)
        : toolNames[modeKey].split(' · ')[0]
      const guide =
        modeKey === 'select'
          ? 'Drag to select or move. Double-click an atom to select its fragment.'
          : modeKey === 'hand'
            ? 'Drag to pan. Scroll to zoom.'
            : modeKey === 'erase'
              ? 'Click an atom or bond to erase it.'
              : modeKey in C.types
                ? 'Drag from an atom or click to extend. Shift allows any angle.'
                : modeKey.startsWith('ring') || modeKey === 'benzene'
                  ? 'Click an atom to join a ring or drag from a bond to fuse it.'
                  : modeKey.startsWith('atom-')
                    ? 'Click a blank spot to place an atom or an existing atom to replace it.'
                    : 'Click an atom to change its charge.'
      q('Hint').innerHTML = `<strong>${e(label)}</strong><span>${e(guide)}</span>`
      scene.dataset.tool = modeKey
    }
    function choose(mode) {
      modeKey = mode
      if (mode !== 'select' && mode !== 'hand') {
        ids = []
        bond = -1
        if (tab === 'edit') tab = 'Draw'
      }
      pop.hidden = true
      redraw()
      side()
      scene.focus({ preventScroll: true })
    }
    function fit() {
      const box = C.draw(g)
      const w = scene.clientWidth,
        h = scene.clientHeight
      focus = {
        x: box.x + box.w / 2,
        y: box.y + box.h / 2,
        zoom: g.atoms.length ? Math.max(0.05, Math.min(3.2, (w - 54) / box.w, (h - 100) / box.h)) : 1.75,
      }
      redraw()
    }
    function zoomBy(f, p = focus) {
      const z = Math.max(0.035, Math.min(6, focus.zoom * f))
      focus = {
        x: p.x + ((focus.x - p.x) * focus.zoom) / z,
        y: p.y + ((focus.y - p.y) * focus.zoom) / z,
        zoom: z,
      }
      redraw()
    }
    function coordinates(evt) {
      const b = view.getBoundingClientRect()
      return {
        x: (evt.clientX - b.left - b.width / 2) / focus.zoom + focus.x,
        y: (evt.clientY - b.top - b.height / 2) / focus.zoom + focus.y,
      }
    }
    function aim(p) {
      return S.hit(g, p, Math.min(14, Math.max(7, 14 / focus.zoom)))
    }
    function marks(item, graph = g) {
      if (item?.atom != null) {
        const a = graph.atoms[item.atom]
        return a ? `<circle cx="${a.x}" cy="${a.y}" r="${Math.max(g.style.font * 0.72, 9)}"/>` : ''
      }
      if (item?.bond != null) {
        const b = graph.bonds[item.bond]
        if (!b) return ''
        const a = graph.atoms[b.from],
          v = graph.atoms[b.to]
        return `<path d="M${a.x} ${a.y}L${v.x} ${v.y}" fill="none" stroke-width="13" stroke-linecap="round"/>`
      }
      return ''
    }
    function feedback() {
      const erase = modeKey === 'erase'
      const color = erase ? '#d82b49' : '#6546df'
      let hint =
        hover && !gesture
          ? `<g fill="${erase ? '#ffdee5' : '#e5deff'}" stroke="${color}" stroke-width="1" opacity=".8">${marks(hover)}</g>`
          : ''
      if (gesture?.kind === 'rect') {
        const { x, y, w, h } = C.extent([gesture.start, gesture.end])
        hint = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#6340dc" fill-opacity=".08" stroke="#6747dc" stroke-width="${1.25 / focus.zoom}" stroke-dasharray="3 2"/>`
      }
      if (gesture?.kind === 'bond') {
        const s = gesture.segment
        hint = s
          ? `<path d="M${s.a.x} ${s.a.y}L${s.b.x} ${s.b.y}" stroke="#7353e8" stroke-linecap="round" stroke-width="2.7"/><circle cx="${s.b.x}" cy="${s.b.y}" r="${s.to >= 0 ? 7 : 3}" fill="none" stroke="#6546df" stroke-width="1.6"/>`
          : ''
      }
      if (gesture?.kind === 'ring' && gesture.preview) {
        hint = gesture.preview.graph.bonds
          .slice(g.bonds.length)
          .map((b) => {
            const a = gesture.preview.graph.atoms[b.from],
              v = gesture.preview.graph.atoms[b.to]
            return `<path d="M${a.x} ${a.y} L${v.x} ${v.y}" stroke="#7859de" stroke-width="2" stroke-linecap="round"/>`
          })
          .join('')
      }
      q('Hover').innerHTML = hint
    }
    function redraw(preview = g) {
      const w = scene.clientWidth / focus.zoom,
        h = scene.clientHeight / focus.zoom
      view.setAttribute('viewBox', [focus.x - w / 2, focus.y - h / 2, w, h].join(' '))
      q('Empty').hidden = !!g.atoms.length || !!gesture
      q('Zoom').textContent = Math.round(focus.zoom * 100) + '%'
      const pick =
        ids.map((atom) => marks({ atom }, preview)).join('') + (bond >= 0 ? marks({ bond }, preview) : '')
      q('Marks').innerHTML = `<g fill="#e1dcff" stroke="#c7bbff" stroke-width=".8">${pick}</g>`
      q('Art').innerHTML = C.draw(preview).body
      feedback()
    }
    function updateGesture(evt) {
      const p = coordinates(evt)
      const drag = gesture
      if (!drag) {
        hover = aim(p)
        feedback()
        return
      }
      if (drag.kind === 'pan') {
        focus.x = drag.focus.x - (evt.clientX - drag.clientX) / focus.zoom
        focus.y = drag.focus.y - (evt.clientY - drag.clientY) / focus.zoom
        redraw()
        return
      }
      drag.end = p
      drag.moved ||= C.distance(p, drag.start) * focus.zoom > 4
      if (drag.kind === 'bond') drag.segment = S.segment(g, drag.start, p, drag.hit?.atom, evt.shiftKey)
      if (drag.kind === 'ring') {
        const size = modeKey === 'benzene' ? 6 : +modeKey.slice(4)
        drag.preview = S.stamp(g, drag.hit, drag.start, size, modeKey === 'benzene', drag.moved ? p : null)
      }
      if (drag.kind === 'move' && drag.moved) {
        const dx = p.x - drag.start.x,
          dy = p.y - drag.start.y
        drag.preview = S.move(g, drag.moving, dx, dy)
        redraw(drag.preview)
      } else feedback()
    }

    function selectedAtoms() {
      return bond < 0 ? [...ids] : [g.bonds[bond].from, g.bonds[bond].to]
    }
    function selectAtoms(atoms, key = -1) {
      ids = atoms
      bond = key
      if (ids.length || bond >= 0) tab = 'edit'
      modeKey = 'select'
      redraw()
      side()
    }
    function changeAtom(i, key, value) {
      const atoms = g.atoms.slice()
      const a = (atoms[i] = { ...atoms[i] })
      if (value === 'auto' || value === 0) delete a[key]
      else a[key] = value
      if (key === 'element') {
        delete a.isotope
        delete a.valence
        delete a.radical
      }
      changeGraph(S.uncache({ ...g, atoms }, [i]), modeKey === 'select' ? [i] : [])
    }
    function clickTool(hit, p) {
      if (modeKey === 'erase') {
        if (hit) changeGraph(S.erase(g, hit.atom != null ? [hit.atom] : [], hit.bond))
      } else if (modeKey.startsWith('atom-')) {
        const element = modeKey.slice(5)
        if (hit?.atom != null) changeAtom(hit.atom, 'element', element)
        else if (hit?.bond != null) {
          const b = g.bonds[hit.bond],
            a = g.atoms[b.from],
            v = g.atoms[b.to]
          const i = g.atoms.length
          const base = S.erase(g, [], hit.bond)
          base.atoms.push({ element, x: (a.x + v.x) / 2, y: (a.y + v.y) / 2 })
          changeGraph(S.insertBond(S.insertBond(base, b.from, i, b.type), i, b.to, 'single'))
        } else changeGraph({ ...g, atoms: [...g.atoms, { ...p, element }] })
      } else if (modeKey === 'positive' || modeKey === 'negative') {
        if (hit?.atom == null) return note('Choose an atom to change its charge.')
        changeAtom(hit.atom, 'charge', (g.atoms[hit.atom].charge || 0) + (modeKey === 'positive' ? 1 : -1))
      } else if (modeKey in C.types && hit?.bond != null) {
        const b = g.bonds[hit.bond]
        changeGraph(S.insertBond(g, b.from, b.to, modeKey, true))
      }
    }
    function pointerDown(evt) {
      if (!pop.hidden) {
        pop.hidden = true
        return
      }
      if (finish || pending || gesture || evt.button > 2 || evt.target.closest('button,.chFloat,.chRotate'))
        return
      evt.preventDefault()
      scene.focus({ preventScroll: true })
      const p = coordinates(evt),
        hit = aim(p)
      let kind = 'click',
        moving = [],
        add = evt.shiftKey || evt.altKey || evt.ctrlKey || evt.metaKey
      if (evt.button === 1 || pan || modeKey === 'hand') kind = 'pan'
      else if (modeKey === 'select' || evt.button === 2) {
        if (!hit) kind = 'rect'
        else {
          const chosen = hit.atom != null ? [hit.atom] : [g.bonds[hit.bond].from, g.bonds[hit.bond].to]
          if (add && evt.button !== 2) {
            const picked = new Set(selectedAtoms())
            for (const id of chosen) if (!picked.delete(id)) picked.add(id)
            selectAtoms([...picked])
            return
          }
          if (!chosen.every((i) => ids.includes(i)) || evt.button === 2)
            selectAtoms(hit.atom != null ? chosen : [], hit.bond ?? -1)
          if (evt.button === 2) return
          moving = selectedAtoms()
          kind = 'move'
        }
      } else if (modeKey in C.types && hit?.bond == null) kind = 'bond'
      else if (modeKey.startsWith('ring') || modeKey === 'benzene') kind = 'ring'
      gesture = {
        kind,
        start: p,
        end: p,
        hit,
        moving,
        add,
        focus: { ...focus },
        clientX: evt.clientX,
        clientY: evt.clientY,
        pointer: evt.pointerId,
      }
      scene.setPointerCapture(evt.pointerId)
      hover = null
      q('Empty').hidden = true
      updateGesture(evt)
    }
    function pointerUp(evt) {
      if (!gesture || gesture.pointer !== evt.pointerId) return
      updateGesture(evt)
      const drag = gesture
      gesture = null
      if (scene.hasPointerCapture(evt.pointerId)) scene.releasePointerCapture(evt.pointerId)
      const { hit, start, end, moved, kind, preview } = drag
      if (kind === 'bond') {
        const segment = moved
          ? drag.segment
          : S.segment(g, start, hit?.atom != null ? g.atoms[hit.atom] : start, hit?.atom, false)
        changeGraph(S.extend(g, segment, modeKey))
      } else if (kind === 'ring') changeGraph(preview.graph)
      else if (kind === 'move') {
        if (moved) changeGraph(preview, ids, bond)
        else if (hit?.atom != null && evt.detail !== 2) selectAtoms([hit.atom])
        else selectAtoms([], hit?.bond ?? -1)
      } else if (kind === 'rect') {
        const b = C.extent([start, end])
        const index = drag.add ? new Set(selectedAtoms()) : new Set()
        if (moved)
          g.atoms.forEach((a, i) => {
            if (a.x >= b.x && a.x <= b.x + b.w && a.y >= b.y && a.y <= b.y + b.h) index.add(i)
          })
        selectAtoms([...index])
      } else if (kind === 'click') clickTool(hit, start)
      redraw()
    }
    function problem(error) {
      if (!active()) return
      gesture = null
      hover = null
      note(error.message || 'Check this edit.', true)
      redraw()
      side()
    }
    const attempt = (fn) => (evt) => {
      try {
        fn(evt)
      } catch (err) {
        problem(err)
      }
    }
    scene.onpointerdown = attempt(pointerDown)
    scene.onpointermove = attempt((evt) => {
      if (!gesture || gesture.pointer === evt.pointerId) updateGesture(evt)
    })
    scene.onpointerup = attempt(pointerUp)
    scene.onpointercancel = () => {
      gesture = null
      hover = null
      redraw()
    }
    scene.onpointerleave = () => {
      hover = null
      feedback()
    }
    scene.oncontextmenu = (evt) => evt.preventDefault()
    scene.ondblclick = (evt) => {
      if (modeKey !== 'select' || evt.target.closest('button')) return
      const hit = aim(coordinates(evt))
      if (hit?.atom != null) selectAtoms(C.fragments(g).find((ids) => ids.includes(hit.atom)) || [])
    }
    scene.addEventListener(
      'wheel',
      (evt) => {
        evt.preventDefault()
        if (!gesture) zoomBy(Math.exp(-evt.deltaY * 0.0019), coordinates(evt))
      },
      { passive: false },
    )
    function chooseElement(element, replace = false) {
      if (replace && ids.length === 1) changeAtom(ids[0], 'element', element)
      else choose('atom-' + element)
      pop.hidden = true
    }
    async function loadStructure(job, name = '', source = null) {
      if (pending || finish) return
      ++pending
      ++stamp
      clearTimeout(delay)
      note('Reading drawing…')
      disabled()
      try {
        const data = await ask(job)
        if (!active()) return
        modeKey = 'select'
        if (job.type !== 'graph') tab = 'Draw'
        const inputName = name || data.title || data.properties.formula
        const keep = job.type === 'graph'
        changeGraph(data.chemical, [], -1, {
          fit: true,
          result: data,
          name: keep ? undefined : inputName || '',
          record: keep
            ? record
            : source
              ? { source, name: source.name, count: data.records, index: job.record || 1 }
              : null,
        })
      } catch (err) {
        if (active()) note(err.message, true)
      } finally {
        pending--
        if (active()) disabled()
      }
    }
    async function readFile(file, index = 1) {
      try {
        if (!file) return
        const type = F.fileType(file.name)
        if (!type || file.size > F.maxBytes)
          throw Error('Choose a MOL, SDF, SMILES, CDX or CDXML file up to 3 MB.')
        const content =
          type === 'cdx' ? { bytes: new Uint8Array(await file.arrayBuffer()) } : { text: await file.text() }
        if (active())
          await loadStructure(
            { type, ...content, record: index, style: g.style },
            type === 'cdx' || type === 'cdxml' ? file.name.replace(/\.[^.]+$/, '') : '',
            file,
          )
      } catch (err) {
        if (active()) note(err.message, true)
      }
    }
    function example(i) {
      const [name, text] = S.presets[i]
      return loadStructure({ type: 'smiles', text, style: g.style }, name)
    }
    function fromSmiles() {
      const text = q('Smiles').value.trim()
      if (!text) return note('Paste a SMILES string to load.')
      return loadStructure({ type: 'smiles', text, style: g.style })
    }
    function title(data) {
      return (q('Title').value.trim() || data.properties.formula || 'Chemical structure').slice(0, 90)
    }
    async function save(exporting = false) {
      if (finish || pending || !g.atoms.length) return
      finish = true
      disabled()
      const format = exporting ? q('Format').value : ''
      try {
        const data = await ask({
          type: 'graph',
          chemical: g,
          format: format === 'svg' ? undefined : format || undefined,
          name: q('Title').value.trim(),
        })
        if (!active()) return
        if (!data.valid) throw Error(data.notes.join(' ') || 'Check the structure first.')
        const name = title(data),
          chemical = data.chemical,
          art = C.draw(chemical)
        if (exporting) {
          if (format === 'svg') download(art.svg, 'image/svg+xml', 'svg', name)
          else download(data.bytes || data.text, F.mime(format), F.extension(format), name)
          return
        }
        const result = engine.author.edit(doc, [
          {
            op: 'chemical',
            ...(layer ? { ids: [layer.id] } : {}),
            options: { action: layer ? 'update' : 'insert', chemical, name },
          },
        ])
        const library = q('Library').checked
        if (library)
          await personalStore('put', {
            id: id(),
            name,
            created: Date.now(),
            w: art.w,
            h: art.h,
            src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(art.svg),
            editable: { chemical, iconName: name },
          })
        if (!active()) return
        dialog.close()
        mode = 'select'
        toolbar()
        change(() => {
          doc = result.doc
          sel = result.selection
        })
        if (library) {
          openPanel('personal')
          toast('Saved to My icons')
        }
      } catch (err) {
        if (active()) note(err.message, true)
      } finally {
        finish = false
        if (active()) disabled()
      }
    }
    function paste(source) {
      if (!source?.atoms?.length) throw Error('Choose atoms or a bond first.')
      const offset = 28
      const moved = S.move(source, S.indices(source), offset, offset)
      const { graph, added } = S.append(g, moved)
      changeGraph(graph, added)
      copy = moved
    }
    function selectedPaint(key, value) {
      changeGraph(S.paint(g, ids, bond, key, value), ids, bond)
    }
    function showPop(body, type) {
      pop.innerHTML = body
      pop.dataset.kind = type
      pop.hidden = false
      lucide.createIcons({ root: pop })
    }
    async function action(key) {
      if (finish || pending) return
      const oldPop = pop.hidden ? '' : pop.dataset.kind
      pop.hidden = true
      if (key.startsWith('tool-')) return choose(key.slice(5))
      if (key.startsWith('atom-')) return chooseElement(key.slice(5), oldPop === 'replace')
      if (key.startsWith('look-'))
        return changeGraph({ ...g, style: C.settings({ look: key.slice(5) }) }, ids, bond)
      if (key.startsWith('highlight-')) return selectedPaint('highlight', key.slice(10))
      if (key.startsWith('example-')) return example(+key.slice(8))
      if (key.startsWith('tab-')) {
        tab = key.slice(4)
        if (tab === 'edit') modeKey = 'select'
        side()
        return
      }
      if (['clean', 'expand', 'condense'].includes(key)) {
        if (g.atoms.length) return loadStructure({ type: 'graph', chemical: g, action: key })
        return
      }
      switch (key) {
        case 'zoom-in':
          return zoomBy(1.2)
        case 'zoom-out':
          return zoomBy(1 / 1.2)
        case 'fit':
          return fit()
        case 'undo':
          return back(past, future)
        case 'redo':
          return back(future, past)
        case 'clear':
          tab = 'Draw'
          modeKey = 'single'
          return changeGraph({ atoms: [], bonds: [], style: g.style }, [], -1, {
            fit: true,
            name: '',
            record: null,
          })
        case 'all':
          return selectAtoms(S.indices(g))
        case 'component':
          return selectAtoms(C.fragments(g).find((v) => v.includes(ids[0])) || [])
        case 'copy':
          copy = C.subset(g, selectedAtoms())
          return
        case 'paste':
          return paste(copy)
        case 'duplicate':
          return paste(C.subset(g, selectedAtoms()))
        case 'remove':
          if (ids.length || bond >= 0) return changeGraph(S.erase(g, ids, bond))
          return
        case 'remove-ink':
          return changeGraph(S.paint(S.paint(g, ids, bond, 'color'), ids, bond, 'highlight'), ids, bond)
        case 'reverse': {
          const b = g.bonds[bond]
          return changeGraph(S.insertBond(g, b.to, b.from, b.type), [], bond)
        }
        case 'rotate-l':
        case 'rotate-r':
        case 'mirror': {
          if (!g.atoms.length) return
          const members = selectedAtoms()
          if (
            key === 'mirror' &&
            members.length &&
            C.fragments(g).some(
              (comp) => comp.some((i) => members.includes(i)) && comp.some((i) => !members.includes(i)),
            )
          )
            throw Error('Select an entire fragment before mirroring.')
          return changeGraph(
            C.transform(
              g,
              key === 'mirror' ? 0 : key === 'rotate-l' ? -15 : 15,
              key === 'mirror',
              members.length > 1 ? members : undefined,
            ),
            ids,
            bond,
          )
        }
        case 'elements':
        case 'replace-element':
          return showPop(
            elementsPanel(key === 'replace-element' ? g.atoms[ids[0]].element : modeKey.slice(5)),
            key === 'replace-element' ? 'replace' : 'elements',
          )
        case 'rings':
          return showPop(
            `<div class="chBetween"><strong>Ring size</strong>${button('close-pop', 'Close ring choices', 'x')}</div><div class="chRingPicker">${[3, 4, 5, 6, 7, 8].map((i) => button('tool-ring' + i, toolNames['ring' + i], 'ring' + i, String(i))).join('')}</div>`,
            'rings',
          )
        case 'open':
          return q('Open').click()
        case 'from-smiles':
          return fromSmiles()
        case 'copy-smiles':
          if (last?.properties.smiles) {
            try {
              await navigator.clipboard.writeText(last.properties.smiles)
              note('SMILES copied.')
            } catch {
              tab = 'Draw'
              side()
              q('Smiles').value = last.properties.smiles
              q('Smiles').select()
              note('Press Control or ⌘ C to copy the SMILES.')
            }
          }
          return
        case 'apply':
          return save()
        case 'export':
          return save(true)
      }
    }

    function choice(key) {
      action(key).catch(problem)
    }
    el.addEventListener('click', (evt) => {
      const button = evt.target.closest('button[data-ch]')
      if (button) choice(button.dataset.ch)
    })
    el.addEventListener(
      'input',
      attempt((evt) => {
        const t = evt.target
        if (t.id === 'chSmiles') values = t.value
        if (t.type === 'range' && t.dataset.chField?.startsWith('style.')) {
          const key = t.dataset.chField.split('.')[1]
          t.parentElement.querySelector('output').value = t.value
          redraw({ ...g, style: { ...g.style, [key]: +t.value } })
        }
      }),
    )
    el.addEventListener(
      'change',
      attempt((evt) => {
        const t = evt.target
        if (t.id === 'chOpen') {
          const file = t.files[0]
          t.value = ''
          return readFile(file)
        }
        if (t.id === 'chExamples' && t.value) return example(+t.value.slice(1))
        if (!t.dataset.chField || pending || finish) return
        const [where, key] = t.dataset.chField.split('.')
        const value =
          t.type === 'checkbox'
            ? t.checked
            : ['number', 'range'].includes(t.type) || key === 'radical'
              ? Number(t.value)
              : t.value
        if (where === 'style')
          changeGraph({ ...g, style: { ...g.style, [key]: value } }, ids, bond, { keep: true })
        if (where === 'atom' && ids.length === 1) changeAtom(ids[0], key, value)
        if (where === 'bond' && bond >= 0) {
          const bonds = g.bonds.slice(),
            b = (bonds[bond] = { ...bonds[bond] })
          if (value === 'auto') delete b[key]
          else b[key] = value
          changeGraph(S.uncache({ ...g, bonds }), [], bond)
        }
        if (where === 'paint') selectedPaint(key, value)
        if (where === 'record' && record) return readFile(record.source, value)
      }),
    )
    el.ondragover = (evt) => {
      evt.preventDefault()
    }
    el.ondrop = (evt) => {
      evt.preventDefault()
      readFile(evt.dataTransfer.files[0])
    }
    form.addEventListener('keydown', (evt) => {
      if (evt.key === 'Escape') {
        if (!pop.hidden || gesture) {
          evt.preventDefault()
          pop.hidden = true
          hover = null
          gesture = null
          redraw()
        }
        return
      }
      if (evt.target.id === 'chSmiles' && evt.key === 'Enter' && !evt.shiftKey) {
        evt.preventDefault()
        choice('from-smiles')
        return
      }
      if (evt.target.closest('input,textarea,select') || gesture || finish || pending) return
      const mod = evt.metaKey || evt.ctrlKey,
        key = evt.key.toLowerCase()
      const commands = mod
        ? { z: evt.shiftKey ? 'redo' : 'undo', y: 'redo', a: 'all', d: 'duplicate', c: 'copy', v: 'paste' }
        : {
            v: 'tool-select',
            e: 'tool-erase',
            r: 'tool-benzene',
            1: 'tool-single',
            2: 'tool-double',
            3: 'tool-triple',
            4: 'tool-up',
            5: 'tool-down',
            '+': 'tool-positive',
            '-': 'tool-negative',
            '=': 'tool-positive',
            backspace: 'remove',
            delete: 'remove',
          }
      let cmd = Object.hasOwn(commands, key) ? commands[key] : null
      if (!mod && quick.includes(key.toUpperCase())) cmd = 'atom-' + key.toUpperCase()
      if (cmd) {
        evt.preventDefault()
        if (cmd.startsWith('atom-') && modeKey === 'select' && ids.length === 1)
          attempt(() => chooseElement(cmd.slice(5), true))()
        else choice(cmd)
      } else if (key === ' ' && evt.target === scene) {
        evt.preventDefault()
        pan = true
      } else if (key.startsWith('arrow') && selectedAtoms().length) {
        evt.preventDefault()
        const d = (evt.shiftKey ? 10 : 1) / focus.zoom
        const x = key === 'arrowleft' ? -d : key === 'arrowright' ? d : 0,
          y = key === 'arrowup' ? -d : key === 'arrowdown' ? d : 0
        attempt(() => changeGraph(S.move(g, selectedAtoms(), x, y), ids, bond))()
      }
    })
    form.onkeyup = (evt) => {
      if (evt.key === ' ') pan = false
    }
    scene.onblur = () => {
      pan = false
    }
    const ro = new ResizeObserver(() => {
      if (!active() || gesture) return
      const box = C.draw(g)
      const w = scene.clientWidth / focus.zoom,
        h = scene.clientHeight / focus.zoom
      const clipped =
        box.x < focus.x - w / 2 ||
        box.x + box.w > focus.x + w / 2 ||
        box.y < focus.y - h / 2 ||
        box.y + box.h > focus.y + h / 2
      if (g.atoms.length && clipped) fit()
      else redraw()
    })
    ro.observe(scene)
    const cleanup = () => {
      if (active()) return
      ++stamp
      stop('Sketch closed.')
      ro.disconnect()
      dialog.removeEventListener('close', cleanup)
    }
    dialog.addEventListener('close', cleanup)
    side()
    fit()
    analyze()
    if (file) readFile(file)
    else scene.focus({ preventScroll: true })
  }
  function file(file) {
    try {
      open({ file })
    } catch (err) {
      toast(err.message)
    }
  }
  return { open, file }
})()
acts.chemistry = () => ChemicalUI.open()
acts.editChemical = () => {
  const layer = one()
  if (sel.length !== 1 || !layer?.chemical) return toast('Select a chemical structure to edit.')
  try {
    ChemicalUI.open({ layer })
  } catch (err) {
    toast(err.message)
  }
}
