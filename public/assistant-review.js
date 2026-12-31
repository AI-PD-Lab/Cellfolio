// A proposal never owns the current document. Recompute it on a copy when
// the review opens and check the same page, selection and edit revision again
// immediately before the single undoable commit.
const AssistantReview = (() => {
  const scope = () =>
    JSON.stringify([
      activeDraft,
      Artboards.active(doc),
      saveIteration,
      sel,
      LayerPanel.contents(doc.things).map((o) => o.id),
    ])
  const lookup = (k) => (byId[k] ? { ...byId[k], name: nameOf(byId[k]) } : undefined)
  const capture = () => ({
    ...AssistantEdits.context(doc, sel, LayerPanel.contents(doc.things), lookup),
    scope: scope(),
  })
  const verify = (state) => {
    if (scope() !== state.scope || !home.hidden || drag || typeSession)
      throw Error('The page or selection changed. Restore the selection or ask for an updated proposal.')
  }
  function inspect(state, commands) {
    verify(state)
    return AssistantEdits.plan(engine, doc, commands, state.refs, lookup)
  }
  function receive(data, state) {
    if (data.used !== true || !Array.isArray(data.commands))
      throw Error('Ask the assistant to read the figure and propose the edits again.')
    const text = String(data.text || 'Review the proposed changes.').slice(0, 640)
    if (!data.commands.length) return { text }
    const result = inspect(state, data.commands)
    return {
      text,
      proposal: {
        scope: state.scope,
        refs: state.refs,
        commands: data.commands,
        count: result.changes.length,
      },
    }
  }
  const fieldNames = {
    x: 'Position',
    y: 'Position',
    w: 'Size',
    h: 'Size',
    rot: 'Rotation',
    fs: 'Text size',
    group: 'Group',
    groupName: 'Group',
    groups: 'Group',
    chart: 'Graph style',
    ribbon: 'Brush copies',
    appearance: 'Display effects',
    illustration: 'Illustration settings',
    plotGroup: 'Matched axes and layout',
    color: 'Color',
    stroke: 'Outline',
    flip: 'Flip',
    flipY: 'Flip',
    bold: 'Bold',
    italic: 'Italic',
    family: 'Font',
    underline: 'Underline',
    tracking: 'Tracking',
    leading: 'Line spacing',
    align: 'Alignment',
    text: 'Text',
    wraps: 'Wrapping',
    layerName: 'Layer name',
    weight: 'Line width',
    runs: 'Formatting',
  }
  const fields = (c) =>
    c.added
      ? 'New ' + c.kind
      : c.linked
        ? 'Connected line'
        : Array.from(new Set(c.fields.map((k) => fieldNames[k] || k))).join(', ')
  const amount = (n) => n + (n === 1 ? ' layer' : ' layers')
  async function open(message) {
    const proposal = message.proposal
    try {
      if (!proposal || $('dialog[open]')) return
      const next = inspect(proposal, proposal.commands)
      await loadDoc(next.doc)
      verify(proposal)
      if ($('dialog[open]') || message.proposal !== proposal || !messages.includes(message)) return
      const dialog = document.createElement('dialog')
      dialog.id = 'assistantReview'
      dialog.setAttribute('aria-labelledby', 'arTitle')
      const q = (s) => dialog.querySelector(s)
      const changes = next.changes,
        added = changes.filter((c) => c.added).length
      dialog.innerHTML =
        '<div class="ar-heading"><div>' +
        ico('sparkles') +
        '<h2 id="arTitle">Review edits</h2></div><button data-ar="close" title="Close review" aria-label="Close review">' +
        ico('x') +
        '</button></div>' +
        '<p class="ar-prose">' +
        esc(message.text) +
        '</p><div class="ar-pair">' +
        ['Before', 'Proposed']
          .map(
            (v, i) =>
              '<figure><figcaption>' +
              v +
              '</figcaption><div><img id="arPreview' +
              i +
              '" alt="' +
              v +
              '"></div></figure>',
          )
          .join('') +
        '</div>' +
        '<div class="ar-count"><strong>' +
        amount(added) +
        ' added · ' +
        amount(changes.length - added) +
        ' changed</strong><button class="border" data-ar="fit">' +
        ico('scan') +
        'Full figure</button></div>' +
        '<div class="ar-list" aria-label="Review changed layers">' +
        changes
          .map(
            (c, i) =>
              '<button data-ar-i="' +
              i +
              '" aria-pressed="false" title="Focus on this change">' +
              ico(c.added ? 'plus' : c.linked ? 'link' : 'pencil') +
              '<strong>' +
              esc(c.name) +
              '</strong><span>' +
              esc(c.previous ? 'Previously “' + c.previous + '” · ' + fields(c) : fields(c)) +
              '</span>' +
              ico('scan-search') +
              '</button>',
          )
          .join('') +
        '</div>' +
        '<div class="ar-footer"><span role="status">Check the scientific content. Undo restores the whole figure.</span><button data-ar="discard">Discard</button><button data-ar="apply" class="primary">' +
        ico('check') +
        'Apply edits</button></div>'
      const urls = []
      const frames = [svgDoc(doc), svgDoc(next.doc)]
      function clear() {
        for (const url of urls) URL.revokeObjectURL(url)
        urls.length = 0
      }
      function draw(index) {
        const changed = changes[index]
        const both = changed && [...doc.things, ...next.doc.things].filter((o) => o.id === changed.id)
        let box = [0, 0, doc.w, doc.h]
        if (both?.length) {
          const { x, y, w, h } = engine.author.geometry.box(both),
            pad = Math.max(26, 0.18 * Math.max(w, h))
          box = [x - pad, y - pad, w + 2 * pad, h + 2 * pad]
        }
        clear()
        for (const [i, svg] of frames.entries()) {
          const crop = svg
            .replace(
              /width="[^"]+" height="[^"]+" viewBox="[^"]+"/,
              'width="' + box[2] + '" height="' + box[3] + '" viewBox="' + box.join(' ') + '"',
            )
            .replace(
              '<rect width="100%" height="100%"',
              '<rect width="' + doc.w + '" height="' + doc.h + '"',
            )
          const url = URL.createObjectURL(new Blob([crop], { type: 'image/svg+xml' }))
          urls.push(url)
          q('#arPreview' + i).src = url
        }
        for (const b of dialog.querySelectorAll('[data-ar-i]'))
          b.setAttribute('aria-pressed', String(+b.dataset.arI === index))
        q('[data-ar=fit]').disabled = !changed
      }
      dialog.addEventListener('click', (e) => {
        const cmd = e.target.closest('button')
        if (!cmd) return
        if (cmd.dataset.arI != null)
          return draw(cmd.getAttribute('aria-pressed') === 'true' ? -1 : +cmd.dataset.arI)
        switch (cmd.dataset.ar) {
          case 'fit':
            return draw(-1)
          case 'close':
            return dialog.close()
          case 'discard':
            delete message.proposal
            message.receipt = 'Proposal discarded'
            dialog.close()
            refreshChat()
            return
          case 'apply':
            try {
              verify(proposal)
              if (!messages.includes(message) || message.proposal !== proposal)
                throw Error('This proposal is no longer available.')
              delete message.proposal
              message.receipt = 'Applied · ' + amount(changes.length)
              dialog.close()
              applyBoard(next.doc, next.selection, true)
              refreshChat()
              toast('Edits applied. Undo to restore the previous figure.')
            } catch (e) {
              q('.ar-footer span').textContent = e.message
              q('[data-ar=apply]').disabled = true
            }
        }
      })
      dialog.addEventListener(
        'close',
        () => {
          clear()
          dialog.remove()
        },
        { once: true },
      )
      document.body.append(dialog)
      dialog.showModal()
      draw(-1)
    } catch (e) {
      toast(e.message)
    }
  }
  return { capture, receive, open, amount }
})()
