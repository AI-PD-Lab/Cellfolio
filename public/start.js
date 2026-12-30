async function openWorkspace() {
  const stored = localStorage.cfStoredDraft
  if (stored && stored === activeDraft) {
    try {
      const latest = await draftRead(stored)
      if (!latest) throw Error('Missing draft')
      doc = engine.validate(latest)
    } catch {
      // Do not overwrite an unreadable draft when booting the editor.
      activeDraft = id()
      toast('This draft could not be opened. Check your saved figures.')
    }
  }
  startStudio()
  window.addEventListener('hashchange', openHash)
  openHash()

  if (!location.hash && !openingLink) showHome()
  NativeFiles.start()
}
openWorkspace()
