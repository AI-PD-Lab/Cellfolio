'use strict'
const fs = require('node:fs/promises')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const limit = 128 * 1024 * 1024

// Runs inside Affinity's script editor. Only the dedicated transfer folder is
// used, and only the copy explicitly queued by Cellfolio is opened.
function companion(folder) {
  return `// Cellfolio Exchange • Affinity desktop • CommonJS
// Allow file access only to the Cellfolio Exchange folder. No network access.
const {Document,FileExportOptions}=require("/document.js");
const {Directory,fs}=require("/fs.js");
const folder=${JSON.stringify(folder)};
function transfer(){
  const jobs=[];
  for(const entry of new Directory(folder).entries){
    const src=entry.path;
    if(/[/\\\\]CF-[0-9a-f-]{36}\\.source\\.(svg|af|afdesign|afphoto|afpub)$/.test(src))jobs.push(src);
  }
  if(jobs.length!==1)throw Error("Queue one transfer in Cellfolio before running this script.");
  const src=jobs[0], exporting=src.endsWith(".svg");
  const dest=src.slice(0,src.lastIndexOf(".source."))+".result."+(exporting?"af":"svg");
  if(fs.exists(dest))throw Error("The result already exists. Return to Cellfolio to collect it.");
  const doc=Document.load(src);
  if(!doc||!doc.isOpen)throw Error("Affinity could not open this copy.");
  try {
    if(exporting)doc.saveAs(dest);
    else {
      const presets=FileExportOptions.allPresetNames;
      const preset=presets.find(p=>/^SVG \\(for export\\)$/i.test(p))||presets.find(p=>/^SVG/i.test(p));
      if(!preset)throw Error("No SVG preset found. Use File > Export > SVG.");
      doc.export(dest,FileExportOptions.createWithPresetName(preset),null,null);
    }
    if(!fs.exists(dest))throw Error("No result. Check file permissions for the exchange folder.");
  } finally {doc.close();}
  console.log("Conversion finished. Return to Cellfolio.");
}
transfer();`
}
function affinity(folder, services) {
  let task = null
  const allowed = new Set(['af', 'afdesign', 'afphoto', 'afpub', 'svg'])
  const reply = (obj, status = 200) => Response.json(obj, { status })
  const clean = async (job) => {
    if (job) for (const p of [job.src, job.dest]) await fs.unlink(p).catch(() => {})
  }
  return async (request) => {
    const origin = request.headers.get('origin')
    if (
      request.method !== 'POST' ||
      (origin && origin !== 'cellfolio://studio') ||
      request.headers.get('x-cellfolio-exchange') !== '1'
    )
      return reply({ error: 'Desktop only.' }, 403)
    try {
      const url = new URL(request.url),
        action = url.searchParams.get('action')
      if (action === 'info')
        return reply({ folder, script: companion(folder), mac: process.platform === 'darwin' })
      await fs.mkdir(folder, { recursive: true, mode: 0o700 })
      const st = await fs.lstat(folder)
      if (!st.isDirectory() || st.isSymbolicLink()) throw Error('Use a regular exchange folder.')
      if (action === 'folder') {
        await services.reveal(folder)
        return reply({ ok: true })
      }
      if (action === 'send' || action === 'stage') {
        const ext = url.searchParams.get('ext')
        if (!allowed.has(ext) || (action === 'send' && ext !== 'svg')) throw Error('Unsupported file type.')
        const bytes = Buffer.from(await request.arrayBuffer())
        if (!bytes.length || bytes.length > limit) throw Error('Choose a project under 128 MB.')
        if (
          ext === 'svg' &&
          (!bytes.subarray(0, 64).toString().includes('<svg') || bytes.length > 24000000)
        )
          throw Error('Invalid SVG transfer.')
        const base = path.join(folder, 'CF-' + randomUUID())
        if (action === 'send') {
          const file = base + '.svg'
          await fs.writeFile(file, bytes, { flag: 'wx', mode: 0o600 })
          try {
            await services.open(file)
          } catch {
            throw Error('Could not launch Affinity. Open the saved SVG from the exchange folder.')
          }
          return reply({ ok: true })
        }
        if (task) throw Error('Finish or cancel the pending transfer first.')
        const src = base + '.source.' + ext,
          dest = base + '.result.' + (ext === 'svg' ? 'af' : 'svg')
        const job = (task = { src, dest })
        try {
          await fs.writeFile(src, bytes, { flag: 'wx', mode: 0o600 })
        } catch (e) {
          if (task === job) task = null
          throw e
        }
        return reply({ ok: true })
      }
      if (action === 'cancel') {
        const job = task
        task = null
        await clean(job)
        return reply({ ok: true })
      }
      if (action === 'collect') {
        const job = task
        if (!job) throw Error('Prepare a transfer first.')
        const file = await fs.lstat(job.dest).catch(() => null)
        if (!file?.isFile() || file.isSymbolicLink() || !file.size)
          throw Error('No result yet. Run Cellfolio Exchange in Affinity first.')
        if (file.size > limit) throw Error('The result exceeds 128 MB.')
        const bytes = await fs.readFile(job.dest)
        if (bytes.length !== file.size) throw Error('The file is still being written. Try again.')
        return new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream' } })
      }
      return reply({ error: 'Unknown action.' }, 400)
    } catch (e) {
      return reply({ error: e.message.slice(0, 280) }, 400)
    }
  }
}
module.exports = {
  companion,
  affinity,
  openMac: (file) => promisify(execFile)('/usr/bin/open', ['-b', 'com.canva.affinity', file]),
}
