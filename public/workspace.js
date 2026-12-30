// Portable editor settings. A layout file contains only panel preferences.
// Project contents, diagrams, shortcuts and assistant credentials stay separate.
const WorkspaceLayout = (() => {
  const tabs = [
    'icons',
    'arrange',
    'assistant',
    'tools',
    'graphs',
    'text',
    'brushes',
    'shapes',
    'uploads',
    'layers',
    'projects',
  ]
  const pane = ['arrange', 'layers', 'boards', 'navigator']
  const presets = {
    default: { name: 'Classic', note: 'One sidebar and a wide canvas.' },
    illustrate: {
      name: 'Illustration',
      note: 'Keep the asset library and layer settings visible together.',
      dock: 'arrange',
      order: ['icons', 'shapes', 'brushes', 'text', 'uploads', 'tools', 'graphs'],
    },
    data: {
      name: 'Data & images',
      note: 'Start with graphs and images. Keep a navigator beside the canvas.',
      dock: 'navigator',
      start: 'graphs',
      order: ['graphs', 'uploads', 'tools', 'text', 'icons', 'shapes', 'brushes'],
    },
    publication: {
      name: 'Publication',
      note: 'Browse pages alongside page design and proofing tools.',
      dock: 'boards',
      start: 'tools',
      order: ['tools', 'text', 'graphs', 'uploads', 'icons'],
      compact: true,
    },
    compact: { name: 'Compact', note: 'A slim toolbar for smaller windows.', compact: true, left: 296 },
  }
  const defaults = {
    dock: 'closed',
    start: 'icons',
    compact: false,
    left: 310,
    right: 304,
    order: tabs,
    hidden: [],
    split: false,
    division: 50,
  }
  const keys = Object.keys(defaults)
  function check(ok, msg) {
    if (!ok) throw Error(msg)
  }
  function options(input = {}) {
    check(
      input && typeof input === 'object' && !Array.isArray(input),
      'Use a workspace layout with named panel settings.',
    )
    for (const k of Object.keys(input))
      check(keys.includes(k), 'Unknown workspace setting “' + k.slice(0, 40) + '”.')
    const o = { ...defaults, ...input }
    check(o.dock === 'closed' || pane.includes(o.dock), 'Choose a right panel or closed.')
    check(tabs.includes(o.start) || o.start === 'closed', 'Choose a starting tab or closed.')
    for (const k of ['order', 'hidden']) {
      check(
        Array.isArray(o[k]) &&
          o[k].length <= tabs.length &&
          o[k].every((v) => tabs.includes(v)) &&
          new Set(o[k]).size === o[k].length,
        'Use known sidebar items once in ' + k + '.',
      )
      o[k] = o[k].slice()
    }
    o.order.push(...tabs.filter((k) => !o.order.includes(k)))
    check(o.hidden.length < tabs.length, 'Keep at least one sidebar item.')
    for (const k of ['left', 'right'])
      check(
        Number.isInteger(o[k]) && o[k] >= 272 && o[k] <= 480,
        'Sidebar widths range from 272 to 480 pixels.',
      )
    check(
      Number.isInteger(o.division) && o.division >= 25 && o.division <= 75,
      'Set the split between 25 and 75 percent.',
    )
    check(
      typeof o.compact === 'boolean' && typeof o.split === 'boolean',
      'Choose whether to use compact tools and a split inspector.',
    )
    if (o.hidden.includes(o.start)) o.start = o.order.find((k) => !o.hidden.includes(k))
    return o
  }
  function preset(id = 'default', values = {}) {
    check(Object.hasOwn(presets, id), 'Choose a known workspace preset.')
    const { name, note, ...settings } = presets[id]
    return options({ ...settings, ...values })
  }
  function file(name, settings) {
    check(
      typeof name === 'string' && name.trim().length > 0 && name.length <= 54 && !/[\x00-\x1f]/.test(name),
      'Choose a workspace name up to 54 characters.',
    )
    return { format: 'cellfolio.workspace', version: 1, name: name.trim(), settings: options(settings) }
  }
  function read(v) {
    check(v?.format === 'cellfolio.workspace' && v.version === 1, 'Open a Cellfolio workspace layout file.')
    return file(v.name, v.settings)
  }
  function guide({ base = 'default', name, settings = {} } = {}) {
    const normalized = preset(base, settings)
    return {
      presets: Object.entries(presets).map(([id, { name, note }]) => ({ id, name, note })),
      tabs,
      rightPanels: ['closed', ...pane],
      limits: { left: [272, 480], right: [272, 480], division: [25, 75] },
      instructions:
        'Save the file object as a .json file. In Cellfolio choose Workspace, Import layout and Apply. This tool does not change preferences automatically. Panels collapse to one sidebar on small screens.',
      file: file(name ?? presets[base].name, normalized),
    }
  }
  return { tabs, pane, presets, options, preset, file, read, guide }
})()
