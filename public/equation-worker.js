'use strict'
importScripts('equations.js', 'equation-lib.js')
self.onmessage = ({ data: { id, job } }) => {
  try {
    const result = EquationArt.validate(EquationCompiler.typeset(EquationArt.job(job)))
    self.postMessage({ id, result })
  } catch (e) {
    self.postMessage({ id, error: String(e.message || 'Check the equation.').slice(0, 320) })
  }
}
