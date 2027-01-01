// The studio owns undo, playback and export. These controls describe one
// set of model projections that can share a step with an image sequence.
const TurntableUI = (() => {
  const T = Turntable
  const defaultEntry = (items, n) => {
    const objects = items
      .filter(T.source)
      .slice(0, 8)
      .map((o) => o.id)
    if (!objects.length)
      throw Error('Select one or more editable 3D drawings with no individual path overrides.')
    return {
      objects,
      captions: items
        .filter(T.caption)
        .slice(0, 8)
        .map((o) => o.id),
      yaw: 360,
      frames: n || 60,
    }
  }
  function create({ line, button, number, field, check, select, tip, label, read, accept }) {
    const pairs = {
      turn: [360, 0, 0, 'loop'],
      tilt: [0, 360, 0, 'loop'],
      roll: [0, 0, 360, 'loop'],
      swing: [105, 0, 0, 'swing'],
    }
    const common = (t, layers) => T.common(layers.filter((o) => t.objects.includes(o.id)))
    const control = (group, test, layers, picked) => {
      const list = layers
        .map((o, i) =>
          test(o)
            ? check('spin-' + group + '-' + i, esc(label(o).slice(0, 64)), picked.includes(o.id))
            : '',
        )
        .join('')
      return list ? '<div class="stSpinLayers">' + list + '</div>' : ''
    }
    function fields() {
      const { step, layers } = read(),
        t = step.turntable,
        numbers = common(t, layers)
      const captions = control('captions', T.caption, layers, t.captions)
      const summary = Number(((1000 * t.frames) / step.holdMs).toFixed(2))
      return (
        '<div class="stSpinTitle">' +
        button('stepBack', 'arrow-left', 'Back') +
        '<b>3D turntable</b>' +
        button('preview', 'play', 'Preview', 'border') +
        '</div>' +
        '<div class="stMoves">' +
        button('spin-turn', 'rotate-3d', 'Turn') +
        button('spin-tilt', 'rotate-ccw', 'Tilt') +
        button('spin-roll', 'refresh-cw', 'Roll') +
        '</div>' +
        line(
          number('spin-yaw', 'Turn (°)', t.yaw, -1440, 1440, 0.5),
          number('spin-pitch', 'Tilt (°)', t.pitch, -1440, 1440, 0.5),
          number('spin-roll', 'Roll (°)', t.roll, -1440, 1440, 0.5),
        ) +
        line(
          select('spin-cycle', 'Playback', T.cycles, t.cycle),
          select('spin-easing', 'Speed', T.easing, t.easing),
        ) +
        select('spin-framing', 'Framing', ProteinArt.framing, t.framing) +
        line(
          number('spin-frames', 'Frames', t.frames, 2, 300),
          number('spin-seconds', 'Seconds', step.holdMs / 1000, 0.05, 60, 0.05),
        ) +
        tip(
          summary +
            ' frames/s' +
            (step.movie ? ' · Shared with image playback' : ' · Angles start from the saved view.'),
        ) +
        '<h3>Drawings</h3>' +
        control('objects', T.source, layers, t.objects) +
        (numbers.length > 1
          ? '<h3>Models</h3>' +
            line(
              button('spin-sequence', 'layers', 'Play models', 'border'),
              button('spin-camera', 'rotate-3d', 'Camera only', 'border'),
            ) +
            field(
              'spin-models',
              'Model order',
              (t.models || []).join(', '),
              'maxlength="230" placeholder="Keep the current model"',
            ) +
            tip(
              'Available · ' +
                numbers.join(', ') +
                '. Leave blank for the current model. Each state comes from the drawing.',
            )
          : '') +
        (captions
          ? '<h3>Follow with a caption</h3>' +
            captions +
            tip(
              'Text can include {label}, {model}, {index}, {total}, {yaw}, {pitch} or {roll}. Angles use degrees.',
            )
          : '') +
        button('stopTurntable', 'square', 'Stop 3D playback', 'border wide')
      )
    }
    function change(key, value) {
      const { step, layers, current } = read(),
        t = structuredClone(step.turntable)
      const [_, part, row] = key.split('-')
      let holdMs = step.holdMs
      const count = current.movie?.count
      if (T.angles.includes(part) && value != null) t[part] = value
      else if (Object.hasOwn(pairs, part)) {
        ;[t.yaw, t.pitch, t.roll, t.cycle] = pairs[part]
        if (!count && t.frames < 12) t.frames = 60
      } else if (part === 'seconds') holdMs = Math.round(value * 1000)
      else if (part === 'sequence') {
        const ids = common(t, layers)
        if (ids.length < 2) throw Error('Keep at least two common models first.')
        t.models = ids
        t.yaw = t.pitch = t.roll = 0
        t.cycle = 'loop'
        t.frames = count || ids.length
        if (!count) holdMs = t.frames * 600
      } else if (part === 'camera') {
        delete t.models
        if (!(t.yaw || t.pitch || t.roll)) {
          t.yaw = 360
          t.cycle = 'loop'
          t.frames = count || 60
          if (!count) holdMs = 5000
        }
      } else if (part === 'models') {
        if (!String(value).trim()) return change('spin-camera')
        const numbers = common(t, layers)
        t.models = value.split(',').flatMap((s) => ProteinArt.models.selection(s.trim(), numbers))
        ProteinArt.models.list(t.models)
      } else if (part === 'objects' || part === 'captions') {
        const layer = layers[+row]
        t[part] = value ? [...t[part], layer.id] : t[part].filter((k) => k !== layer.id)
      } else if (['cycle', 'easing', 'framing', 'frames'].includes(part)) t[part] = value
      else return
      if (t.models && !count) {
        const min = t.models.length + (t.cycle === 'swing' ? Math.max(0, t.models.length - 2) : 0)
        if (!t.yaw && !t.pitch && !t.roll && ['cycle', 'models'].includes(part)) t.frames = min
        else if (part !== 'frames') t.frames = Math.max(t.frames, min)
      }
      accept(t, holdMs)
    }
    return { fields, change }
  }
  return { create, defaultEntry }
})()
