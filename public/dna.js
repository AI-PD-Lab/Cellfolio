const duplexLooks = [
  ['letters', 'Base pairs'],
  ['tiles', 'Color blocks'],
  ['beads', 'Beaded'],
  ['twist', 'Double helix'],
  ['rungs', 'Ladder'],
  ['single', 'Single strand'],
]
function dnaStyle(key) {
  return engine.duplexData({
    look: key === 'single' ? 'letters' : key,
    single: key === 'single',
    sites: key === 'twist' ? 30 : 18,
    weight: key === 'twist' ? 4 : 3,
  })
}
function dnaTiles(prefs) {
  return (
    '<h3>DNA strands</h3><div class="patternList dnaTiles">' +
    duplexLooks
      .map(([key, label]) => {
        const duplex = dnaStyle(key)
        duplex.sites = key === 'twist' ? 18 : 7
        duplex.labels = false
        const o = {
          key: 'unit_dna',
          w: 94,
          h: 38,
          unit: 36,
          points: [
            [0.065, 0.5],
            [0.935, 0.5],
          ],
          spacing: 1,
          duplex,
        }
        return (
          '<button data-duplex="' +
          key +
          '" class="' +
          (prefs.duplex && (prefs.duplex.single ? 'single' : prefs.duplex.look) === key ? 'active' : '') +
          '" title="' +
          label +
          '"><svg viewBox="0 0 94 38">' +
          drawDuplex(o, false) +
          '</svg><span>' +
          label +
          '</span></button>'
        )
      })
      .join('') +
    '</div>'
  )
}
function dnaControls(o) {
  const d = o.duplex
  if (!d) return ''
  const [a, b, c, e] = d.ends
  return (
    '<div class="dnaPanel"><h3>Strand lengths</h3><div class="dnaLengths">' +
    '<span style="color:' +
    d.first +
    '">A · ' +
    (o.closed ? d.sites : d.sites - a - b) +
    '</span>' +
    (d.single
      ? ''
      : '<span style="color:' + d.second + '">B · ' + (o.closed ? d.sites : d.sites - c - e) + '</span>') +
    '</div>' +
    '<label class="dnaRow">Positions<input type="number" min="3" max="180" data-dna="sites" value="' +
    d.sites +
    (d.sequence
      ? '" readonly title="Edit the letters below or clear the sequence to change the number of positions."></label>'
      : '"></label>') +
    (o.closed
      ? '<p class="sub">Open the ring to adjust the four ends.</p>'
      : '<div class="dnaEnds"><span>Trim</span><span>Start</span><span>End</span>' +
        [0, 1]
          .slice(0, d.single ? 1 : 2)
          .map(
            (s) =>
              '<strong style="color:' +
              (s ? d.second : d.first) +
              '">Strand ' +
              (s ? 'B' : 'A') +
              '</strong>' +
              [0, 1]
                .map((j) => {
                  const i = s * 2 + j
                  return (
                    '<label title="Trim ' +
                    (j ? 'end' : 'start') +
                    '"><input aria-label="Strand ' +
                    (s ? 'B' : 'A') +
                    ' ' +
                    (j ? 'end' : 'start') +
                    ' trim" type="number" data-end="' +
                    i +
                    '" min="0" max="' +
                    (d.sites - 1 - d.ends[i ^ 1]) +
                    '" value="' +
                    d.ends[i] +
                    '"></label>'
                  )
                })
                .join(''),
          )
          .join('') +
        '</div><p class="sub">Trim in bases or drag a colored square at either end. Blue points bend the path.</p><div class="dnaQuick"><button data-brush-action="flush">Blunt ends</button><button data-brush-action="stagger">Stagger</button></div>') +
    '<div class="dnaRow"><label>Strand A<input type="color" data-dna="first" value="' +
    d.first +
    '"></label>' +
    (d.single
      ? ''
      : '<label>Strand B<input type="color" data-dna="second" value="' + d.second + '"></label>') +
    '</div>' +
    (d.colors
      ? '<div class="dnaRow basePaint">' +
        Array.from('ATCG')
          .map(
            (base, i) =>
              '<label>' +
              base +
              '<input type="color" data-base="' +
              i +
              '" value="' +
              d.bases[i] +
              '"></label>',
          )
          .join('') +
        '</div>'
      : '') +
    '<label class="dnaRow">Stroke<input type="number" min="1" max="6" step=".5" data-dna="weight" value="' +
    d.weight +
    '"></label>' +
    [
      ['colors', 'Color by base'],
      ['labels', 'Label 5′ and 3′ ends'],
      ['single', 'Single strand'],
    ]
      .map(
        ([k, label]) =>
          '<label class="dnaCheck"><input data-dna="' +
          k +
          '" type="checkbox" ' +
          (d[k] ? 'checked' : '') +
          '>' +
          label +
          '</label>',
      )
      .join('') +
    '<label class="dna-panel-seq">Strand A · 5′ to 3′<textarea data-dna="sequence" rows="2" maxlength="360" placeholder="ATGCCATGTA…">' +
    esc(d.sequence || '') +
    '</textarea></label><p class="sub">Use 3–180 bases. The other strand updates automatically. Leave blank for a schematic.</p></div>'
  )
}
function changeDuplex(input, prefs, modify) {
  const d = clone(prefs.duplex)
  if (!d) return
  if (input.dataset.dna === 'sequence') {
    delete d.schematic
    const value = input.value.toUpperCase().replace(/\s/g, '')
    if (value) {
      d.sequence = value
      d.sites = value.length
    } else delete d.sequence
    try {
      const data = engine.duplexData(StrandDetails.resize({ ...d, sites: prefs.duplex.sites }, d.sites))
      modify((o) => {
        o.duplex = data
      })
    } catch (e) {
      toast(e.message)
    }
    return
  }
  if (!input.checkValidity() || input.value === '') {
    input.reportValidity()
    return
  }
  if (input.dataset.end != null) d.ends[+input.dataset.end] = input.valueAsNumber
  else if (input.dataset.base != null) d.bases[+input.dataset.base] = input.value
  else
    d[input.dataset.dna] =
      input.type === 'checkbox'
        ? input.checked
        : input.type === 'number'
          ? input.valueAsNumber
          : input.value
  try {
    const fresh = engine.duplexData(StrandDetails.resize({ ...d, sites: prefs.duplex.sites }, d.sites))
    modify((o) => (o.duplex = fresh))
  } catch (e) {
    toast(e.message)
    brushPanel()
  }
}
function dnaPins(o, g) {
  if (o.closed || !o.duplex) return ''
  const { pins } = duplexGeometry(o, g),
    size = 13 / scale
  return pins
    .slice(0, o.duplex.single ? 2 : 4)
    .map(
      ([x, y], i) =>
        '<rect data-anchor="end" data-index="' +
        i +
        '" x="' +
        (x - size / 2) +
        '" y="' +
        (y - size / 2) +
        '" width="' +
        size +
        '" height="' +
        size +
        '" rx="' +
        2.5 / scale +
        '" stroke="white" stroke-width="' +
        1.8 / scale +
        '" fill="' +
        (i < 2 ? o.duplex.first : o.duplex.second) +
        '" style="cursor:grab"><title>Trim strand ' +
        (i < 2 ? 'A' : 'B') +
        '</title></rect>',
    )
    .join('')
}
function moveDnaEnd(s, x, y) {
  const o = s.target,
    d = clone(o.duplex),
    g = duplexGeometry(o),
    i = s.end
  let best = Infinity,
    chosen = d.ends[i]
  for (let j = 0; j < d.sites - d.ends[i ^ 1]; j++) {
    const p = worldPoint(o, ...g.side(i < 2 ? 0 : 1, i % 2 ? 1 - j / d.sites : j / d.sites))
    const dist = Math.hypot(x - p[0], y - p[1])
    if (dist < best) {
      best = dist
      chosen = j
    }
  }
  d.ends[i] = chosen
  s.preview = { ...o, duplex: d }
  canvas()
}
