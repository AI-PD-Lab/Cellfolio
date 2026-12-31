// Artificial paths and linked markers for the drawing editor.
export function componentCif({ code = 'DOT', size = 1, model = 1, links = true } = {}) {
  const keys = [
    'group_PDB',
    'label_atom_id',
    'label_comp_id',
    'type_symbol',
    'auth_asym_id',
    'auth_seq_id',
    'label_alt_id',
    'Cartn_x',
    'Cartn_y',
    'Cartn_z',
    'pdbx_PDB_model_num',
  ]
  const rows = []
  for (let n = 0; n < 2; n++)
    for (let i = 0; i < 94; i++) {
      const t = i * 0.092,
        a = t + Math.PI * n,
        r = 16 + 5 * Math.sin(2.4 * t)
      const p = [Math.cos(a) * r, Math.sin(a) * r, 7 * Math.cos(t * 2.7) + n * 3]
      rows.push(['ATOM', 'CA', 'ABC', 'C', n ? 'B' : 'A', i + 10, '.', ...p, model])
    }
  for (const [n, dx] of [
    [0, -4],
    [1, 4],
  ])
    for (let j = 0; j < 7; j++) {
      const a = (2 * Math.PI * j) / 6
      const element = j === 1 ? 'N' : j >= 5 ? 'O' : 'C'
      rows.push([
        'HETATM',
        element + j,
        code,
        element,
        n ? 'B' : 'A',
        223 + n,
        '.',
        dx + Math.cos(a) * size * (j === 6 ? 5.2 : 2.6),
        Math.sin(a) * size * 2.6 + n * 4 - 2,
        Math.cos(a) + n * 2,
        model,
      ])
    }
  rows.push(
    ['HETATM', 'MN', 'MN', 'MN', 'A', 234, '.', 0, 8, 2, model],
    ['HETATM', 'O', 'HOH', 'O', 'A', 241, '.', 0, -9, 4, model],
  )
  const bonds = ['C0 N1', 'N1 C2', 'C2 C3', 'C3 C4', 'C4 O5', 'O5 C0', 'C0 O6', 'C0 N1']
  return [
    'data_drawing',
    'loop_',
    ...keys.map((k) => '_atom_site.' + k),
    ...rows.map((r) => r.join(' ')),
    '#',
    ...(links
      ? [
          'loop_',
          '_chem_comp_bond.comp_id',
          '_chem_comp_bond.atom_id_1',
          '_chem_comp_bond.atom_id_2',
          ...bonds.map((b) => code + ' ' + b),
        ]
      : []),
    '#',
    '',
  ].join('\n')
}
