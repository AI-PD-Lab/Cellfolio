// A fresh worker for each document. The decoder imports no host functions,
// its linear memory is capped at link time and the parent enforces a deadline.
import { parentPort, workerData } from 'node:worker_threads'
const { source, moduleBytes, preview } = workerData
try {
  const wasm = await WebAssembly.instantiate(moduleBytes)
  const { memory, reserve, decode, output } = wasm.instance.exports
  const into = reserve(source.length)
  if (!into) throw Error()
  new Uint8Array(memory.buffer, into, source.length).set(source)
  const length = decode(Number(preview))
  if (!length || length > 48 * 1024 ** 2) throw Error()
  // The host never receives the WASM heap or a class instance.
  const bytes = new Uint8Array(memory.buffer, output(), length).slice()
  parentPort.postMessage(bytes, [bytes.buffer])
} catch {
  parentPort.postMessage(null)
}
