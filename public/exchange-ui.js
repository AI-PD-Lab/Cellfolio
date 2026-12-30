// Desktop-only commands. All external applications work on an independent copy.
const DesktopExchange = (() => {
  const { help, field, options } = LabUI
  const enabled = location.protocol === 'cellfolio:'
  async function request(args, signal) {
    const res = await fetch('/api/exchange', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Cellfolio-Exchange': '1' },
      body: JSON.stringify(args),
      signal,
    })
    const body = await res
      .json()
      .catch(() => ({ error: 'Open the desktop version of Cellfolio to exchange documents.' }))
    if (!res.ok || body.error) throw Error(body.error || 'Unable to connect.')
    return body
  }
  function option(workbook) {
    if (!DesktopExchange.enabled) return ''
    return (
      '<div class="cx-option">' +
      LabUI.button(
        workbook ? 'prism' : 'exchange',
        'arrow-right-left',
        'Share with another app…',
        workbook
          ? 'Optional · Send a copy to Prism or bring one back'
          : 'Optional · Exchange a copy with Lumen, Fiji or Affinity Photo',
      ) +
      '</div>'
    )
  }
  async function sheet(ui, readData, send) {
    return dialog(ui, {
      workbook: true,
      receive: (data) => {
        const bytes = Uint8Array.from(atob(data.bytes), (c) => c.charCodeAt(0))
        return readData(new File([bytes], data.name, { type: 'application/xml' }))
      },
      send,
    })
  }
  async function dialog(ui, { workbook = false, label = '', receive, send }) {
    const { query: q } = ui
    const action = (obj) => request(obj, ui.events.signal)
    const start = q('#labOverlay .cx-option button')
    if (!start || start.disabled) return
    const text = start.innerHTML
    start.disabled = true
    start.textContent = 'Finding desktop apps…'
    let info
    try {
      info = await action({ action: 'info' })
    } catch (e) {
      if (ui.alive() && start.isConnected) q('#labOverlay .lab-error').textContent = e.message
      return
    } finally {
      start.innerHTML = text
      start.disabled = false
    }
    if (!ui.alive() || !start.isConnected) return
    const key = (v) => q('#labOverlay [data-bind="' + v + '"]')
    const only = (app) => (app === 'prism') === workbook
    const programs = info.apps
      .filter((v) => only(v.key))
      .map((v) => ({ ...v, live: v.key === 'lumen' && info.live }))
    const copies = info.copies.filter((v) => only(v.app))
    const live = info.live && !workbook
    const lookup = (key) => programs.find((v) => v.key === key)?.label
    const ok = programs.find((v) => v.live || v.installed)
    const copying = copies.length > 0 || live
    let entries = [],
      waiting = false
    ui.message('')
    ui.overlay(
      workbook ? 'Prism' : 'Connected apps',
      '<div class="cx-connect"><div class="lab-switch">' +
        ['Send a copy', 'Bring back']
          .map((v, i) => '<button type="button" class="cx-mode" value="' + i + '">' + esc(v) + '</button>')
          .join('') +
        '</div><div class="cx-send"><div class="cx-apps">' +
        programs
          .map(
            (v) =>
              '<label class="cx-app"><input type="radio" name="cxApp" value="' +
              v.key +
              '" ' +
              (v === ok ? 'checked ' : '') +
              (!v.live && !v.installed ? 'disabled' : '') +
              '><span>' +
              ico(
                { prism: 'chart-no-axes-combined', fiji: 'layers', lumen: 'scan-line', photo: 'image' }[
                  v.key
                ],
              ) +
              '</span><strong>' +
              esc(v.label) +
              '</strong><small>' +
              esc(v.live ? 'Connected' : v.installed ? 'Installed' : 'Unavailable') +
              '</small></label>',
          )
          .join('') +
        '</div>' +
        (workbook
          ? help(
              'Choose the worksheets and Prism table layout in the next step. Your plots and analysis settings stay with your figure.',
            )
          : '<div id="cxOptions">' +
            field('cxFormat', 'Send as', 'imagej', 'select', { choices: [] }) +
            (live ? field('cxFile', 'Use a file instead of a new Lumen tab', false, 'check') : '') +
            '<div id="cxExplanation"></div></div>') +
        (!ok
          ? help(
              'Start or install the application. You can also use Export to save a file for another computer.',
            )
          : '') +
        '</div><div class="cx-receive">' +
        (copying
          ? field('cxCopy', workbook ? 'Prism copy' : 'Image', 'first', 'select', { choices: [] })
          : '') +
        '<div id="cxNotice"></div>' +
        (copying && !workbook
          ? field('cxPlace', 'Use as', 'replace', 'select', {
              choices: [
                ['replace', 'A new image in this editor'],
                ['append', 'An extra source for this recipe'],
              ],
            }) + '<div id="cxPlacement"></div>'
          : '') +
        '</div><button id="cxFolder" class="border" type="button">' +
        ico('folder-open') +
        'Cellfolio Exchange</button></div>',
      'Send copy',
      async (layer) => {
        const receiveMode = !q('.cx-receive').hidden
        const seen = q('.cx-connect')
        if (receiveMode) {
          const selected = entries[Number(key('cxCopy').value)]
          if (!selected) throw Error('Choose a copy to bring back.')
          ui.message('Reading a copy…', false, true)
          const res = await action({ action: 'receive', image: selected.image, ticket: selected.ticket })
          if (!ui.alive() || !layer.contains(seen)) return
          await receive(res, !workbook && key('cxPlace').value === 'append')
          if (res.unchanged)
            ui.message('This copy is unchanged. Check that you saved in the original file format.')
        } else {
          const app = q('input[name="cxApp"]:checked')?.value
          if (!app) throw Error('Choose an installed application.')
          if (workbook) return send()
          const format = key('cxFormat').value
          ui.message('Opening a copy in ' + lookup(app) + '…', false, true)
          const res = await action({
            action: 'send',
            app,
            format,
            label,
            fileOnly: !!key('cxFile')?.checked,
            ...send(),
          })
          if (ui.alive())
            ui.message(
              res.live
                ? 'Opened a new image in Lumen.'
                : 'Sent a copy to ' + lookup(app) + '. Save it there, then choose Connect › Bring back.',
            )
        }
      },
      'arrow-right',
    )
    const sendView = q('.cx-send'),
      receiveView = q('.cx-receive'),
      submit = q('#labOverlay button[type=submit]')
    const modes = ui.all('.cx-mode')
    function state() {
      const reading = !receiveView.hidden
      submit.disabled = reading ? !entries.length || waiting : !ok
      submit.textContent = reading ? 'Import copy' : workbook ? 'Choose data' : 'Send copy'
      modes.forEach((v, i) => {
        v.classList.toggle('is-on', i === Number(reading))
        v.setAttribute('aria-pressed', String(i === Number(reading)))
      })
    }
    function explain() {
      const current = q('input[name="cxApp"]:checked')?.value
      const temporary = current === 'lumen' && live && !key('cxFile')?.checked
      const type = key('cxFormat')?.value
      if (!type) return
      const use =
        type === 'png'
          ? 'PNG contains the current rendered view, including overlays.'
          : type === 'tiff'
            ? 'OME-TIFF retains processed pixel values and calibration.'
            : 'ImageJ TIFF retains the full stack, calibration and region overlays.'
      q('#cxExplanation').innerHTML = help(
        use +
          ' ' +
          (temporary
            ? 'A new tab opens in Lumen. Choose Bring back to import any open Lumen image.'
            : 'Save changes to the same copy in Cellfolio Exchange, then choose Bring back.'),
      )
    }
    function format() {
      if (workbook) return
      q('#cxOptions').hidden = !ok
      const current = q('input[name="cxApp"]:checked')?.value
      const formats = [['png', 'PNG · rendered view']]
      if (current !== 'photo')
        formats.unshift(
          ['imagej', 'ImageJ TIFF · stack and regions'],
          ['tiff', 'OME-TIFF · complete image'],
        )
      key('cxFormat').innerHTML = options(formats, formats[0][0])
      if (live) key('cxFile').parentElement.hidden = current !== 'lumen'
      explain()
    }
    function detail() {
      if (!key('cxPlace')) return
      q('#cxPlacement').innerHTML = help(
        key('cxPlace').value === 'append'
          ? 'Keep the active image and steps. The new source is available to merge, compare or use as a layer.'
          : 'Start a fresh recipe. This replaces the image and steps in the editor. Your figure stays unchanged until you apply the result.',
      )
    }
    async function refresh() {
      waiting = true
      state()
      if (!copying) {
        q('#cxNotice').innerHTML = help(
          'Send a copy first, or use ' +
            (workbook ? 'Import' : 'Open') +
            ' to choose another file.' +
            (workbook ? '' : ' Open Lumen images are also available while Lumen is running.'),
        )
        waiting = false
        return state()
      }
      const select = key('cxCopy')
      const msg = q('#cxNotice')
      msg.innerHTML = help(live ? 'Checking Lumen…' : 'Reading available copies…')
      let images = [],
        warning = ''
      try {
        if (live) images = (await action({ action: 'list' })).images
      } catch (e) {
        warning = e.message
      }
      if (!ui.alive() || !select.isConnected) return
      waiting = false
      entries = [...images, ...copies]
      select.innerHTML = options(
        entries.map((v, i) => [
          i,
          v.image
            ? 'Lumen · ' + v.name + ' · ' + v.shape.x + ' × ' + v.shape.y
            : lookup(v.app) + ' · ' + v.name,
        ]),
        0,
      )
      select.hidden = !entries.length
      msg.innerHTML =
        (warning ? help(warning) : '') +
        help(
          !entries.length
            ? 'No images are open. Open one in Lumen and try again.'
            : workbook
              ? 'Save the original PZFX copy in Prism. If you saved a new .prism file, use Import to choose it.'
              : 'Open Lumen images are copied from memory. For files, save the copy in the original format first. If you saved a new file, choose Open.',
        )
      detail()
      state()
    }
    q('#cxFolder').onclick = () => ui.event(() => action({ action: 'show' }))
    ui.all('input[name="cxApp"]').forEach((el) => {
      el.onchange = format
    })
    for (const k of ['cxFile', 'cxFormat']) if (key(k)) key(k).onchange = explain
    if (key('cxPlace')) key('cxPlace').onchange = detail
    function mode(read) {
      sendView.hidden = read
      receiveView.hidden = !read
      state()
      if (read) ui.event(refresh)
    }
    modes.forEach((v, i) => {
      v.onclick = () => mode(!!i)
    })
    format()
    mode(!ok && copying)
    icons()
  }
  return { enabled, request, images: dialog, sheet, option }
})()
