let messages = [],
  chatBusy = false,
  chatMode = 'chat',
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
    return { label, icon: pick?.id || null }
  })
  return {
    name: String(result.title || 'Figure draft').slice(0, 80),
    layout: /cycle|circular/i.test(prompt)
      ? 'cycle'
      : /compar|versus/i.test(prompt)
        ? 'comparison'
        : /grid/i.test(prompt)
          ? 'grid'
          : 'pathway',
    palette: 'violet',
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

async function chatResult(provider, prompt, mode, state, previous, signal) {
  const local = provider.id === 'built-in'
  const ask = { question: prompt, mode, context: state?.context }
  let requested = mode,
    context = mode === 'edit' ? state.context : canvasSummary()
  if (local) {
    const env = { refs: state.refs, doc }
    let answer = StudioAssistant.suggest(engine, ask, env)
    if (
      (answer.actions?.length || answer.topic) &&
      mode !== 'draft' &&
      /\b(?:how|where|which|find|open|explain|help|tool|show)\b/i.test(prompt)
    ) {
      env.rows = await ToolFinder.assistantTools()
      if (signal.aborted) return null
      answer = StudioAssistant.suggest(engine, ask, env)
    }
    if (!answer.generate) return { ...answer, source: 'On this device' }
    requested = answer.generate
    if (!provider.model)
      return {
        ...StudioAssistant.fallback(engine, { ...ask, mode: requested }, env),
        source: 'On this device',
      }
    if (answer.context) context = answer.context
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
async function sendChat(prompt, asDraft = false, propose = false) {
  const provider = providers?.find((p) => p.id === modelId)
  if (chatBusy || !provider || !prompt.trim()) return
  const state = propose || provider.id === 'built-in' ? AssistantReview.capture() : null
  const previous = messages
    .slice(-6)
    .map((m) => (m.me ? 'You' : 'Assistant') + ': ' + m.text)
    .join('\n')
    .slice(-1700)
  const key = chatKey
  const task = (chatTask = new AbortController())
  chatInput = ''
  chatBusy = true
  messages.push({ me: true, text: prompt })
  refreshChat()
  try {
    const r = await chatResult(
      provider,
      prompt,
      asDraft ? 'draft' : propose ? 'edit' : 'chat',
      state,
      previous,
      task.signal,
    )
    if (key !== chatKey || task.signal.aborted || !r) return
    const source = r.source
    if (r.review || Array.isArray(r.commands))
      messages.push({ ...AssistantReview.receive(r, state), source })
    else if (r.draft || Array.isArray(r.stages)) {
      const plan = makePlan(r, prompt)
      messages.push({
        plan,
        source,
        text:
          plan.name +
          '\n' +
          plan.steps.map((s) => s.label).join(' → ') +
          (plan.unmatched.length
            ? '\nCheck the icons for ' +
              plan.unmatched.join(', ') +
              '. You can choose replacements in the draft.'
            : '\nReview the icons and labels before opening.'),
      })
    } else if (typeof r.text === 'string')
      messages.push({ text: r.text, source, actions: r.actions, topic: r.topic })
    else throw Error('Try rephrasing your request.')
  } catch (err) {
    if (key === chatKey && !task.signal.aborted) messages.push({ text: err.message })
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
  chatKey++
  chatTask?.abort()
  chatTask = undefined
  chatBusy = false
  const keep = state && state.modelId === modelId
  messages = keep ? state.messages : []
  chatInput = keep ? state.chatInput : ''
  if (keep) chatMode = state.chatMode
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
    modelNote = r.error || (connections ? 'Choose an assistant above to start a separate chat.' : '')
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
function chatPanel(p) {
  const desktop = location.protocol === 'cellfolio:'
  if (!providers) {
    providers = [builtInChatTools()]
    modelId = 'built-in'
    if (desktop) discoverModels()
  }
  const provider = providers.find((o) => o.id === modelId) || providers[0] || builtInChatTools()
  const local = provider.id === 'built-in'
  const canEdit = local || provider.connected
  if (chatMode === 'edit' && !canEdit) chatMode = 'chat'
  p.insertAdjacentHTML(
    'beforeend',
    `<div id="chatPane">
    <div class="row modelRow"><select id="models" aria-label="Assistant provider"></select>
    ${desktop ? btn('discover', 'plug', '', 'Find optional connections to other assistants') : ''}
    ${btn('clearChat', 'message-square-plus', '', 'New chat')}</div>
    ${modelNote ? '<small id="connectionNote" role="status">' + esc(modelNote) + '</small>' : ''}
    <div id="messages" class="scroll" aria-live="polite"></div>
    <form id="composer"><textarea placeholder="Ask about this figure…" aria-label="Message" maxlength="1600" id="prompt"></textarea>
    <div class="row"><select id="chatMode" aria-label="Assistant mode">
    <option value="chat">Chat</option>
    ${canEdit ? '<option value="edit">Propose edits</option>' : ''}
    <option value="draft">Draft figure</option></select>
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
  if (!messages.length) {
    log.innerHTML =
      '<div class="chatStart">' +
      ico('sparkles') +
      '<h2>Work on this figure</h2><p>' +
      (local
        ? 'Check the layout, preview edits or draft a new diagram.'
        : 'Ask for feedback or turn an idea into an editable draft.') +
      '</p></div>'
    const prompts = [
      ['Suggest a clearer layout', 'chat'],
      ...(canEdit
        ? [[sel.length > 1 ? 'Align and space the selected layers' : 'Make all labels 18 px', 'edit']]
        : []),
      ...(provider.model || provider.connected ? [['Shorten my figure labels', 'edit']] : []),
      ['Draft DNA → RNA → protein', 'draft'],
      ...(local ? [['How do I edit one DNA strand?', 'chat']] : []),
    ]
    for (const [text, mode] of prompts) {
      const b = document.createElement('button')
      b.textContent = text
      b.className = 'border suggestion'
      b.onclick = () => {
        chatInput = input.value = text
        $('#chatMode').value = mode
        $('#chatMode').dispatchEvent(new Event('change'))
        input.focus()
      }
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
    }
    function button(text, run, cls = 'chatTool') {
      const b = document.createElement('button')
      b.textContent = text
      b.className = 'border ' + cls
      b.onclick = run
      bubble.append(b)
    }
    if (m.source) line(m.source)
    if (m.proposal)
      button(
        'Review edits · ' + AssistantReview.amount(m.proposal.count),
        () => AssistantReview.open(m),
        'ar-review',
      )
    if (m.receipt) line(m.receipt)
    if (m.plan) button('Review draft', () => builder(m.plan))
    if (local) {
      for (const id of m.actions || []) {
        if (!StudioAssistant.canOpen(id)) continue
        const tool = ToolFinder.inspect(id)
        if (tool && !tool.blocked) button('Open ' + tool.title, () => ToolFinder.launch(id))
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
  input.oninput = () => (chatInput = input.value)
  input.disabled = chatBusy
  $('#chatMode').value = chatMode
  $('#chatMode').disabled = chatBusy
  $('#chatMode').onchange = (e) => {
    chatMode = e.target.value
    note()
    input.placeholder =
      chatMode === 'edit'
        ? 'Describe a change to preview…'
        : chatMode === 'chat'
          ? 'Ask about this figure…'
          : 'Describe the figure to draft…'
  }
  $('#chatMode').onchange({ target: $('#chatMode') })
  $('#composer').onsubmit = (e) => {
    e.preventDefault()
    if (chatBusy) return cancelChat()
    sendChat(input.value.trim(), chatMode === 'draft', chatMode === 'edit' && canEdit)
  }
  input.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault()
      $('#composer').requestSubmit()
    }
  }
  if (messages.length) requestAnimationFrame(() => (log.scrollTop = log.scrollHeight))
}
Object.assign(acts, { discover: () => discoverModels(true), clearChat: resetChat })
