// Desktop and local edition. A custom print profile lives only for the life
// of the proof window. It is not written to the project or local storage.
const PrintProof = (() => {
  const available = () =>
    location.protocol === 'cellfolio:' || ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
  const intents = {
    relative: 'Relative colorimetric',
    perceptual: 'Perceptual',
    absolute: 'Absolute colorimetric',
    saturation: 'Saturation',
  }
  const views = {
    proof: 'Soft proof',
    gamut: 'Out of gamut',
    overInk: 'Ink over limit',
    ink: 'Total ink',
    cyan: 'Cyan plate',
    magenta: 'Magenta plate',
    yellow: 'Yellow plate',
    black: 'Black plate',
  }
  const formats = {
    tiff: 'TIFF · lossless',
    pdf: 'PDF · flattened',
    jpeg: 'JPEG · high quality',
    plates: 'All four plates · ZIP',
  }
  const select = (k, title, options) =>
    '<label>' +
    title +
    '<select id="pp-' +
    k +
    '">' +
    Object.entries(options)
      .map(([v, n]) => '<option value="' + v + '">' + n + '</option>')
      .join('') +
    '</select></label>'
  function attach(el, api) {
    el.innerHTML =
      '<div class="ppDevice">' +
      select('profile', 'Output profile', {}) +
      '<button type="button" class="border" id="pp-load">Load ICC…</button><input id="pp-file" type="file" accept=".icc,.icm" hidden></div>' +
      '<p id="pp-info" class="pfNote"></p>' +
      select('intent', 'Rendering intent', intents) +
      '<label class="pfCheck"><input id="pp-compensate" type="checkbox" checked>Black point compensation</label>' +
      '<div class="ppRow">' +
      select('view', 'Preview', views) +
      '<label>Ink limit · %<input type="number" step="any" min="1" max="400" value="300" id="pp-limit"></label></div>' +
      '<div id="pp-summary" aria-live="polite"></div><p class="pfNote" id="pp-explain"></p>' +
      '<div id="pp-space"></div>' +
      select('format', 'Print file', formats) +
      '<div class="pfRules"><label>Width · mm<input id="pp-width" type="number" step="any" min="1" max="2500"></label><label>Output dpi<input id="pp-dpi" type="number" step="any" min="36" max="4800"></label></div>' +
      '<p id="pp-size" class="pfNote"></p>' +
      '<p class="pfNote" id="pp-disclosure">The print file is an 8-bit flattened image with the selected ICC profile. Check the profile and resolution with your printer. Preview overlays stay out of the file.</p>'
    const q = (k) => el.closest('dialog').querySelector('#pp-' + k)
    const all = (s) => Array.from(el.querySelectorAll(s))
    let custom,
      devices = [],
      ticket,
      serial = 0,
      fileRequest,
      source,
      initialized,
      closing = false,
      pending,
      defaults
    const device = () => devices.find((p) => p.key === q('profile').value)
    const request = (body, signal) => LabUI.request('print_proof', body, signal)
    const profile = () => (q('profile').value === 'custom' ? { bytes: custom } : q('profile').value)
    const read = () => {
      const limit = q('limit').valueAsNumber
      if (!Number.isFinite(limit) || !q('limit').checkValidity())
        throw Error('Use an ink limit from 1 to 400%.')
      return {
        intent: q('intent').value,
        compensate: q('intent').value !== 'absolute' && q('compensate').checked,
        inkLimit: limit,
        profile: profile(),
      }
    }
    const options = () => {
      const previous = q('profile').value
      q('profile').replaceChildren()
      for (const row of devices)
        q('profile').add(new Option(row.name + (row.key === 'custom' ? ' · loaded' : ''), row.key))
      q('profile').value = custom
        ? 'custom'
        : previous || devices.find((p) => p.space === 'CMYK')?.key || 'srgb'
    }
    const init = () =>
      (initialized ??= (async () => {
        const result = await request({ mode: 'list' })
        devices = result.profiles
        options()
      })().catch((e) => {
        initialized = null
        throw e
      }))
    const update = () => {
      const p = device()
      if (!p) return
      const ink = p.space === 'CMYK'
      q('info').textContent =
        p.space +
        ' · ICC ' +
        p.version +
        ' · ' +
        (p.key === 'custom'
          ? 'Loaded for this session.'
          : ink
            ? 'Use a printer-supplied profile for production.'
            : 'Choose CMYK to inspect separations.')
      q('compensate').disabled = q('intent').value === 'absolute'
      q('limit').parentElement.hidden = !ink
      for (const entry of q('view').options)
        entry.disabled = !ink && !['proof', 'gamut'].includes(entry.value)
      if (!ink && q('view').selectedOptions[0].disabled) q('view').value = 'proof'
      q('format').querySelector('[value=plates]').disabled = !ink
      if (!ink && q('format').value === 'plates') q('format').value = 'tiff'
      const k = q('view').value
      q('explain').textContent =
        k === 'gamut'
          ? 'Pink marks the estimated out-of-gamut pixels.'
          : k === 'proof'
            ? 'The soft proof simulates this profile on an sRGB display.'
            : k === 'ink'
              ? 'Total ink runs from white (0%) to black (400%). Red marks coverage above the limit.'
              : k === 'overInk'
                ? 'Red marks coverage above the total ink limit.'
                : 'Black represents full ink coverage on this plate.'
      const fmt = q('format').value
      q('export').textContent =
        'Save ' + (fmt === 'plates' ? 'separations' : p.space + ' ' + fmt.toUpperCase())
      q('disclosure').textContent =
        fmt === 'plates'
          ? 'Each plate is a separate lossless grayscale TIFF. The ZIP includes the profile name and artwork credits.'
          : 'This is an 8-bit flattened image with an embedded ICC profile. The preview overlays stay out of the file.' +
            (fmt === 'pdf' ? ' Use Export for a vector PDF.' : '')
    }
    const size = () => {
      const s = Preflight.settings({ widthMM: q('width').valueAsNumber, dpi: q('dpi').valueAsNumber })
      if (!s.widthMM) throw Error('Set the print width in millimeters.')
      const p = Preflight.paper(api.page(), s)
      if (Math.max(p.width, p.height) > 15000 || p.width * p.height > 36000000 || !p.width)
        throw Error('Reduce the width or dpi to fit 36 million pixels, up to 15,000 per side.')
      return p
    }
    const status = () => {
      try {
        const p = size()
        api.describe(p)
        q('size').classList.remove('ppError')
        q('size').textContent =
          p.width +
          ' × ' +
          p.height +
          ' px  ·  ' +
          +p.widthMM.toFixed(2) +
          ' × ' +
          +p.heightMM.toFixed(2) +
          ' mm'
        q('export').disabled = !device() || !!fileRequest || !!pending
      } catch (e) {
        q('size').classList.add('ppError')
        q('size').textContent = e.message
        q('export').disabled = true
      }
    }
    const refresh = () => {
      const s = api.format(),
        page = api.page()
      if (
        s &&
        (!defaults || defaults.widthMM !== s.widthMM || defaults.dpi !== s.dpi || source !== page.things)
      ) {
        q('width').value = +s.widthMM.toFixed(6)
        q('dpi').value = s.dpi
        defaults = s
        source = page.things
      }
      update()
      status()
    }
    let last
    const info = (r) => {
      const { file, preview, ...summary } = r
      last = { ...summary, mode: file ? 'export' : 'preview', ...(file ? { type: file.type } : {}) }
      const a = r.ink
      const g = r.gamut
      const row = (t, value) => '<div class="ppLine"><span>' + t + '</span><b>' + value + '</b></div>'
      let body = ''
      if (g) body += row('Outside gamut', g.percent + '%')
      if (a) {
        body +=
          row('Peak total ink', a.peak + '%') + row('Above ' + a.threshold + '% ink', a.overPercent + '%')
        body +=
          '<div class="ppPlates">' +
          Object.entries(a.plates)
            .map(
              ([k, value]) =>
                '<button type="button" data-plate="' +
                k +
                '" title="' +
                views[k] +
                ' · average ink"><i></i>' +
                k[0].toUpperCase() +
                ' ' +
                +value.toFixed(1) +
                '%</button>',
            )
            .join('') +
          '</div>'
      }
      q('summary').innerHTML = body
        ? '<div class="ppCaption">' +
          (r.file ? 'Print file' : 'Preview') +
          ' · ' +
          r.width +
          ' × ' +
          r.height +
          ' px</div>' +
          body
        : ''
      for (const btn of all('[data-plate]'))
        btn.onclick = () => {
          q('view').value = btn.dataset.plate
          render()
        }
    }
    async function render() {
      clearTimeout(ticket)
      pending?.abort()
      const n = ++serial
      if (!api.current() || !api.original()) return
      const job = new AbortController()
      pending = job
      q('export').disabled = true
      api.show(null)
      last = undefined
      q('summary').textContent = 'Preparing proof…'
      try {
        await init()
        if (n !== serial || !api.current()) return
        refresh()
        const image = api.original().toDataURL('image/png').split(',')[1]
        const result = await request(
          { ...read(), view: q('view').value, image, mode: 'preview', widthMM: api.format().widthMM },
          job.signal,
        )
        const img = new Image()
        img.src = result.preview
        await img.decode()
        if (n !== serial || !api.current()) return
        info(result)
        api.show(img)
        api.msg()
      } catch (e) {
        if (!job.signal.aborted && n === serial && api.current()) {
          q('summary').textContent = 'This proof is unavailable.'
          api.msg(e.message, true)
        }
      } finally {
        if (n === serial) {
          pending = null
          status()
        }
      }
    }
    async function load() {
      const file = q('file').files[0]
      if (!file) return
      q('file').value = ''
      try {
        if (file.size > 8 * 1024 * 1024) throw Error('Choose an ICC file up to 8 MiB.')
        const bytes = await LabUI.fileBytes(file)
        await init()
        const r = await request({ mode: 'inspect', profile: { bytes } })
        if (closing) return
        custom = bytes
        devices = [r.profile, ...devices.filter((p) => p.key !== 'custom')]
        options()
        render()
      } catch (e) {
        api.msg(e.message, true)
      }
    }
    async function save() {
      if (fileRequest) return
      const job = new AbortController()
      fileRequest = job
      q('export').disabled = true
      api.busy(true)
      const controls = all('button,input,select').filter((el) => !el.disabled)
      for (const c of controls) c.disabled = true
      try {
        const { width, widthMM } = size(),
          page = api.page(),
          options = read()
        const format = q('format').value
        api.msg('Rendering the print file…')
        const canvas = await artBitmap(page, width, false)
        if (closing) return
        const image = canvas.toDataURL('image/png').split(',')[1]
        if (!image || image.length > 89500000)
          throw Error('Reduce the output dimensions to fit a 64 MiB image.')
        const result = await request(
          { ...options, mode: 'export', widthMM, image, format, credits: credits(page) },
          job.signal,
        )
        if (closing) return
        info(result)
        const f = result.file
        LabUI.binary(f.bytes, f.type, f.ext, page.name + '-' + result.profile.space)
        api.msg('Print file prepared · ' + result.dpi + ' dpi')
      } catch (e) {
        if (!closing) api.msg(e.message, true)
      } finally {
        fileRequest = null
        api.busy(false)
        for (const c of controls) c.disabled = false
        refresh()
      }
    }
    q('export').onclick = save
    q('load').onclick = () => q('file').click()
    q('file').onchange = load
    for (const k of ['profile', 'intent', 'view', 'compensate']) q(k).onchange = render
    for (const k of ['width', 'dpi']) q(k).oninput = status
    q('format').onchange = () => {
      update()
      status()
    }
    q('limit').oninput = () => {
      clearTimeout(ticket)
      ticket = setTimeout(render, 240)
    }
    function close() {
      closing = true
      serial++
      clearTimeout(ticket)
      pending?.abort()
      fileRequest?.abort()
      custom = null
    }
    return { refresh, render, close, report: () => last }
  }
  return { available, attach }
})()
acts.printProof = () => ProofUI.open({ tab: 'print' })
