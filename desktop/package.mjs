import path from 'node:path'
import fs from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { packager } from '@electron/packager'
import { electronVersion } from './version.mjs'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
const root = fileURLToPath(new URL('../', import.meta.url))
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cellfolio-stage-'))
const out = path.join(root, 'release')
const version = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8')).version
try {
  for (const entry of [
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
  ]) {
    await fs.cp(path.join(root, entry), path.join(dir, entry), { recursive: true })
  }
  const video = path.join(root, 'node_modules', 'h264-mp4-encoder')
  for (const entry of ['dist/index.mjs', 'LICENSE.md', 'THIRD_PARTY_LICENSES.md']) {
    await fs.cp(path.join(video, entry), path.join(dir, 'scripts', 'encoder', path.basename(entry)))
  }
  const { engine } = await import('../scripts/common.mjs')
  for (const { path: file } of engine.author.ExampleShelf.files()) {
    await fs.cp(path.join(root, file), path.join(dir, file))
  }
  await fs.writeFile(
    path.join(dir, 'package.json'),
    JSON.stringify({
      name: 'cellfolio',
      productName: 'Cellfolio',
      main: 'desktop/main.cjs',
      type: 'module',
      version,
    }),
  )
  for (const pair of process.argv.slice(2)) {
    const [platform, arch] = pair.split('-')
    const science = path.join(root, '.science-build/dist/CellfolioScience')
    const compatible = platform === process.platform && arch === process.arch
    const withScience = compatible && process.env.CELLFOLIO_WITH_SCIENCE !== '0'
    const runtime = path.join(science, platform === 'win32' ? 'CellfolioScience.exe' : 'CellfolioScience')
    const includeScience = withScience && (await fs.stat(runtime).then(
      (s) => s.isFile(),
      () => false,
    ))
    if (includeScience) {
      const file = path.join(science, '_internal', 'cellfolio-version.txt')
      const engineVersion = (await fs.readFile(file, 'utf8').catch(() => '')).trim()
      if (engineVersion !== version)
        throw Error(
          'Build the local science runtime for Cellfolio ' + version +
          ' before packaging. Found ' + (engineVersion || 'no version') + '.',
        )
    } else if (process.env.CELLFOLIO_WITH_SCIENCE === '1')
      throw Error('Build the local science runtime first on the target platform.')
    const result = await packager({
      dir,
      out,
      platform,
      arch,
      name: 'Cellfolio',
      electronVersion,
      appVersion: version,
      electronZipDir: process.env.ELECTRON_ZIP_DIR,
      asar: true,
      overwrite: true,
      prune: false,
      appBundleId: 'studio.cellfolio.editor',
      appCategoryType: 'public.app-category.education',
      icon: path.join(root, 'desktop/app'),
      protocols: [{ name: 'Cellfolio figure', schemes: ['cellfolio'] }],
      win32metadata: { CompanyName: 'Cellfolio Studio', ProductName: 'Cellfolio', FileDescription: 'Cellfolio scientific figure editor' },
      extendInfo: {
        NSHighResolutionCapable: true,
        ...(includeScience && platform === 'darwin' ? { LSMinimumSystemVersion: '14.0' } : {}),
        CFBundleDocumentTypes: [{
          CFBundleTypeName:'Cellfolio Project',
          CFBundleTypeRole:'Editor',
          LSHandlerRank:'Owner',
          LSItemContentTypes:['studio.cellfolio.project'],
        },{
          CFBundleTypeName:'Cellfolio Package',
          CFBundleTypeRole:'Viewer',
          LSHandlerRank:'Owner',
          LSItemContentTypes:['studio.cellfolio.package'],
        }],
        UTExportedTypeDeclarations: [{
          UTTypeIdentifier:'studio.cellfolio.project',
          UTTypeConformsTo:['public.json'],
          UTTypeDescription:'Cellfolio Project',
          UTTypeTagSpecification:{
            'public.filename-extension':['cellfolio'],
            'public.mime-type':['application/vnd.cellfolio+json']
          }
        },{
          UTTypeIdentifier:'studio.cellfolio.package',
          UTTypeConformsTo:['public.zip-archive'],
          UTTypeDescription:'Cellfolio Package',
          UTTypeTagSpecification:{'public.filename-extension':['cfpack']}
        }],
        NSAppleEventsUsageDescription:
          'Import a chemical drawing when you choose a document or selection.',
      },
    })
    if (platform === 'darwin' && arch === 'arm64' && process.platform === 'darwin') {
      const dest = path.join(result[0], 'Cellfolio.app/Contents/Resources/CellfolioAssistant')
      // Compile a stable copy even when the working tree is on a synced volume.
      const source = path.join(dir, 'Assistant.swift')
      await fs.copyFile(path.join(root, 'desktop/Assistant.swift'), source)
      execFileSync(
        'swiftc',
        ['-parse-as-library', '-target', 'arm64-apple-macos26.0', source, '-o', dest],
        { stdio: 'inherit' },
      )
    }
    if (process.env.CELLFOLIO_WITH_ASSISTANT !== '0') {
      const language = path.join(root, '.assistant-build/dist', pair)
      if (
        await fs.stat(path.join(language, 'cellfolio_language.node')).then(
          (s) => s.isFile(),
          () => false,
        )
      ) {
        const res = path.join(
          result[0],
          platform === 'darwin' ? 'Cellfolio.app/Contents/Resources' : 'resources',
        )
        const dest = path.join(res, 'assistant')
        await fs.mkdir(dest, { recursive: true })
        for (const entry of [
          'model.gguf',
          'cellfolio_language.node',
          ...(arch === 'x64' ? ['cellfolio_language_avx2.node'] : []),
          'NOTICE.txt',
          'LICENSE-llama.cpp.txt',
          'LICENSE-Qwen.txt',
          'LICENSE-jsonhpp.txt',
        ])
          await fs.copyFile(path.join(language, entry), path.join(dest, entry))
        if (platform === 'win32')
          await fs.copyFile(path.join(language, 'CellfolioMCP.exe'), path.join(result[0], 'CellfolioMCP.exe'))
        console.log('Included offline language model for ' + pair)
      } else if (process.env.CELLFOLIO_WITH_ASSISTANT === '1')
        throw Error('Run npm run assistant:build first.')
    }
    if (platform === process.platform && arch === process.arch) {
      const res = path.join(
        result[0],
        platform === 'darwin' ? 'Cellfolio.app/Contents/Resources' : 'resources',
      )
      await fs.cp(path.join(root, 'node_modules/@xmldom/xmldom'), path.join(res, 'graphics/node_modules/@xmldom/xmldom'), {
        recursive:true,
      })
      for (const font of ['DejaVuSans.ttf', 'DejaVuSans-Bold.ttf'])
        await fs.copyFile(path.join(root, 'public', font), path.join(res, 'graphics', font))
      const base = path.join(root, 'node_modules', '@resvg')
      const extensions = await fs.readdir(base).catch(() => [])
      const packages = extensions.filter(
        (k) => k === 'resvg-js' || k.startsWith('resvg-js-' + platform + '-' + arch),
      )
      if (includeScience && packages.length < 2) throw Error('The native PNG renderer is required for this platform.')
      if (packages.length > 1) {
        for (const name of packages)
          await fs.cp(path.join(base, name), path.join(res, 'graphics/node_modules/@resvg', name), {
            recursive: true,
          })
      }
    }
    if (includeScience) {
      const res = path.join(
        result[0],
        platform === 'darwin' ? 'Cellfolio.app/Contents/Resources' : 'resources',
      )
      await fs.cp(science, path.join(res, 'science'), { recursive: true, verbatimSymlinks: true })
      console.log('Included local science runtime for ' + pair)
    } else if (withScience) console.warn('Built the illustration edition without local scientific processing.')
    console.log(result)
  }
} finally {
  await fs.rm(dir, { force: true, recursive: true })
}
