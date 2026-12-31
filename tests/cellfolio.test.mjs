import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { engine, library, root } from '../scripts/common.mjs'
import { diskStore } from '../scripts/store.mjs'
import { service, bucketStore, handle } from '../server/api.mjs'

const base = 'https://cellfolio.example'
const steps = [
  { icon: 'tc', label: 'T cell' },
  { icon: 'b357', label: 'B cell' },
]
const sample = { name: 'Lymphocytes', steps, layout: 'comparison' }
const makeFolder = (t) => {
  const dir = mkdtempSync(root + '.test-')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
test('artwork, aliases and starter templates resolve', () => {
  assert.equal(new Set(library.map((x) => x.id)).size, library.length)
  assert.ok(library.length >= 1900)
  assert.equal(engine.search('B cell')[0].id, 'b357')
  assert.equal(engine.search('T cell')[0].id, 'tc')
  assert.equal(engine.templates.length, 25)
  for (const entry of engine.templates) {
    const d = engine.validate(engine.fromTemplate(entry.id))
    assert.ok(d.things.length > 1)
    assert.equal(d.name, entry.name)
  }
})
test('all layouts support 2 through 8 items, stay in bounds and preserve valid object IDs', () => {
  for (const layout of ['cycle', 'pathway', 'comparison', 'grid']) {
    for (let n = 2; n <= 8; n++) {
      const d = engine.compose({
        ...sample,
        layout,
        steps: Array.from({ length: n }, (_, i) => steps[i % 2]),
      })
      assert.equal(d.things.filter((x) => x.kind === 'icon').length, n)
      assert.equal(
        d.things.filter((x) => x.kind === 'arrow').length,
        layout === 'cycle' ? n : layout === 'pathway' ? n - 1 : 0,
      )
      for (const o of d.things) assert.ok(o.x >= 0 && o.y >= 0 && o.x + o.w <= d.w && o.y + o.h <= d.h)
      assert.deepEqual(
        engine.validate(d).things.map((o) => o.id),
        d.things.map((o) => o.id),
      )
    }
  }
})
test('malformed figures, unsafe image sources, duplicate IDs and invalid fields fail safely', async (t) => {
  const api = service(engine, diskStore(makeFolder(t)), base)
  await assert.rejects(api.execute('create_figure', { ...sample, unknown: true }))
  await assert.rejects(api.execute('create_figure', { ...sample, template: 'car-t' }))
  await assert.rejects(
    api.execute('create_figure', { ...sample, steps: [...steps, { icon: 'missing', label: 'missing' }] }),
  )
  const doc = engine.compose(sample)
  doc.things.push({ ...doc.things[0] })
  assert.throws(() => engine.validate(doc), /Duplicate/)
  doc.things = [{ kind: 'image', src: 'https://example.org', x: 0, y: 0, w: 1, h: 1 }]
  assert.throws(() => engine.validate(doc), /Invalid image/)
  await assert.rejects(api.read('../../not-a-project'))
  assert.equal((await api.execute('list_figures')).figures.length, 0)
})
test('MCP edits an independent copy. The original, prior object IDs and image privacy survive.', async (t) => {
  const store = diskStore(makeFolder(t))
  const api = service(engine, store, base)
  const first = await api.execute('create_figure', sample)
  const { objects } = await api.execute('get_figure', { id: first.id })
  const next = await api.execute('revise_figure', {
    id: first.id,
    name: 'Updated',
    changes: [{ id: objects[0].id, text: 'New title' }],
    omit: [objects[1].id],
    add: [{ kind: 'arrow', x: 85, y: 91, w: 79, h: 2, dashed: true }],
  })
  assert.equal(next.parent, first.id)
  assert.equal((await api.read(first.id)).doc.things[0].text, sample.name)
  const doc = (await api.read(next.id)).doc
  assert.equal(doc.things[0].text, 'New title')
  assert.equal(doc.things[0].id, objects[0].id)
  assert.equal(doc.things.at(-1).dashed, true)
  assert(!doc.things.some((o) => o.id === objects[1].id))
  doc.things.push({ kind: 'image', x: 1, y: 1, w: 11, h: 11, src: 'data:image/png;base64,QQ==' })
  const saved = await api.save(doc, 'Studio')
  assert.equal((await api.execute('get_figure', { id: saved.id })).objects.at(-1).src, undefined)
  assert.equal((await api.execute('list_figures')).figures.length, 3)
})
function memoryBucket() {
  const data = new Map()
  return {
    async put(key, value, meta) {
      data.set(key, { ...meta, json: async () => JSON.parse(value) })
    },
    async get(key) {
      return data.get(key)
    },
    async list({ prefix }) {
      return { objects: [...data].filter(([key]) => key.startsWith(prefix)).map(([, v]) => v) }
    },
  }
}
test('Site MCP discovery, tool calls, namespace isolation and Studio API', async () => {
  const bucket = memoryBucket()
  const a = bucketStore(bucket, 'alice'),
    b = bucketStore(bucket, 'bob')
  const call = (store, path, body, origin = base) =>
    handle(
      new Request(
        base + path,
        body
          ? {
              method: 'POST',
              headers: { origin, 'content-type': 'application/json' },
              body: JSON.stringify(body),
            }
          : {},
      ),
      engine,
      store,
    )
  const rpc = (store, method, params) => call(store, '/mcp', { jsonrpc: '2.0', id: 1, method, params })
  assert.equal(
    (await (await rpc(null, 'server/discover')).json()).result.supportedVersions[0],
    '2026-07-28',
  )
  const available = (await (await rpc(null, 'tools/list')).json()).result.tools
  for (const name of [
    'create_figure',
    'list_templates',
    'list_figures',
    'revise_figure',
    'search_icons',
    'get_figure',
    'edit_figure',
    'editor_guide',
    'inspect_figure',
    'export_figure',
  ])
    assert.ok(available.some((t) => t.name === name))
  const params = { name: 'create_figure', arguments: { name: 'Example', template: 'car-t' } }
  assert.equal((await rpc(null, 'tools/call', params)).status, 401)
  const entry = JSON.parse((await (await rpc(a, 'tools/call', params)).json()).result.content[0].text)
  assert.equal(entry.url, base + '/#figure=' + entry.id)
  const path = '/api/figures/' + entry.id
  assert.equal((await call(a, path)).status, 200)
  assert.equal((await call(b, path)).status, 400)
  assert.equal((await (await call(b, '/api/figures')).json()).figures.length, 0)
  assert.equal((await call(a, '/api/figures', engine.compose(sample), 'https://other.example')).status, 403)
  assert.equal((await call(a, '/api/figures', engine.compose(sample))).status, 201)
  assert.equal((await a.list()).figures.length, 2)
})
test('real stdio server speaks newline JSON-RPC and writes to the editor project store', async (t) => {
  const dir = makeFolder(t)
  const messages = [
    ['initialize', { protocolVersion: '2025-11-25' }],
    ['notifications/initialized'],
    ['tools/list'],
    ['tools/call', { name: 'create_figure', arguments: sample }],
    ['tools/call', { name: 'list_figures', arguments: {} }],
  ]
  const input =
    messages
      .map(([method, params], i) =>
        JSON.stringify({ jsonrpc: '2.0', method, params, id: i === 1 ? undefined : i }),
      )
      .join('\n') + '\n'
  const output = execFileSync(process.execPath, [root + 'scripts/stdio.mjs'], {
    input,
    encoding: 'utf8',
    env: { ...process.env, CELLFOLIO_DIR: dir },
  })
  const responses = output.trim().split('\n').map(JSON.parse)
  assert.equal(responses.length, 4)
  assert.equal(responses[0].result.protocolVersion, '2025-11-25')
  const meta = JSON.parse(responses[2].result.content[0].text)
  assert.equal(JSON.parse(responses[3].result.content[0].text).figures[0].id, meta.id)
  assert.equal((await diskStore(dir).read(meta.id)).doc.name, sample.name)
})
test('cycle arrows span consecutive stages and their editable labels stay clear at every supported size', () => {
  const overlap = (a, b) =>
    Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.01 &&
    Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.01
  const gap = (p, b) =>
    Math.hypot(Math.max(0, b.x - p.x, p.x - b.x - b.w), Math.max(0, b.y - p.y, p.y - b.y - b.h))
  const radial = (p, b) => Math.hypot(p.x - b.x - b.w / 2, p.y - b.y - b.h / 2) - b.w / 2
  for (let n = 2; n <= 8; n++) {
    for (const [title, label] of [
      ['Lymphocytes', 'Memory cell'],
      ['W'.repeat(80), 'M'.repeat(48)],
      ['An overview of the cycle', 'Multiple lines with small and large letters'],
      ['測定結果と比較', 'β cells 🔬 grouped by sampling period'],
    ]) {
      const entries = Array.from({ length: n }, (_, i) => ({ ...steps[i % 2], label }))
      const d = engine.validate(engine.compose({ name: title, steps: entries, layout: 'cycle' }))
      const arrows = d.things.filter((o) => o.kind === 'arrow')
      const nodes = d.things.filter((o) => o.kind === 'ellipse')
      const captions = d.things.filter((o) => o.kind === 'text')
      assert.equal(captions.length, n + 1)
      assert.equal(captions[0].text, title)
      for (const [i, t] of captions.entries()) {
        if (i) assert.equal(t.text, label)
        const lines = [0, ...(t.wraps || []), t.text.length]
        for (let l = 1; l < lines.length; l++)
          assert.ok(t.text.slice(lines[l - 1], lines[l]).isWellFormed())
        assert.ok(t.x > 0 && t.y > 0 && t.x + t.w < d.w && t.y + t.h < d.h)
        assert.ok(!captions.some((c) => c !== t && overlap(c, t)), n + ' captions with ' + label)
        for (const node of nodes)
          assert.ok(gap({ x: node.x + node.w / 2, y: node.y + node.h / 2 }, t) > node.w / 2 + 3)
      }
      for (const [i, a] of arrows.entries()) {
        const start = { x: a.x + (a.rx ? a.w : 0), y: a.y + (a.ry ? a.h : 0) }
        const dx = (a.rx ? -1 : 1) * a.w,
          dy = (a.ry ? -1 : 1) * a.h
        const end = { x: start.x + dx, y: start.y + dy }
        assert.ok(a.bend < 0 && Math.hypot(dx, dy) > 100)
        assert.ok(Math.abs(radial(start, nodes[i]) - 14) < 1e-4)
        assert.ok(Math.abs(radial(end, nodes[(i + 1) % n]) - 14) < 1e-4)
        for (let j = 0; j <= 32; j++) {
          const t = j / 32,
            b = 2 * t * (1 - t) * a.bend
          const p = { x: start.x + t * dx - b * dy, y: start.y + t * dy + b * dx }
          assert.ok(p.x > 8 && p.y > 8 && p.x < d.w - 8 && p.y < d.h - 8)
          assert.ok(nodes.every((o) => radial(p, o) > 11))
          assert.ok(captions.every((o) => gap(p, o) > 9))
        }
      }
    }
  }
})
