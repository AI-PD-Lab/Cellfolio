// An optional low-resolution voxel texture keeps the view interactive while
// orbiting. The same CPU renderer handles settled previews, placement and MCP.
function volumeNavigator(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    preserveDrawingBuffer: true,
    premultipliedAlpha: false,
  })
  if (!gl) return null
  const program = gl.createProgram()
  const shader = (type, source) => {
    const part = gl.createShader(type)
    gl.shaderSource(part, source)
    gl.compileShader(part)
    if (!gl.getShaderParameter(part, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(part))
    gl.attachShader(program, part)
    gl.deleteShader(part)
  }
  shader(
    gl.VERTEX_SHADER,
    [
      '#version 300 es',
      'out vec2 uv;',
      'void main(){',
      '  vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);',
      '  uv=p*vec2(.5,-.5)+.5;gl_Position=vec4(p,0.,1.);',
      '}',
    ].join('\n'),
  )
  shader(
    gl.FRAGMENT_SHADER,
    [
      '#version 300 es',
      'precision highp float;precision highp sampler3D;',
      'uniform sampler3D densityMap; uniform sampler2D luts;',
      'uniform mat3 camera; uniform vec3 spans,background,surfaceColor;',
      'uniform vec2 sizeXY,rangeZ;',
      'uniform int mode,nChannels;',
      'uniform float threshold,density,spanZ,section,fade,light;',
      'in vec2 uv;out vec4 frag;',
      'vec3 shade(float v,int c){return texelFetch(luts,ivec2(int(v*255.+.5),c),0).rgb;}',
      'void main(){',
      '  vec2 p=(uv-.5)*sizeXY;',
      '  float inc=(rangeZ.y-rangeZ.x)/100.;',
      '  float opacity=density*inc*spanZ/min(spans.x,min(spans.y,spans.z));',
      '  vec3 rgb=vec3(0);vec4 trans=vec4(1),peak=vec4(-1);float depth=0.;',
      '  for(int j=0;j<100;j++){',
      '    float t=mode==4?section:rangeZ.x+(float(j)+.5)*inc;',
      '    vec3 loc=.5+(camera*vec3(p,(t-.5)*spanZ))/spans;',
      '    if(any(lessThan(loc,vec3(0)))||any(greaterThan(loc,vec3(1)))){if(mode==4)break;continue;}',
      '    vec4 v=texture(densityMap,loc);',
      '    if(mode==2){',
      '      if(v.r<.5)continue;',
      '      vec3 delta=1./vec3(textureSize(densityMap,0));',
      '      vec3 gradient=vec3(0);',
      '      for(int k=0;k<3;k++){vec3 d=vec3(0);d[k]=delta[k];gradient[k]=(texture(densityMap,loc+d).r-texture(densityMap,loc-d).r)/(delta[k]*spans[k]);}',
      '      vec3 normal=normalize(transpose(camera)*gradient+vec3(0,0,.001));',
      '      float diffuse=max(0.,dot(normal,vec3(.42,.51,.75)));',
      '      frag=vec4(surfaceColor*mix(1.,.18+.93*diffuse,light)*(1.-t*fade),1);return;',
      '    }',
      '    if(mode==0){',
      '      vec4 alpha=1.-exp(-opacity*max(vec4(0),v-threshold)/max(.000001,1.-threshold));',
      '      for(int i=0;i<4;i++){if(i>=nChannels)break;rgb+=shade(v[i],i)*trans[i]*alpha[i]*(1.-fade*t);}',
      '      trans*=1.-alpha;',
      '    }else{if(v.x>peak.x)depth=t;peak=max(peak,v);if(mode==4)break;}',
      '  }',
      '  float a=0.;',
      '  if(mode==0){float through=1.;for(int i=0;i<4;i++){if(i>=nChannels)break;through*=trans[i];}a=1.-through;}',
      '  else if(mode==3){if(peak.x>=threshold)rgb=peak.x*shade(depth,nChannels);}',
      '  else if(mode!=2){for(int i=0;i<4;i++){if(i>=nChannels)break;if(peak[i]>=threshold){rgb+=shade(peak[i],i);if(mode==4)a=1.;}}}',
      '  a=min(1.,max(a,max(rgb.r,max(rgb.g,rgb.b))));',
      '  frag=vec4(rgb+background*(1.-a),1.);',
      '}',
    ].join('\n'),
  )
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  const loc = (n) => gl.getUniformLocation(program, n)
  const tex3 = gl.createTexture(),
    colors = gl.createTexture()
  const unpack = (s) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0))
  const hex = (s) => [1, 3, 5].map((idx) => parseInt(s.slice(idx, idx + 2), 16) / 255)
  let frame
  function upload(source) {
    frame = source
    const n = frame.channels
    const type = [null, gl.R8, gl.RG8, gl.RGB8, gl.RGBA8][n]
    const layout = [null, gl.RED, gl.RG, gl.RGB, gl.RGBA][n]
    gl.useProgram(program)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_3D, tex3)
    gl.texImage3D(gl.TEXTURE_3D, 0, type, ...frame.shape, 0, layout, gl.UNSIGNED_BYTE, unpack(frame.pixels))
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
      gl.texParameteri(gl.TEXTURE_3D, k, gl.CLAMP_TO_EDGE)
    gl.uniform1i(loc('densityMap'), 0)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, colors)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, 256, n + 1, 0, gl.RGB, gl.UNSIGNED_BYTE, unpack(frame.colors))
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.uniform1i(loc('luts'), 1)
    gl.uniform1i(loc('nChannels'), n)
  }
  function draw(cfg) {
    if (!frame || gl.isContextLost() || cfg.mode === 'ortho') return false
    const [x, y, z] = [cfg.elevation, cfg.azimuth, cfg.roll].map((a) => (a * Math.PI) / 180)
    const [sx, sy, sz] = [x, y, z].map(Math.sin)
    const [cx, cy, cz] = [x, y, z].map(Math.cos)
    const R = [
      cz * cy - sz * sx * sy,
      -sz * cx,
      cz * sy + sz * sx * cy,
      sz * cy + cz * sx * sy,
      cz * cx,
      sz * sy - cz * sx * cy,
      -cx * sy,
      sx,
      cx * cy,
    ]
    const lengths = frame.lengths.slice()
    lengths[2] *= cfg.zScale
    const extent = [0, 3, 6].map((k) => lengths.reduce((sum, v, i) => sum + Math.abs(R[k + i]) * v, 0))
    const max = Math.max(extent[0], extent[1])
    const side = cfg.fit ? (max * 1.08) / cfg.zoom : (Math.hypot(...lengths) * 1.03) / cfg.zoom
    const dims = extent.slice(0, 2).map((d) => (cfg.fit ? Math.max(0.22, d / max) : 1))
    const w = Math.round(dims[0] * 420),
      h = Math.round(dims[1] * 420)
    if (canvas.width !== w) canvas.width = w
    if (canvas.height !== h) canvas.height = h
    gl.viewport(0, 0, w, h)
    gl.useProgram(program)
    gl.activeTexture(gl.TEXTURE0)
    const filter = cfg.interpolation === 'nearest' ? gl.NEAREST : gl.LINEAR
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, filter)
    gl.uniformMatrix3fv(loc('camera'), false, R)
    gl.uniform3fv(loc('background'), hex(cfg.background))
    gl.uniform3fv(loc('surfaceColor'), hex(cfg.color))
    gl.uniform3fv(loc('spans'), lengths)
    gl.uniform2fv(
      loc('sizeXY'),
      dims.map((v) => v * side),
    )
    gl.uniform2f(loc('rangeZ'), cfg.clipFront, cfg.clipBack)
    gl.uniform1i(loc('mode'), ['volume', 'maximum', 'surface', 'depth', 'slice'].indexOf(cfg.mode))
    const params = {
      threshold: cfg.cutoff,
      density: cfg.density,
      section: cfg.section,
      spanZ: extent[2],
      fade: cfg.depthFade,
      light: cfg.lighting,
    }
    for (const [k, v] of Object.entries(params)) gl.uniform1f(loc(k), v)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    return gl.getError() === gl.NO_ERROR
  }
  return {
    draw,
    upload,
    destroy: () => {
      gl.deleteTexture(tex3)
      gl.deleteTexture(colors)
      gl.deleteProgram(program)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}

function volumeDialog(ui, { image, meta, initial, run, apply, name }) {
  const { button: b, options, field: f, both, section, help, binary } = LabUI
  const modes = [
    ['volume', 'Volume'],
    ['maximum', 'Maximum'],
    ['surface', 'Surface'],
    ['depth', 'Depth map'],
    ['slice', 'Oblique slice'],
    ['ortho', 'Orthogonal'],
  ]
  const previous = initial?.view === '3d' ? initial : null
  const dim = image.shape
  const settings = {
    view: '3d',
    mode: 'volume',
    channel: 'display',
    azimuth: 25,
    elevation: 28,
    roll: 0,
    zoom: 1,
    zScale: 1,
    density: 16,
    cutoff: 0.035,
    height: 1200,
    section: 0.5,
    x: Math.floor(dim.x / 2),
    y: Math.floor(dim.y / 2),
    z: image.display.z,
    color: '#50b9c9',
    background: '#0b1020',
    transparent: false,
    crosshair: true,
    axes: true,
    scaleBar: false,
    fit: true,
    interpolation: 'linear',
    depthMap: 'Viridis',
    minSize: 1,
    largest: false,
    edges: false,
    connectivity: 6,
    clipFront: 0,
    clipBack: 1,
    depthFade: 0.18,
    lighting: 0.78,
    ...previous,
  }
  const limits = { maximum: 0, volume: 0.035, depth: 0, surface: 0.35, ortho: 0, slice: 0 }
  if (previous?.cutoff === undefined) settings.cutoff = limits[settings.mode]
  let seq = 0,
    timer,
    activeJob = false,
    pending,
    ready = false,
    meshFormat = 'stl',
    drag = null,
    spin = false,
    nav,
    texture = '',
    requested = '',
    last,
    autoMeasure = false
  const frame = (action, label) => b('vol:' + action, null, label, 'View from ' + label, 'border')
  ui.overlay(
    '3D stack',
    '<div class="vol-root"><div class="vol-main"><div class="lab-row vol-modes">' +
      modes.map(([mode, label]) => b('vol:' + mode, null, label)).join('') +
      '</div><div class="vol-screen" role="application" tabindex="0" aria-label="Rotate with the arrow keys or drag the image. Select linked slices in the orthogonal view.">' +
      '<img draggable="false" alt="3D preview" hidden><canvas hidden></canvas><div class="vol-status" role="status">Rendering…</div>' +
      '</div><div class="lab-row vol-angles">' +
      frame('face', 'Front') +
      frame('side', 'Side') +
      frame('top', 'Top') +
      frame('iso', 'Isometric') +
      '<div class="spacer"></div>' +
      b('vol:spin', 'play', 'Orbit', 'Rotate the navigation view') +
      b('vol:reset', 'rotate-ccw', '', 'Reset camera') +
      '</div><div class="lab-row vol-meta"><span class="lab-quiet"></span></div>' +
      '<div class="lab-row vol-save"></div></div><div class="vol-side lab-scroll"></div></div>' +
      (initial && !previous
        ? help(
            'Using a 3D view replaces the panel layout. The single-plane image and processing steps remain editable.',
          )
        : ''),
    'Use 3D view',
    async () => {
      if (!ready) return false
      return commit(settings)
    },
  )
  const root = ui.query('.vol-root'),
    q = (k) => root.querySelector(k),
    all = (k) => [...root.querySelectorAll(k)]
  const form = root.closest('form'),
    accept = form.querySelector('[type=submit]'),
    err = form.querySelector('.lab-error')
  const pic = q('img'),
    screen = q('.vol-screen'),
    status = q('.vol-status'),
    canvas = q('canvas'),
    info = q('.vol-meta span')
  const side = q('.vol-side'),
    button = (k) => q('[data-cmd="vol:' + k + '"]'),
    field = (k) => q('[data-bind="vol.' + k + '"]')
  const currentChannel = () => (settings.channel === 'display' ? image.display.c : settings.channel)
  const channel = () => image.display.channels[currentChannel()]
  const threshold = () =>
    settings.threshold ?? channel().min + (channel().max - channel().min) * settings.cutoff
  const active = () => root.isConnected && ui.alive()
  const ortho = () => settings.mode === 'ortho'
  const surface = () => settings.mode === 'surface'
  const navKey = () =>
    JSON.stringify([
      settings.mode,
      settings.channel,
      settings.depthMap,
      ...(surface()
        ? [threshold(), settings.largest, settings.edges, settings.minSize, settings.connectivity]
        : []),
    ])
  const ctl = (k, label, type, opts = {}, value = settings[k]) => f('vol.' + k, label, value, type, opts)
  const slider = (k, label, min, max, step = 0.01, value = settings[k]) =>
    ctl(k, label, 'range', { min, max, step }, value)
  const color = (k, label) => ctl(k, label, 'color')
  const check = (k, label) => ctl(k, label, 'check')
  const dropdown = (k, label, choices) => ctl(k, label, 'select', { choices })
  const number = (k, title, min, max, step = 'any') => ctl(k, title, 'number', { min, max, step })
  const basis = (v) => Number(v.toPrecision(7))
  const natural = () =>
    [image.calibration.pixel_width, image.calibration.pixel_height, image.calibration.pixel_depth]
      .map((n) => Number((n || 1).toPrecision(5)))
      .join(' × ') +
    ' ' +
    (image.calibration.unit || 'px')
  function statusText(text) {
    status.hidden = !text
    status.textContent = text
  }
  const animation = {
    axis: 'azimuth',
    turn: 360,
    frames: 24,
    size: 384,
    fps: 12,
    repeat: true,
    labels: false,
    gap: 6,
    columns: 3,
  }
  let motionType = 'apng'
  function motion() {
    const layout = motionType === 'sheet'
    const field = (k, title, min, max) =>
      f('orbit.' + k, title, animation[k], 'number', { min, max, step: 1 })
    return (
      f('orbit.format', 'Output', motionType, 'select', {
        choices: [
          ['apng', 'Animated PNG'],
          ['gif', 'GIF'],
          ['webp', 'Animated WebP'],
          ['frames', 'PNG files · ZIP'],
          ['sheet', 'Angle grid · PNG'],
        ],
      }) +
      both(
        f('orbit.axis', 'Axis', animation.axis, 'select', {
          choices: [
            ['azimuth', 'Azimuth'],
            ['elevation', 'Elevation'],
            ['roll', 'Roll'],
          ],
        }),
        field('turn', 'Rotation °', -360, 360),
      ) +
      both(
        field('frames', layout ? 'Views' : 'Frames', 2, layout ? 48 : 120),
        field('size', 'Width · px', 96, 1536),
      ) +
      (layout
        ? both(field('columns', 'Columns', 1, 12), field('gap', 'Gap', 0, 160))
        : both(field('fps', 'Rate · fps', 1, 50), f('orbit.repeat', 'Loop', animation.repeat, 'check'))) +
      f('orbit.labels', 'Label angles', animation.labels, 'check') +
      help('Uses a fixed square frame at the current zoom. Full rotations skip the repeated last angle.') +
      b('vol:animate', 'download', layout ? 'Save angle grid' : 'Save rotation', '', 'border')
    )
  }
  async function saveRotation() {
    if (!ready || !form.reportValidity()) return
    const ticket = ++seq
    clearTimeout(timer)
    err.textContent = ''
    enable(false)
    statusText('Rendering ' + animation.frames + ' views…')
    const kind = motionType
    try {
      const data = await run({ ...settings }, { export: kind, orbit: { ...animation } })
      if (!active() || ticket !== seq) return
      if (kind === 'sheet') binary(data.preview.split(',')[1], 'image/png', 'png', name + ' angles')
      else binary(data.file.bytes, data.file.type, data.file.ext, name + ' orbit')
    } catch (e) {
      if (ticket === seq) err.textContent = e.message
    } finally {
      if (active() && ticket === seq) {
        enable(true)
        statusText('')
      }
    }
  }
  function controls() {
    const m = settings.mode
    const single = surface() || m === 'depth'
    const choices = [
      ['display', single ? 'Active · ' + channelName(image.display.c) : 'As displayed'],
      ...image.display.channels.map((_, i) => [i, i + 1 + ' · ' + channelName(i)]),
    ]
    function channelName(i) {
      return image.display.channels[i]?.name || 'Channel ' + (i + 1)
    }
    const keys = all('.vol-side details[open]').map((v) => v.dataset.fold)
    let main = dropdown('channel', 'Channel', choices)
    if (ortho()) {
      main +=
        ['x', 'y', 'z']
          .map((k) => slider(k, k.toUpperCase() + ' position', 1, dim[k], 1, settings[k] + 1))
          .join('') +
        check('crosshair', 'Crosshairs') +
        help('Click a section to move the other views to the same point.')
    } else if (surface()) {
      main +=
        ctl('threshold', 'Lower threshold · raw intensity', 'number', {}, basis(threshold())) +
        slider(
          'cutoff',
          'Fraction of display range',
          0,
          1,
          0.005,
          Math.min(1, Math.max(0, (threshold() - channel().min) / (channel().max - channel().min))),
        ) +
        color('color', 'Surface') +
        slider('lighting', 'Lighting', 0, 1) +
        both(
          number('minSize', 'Min. voxels', 1, 80000000, 1),
          dropdown('connectivity', 'Neighbors', [6, 18, 26]),
        ) +
        check('largest', 'Largest object only') +
        check('edges', 'Exclude edge objects') +
        help(
          'Finite voxels at or above the threshold. Measurements cover the whole stack at the current time, including clipped areas.',
        )
    } else if (m === 'slice') {
      main +=
        slider('section', 'Slice position', 0, 1, 0.001) +
        help('Drag to rotate the section plane. Move it through the stack with the slider.')
    } else {
      if (m === 'depth')
        main +=
          dropdown('depthMap', 'Near to far', meta.luts) +
          help('Hue encodes depth at peak intensity. Brightness follows signal strength.')
      if (m === 'volume') main += slider('density', 'Density', 0.1, 80, 0.1)
      main += slider('cutoff', 'Background cutoff', 0, 1, 0.005)
    }
    const orient = ortho()
      ? ''
      : both(number('azimuth', 'Azimuth °', -360, 360), number('elevation', 'Elevation °', -360, 360)) +
        both(number('roll', 'Roll °', -360, 360), number('zoom', 'Zoom', 0.2, 6)) +
        check('fit', 'Fit to view')
    const camera =
      orient +
      number('zScale', 'Z scale for display', 0.01, 100) +
      help('Voxels · ' + natural() + '. Mesh exports and measurements always use the source calibration.')
    const appearance =
      both(check('axes', ortho() ? 'Plane names' : 'Axis labels'), check('scaleBar', 'Scale bar')) +
      color('background', 'Background') +
      check('transparent', 'Transparent background') +
      dropdown('interpolation', 'Sampling', [
        ['linear', 'Linear'],
        ['nearest', 'Nearest voxel'],
      ]) +
      number('height', 'Longest edge · px', 96, 4096, 1)
    side.innerHTML =
      '<div class="vol-fields">' +
      main +
      '</div>' +
      section('Geometry', camera, keys.includes('volAngles'), 'volAngles') +
      (ortho() || m === 'slice'
        ? ''
        : section(
            'Clipping and depth',
            slider('clipFront', 'Front', 0, 0.99) +
              slider('clipBack', 'Back', 0.01, 1) +
              (surface() || m === 'volume' ? slider('depthFade', 'Depth shading', 0, 1) : ''),
            keys.includes('volClip'),
            'volClip',
          )) +
      section('Appearance', appearance, keys.includes('volStyle'), 'volStyle') +
      (ortho() ? '' : section('Export rotation', motion(), keys.includes('volMotion'), 'volMotion'))
    q('.vol-angles').hidden = ortho()
    for (const [k] of modes) {
      button(k).classList.toggle('is-on', m === k)
      button(k).setAttribute('aria-pressed', String(m === k))
    }
    q('.vol-save').innerHTML = surface()
      ? '<select aria-label="Mesh file format" data-bind="vol.format">' +
        options(
          [
            ['stl', 'STL'],
            ['obj', 'OBJ'],
            ['ply', 'PLY'],
          ],
          meshFormat,
        ) +
        '</select>' +
        b('vol:mesh', 'download', 'Mesh', 'Save a calibrated mesh', 'border') +
        '<label class="lab-check" title="Append a measurement step with voxel count, calibrated volume, surface area and centroid"><input type="checkbox" data-bind="vol.measure" ' +
        (autoMeasure ? 'checked' : '') +
        '>Measure on apply</label>'
      : ''
    q('.vol-save').insertAdjacentHTML(
      'beforeend',
      '<div class="spacer"></div>' +
        b('vol:png', 'download', 'PNG', 'Save the full 3D view', 'border') +
        (previous ? b('vol:remove', 'x', 'Remove view', 'Return to a single image') : ''),
    )
    screen.classList.toggle('is-ortho', ortho())
    icons()
    enable(ready)
  }
  function enable(state) {
    ready = state
    accept.disabled = !state
    if (button('mesh')) button('mesh').disabled = !state
    button('png').disabled = !state
    if (button('animate')) button('animate').disabled = !state
    button('spin').hidden = !nav || !texture || texture !== navKey()
  }
  function update(k, value) {
    settings[k] = value
    const el = field(k)
    if (el) {
      el.value = ['x', 'y', 'z'].includes(k) ? value + 1 : value
      if (el.type === 'range') el.nextElementSibling.value = el.value
    }
  }
  function showNav() {
    if (!nav || texture !== navKey() || ortho()) return false
    if (!nav.draw(settings)) return false
    canvas.hidden = false
    pic.hidden = true
    statusText('Navigation preview')
    return true
  }
  function schedule(delay = 170) {
    clearTimeout(timer)
    const ticket = ++seq
    pending = null
    err.textContent = ''
    enable(false)
    if (!showNav()) statusText('Rendering…')
    if (!form.checkValidity()) return
    if (spin || drag) return
    timer = setTimeout(() => {
      if (ticket === seq && active()) {
        pending = ticket
        next()
      }
    }, delay)
  }
  async function next() {
    if (!pending || activeJob || !active()) return
    const ticket = pending
    pending = null
    const options = { ...settings }
    const draft = !ortho() && requested !== navKey()
    activeJob = true
    try {
      const result = await run(options, { export: 'volume', maxSide: draft ? 320 : 640, draft3d: draft })
      if (!active() || ticket !== seq) return
      const summary = (last = result.volume)
      pic.src = result.preview
      pic.hidden = false
      canvas.hidden = true
      const data = summary.navigator
      if (data) {
        try {
          if (nav === undefined) nav = volumeNavigator(canvas)
          if (nav) {
            nav.upload(data)
            texture = navKey()
          }
        } catch (e) {
          nav?.destroy()
          nav = null
          texture = ''
        }
        delete summary.navigator
      }
      screen.style.backgroundColor = settings.transparent ? '#e7e8ee' : settings.background
      screen.classList.toggle('is-transparent', settings.transparent)
      const visible = summary.channels
        .map((i) => image.display.channels[i].name || 'C' + (i + 1))
        .join(', ')
      info.textContent =
        (summary.voxels ? summary.voxels.toLocaleString() + ' voxels · ' : '') +
        visible +
        ' · ' +
        dim.x +
        ' × ' +
        dim.y +
        ' × ' +
        dim.z +
        ' · ' +
        natural() +
        (settings.zScale !== 1 ? ' · Z × ' + settings.zScale : '')
      enable(true)
      if (draft) {
        statusText('Refining…')
        timer = setTimeout(() => {
          if (active() && ticket === seq) {
            pending = ticket
            next()
          }
        }, 320)
        requested = navKey()
      } else statusText('')
    } catch (e) {
      if (!active() || ticket !== seq) return
      statusText('Check settings')
      err.textContent = e.message
      enable(false)
    } finally {
      activeJob = false
      if (pending && active()) next()
    }
  }

  function stopSpin() {
    if (!spin) return
    cancelAnimationFrame(spin)
    spin = false
    const btn = button('spin')
    btn.innerHTML = ico('play') + 'Orbit'
    btn.classList.remove('is-on')
    icons()
  }
  const wrap = (v) => Math.round(((((v % 360) + 540) % 360) - 180) * 10) / 10
  function rotate() {
    if (spin) {
      stopSpin()
      schedule(0)
      return
    }
    const btn = button('spin')
    btn.innerHTML = ico('pause') + 'Pause'
    btn.classList.add('is-on')
    icons()
    const begin = performance.now(),
      angle = settings.azimuth
    const tick = (now) => {
      if (!active() || !spin) return
      update('azimuth', wrap(angle + (now - begin) * 0.036))
      showNav()
      spin = requestAnimationFrame(tick)
    }
    spin = requestAnimationFrame(tick)
    schedule()
  }
  async function commit(value) {
    ++seq
    clearTimeout(timer)
    stopSpin()
    const measurement =
      value && autoMeasure && surface()
        ? {
            position: { c: currentChannel() },
            op: 'volume.measure',
            params: {
              level: 'Raw value',
              threshold: threshold(),
              min_size: settings.minSize,
              largest: settings.largest,
              edges: settings.edges,
              connectivity: String(settings.connectivity),
            },
          }
        : null
    return apply(value ? { ...value } : null, measurement)
  }
  async function downloadView(mesh) {
    if (!ready) return
    const ticket = ++seq
    clearTimeout(timer)
    err.textContent = ''
    enable(false)
    statusText(mesh ? 'Building surface…' : 'Preparing image…')
    try {
      const data = await run(
        { ...settings },
        mesh ? { export: meshFormat } : { export: 'volume', maxSide: settings.height },
      )
      if (!active() || ticket !== seq) return
      if (mesh) {
        const { triangles, area, meshVolume, unit } = data.surface
        info.textContent =
          triangles.toLocaleString() +
          ' triangles · ' +
          basis(area) +
          ' ' +
          unit +
          '² · ' +
          basis(meshVolume) +
          ' ' +
          unit +
          '³'
        binary(data.file.bytes, data.file.type, data.file.ext, name + ' surface')
      } else binary(data.preview.split(',')[1], 'image/png', 'png', name + ' 3D')
    } catch (e) {
      if (ticket === seq) err.textContent = e.message
    } finally {
      if (active() && ticket === seq) {
        enable(true)
        statusText('')
      }
    }
  }
  function pointer(e) {
    if (!last?.panels || !ortho() || pic.hidden) return
    const rect = pic.getBoundingClientRect(),
      [w, h] = last.size
    const ratio = Math.min(rect.width / w, rect.height / h)
    const x = (e.clientX - rect.left - rect.width * 0.5) / ratio + w * 0.5
    const y = (e.clientY - rect.top - rect.height * 0.5) / ratio + h * 0.5
    for (const {
      rect: [x0, y0, dx, dy],
      axes,
    } of last.panels)
      if (x >= x0 && y >= y0 && x < x0 + dx && y < y0 + dy) {
        const [a, b] = axes.toLowerCase()
        update(a, Math.floor(((x - x0) / dx) * dim[a]))
        update(b, Math.floor(((y - y0) / dy) * dim[b]))
        schedule(0)
        break
      }
  }
  screen.onpointerdown = (e) => {
    if (e.button !== 0) return
    e.preventDefault()
    screen.focus({ preventScroll: true })
    if (ortho()) return pointer(e)
    stopSpin()
    drag = { x: e.clientX, y: e.clientY, a: settings.azimuth, b: settings.elevation, id: e.pointerId }
    screen.setPointerCapture(e.pointerId)
  }
  screen.onpointermove = (e) => {
    if (!drag || drag.id !== e.pointerId) return
    update('azimuth', wrap(drag.a + (e.clientX - drag.x) * 0.55))
    update('elevation', wrap(drag.b - (e.clientY - drag.y) * 0.55))
    schedule()
    if (!nav || texture !== navKey()) statusText(settings.azimuth + '° · ' + settings.elevation + '°')
  }
  screen.onlostpointercapture =
    screen.onpointerup =
    screen.onpointercancel =
      (e) => {
        if (!drag || e.pointerId !== drag.id) return
        drag = null
        schedule(70)
      }
  screen.onwheel = (e) => {
    e.preventDefault()
    stopSpin()
    const d = Math.sign(e.deltaY)
    if (ortho()) update('z', Math.min(dim.z - 1, Math.max(0, settings.z + d)))
    else if (settings.mode === 'slice' && !e.ctrlKey)
      update('section', Math.min(1, Math.max(0, settings.section + d * 0.01)))
    else
      update('zoom', Math.max(0.2, Math.min(6, Math.round(settings.zoom * Math.exp(-d * 0.1) * 100) / 100)))
    schedule(225)
  }
  screen.onkeydown = (e) => {
    if (!e.key.startsWith('Arrow')) return
    e.preventDefault()
    stopSpin()
    const dx = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    const dy = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (ortho()) {
      const k = e.shiftKey ? 'z' : dx ? 'x' : 'y'
      update(k, Math.max(0, Math.min(dim[k] - 1, settings[k] + (dx || dy))))
    } else {
      const steps = e.shiftKey ? 15 : 3
      update('azimuth', wrap(settings.azimuth + steps * dx))
      update('elevation', wrap(settings.elevation - steps * dy))
    }
    schedule()
  }
  function change(e) {
    e.stopPropagation()
    const el = e.target,
      k = el.dataset.bind?.split('.')[1]
    if (!k) return
    if (el.dataset.bind?.startsWith('orbit.')) {
      if (k === 'format') {
        if (motionType === el.value) return
        motionType = el.value
        if (motionType === 'sheet') {
          animation.frames = Math.min(6, animation.frames)
          animation.labels = true
        }
        controls()
      } else
        animation[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? +el.value : el.value
      return
    }
    if (k === 'format') {
      meshFormat = el.value
      return
    }
    if (k === 'measure') {
      autoMeasure = el.checked
      return
    }
    if (el.type === 'range') el.nextElementSibling.value = el.value
    if (el.type === 'number' && (el.value === '' || !el.checkValidity())) {
      clearTimeout(timer)
      ++seq
      enable(false)
      return
    }
    let v =
      el.type === 'checkbox'
        ? el.checked
        : ['number', 'range'].includes(el.type) ||
            (k === 'channel' && el.value !== 'display') ||
            k === 'connectivity'
          ? +el.value
          : el.value
    if (['x', 'y', 'z'].includes(k)) v--
    if (e.type === 'change' && settings[k] === v && ready) return
    stopSpin()
    settings[k] = v
    if (k === 'cutoff' && surface()) {
      delete settings.threshold
      field('threshold').value = basis(threshold())
    }
    if (k === 'threshold')
      update('cutoff', Math.min(1, Math.max(0, (v - channel().min) / (channel().max - channel().min))))
    if (k === 'channel' && surface()) {
      delete settings.threshold
      field('threshold').value = basis(threshold())
    }
    schedule()
  }
  root.addEventListener('input', change)
  root.addEventListener('change', change)
  root.addEventListener('click', async (e) => {
    const cmd = e.target.closest('button')?.dataset.cmd
    if (!cmd?.startsWith('vol:')) return
    e.stopPropagation()
    const k = cmd.slice(4)
    if (k === 'spin') return rotate()
    stopSpin()
    if (k === 'animate') return saveRotation()
    if (k === 'png' || k === 'mesh') return downloadView(k === 'mesh')
    if (k === 'remove') {
      try {
        if ((await commit(null)) !== false && active()) ui.dismiss()
      } catch (e) {
        err.textContent = e.message
      }
      return
    }
    if (modes.some(([name]) => name === k)) {
      if (k !== settings.mode) {
        limits[settings.mode] = settings.cutoff
        settings.mode = k
        settings.cutoff = limits[k]
        controls()
        side.scrollTop = 0
      }
    } else {
      const a = { face: [0, 0], side: [90, 0], top: [0, 90], iso: [45, 35.264], reset: [25, 28] }[k]
      if (!a) return
      update('azimuth', a[0])
      update('elevation', a[1])
      update('roll', 0)
      if (k === 'reset') {
        update('zoom', 1)
        update('zScale', 1)
        update('clipFront', 0)
        update('clipBack', 1)
      }
    }
    schedule(0)
  })
  const monitor = new MutationObserver(() => {
    if (active()) return
    ++seq
    clearTimeout(timer)
    if (spin) cancelAnimationFrame(spin)
    monitor.disconnect()
    nav?.destroy()
  })
  monitor.observe(ui.root, { subtree: true, childList: true })
  controls()
  schedule(0)
}
