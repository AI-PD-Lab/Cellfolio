'use strict'
importScripts(
  'session-bytes.js',
  'session-lz4.js',
  'session-pack.js',
  'protein-components.js',
  'protein-models.js',
  'session-view.js',
  'session-chimera.js',
  'session-pickle.js',
  'session-pymol.js',
  'session-files.js',
)
let session
self.onmessage = async ({ data: { ticket, name, bytes, item, model, view, models } }) => {
  try {
    if (bytes) {
      session = await SessionFiles.open(new Uint8Array(bytes), name)
      self.postMessage({ ticket, info: session.info })
    } else {
      const data = session.select(item, model, view, models)
      self.postMessage({ ticket, data })
    }
  } catch (e) {
    self.postMessage({ ticket, error: SessionFiles.message(e) })
  }
}
