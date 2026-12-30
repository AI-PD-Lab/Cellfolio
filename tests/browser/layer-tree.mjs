import assert from 'node:assert/strict'
import path from 'node:path'
import { inStudio } from './harness.mjs'
await inStudio(async ({ page: p, run, click, wait, temp }) => {
  await run(
    'doc=engine.author.edit({name:"Nesting study",w:1000,h:700,things:["a","b","c","d","e"].map((id,i)=>({id,layerName:["Encoder","Decoder","Output","Caption","Key"][i],kind:i%2?"rect":"ellipse",x:92+168*i,y:265,w:127,h:127,color:["#6255c2","#75abc9","#58abab","#e69272","#dca03a"][i]}))},[{op:"group",options:{id:"left",name:"Representation"},ids:["a","b"]},{op:"group",options:{id:"right",name:"Prediction"},ids:["c","d"]},{op:"group",options:{id:"model",name:"Full model"},ids:["a","b","c","d"]}]).doc;mode="select";sel=[];fit();toolbar();openPanel("layers")',
  )
  const group = (k) => '[data-group-id="' + k + '"]',
    leaf = (k) => '[data-layer-id="' + k + '"]',
    pick = (k) => click(k + ' .layerName')
  const option = (text) => p.locator('#popup [data-lt-option]').filter({ hasText: text }).first().click()
  const branch = (row, action) => click(row + ' [data-branch="' + action + '"]')
  await pick(group('left'))
  assert.equal(await run('sel.length'), 2)
  await branch(group('left'), 'more')
  await option('Rename')
  await p.locator('#layerTitle').fill('Model blocks')
  await click('#dialog button.primary')
  assert.equal(await run('doc.things[0].layerName'), 'Encoder')
  await click('[data-lt=collapse]')
  assert.equal(await p.locator(leaf('a')).isVisible(), false)
  await p.locator('#layerSearch').fill('Model blocks')
  assert.equal(await p.locator(leaf('a')).isVisible(), true)
  assert.equal(await p.locator(group('right')).isVisible(), false)
  await click('#clearLayers')
  await click('[data-lt=expand]')
  await branch(leaf('d'), 'hidden')
  await branch(group('model'), 'hidden')
  await branch(group('model'), 'hidden')
  assert.deepEqual(await run('doc.things.filter(o=>o.hidden).map(o=>o.id)'), ['d'])
  await branch(leaf('d'), 'hidden')
  await branch(group('right'), 'locked')
  assert.equal(await run('doc.things[2].locked'), true)
  await branch(group('right'), 'locked')
  await pick(leaf('b'))
  assert.deepEqual(await run('sel'), ['b'])

  await branch(group('right'), 'more')
  await option('Isolate')
  assert.equal(await run('$("#layerTrail").hidden'), false)
  assert.equal(await run('$$(".obj[data-id]").length'), 2)
  await run('inserted(item("rect",480,451,100,60,{id:"added",color:"#4355ea"}))')
  assert.deepEqual(await run('LayerTree.path(one()).map(o=>o.id)'), ['model', 'right'])

  await p.keyboard.press('Escape')
  assert.equal(await run('$("#layerTrail").hidden'), true)
  await run('acts.undo()')
  assert.equal(await run('doc.things.length'), 5)
  await p.locator(leaf('e') + ' .layerName').dragTo(p.locator(group('left') + ' .layerName'))
  assert.deepEqual(await run('LayerTree.path(doc.things.find(o=>o.id==="e")).map(g=>g.id)'), [
    'model',
    'left',
  ])
  await branch(leaf('e'), 'more')
  await option('Move out')
  assert.deepEqual(await run('LayerTree.path(doc.things.find(o=>o.id==="e")).map(g=>g.id)'), ['model'])
  await pick(group('left'))
  await click('[data-lt=ungroup]')
  assert.equal(await run('!!$("[data-group-id=left]")'), false)
  await run('acts.undo()')
  assert.equal(await run('!!$("[data-group-id=left]")'), true)
  await p.locator('#paper [data-id=a]').dblclick()
  assert.equal(await run('$("#layerTrail").hidden'), false)
  await p.locator('#paper [data-id=a]').dblclick()
  assert.equal(await run('$$(".obj[data-id]").length'), 2)
  await p.keyboard.press('Escape')
  await p.keyboard.press('Escape')
  assert.equal(await run('$("#layerTrail").hidden'), true)
  await run('engine.validate(doc)')
  const reopened = await run(
    '(async()=>{const svg=await layeredSVG(doc);const {project}=await importLayeredSVG(svg,"Groups.svg");return {paths:project.things.map(o=>LayerTree.path(o).map(g=>g.name)),names:project.things.map(o=>o.layerName),tree:LayerTree.describe(project.things)}})()',
  )
  assert.equal(reopened.tree.groups, 3)
  assert.deepEqual(reopened.paths[0], ['Full model', 'Model blocks'])
  assert.equal(reopened.names[0], 'Encoder')
  const imported = await run(
    '(async()=>{const {project}=await importLayeredSVG(\'<svg viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg"><g id="GroupA"><g data-name="Inner"><rect x="5" y="5" width="50" height="50" fill="#334455"/></g><circle cx="200" cy="200" r="15"/></g></svg>\',"Groups.svg");return project.things.map(o=>LayerTree.path(o).map(g=>g.name))})()',
  )
  assert.deepEqual(imported, [['GroupA', 'Inner'], ['GroupA']])
})
