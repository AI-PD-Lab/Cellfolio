let messages = [],
  chatBusy = false,
  chatSkill = '',
  chatRevision = -1,
  modelId = '',
  chatInput = '',
  providers,
  modelNote = '',
  chatKey = 0
function canvasSummary() {
  const list = LayerPanel.contents(sel.length ? current() : doc.things).filter((o) => !o.hidden)
  return [
    doc.name +
      ' (' +
      doc.w +
      ' × ' +
      doc.h +
      ' px). ' +
      (sel.length ? 'Selection' : 'Visible objects') +
      ': ' +
      list.length,
    ...list
      .slice(0, 40)
      .map(
        (o) =>
          (o.text || byId[o.key]?.name || o.kind) +
          ' at ' +
          Math.round(o.x) +
          ',' +
          Math.round(o.y) +
          ' size ' +
          Math.round(o.w) +
          ' × ' +
          Math.round(o.h),
      ),
  ]
    .join('\n')
    .slice(0, 2200)
}
function makePlan(result, prompt) {
  if (!Array.isArray(result.stages) || result.stages.length < 2 || result.stages.length > 8)
    throw Error('Try naming two to eight stages in your request.')
  let unmatched = []
  const steps = result.stages.map((s, i) => {
    const label = String(s.label || s.icon || 'Stage ' + (i + 1))
      .slice(0, 48)
      .trim()
    const pick = StudioAssistant.draftIcon(engine, { ...s, label }, result.stages)
    if (!pick) unmatched.push(label)
    return { label, icon: pick?.id || null, ...(!pick && s.artwork ? { missing: true } : {}) }
  })
  return {
    name: String(result.title || 'Figure draft').slice(0, 80),
    ...(result.placement ? { placement: result.placement } : {}),
    ...(result.palette && result.layout
      ? { palette: result.palette, layout: result.layout, ...(result.frame ? { frame: result.frame } : {}) }
      : AssistantSkills.appearance(prompt)),
    steps,
    fromChat: true,
    unmatched,
  }
}
let chatTask,
  providerCheck = 0,
  findingConnections = false
const builtInChatTools = () => ({
  id: 'built-in',
  name: 'Cellfolio · Figure tools',
  local: true,
  model: false,
})

async function chatResult(provider, intent, state, previous, signal) {
  const local = provider.id === 'built-in'
  const nativeTools =
    local ||
    intent.skill === 'example' ||
    intent.catalog ||
    (intent.skill === 'build' && AssistantSkills.selectionRequest(intent.raw)) ||
    (intent.skill === 'edit' && !provider.connected) ||
    (intent.forced && ['find', 'check'].includes(intent.skill))
  const prompt = intent.question
  const mode = intent.mode
  const ask = {
    question: intent.raw,
    ...(intent.forced || intent.catalog ? { skill: intent.skill } : {}),
    context: state.context,
  }
  let requested = intent.skill === 'edit' ? 'edit' : mode,
    context = requested === 'edit' ? state.context : canvasSummary()
  if (nativeTools) {
    const env = { refs: state.refs, doc }
    let answer = StudioAssistant.suggest(engine, ask, env)
    if (
      intent.catalog ||
      ((answer.actions?.length || answer.topic) &&
        mode !== 'draft' &&
        /\b(?:how|where|which|find|open|explain|help|tool|show)\b/i.test(prompt))
    ) {
      env.rows = await ToolFinder.assistantTools()
      if (signal.aborted) return null
      answer = StudioAssistant.suggest(engine, ask, env)
    }
    if (!answer.generate) return { ...answer, source: 'On this device' }
    requested = answer.generate
    if (!local || !provider.model)
      return {
        ...StudioAssistant.fallback(engine, { ...ask, mode: requested }, env),
        source: 'On this device',
      }
    context = answer.context || (requested === 'edit' ? state.context : canvasSummary())
  }
  const response = await fetch('/api/assistant', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      provider: provider.id,
      question: prompt,
      context,
      edit: requested === 'edit',
      history: previous,
      draft: requested === 'draft',
    }),
  })
  const r = await response.json()
  if (r.error) throw Error(r.error)
  const source = local
    ? 'On-device model · Check scientific details'
    : r.used === true
      ? 'Read figure via MCP'
      : r.used === false
        ? 'Figure context was not read'
        : ''
  // Only trusted local lookups can supply tools. Model output is always
  // treated as untrusted text, a diagram description or a review proposal.
  if (requested === 'edit')
    return { source, used: r.used, text: r.text, commands: r.commands, review: true }
  if (requested === 'draft') return { source, title: r.title, stages: r.stages, draft: true }
  return { text: r.text, source }
}
function draftMessage(plan, source) {
  plan.steps = plan.steps.map((s) => {
    if (s.icon) return { label: s.label, icon: s.icon }
    if (s.missing) return { label: s.label, icon: null, missing: true }
    const match = StudioAssistant.draftIcon(
      engine,
      { label: s.label, icon: s.term || s.label, artwork: !!s.term },
      plan.steps,
    )
    return { label: s.label, icon: match?.id || null }
  })
  plan.unmatched = plan.steps.filter((s) => !s.icon).map((s) => s.label)
  return {
    plan,
    source,
    skill: 'build',
    revision: saveIteration,
    text:
      plan.name +
      '\n' +
      FigureDesign.summary(plan) +
      (plan.unmatched.length
        ? '\nChoose artwork for ' + plan.unmatched.join(', ') + ' in the preview.'
        : ''),
  }
}
function selectChatSkill(id = '', preset, message) {
  if (chatBusy) return
  chatRevision = message ? messages.indexOf(message) : -1
  chatSkill = id
  if (preset != null) chatInput = preset
  if (panel !== 'assistant') openPanel('assistant')
  else refreshChat()
  $('#prompt')?.focus()
}
async function sendChat(prompt, skill = '', continueFrom = null, measured = null) {
  const provider = providers?.find((p) => p.id === modelId)
  if (chatBusy || !provider) return
  const shortcut = AssistantSkills.split(prompt)
  const requested = shortcut.skill || skill || (chatAttachment?.type === 'image' ? 'image' : '')
  if (!shortcut.text && requested !== 'check') {
    if (requested) selectChatSkill(requested, '')
    return
  }
  prompt = shortcut.text || 'Check the layout'
  const last = messages.at(-1)
  const chosen = messages[chatRevision]
  const recent = chosen || AssistantSkills.latest(messages)
  const attachment = chatAttachment
  const annotations =
    !attachment &&
    !continueFrom &&
    !measured &&
    !chosen &&
    ChatImage.annotationRequest(prompt, last, requested)
  const movie =
    !annotations &&
    !attachment &&
    !continueFrom &&
    !measured &&
    !chosen &&
    ChatMovie.request(prompt, last, requested)
  const results =
    !attachment &&
    !continueFrom &&
    !measured &&
    !chosen &&
    !annotations &&
    !movie &&
    ChatResults.request(prompt, last, requested)
  const exploration =
    !annotations &&
    !movie &&
    !results &&
    !continueFrom &&
    !measured &&
    !chosen &&
    ChatExplore.request(prompt, last, requested, attachment)
  const intent = StudioAssistant.route({
    question: prompt,
    skill: annotations ? 'image' : movie ? 'present' : exploration || results ? 'plot' : requested,
    previous: last?.skill,
  })
  const story =
    !annotations &&
    !movie &&
    !results &&
    !exploration &&
    !attachment &&
    !continueFrom &&
    !measured &&
    ChatStory.request(intent, last, chosen, recent)
  if (
    attachment &&
    !(attachment.type === 'image' ? intent.skill === 'image' : ['plot', 'stats'].includes(intent.skill))
  ) {
    toast(
      attachment.type === 'image'
        ? 'Use an image operation or remove the attached image.'
        : 'Use Plot data or Analyze data with this worksheet. Remove it for another question.',
    )
    $('#prompt')?.focus()
    return
  }
  const state = AssistantReview.capture()
  const origin = sel.length === 1 ? one() : null
  const sheetId = origin?.chart?.link?.sheet || origin?.table?.link?.sheet || origin?.field?.sheet
  const iconRequest =
    !annotations &&
    !chosen &&
    (!requested || ['image', 'edit'].includes(requested)) &&
    ChatIcon.request(prompt, attachment, last, origin)
  if (measured && (measured.m !== last || attachment || chosen))
    return toast('Use the latest image preview without an attachment or draft.')
  const reading =
    !annotations &&
    !exploration &&
    !chosen &&
    !attachment &&
    !iconRequest &&
    ChatMeasurements.request(last, intent, measured)
  const continuing =
    !annotations &&
    !measured &&
    !chosen &&
    !attachment &&
    !iconRequest &&
    (!requested || requested === 'image') &&
    ChatImage.follow(continueFrom || last, prompt)
  const graph =
    !annotations &&
    !exploration &&
    !reading &&
    !continuing &&
    !iconRequest &&
    !attachment &&
    !chosen?.plan &&
    (!requested || ['plot', 'edit'].includes(requested)) &&
    ChatPlot.request(prompt, last, origin, chosen)
  const previous = messages
    .filter((m) => !m.localOnly)
    .slice(-6)
    .map((m) => (m.me ? 'You' : 'Assistant') + ': ' + m.text)
    .join('\n')
    .slice(-1700)
  const key = chatKey
  const task = (chatTask = new AbortController())
  chatInput = ''
  chatSkill = ''
  chatRevision = -1
  chatBusy = true
  messages.push({
    me: true,
    text:
      attachment?.choice && prompt === 'data:' + attachment.choice.method
        ? attachment.choice.title
        : continueFrom
          ? 'Add ' + (ToolFinder.inspect(prompt)?.title || prompt)
          : prompt,
    shortcut: requested,
    localOnly:
      !!annotations ||
      !!movie ||
      !!results ||
      !!exploration ||
      !!attachment ||
      !!story ||
      !!reading ||
      !!continuing ||
      !!iconRequest ||
      !!graph ||
      !!chosen?.plotEdit ||
      !!chosen?.data,
    attachmentName: attachment?.sheet?.name || attachment?.name,
  })
  refreshChat()
  try {
    if (annotations) {
      const answer = await ChatImage.annotationAnswer(annotations, task.signal)
      if (answer && key === chatKey && !task.signal.aborted) {
        for (const m of messages.filter((m) => m.annotationPlan)) ChatImage.forgetAnnotation(m)
        messages.push(answer)
      }
      return
    }
    if (movie) {
      const answer = await ChatMovie.answer(movie, task.signal)
      if (answer && key === chatKey && !task.signal.aborted) {
        for (const m of messages.filter((m) => m.movie)) ChatMovie.forget(m)
        messages.push(answer)
      }
      return
    }
    if (results) {
      const answer = await ChatResults.answer(results, task.signal)
      if (answer && key === chatKey && !task.signal.aborted) {
        for (const m of messages.filter((m) => m.resultPlan).slice(0, -2)) delete m.resultPlan
        messages.push(answer)
      }
      return
    }
    if (exploration) {
      const answer = await ChatExplore.answer(exploration, task.signal)
      if (answer && key === chatKey && !task.signal.aborted) {
        for (const m of messages.filter((m) => m.exploration).slice(0, -3)) delete m.exploration
        if (attachment && attachment === chatAttachment && answer.exploration.attachment)
          chatAttachment = null
        messages.push(answer)
      }
      return
    }
    if (story) {
      const proposed = ChatStory.answer(story)
      for (const m of messages.filter((m) => m.story).slice(0, -3)) delete m.story
      messages.push(proposed)
      if (proposed.story.present) ChatStory.review(proposed, true)
      return
    }
    if (continuing) {
      const answer = await ChatImage.continuePreview(continuing, task.signal)
      if (answer && key === chatKey && !task.signal.aborted) {
        messages.push(answer)
        if (continuing.action.replace || !answer.image.methods[0].more) ChatImage.preview(answer)
      }
      return
    }
    if (continueFrom) {
      messages.push({
        text: 'The earlier image preview changed. Check the source and preview again.',
        localOnly: true,
      })
      return
    }
    if (iconRequest) {
      const answer = await ChatIcon.prepare(iconRequest, task.signal)
      if (answer && key === chatKey && !task.signal.aborted) {
        for (const m of messages.filter((m) => m.iconDraft).slice(0, -3)) delete m.iconDraft
        if (attachment === chatAttachment) chatAttachment = null
        messages.push(answer)
      }
      return
    }
    if (!graph && (chosen?.plotEdit || chosen?.data)) {
      messages.push({
        text: 'Try a graph change such as “Make the first series teal”, “Hide the grid” or “Label the X axis Time”.',
        localOnly: true,
      })
      chatRevision = messages.indexOf(chosen)
      return
    }
    // A guide answer can sit between a draft and a follow-up. A placed draft
    // or an edit proposal ends that implicit context. Explicit revisions make
    // new previews, even when the source version has already been inserted.
    if (
      !requested &&
      !attachment &&
      !intent.catalog &&
      recent?.plan &&
      (chosen || recent.revision === saveIteration || /\bdraft\b/i.test(prompt))
    ) {
      const sourcePlan = DraftDesigns.forRevision(recent)
      const revision = chosen
        ? AssistantSkills.revisionRequest(sourcePlan, prompt)
        : AssistantSkills.refine(prompt, sourcePlan)
      if (revision) {
        const warning = revision.text || revision.error
        if (warning) {
          messages.push({ text: warning })
          if (chosen) chatRevision = messages.indexOf(chosen)
        } else {
          const plan = revision.plan || makePlan(revision, prompt)
          messages.push(draftMessage(plan, 'Revised draft · On this device'))
        }
        return
      }
    }
    if (graph) {
      const proposed = await ChatPlot.prepare(graph, task.signal)
      if (proposed && key === chatKey && !task.signal.aborted) {
        for (const m of messages.filter((m) => m.plotEdit).slice(0, -5)) delete m.plotEdit
        messages.push(proposed)
      }
      return
    }
    const r = await chatResult(provider, intent, state, previous, task.signal)
    if (key !== chatKey || task.signal.aborted || !r) return
    const source = r.source
    if (r.review || Array.isArray(r.commands))
      messages.push({ ...AssistantReview.receive(r, state), skill: 'edit', source })
    else if (r.draft || Array.isArray(r.stages)) {
      const built = draftMessage(makePlan(r, prompt), source)
      messages.push(built)
      if (DraftStory.animated(prompt) && !built.plan.unmatched.length) {
        messages.push(ChatStory.answer({ draft: ChatStory.fromMessage(built), raw: 'Animate this draft' }))
      }
    } else if (typeof r.text === 'string') {
      const message = {
        text: r.text,
        localOnly: !!attachment || !!reading,
        skill: intent.skill,
        source,
        actions: r.actions,
        topic: r.topic,
        examples: r.examples,
        exampleQuery: r.exampleQuery,
        lab: r.lab,
        labOptions: r.settings,
        ...(r.lab === 'data' ? { sheetId } : {}),
      }
      const imageAuto = r.lab === 'image' && (await ChatImage.prepare(message, attachment))
      const measurement =
        reading && r.lab === 'data' && r.assignment
          ? await ChatMeasurements.read(reading, task.signal)
          : null
      if (key !== chatKey || task.signal.aborted) return
      const auto =
        r.lab === 'data' &&
        r.assignment &&
        (await ChatData.prepare(message, r.assignment, attachment, measurement))
      if (key !== chatKey || task.signal.aborted) return
      if (
        attachment &&
        (message.data?.attachment || message.image?.attachment) &&
        attachment === chatAttachment
      )
        chatAttachment = null
      messages.push(message)
      if (auto) ChatData.preview(message)
      if (imageAuto) ChatImage.preview(message)
    } else throw Error('Try rephrasing your request.')
  } catch (err) {
    if (key === chatKey && !task.signal.aborted)
      messages.push({
        text: err.message,
        localOnly:
          !!annotations ||
          !!movie ||
          !!results ||
          !!exploration ||
          !!attachment ||
          !!reading ||
          !!continuing ||
          !!iconRequest ||
          !!graph ||
          !!story,
      })
  } finally {
    if (chatTask === task) {
      chatBusy = false
      chatTask = undefined
      refreshChat()
      $('#prompt')?.focus()
    }
  }
}
function refreshChat() {
  if (panel === 'assistant') panelUI()
}
function cancelChat() {
  if (!chatBusy) return
  chatKey++
  chatTask?.abort()
  chatTask = undefined
  chatBusy = false
  messages.push({ text: 'Stopped. Your figure is unchanged.' })
  refreshChat()
  $('#prompt')?.focus()
}
function resetChat(state) {
  ChatData.cancel()
  ChatImage.cancel()
  chatKey++
  chatTask?.abort()
  chatTask = undefined
  chatBusy = false
  const keep = state && state.modelId === modelId
  messages = keep ? state.messages : []
  chatAttachment = keep ? state.chatAttachment || null : null
  chatInput = keep ? state.chatInput : ''
  chatSkill = keep ? state.chatSkill || '' : ''
  chatRevision = keep ? (state.chatRevision ?? -1) : -1
  refreshChat()
}
async function discoverModels(connections = false) {
  if (location.protocol !== 'cellfolio:' || chatBusy) return
  const key = ++providerCheck
  if (connections) {
    findingConnections = true
    modelNote = 'Looking for optional connections…'
    refreshChat()
  }
  try {
    const r = await (await fetch('/api/assistant' + (connections ? '?connections=1' : ''))).json()
    if (key !== providerCheck) return
    providers = r.providers?.length ? r.providers : [builtInChatTools()]
    if (!providers.some((o) => o.id === modelId)) {
      modelId = 'built-in'
      messages = []
    }
    modelNote = r.error || (connections ? 'Switching assistants clears the conversation.' : '')
  } catch {
    if (key !== providerCheck) return
    modelNote = connections ? 'No optional assistants found. Use Cellfolio on this device.' : ''
  } finally {
    if (key === providerCheck) {
      findingConnections = false
      refreshChat()
    }
  }
}
const chatPreviews = new WeakMap()
const chatRendering = new WeakMap()
async function renderChatDraft(el, plan) {
  chatRendering.set(el, plan)
  try {
    let source = chatPreviews.get(plan)
    if (!source) {
      const scene = engine.compose(plan)
      await loadDoc(scene)
      source = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgDoc(scene))
      if (source.length < 1000000) chatPreviews.set(plan, source)
    }
    if (chatRendering.get(el) === plan) el.src = source
  } catch {
    if (chatRendering.get(el) === plan) el.remove()
  }
}
function updateChatScope() {
  ChatData.sync()
  ChatPlot.sync()
  // finish() advances the page revision after repainting the selection.
  queueMicrotask(ChatStory.sync)
  queueMicrotask(ChatMovie.sync)
  ChatIcon.sync()
  ChatImage.sync()
  DraftPreview.sync()
  const scope = $('#chatScope')
  const from = $('#chatTag .selectionPlan')
  if (from) from.hidden = sel.length < 2
  const image = LabUI.selectedImage()
  for (const note of document.querySelectorAll('#chatPane .chatImageTarget')) {
    const label = image && (image.layerName || image.iconName || 'Selected image')
    const text = note.dataset.file
      ? 'Open uses “' + note.dataset.file + '”.'
      : image
        ? 'Open uses “' + label + '”.'
        : 'Open starts on a demo. Select one unlocked image to use your own.'
    const description = text + (note.dataset.sample ? ' Sample opens a separate worked example.' : '')
    if (note.textContent !== description) note.textContent = description
  }
  if (scope)
    scope.textContent =
      chatRevision >= 0
        ? messages[chatRevision]?.plan
          ? 'Draft only'
          : 'Graph preview'
        : chatSkill === 'build'
          ? 'New draft'
          : sel.length
            ? sel.length + ' selected'
            : 'Current figure'
}
function chatPanel(p) {
  const desktop = location.protocol === 'cellfolio:'
  if (!providers) {
    providers = [builtInChatTools()]
    modelId = 'built-in'
    if (desktop) discoverModels()
  }
  const provider = providers.find((o) => o.id === modelId) || providers[0] || builtInChatTools()
  const local = provider.id === 'built-in'
  p.insertAdjacentHTML(
    'beforeend',
    `<div id="chatPane">
    <div class="row modelRow"><select id="models" aria-label="Assistant provider"></select>
    ${desktop ? btn('discover', 'plug', '', 'Find optional connections to other assistants') : ''}
    ${btn('clearChat', 'message-square-plus', '', 'New chat')}</div>
    ${modelNote ? '<small id="connectionNote" role="status">' + esc(modelNote) + '</small>' : ''}
    <div id="messages" class="scroll" aria-live="polite"></div>
    <form id="composer" autocomplete="off">
    <div id="chatChoices" role="group" aria-label="Assistant skills" hidden></div>
    <div id="chatAttached" hidden></div>
    <div id="chatTag" hidden></div>
    <input type="file" id="chatFile" accept=".xlsx,.xls,.pzfx,.prism,.prismt,.csv,.tsv,.txt,.png,.jpg,.jpeg,.webp,.tif,.tiff,.bmp,.gif,.lsm,.stk" hidden>
    <textarea placeholder="Ask a question or describe a change…" aria-label="Message" maxlength="1600" id="prompt"></textarea>
    <div class="row"><button id="chatSkills" aria-expanded="false" aria-controls="chatChoices" type="button" title="Choose a skill or type /">${ico('plus')}Skills</button>
    <button id="chatAttach" aria-label="Attach an image or worksheet" title="Attach an image or worksheet, or paste into the message" type="button">${ico('paperclip')}</button>
    <span id="chatScope"></span>
    <button class="primary" type="submit" title="${chatBusy ? 'Stop' : 'Send'}" aria-label="${chatBusy ? 'Stop' : 'Send'}">${ico(chatBusy ? 'square' : 'arrow-up')}</button></div></form>
    <small id="dataNotice"></small></div>`,
  )
  const log = $('#messages'),
    input = $('#prompt'),
    model = $('#models')
  model.replaceChildren(...providers.map((o) => new Option(o.name, o.id)))
  if (desktop) model.add(new Option('Find optional connections…', 'connect'))
  model.value = provider.id
  model.disabled = chatBusy || findingConnections
  if (desktop) $('#chatPane [data-a="discover"]').disabled = model.disabled
  model.onchange = () => {
    if (model.value === 'connect') {
      model.value = modelId
      return discoverModels(true)
    }
    modelId = model.value
    modelNote = ''
    resetChat()
  }
  function note() {
    const connected = provider.connected
    $('#dataNotice').textContent = connected
      ? 'Send shares this chat and selected or visible labels, positions and styling with ' +
        (provider.id === 'codex' ? 'Codex' : 'Claude Code') +
        ' via MCP. Image pixels and worksheets stay local. Account usage applies.'
      : local
        ? provider.model
          ? 'On this device. Check generated text and diagrams before use.'
          : 'Built-in tools use the current figure. No connection needed.'
        : 'Uses an optional local connection. Check scientific details before use.'
  }
  if (!messages.length && chatAttachment) ChatFiles.starter(log)
  else if (!messages.length) {
    log.innerHTML =
      '<div class="chatStart">' +
      ico('sparkles') +
      '<h2>Work on this figure</h2><p>Ask about a tool, draft a diagram or work with layers, data and images.</p></div>'
    const prompts = [
      ['workflow', 'Build a figure', () => selectChatSkill('build')],
      [
        'align-vertical-justify-center',
        sel.length > 1 ? 'Align and space the selection' : 'Make all labels 18 px',
      ],
      ['scan-eye', 'Check the layout'],
      ['book-open', 'How do I edit one DNA strand?'],
    ]
    for (const [image, text, run] of prompts) {
      const b = document.createElement('button')
      b.innerHTML = ico(image) + '<span>' + esc(text) + '</span>'
      b.className = 'border suggestion'
      b.onclick = run || (() => selectChatSkill('', text))
      log.append(b)
    }
  }
  for (const m of messages) {
    const bubble = document.createElement('div')
    bubble.className = m.me ? 'bubble me' : 'bubble'
    bubble.textContent = m.text
    function line(text) {
      const info = document.createElement('small')
      info.textContent = text
      info.className = 'contextReceipt'
      bubble.append(info)
      return info
    }
    function button(text, run, cls = 'chatTool') {
      const b = document.createElement('button')
      b.textContent = text
      b.className = 'border ' + cls
      b.onclick = run
      bubble.append(b)
      return b
    }
    if (m.shortcut) {
      const key = AssistantSkills.skills.find((k) => k.id === m.shortcut)
      if (key) line(key.name)
    }
    if (m.attachmentName) line('Attached · ' + m.attachmentName)
    if (m.source) line(m.source)
    if (m.proposal)
      button(
        'Review edits · ' + AssistantReview.amount(m.proposal.count),
        () => AssistantReview.open(m),
        'ar-review',
      )
    if (m.receipt) line(m.receipt)
    if (m.examples) ExampleUI.chat(bubble, m)
    if (m.plotEdit) ChatPlot.show(bubble, m)
    if (m.iconDraft) ChatIcon.show(bubble, m)
    if (m.story) ChatStory.draw(bubble, m)
    if (m.movie) ChatMovie.draw(bubble, m)
    if (m.annotationPlan)button('Review layers…',()=>ChatImage.annotationReview(m),'chatTool reviewAnnotations')
    if (m.exploration) ChatExplore.show(bubble, m)
    if (m.resultPlan) ChatResults.show(bubble, m)
    if (m.plan) {
      const ready = !m.plan.unmatched?.length
      if (ready) {
        const preview = document.createElement('img')
        preview.alt = 'Draft of ' + m.plan.name
        preview.className = 'chatPreview'
        bubble.append(preview)
        if (m.placed) renderChatDraft(preview, m.plan)
        else DraftPreview.chat(bubble, preview, m)
      }
      button(m.placed ? 'Review a copy' : 'Review draft', () => builder(m.plan, m), 'chatTool reviewDraft')
      if (ready && !m.placed) button('Animate draft', () => ChatStory.animate(m), 'chatTool animateDraft')
      button('Revise in chat', () => selectChatSkill('', undefined, m), 'chatTool reviseDraft')
      if (m === messages.at(-1) && !m.placed)
        line('Try “Use option 2”, “Make it a cycle” or “Remove the frames”.')
    }
    if (local || m.actions?.length || m.topic) {
      if (m.data) ChatData.show(bubble, m)
      else if (m.lab === 'data') {
        const sheets = doc.sheets || []
        if (!sheets.length) line('An example opens first. Paste your data or import a table there.')
        else {
          const label = document.createElement('label')
          label.className = 'chatWorksheet'
          label.append('Worksheet')
          const sheet = document.createElement('select')
          sheet.setAttribute('aria-label', 'Worksheet for this request')
          sheet.replaceChildren(...sheets.map((s) => new Option(s.name, s.id)))
          if (sheets.some((s) => s.id === m.sheetId)) sheet.value = m.sheetId
          m.sheetId = sheet.value
          sheet.onchange = () => {
            m.sheetId = sheet.value
          }
          label.append(sheet)
          bubble.append(label)
        }
      }
      if (
        m.lab === 'image' &&
        !m.image?.prior &&
        m.actions?.some((id) => /^(?:lab|image|effect):/.test(id))
      ) {
        const note = line('')
        note.classList.add('chatImageTarget')
        if (m.image?.attachment) note.dataset.file = m.image.attachment.name
        if (m.actions.some((id) => /^(?:image|effect):/.test(id))) note.dataset.sample = 'true'
      }
      if (m.image) ChatImage.show(bubble, m)
      for (const id of m.actions || []) {
        if (!StudioAssistant.canOpen(id)) continue
        const tool = ToolFinder.inspect(id)
        if (tool && !tool.blocked) {
          const open = button('Open ' + tool.title, () =>
            m.lab === 'data'
              ? ChatData.launch(m, id)
              : m.image
                ? ChatImage.launch(m, id)
                : ToolFinder.launch(id),
          )
          if (m.lab === 'image' && /^(?:image|effect):/.test(id)) {
            const group = document.createElement('div')
            group.className = 'chatImageAction'
            const sample = button('Sample', () => ToolFinder.launch(id, { example: true }), 'chatDemo')
            sample.title = 'Try ' + tool.title + ' on simulated data'
            sample.setAttribute('aria-label', sample.title)
            group.append(open, sample)
            bubble.append(group)
          }
        }
      }
      if (m.lab) {
        const methods = (m.actions || []).filter((id) => /^(?:data|image|effect):/.test(id))
        if (methods.length === 1) ExampleUI.worked(bubble, methods[0])
      }
      if (m.topic && GuideBook.topics.some((t) => t.id === m.topic))
        button('Read the guide', () => GuideUI.open('read', m.topic), 'chatGuide')
    }
    log.append(bubble)
  }
  if (chatBusy)
    log.insertAdjacentHTML(
      'beforeend',
      '<p class="sub" role="status">' +
        (local ? 'Working on this device…' : 'Waiting for the assistant…') +
        '</p>',
    )
  input.value = chatInput
  note()
  input.disabled = chatBusy
  const tag = $('#chatTag'),
    toggle = $('#chatSkills'),
    menu = $('#chatChoices')
  const skill = AssistantSkills.skills.find((s) => s.id === chatSkill)
  const revision = messages[chatRevision]?.plan
  if (ChatPlot.pending(messages[chatRevision])) {
    tag.hidden = false
    tag.innerHTML =
      '<button type="button" class="selectedSkill" aria-label="Stop revising graph">' +
      ico('chart-line') +
      '<span>Revise graph</span>' +
      ico('x') +
      '</button>'
    tag.querySelector('.selectedSkill').onclick = () => selectChatSkill('')
    input.placeholder = 'Change a label, color, axis or setting…'
  } else if (revision) {
    tag.hidden = false
    tag.innerHTML =
      '<button type="button" class="selectedSkill" aria-label="Stop revising draft">' +
      ico('workflow') +
      '<span>' +
      esc(revision.name) +
      '</span>' +
      ico('x') +
      '</button>'
    tag.querySelector('.selectedSkill').title = 'Stop revising ' + revision.name
    tag.querySelector('.selectedSkill').onclick = () => selectChatSkill('')
    input.placeholder = 'Swap steps 1 and 2, change the palette…'
  } else if (skill) {
    tag.hidden = false
    tag.innerHTML =
      `<button type="button" class="selectedSkill" title="Remove skill" aria-label="Remove ${skill.name}">${ico(skill.icon)}${esc(skill.name)}${ico('x')}</button>` +
      (chatSkill === 'build' ? '<button type="button" class="manualPlan">Manual</button>' : '')
    tag.querySelector('.selectedSkill').onclick = () => selectChatSkill('')
    if (chatSkill === 'present') {
      const manual = document.createElement('button')
      manual.type = 'button'
      manual.className = 'manualPlan'
      manual.textContent = 'Open editor'
      manual.onclick = () => acts.figureSteps()
      tag.append(manual)
    }
    const manual = tag.querySelector('.manualPlan')
    if (manual && chatSkill === 'build') manual.onclick = () => builder()
    if (chatSkill === 'build') {
      const from = document.createElement('button')
      from.type = 'button'
      from.className = 'manualPlan selectionPlan'
      from.textContent = 'Use selection'
      from.onclick = () =>
        sendChat(('Build a figure from my selection. ' + input.value.trim()).trim(), 'build')
      tag.append(from)
    }
    input.placeholder = skill.example
  }
  ChatFiles.bind(input)
  if (chatAttachment)
    $('#dataNotice').textContent =
      chatAttachment.type === 'image'
        ? 'The attached image stays on this device. Check the preview before inserting it.'
        : 'The attached worksheet stays on this device. A graph or analysis can use it in this message.'
  updateChatScope()
  toggle.disabled = chatBusy
  let selected = 0
  function shortcuts(show = true, query = '') {
    const list = AssistantSkills.skills.filter((s) => s.id.startsWith(query))
    menu.hidden = !show || !list.length
    toggle.setAttribute('aria-expanded', String(!menu.hidden))
    input.removeAttribute('aria-activedescendant')
    if (menu.hidden) return
    menu.innerHTML = list
      .map(
        (s) =>
          `<button type="button" data-skill="${s.id}" id="choice-${s.id}">${ico(s.icon)}<span><b>${esc(s.name)}</b><small>${esc(s.description)}</small></span><kbd>/${s.id}</kbd></button>`,
      )
      .join('')
    icons()
    selected = 0
    for (const [i, b] of Array.from(menu.children).entries()) {
      b.onclick = () => selectChatSkill(list[i].id, input.value.replace(/^\s*\/\w*\s*/, ''))
      b.onpointermove = () => mark(i)
    }
    mark(0)
  }
  function mark(i) {
    selected = (i + menu.children.length) % menu.children.length
    for (const [j, b] of Array.from(menu.children).entries()) b.classList.toggle('on', j === selected)
    input.setAttribute('aria-activedescendant', menu.children[selected].id)
    menu.children[selected].scrollIntoView({ block: 'nearest' })
  }
  toggle.onclick = () => {
    shortcuts(menu.hidden)
    input.focus()
  }
  $('#composer').onfocusout = (e) => {
    if (!e.currentTarget.contains(e.relatedTarget) && !menu.hidden) shortcuts(false)
  }
  input.oninput = () => {
    chatInput = input.value
    const slash = /^\/(\w*)$/.exec(chatInput)
    shortcuts(!!slash, slash?.[1]?.toLowerCase() || '')
    if (!slash && chatInput.startsWith('/') && /\s/.test(chatInput)) {
      const parsed = AssistantSkills.split(chatInput)
      if (parsed.skill) selectChatSkill(parsed.skill, parsed.text)
    }
  }
  $('#composer').onsubmit = (e) => {
    e.preventDefault()
    if (chatBusy) return cancelChat()
    shortcuts(false)
    sendChat(input.value.trim(), chatSkill)
  }
  input.onkeydown = (e) => {
    if (e.isComposing) return
    if (!menu.hidden && ['Escape', 'ArrowUp', 'ArrowDown', 'Enter', 'Tab'].includes(e.key) && !e.shiftKey) {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') shortcuts(false)
      else if (e.key === 'Enter' || e.key === 'Tab') menu.children[selected].click()
      else mark(selected + (e.key === 'ArrowDown' ? 1 : -1))
      return
    }
    if (
      ((e.key === 'Backspace' && !input.value) || e.key === 'Escape') &&
      (chatSkill || chatRevision >= 0)
    ) {
      e.preventDefault()
      e.stopPropagation()
      return selectChatSkill('')
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      $('#composer').requestSubmit()
    }
  }
  if (messages.length) requestAnimationFrame(() => (log.scrollTop = log.scrollHeight))
}
Object.assign(acts, { discover: () => discoverModels(true), clearChat: resetChat })
