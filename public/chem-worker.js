// The molecule engine is local and is loaded only while sketching.
'use strict'
importScripts('chemistry.js', 'chem-engine.js')
const runtime = import('./openchemlib.js')
self.onmessage = async ({ data: { id, job } }) => {
  try {
    const { Molecule } = await runtime
    self.postMessage({ id, result: chemicalAnalysis(Chemistry, Molecule, job) })
  } catch (e) {
    self.postMessage({ id, error: String(e.message || 'Check this structure.').slice(0, 320) })
  }
}
