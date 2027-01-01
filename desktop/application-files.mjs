// Files shared by the desktop window and its command server. Keep an
// explicit list so the development tree and test data never enter an app.
import path from 'node:path'
import fs from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

export const files = Object.freeze([
  'public',
  'scripts/common.mjs',
  'scripts/chemical.mjs',
  'scripts/equation.mjs',
  'scripts/session.mjs',
  'scripts/affinity/index.mjs',
  'scripts/affinity/encode.mjs',
  'scripts/affinity/drawing.mjs',
  'scripts/affinity/vector.mjs',
  'scripts/affinity/write.mjs',
  'scripts/affinity/overlays.mjs',
  'scripts/affinity/part-sets.mjs',
  'scripts/affinity/worker.mjs',
  'scripts/affinity/reader.wasm',
  'scripts/affinity/NOTICES.txt',
  'scripts/science.mjs',
  'scripts/video.mjs',
  'scripts/video-worker.mjs',
  'scripts/laboratory.mjs',
  'scripts/store.mjs',
  'server/api.mjs',
  'server/assets.mjs',
  'server/shelf.mjs',
  'server/studio.mjs',
  'desktop/main.cjs',
  'desktop/documents.cjs',
  'desktop/assistant.cjs',
  'desktop/assistant/runtime.cjs',
  'desktop/structures.cjs',
  'desktop/exchange.cjs',
  'desktop/stack-files.cjs',
  'desktop/live.cjs',
  'desktop/connected.cjs',
  'desktop/figure-context.cjs',
  'desktop/mcp-settings.cjs',
  'desktop/updates.cjs',
  'desktop/smoke.cjs',
  'desktop/smoke.pze',
  'desktop/app.png',
])

export async function checkApplication(dir) {
  // Resolve only the staged imports. Looking up the engine in the source
  // directory instead would let a missing module pass this check.
  const load = (file) => import(pathToFileURL(path.join(dir, file)).href)
  const { engine } = await load('scripts/common.mjs')
  const { service } = await load('server/api.mjs')
  const { diskStore } = await load('scripts/store.mjs')
  const { scienceService } = await load('scripts/science.mjs')
  // The platform-specific renderer is installed as a separate resource later.
  // Import the writer itself so this test is also valid for cross-builds.
  const { writeAffinity } = await load('scripts/affinity/write.mjs')
  if (
    !engine.author?.ExampleShelf ||
    [writeAffinity, engine.readAffinity, service, diskStore, scienceService].some(
      (f) => typeof f !== 'function',
    )
  )
    throw Error('The staged desktop application is missing an editor or command server component.')
  return engine
}
