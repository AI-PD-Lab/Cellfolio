// Run only with --smoke-test. The caller creates a fresh, isolated data directory.
module.exports = async function audit(win) {
  if (process.versions.electron && require('electron').app.isPackaged) {
    const { Menu } = require('electron')
    if (!Menu.getApplicationMenu()?.getMenuItemById('mcp-settings'))
      throw Error('Missing project connection menu')
    if (!Menu.getApplicationMenu()?.getMenuItemById('updates') ||
        !require('./updates.cjs').files[process.platform + '-' + process.arch]?.length)
      throw Error('Missing native download option')
    const cfg = require('./mcp-settings.cjs').settings(process.execPath)
    if (process.env.CELLFOLIO_WITH_ASSISTANT === '1' && !require('node:fs').existsSync(cfg.command))
      throw Error('The project connection does not point to an installed executable.')
  }
  const sessionFixture = require('node:fs').readFileSync(require('node:path').join(__dirname, 'smoke.pze')).toString('base64')
  const summary = await win.webContents.executeJavaScript(`(async()=>{
    await loadDoc(doc)
    const resp=await requestProject('',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(doc)})
    const read=await requestProject('/'+resp.id)
    if(read.doc.name!==doc.name)throw Error('Project mismatch')
    const artwork=await fetch('/api/assets',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'save',name:'Test asset',doc})})
    const savedArt=await artwork.json()
    if(!savedArt.id || savedArt.count!==doc.things.length)throw Error('Artwork library failed '+(savedArt.error||''))
    const groups=await requestProject('?library=1')
    if(!Array.isArray(groups.folders))throw Error('Missing project organizer')
    const info=await GuideUI.inventory()
    if(!info.tools.includes('learn_cellfolio')||info.commands.length<95)throw Error('Missing tool guide')
    if(!info.tools.includes('inspect_af')||!info.tools.includes('import_af')||typeof affinityDialog!=='function')throw Error('Missing built-in Affinity reader')
    if(!['chemical_guide','inspect_chemical','draw_chemical','export_chemical'].every(key=>info.tools.includes(key)))throw Error('Missing local chemistry tools')
    const counts={tools:info.tools.length}
    if(${process.env.CELLFOLIO_WITH_SCIENCE === '1'}){
      const runtime=await LabUI.request('ping')
      if(runtime.version!==${JSON.stringify(require('../package.json').version)})throw Error('Mismatched scientific runtime '+runtime.version)
      const db=await LabUI.catalog('catalog')
      const tools=await LabUI.catalog('image_catalog')
      counts.data=db.methods.length
      counts.image=tools.commands.length
      if(!info.tools.includes('desktop_exchange')||info.methods?.length!==counts.data||info.images?.length!==counts.image)throw Error('Incorrect app tool list')
      const table=await LabUI.request('sample',{method:'paired'})
      const stats=await LabUI.request('analyze',{method:'paired',table})
      if(!stats.tables.length||counts.data<297||typeof acts.matchGraphs!=='function')throw Error('Data Lab is incomplete')
      for (const id of ['paired_values','grouped_values','color_strip','fine_gray','cox_intervals'])
        if (!db.methods.some(m=>m.id===id)) throw Error('Missing built-in method '+id)
      const picture=await LabUI.request('image',{sources:[{sample:'rgb'}],recipe:{steps:[{op:'pixels.channel',params:{formula:'channel(1)-channel(2)'}}]}})
      if(!picture.preview||counts.image<426)throw Error('Image Lab is incomplete')
      const spots=await LabUI.request('image',{sources:[{sample:'spots'}],recipe:{steps:['fiji.gaussian','fiji.auto_threshold','fiji.particles'].map(op=>({op}))}})
      if(!spots.preview||!spots.tables?.some(t=>t.rows?.length))throw Error('Built-in ImageJ workflow is incomplete')
      counts.measured=spots.tables[0].rows.length
      const scans=await LabUI.request('image',{sources:[{sample:'motion'}],recipe:{steps:[{op:'scan.kinetics',roi:{type:'line',x1:13,y1:69,x2:124,y2:81},params:{first:1,last:20,view:'Kymograph',width:5}}]}})
      if(scans.plots?.[0]?.raster?.height!==20||typeof LineScan.open!=='function'||counts.image<431)throw Error('Missing line scans')
      const scanPlot=ScienceData.chart({plot:scans.plots[0]})
      if(!ScientificDrawing.svg(scanPlot).includes('data:image/png;base64,'))throw Error('Missing calibrated intensity map')
      counts.scanSamples=scanPlot.plot.raster.width
    }
    if(${process.env.CELLFOLIO_CONNECTED_TEST === '1'}){
      const desktopApps=await DesktopExchange.request({action:'info'})
      if(!desktopApps.apps?.some(item=>item.key==='fiji'))throw Error('Desktop document exchange is unavailable')
    }
    const samples=['b357','cell0','p1UBQ','p4HHB','p4ZQK']
    for(const id of samples){
      const image=new Image()
      image.src=await loadIcon(id)
      await image.decode()
      if(!image.naturalWidth)throw Error('Missing artwork '+id)
    }
    const figure=engine.compose({name:'Immune signaling',steps:[{icon:'cell0',label:'NK cell'},{icon:'p1UBQ',label:'Ubiquitin'}]})
    if(!exportSvg(figure).includes('rcsb.org/structure/1UBQ'))throw Error('No structure credit')
    await showHome()
    if(!document.querySelector('#cards .figureCard')||!document.querySelector('.starters'))throw Error('Missing gallery')
    document.querySelector('#myTemplates').click()
    const shelf = engine.author.ExampleShelf
    const examples = shelf.search(engine)
    if(examples.total<53||document.querySelectorAll('#cards .figureCard').length!==examples.total)throw Error('Missing built-in examples')
    for(const entry of shelf.files()){
      const response=await fetch(entry.url)
      if(!response.ok)throw Error('Missing file '+entry.url)
      if(entry.url.endsWith('.png')) {
        const png=new DataView(await response.arrayBuffer())
        if(png.getUint32(0)!==0x89504e47||png.getUint32(16)!==660)throw Error('Missing example preview')
      } else {
        const sample=await response.json()
        if(!sample.things)throw Error('Invalid project in the gallery')
        if(entry.url.endsWith('/follow-motion.cellfolio')){
          const page=engine.validate(sample)
          const view=Storyboard.seek(page,4500)
          if(view.plane!==27||view.page.things.filter(o=>o.frameCursor?.x===13.5).length!==2)
            throw Error('Image playback markers do not match the recorded time')
          const frame=new Image()
          frame.src=view.page.things.find(o=>o.imageLab).src
          await frame.decode()
          if(frame.naturalWidth!==288||frame.naturalHeight!==144)throw Error('Missing motion frame')
          counts.movie=Storyboard.samples(page).length
        }
      }
    }
    if(counts.movie!==45)throw Error('Missing playback example')
    counts.examples=examples.total
    homeMode='figures'
    closeHome()
    panel='icons';panelUI()
    if(document.querySelector('[data-collection]'))throw Error('Unexpected default shortcut')
    activeLibrary.cat='Proteins';acts.pin();activeLibrary.cat='';panelUI()
    document.querySelector('[data-collection="Proteins"]').click()
    const proteinResults=()=>Array.from(document.querySelectorAll('#list [data-icon]'),el=>byId[el.dataset.icon])
    if(!proteinResults().length||proteinResults().some(o=>o.category!=='Proteins'))throw Error('Collection filter failed')
    acts.pin()
    const health=assets.find(o=>o.health)
    const testImage=new Image()
    testImage.src=await loadIcon(health.id)
    await testImage.decode()
    if(!credit(health).includes('Health Icons'))throw Error('Missing credit')
    const {providers:offline}=await (await fetch('/api/assistant')).json()
    if(offline.length!==1||offline[0].id!=='built-in')throw Error('Missing built-in Cellfolio assistant')
    const available=${process.env.CELLFOLIO_CONNECTED_TEST === '1' || process.env.CELLFOLIO_LOCAL_MODEL_TEST === '1'}?(await (await fetch('/api/assistant?connections=1')).json()).providers:offline
    if(${process.env.CELLFOLIO_WITH_ASSISTANT === '1'}&&!offline[0].model)throw Error('Missing local model')
    let ai='Built-in tools',modelMs=0
    providers=offline;modelId='built-in';panel='assistant';panelUI()
    await sendChat('Add a 24 base pair DNA brush')
    if(!messages.at(-1)?.proposal?.count||!document.querySelector('.ar-review'))throw Error('Missing built-in editing proposal '+messages.at(-1)?.text)
    resetChat()
    await sendChat('Show me a worked example of a raincloud plot')
    if(!document.querySelector('.ex-chat')||messages.at(-1)?.examples?.[0]?.matches?.[0]?.method!=='data:raincloud')throw Error('Chat gallery lookup failed')
    resetChat()
    await sendChat('Draft DNA → RNA → protein')
    if(messages.at(-1)?.plan?.steps.length!==3||document.querySelector('#chatMode'))throw Error('Built-in draft failed')
    await sendChat('Make it a cycle')
    if(messages.at(-1)?.plan?.layout!=='cycle'||!document.querySelector('.reviewDraft'))throw Error('Follow-up failed')
    resetChat()
    if(${process.env.CELLFOLIO_WITH_SCIENCE === '1'}){
      const onPage=JSON.stringify(doc)
      setSelection([])
      await sendChat('Analyze particles')
      const measurement=messages.at(-1)
      if(!measurement.image)throw Error('Missing image card')
      await ChatImage.preview(measurement)
      if(measurement.image.outcome?.tables?.[0]?.rows!==30)throw Error('Image measurement failed '+measurement.image.error)
      await sendChat('Plot a histogram of Area with 8 bins')
      const trial=messages.at(-1)
      for(let i=0;i<500&&trial.data?.pending;i++)await new Promise(r=>setTimeout(r,40))
      if(trial.data?.sample?.rows?.length!==30||!trial.data?.result)throw Error('Histogram preview failed '+(trial.data?.error||trial.text))
      await sendChat('Use 12 bins')
      const graph=messages.at(-1)?.plotEdit?.chart
      if(graph?.plot?.x!=='Area (µm²)'||graph.link.options.bins!==12)throw Error('Missing calibrated area plot')
      if(JSON.stringify(doc)!==onPage)throw Error('A preview changed the original page')
      counts.measured=trial.data.sample.rows.length
      resetChat()
    }
    if(offline[0].model){
      const start=Date.now()
      await sendChat('Design a three-stage diagram of image classification.')
      modelMs=Date.now()-start
      const reply=messages.at(-1)
      if(!reply?.plan||reply.plan.steps.length!==3||!reply.source?.includes('model'))throw Error('Built-in model failed '+(reply?.text||''))
      resetChat()
      ai='Built-in model'
    }
    panel='icons';panelUI()
    if(available.some(p=>p.id==='codex') && ${process.env.CELLFOLIO_CONNECTED_TEST === '1'}){
      const response=await (await fetch('/api/assistant',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider:'codex',context:'Title: Teal sample 48. A fictional example.',question:'Read the exact title using the figure tool and return only the title.',draft:false,history:''})})).json()
      if(!response.used||!response.text?.includes('Teal sample 48'))throw Error('Connected chat test failed '+JSON.stringify(response))
      console.log('Connected chat verified')
    }
    const example=assets.find(o=>o.reactome&&o.category==='Proteins')
    const rxImage=new Image()
    rxImage.src=await loadIcon(example.id)
    await rxImage.decode()
    if(!credit(example).includes('Reactome'))throw Error('Missing source')
    if(ProteinArt.index().length<169||ProteinArt.index().reduce((n,s)=>n+ProteinArt.bundled(s).chains.reduce((m,c)=>m+c.points.length,0),0)<100000)throw Error('Missing built-in protein drawings')
    ProteinUI.open({pdbCode:'1UBQ',name:'Ubiquitin'})
    await new Promise(requestAnimationFrame)
    if(!document.querySelector('#prScene svg path')||!document.querySelector('#prSummary').textContent.includes('76 positions')||document.querySelector('[data-pr-field=mode]').value!=='secondary')throw Error('Built-in protein artwork failed')
    dialog.close()
    if(${process.env.CELLFOLIO_CONNECTED_TEST === '1'}){
      const pdb=await (await fetch('/api/structure?pdb=1UBQ')).json()
      if(!pdb.data)throw Error('PDB test failed '+pdb.error)
      const chains=parseChains(pdb.data)
      if(chains.get('A').length!==76)throw Error('Wrong residue count')
      proteinPreview(pdb.data,'Ubiquitin','1UBQ')
      await new Promise(requestAnimationFrame)
      if(!document.querySelector('#prScene svg path')||!document.querySelector('#prSummary').textContent.includes('76'))throw Error('Trace render failed')
      dialog.close()
    }
    if(available.some(p=>p.id==='apple') && ${process.env.CELLFOLIO_LOCAL_MODEL_TEST === '1'}){
      panel='assistant';providers=available;modelId='apple';panelUI()
      await sendChat('Draw a figure of gene expression from DNA to RNA to protein.')
      const plan=messages.at(-1).plan
      if(!plan)throw Error('Draft failed: '+messages.at(-1).text)
      builder(plan)
      if(!document.querySelector('#steps .step'))throw Error('Draft preview failed')
      dialog.close()
      ai=plan.name+' '+plan.steps.map(s=>s.label).join(' → ')
    }
    await replaceDoc(template(3))
    if(!(await draftRead()).length)throw Error('Draft was not archived')
    if(iconLibraries.bio.categories.length!==20||assets.some(o=>o.collections.length!==1))throw Error('Duplicate categories')
    editText(null,240,230,26,{w:260,h:80})
    typeSession.body.textContent='Signal response'
    endType()
    if(one()?.text!=='Signal response')throw Error('Text box commit failed')
    openPanel('arrange')
    acts.freeSize()
    const width=document.querySelector('[data-field=w]'),height=one().h
    width.value=340
    width.dispatchEvent(new Event('change',{bubbles:true}))
    if(one().w!==340||one().h!==height)throw Error('Free resize failed')
    await imageIcon(art.tc,'T cell')
    const looks=Array.from(document.querySelectorAll('#dialog .styleChoice [data-look]'),el=>el.dataset.look)
    if(!document.querySelector('#stylePreview svg path')||looks.length!==6||!['science','flat','duo','outline','solid','photo'].every(key=>looks.includes(key)))throw Error('Style preview failed')
    document.querySelector('[data-look=outline]').click()
    if(document.querySelector('#stylePreview path')?.getAttribute('fill')!=='none')throw Error('Line art failed')
    dialog.close()
    const assembly=composedFigure('dna','Example','Synthetic data','ocean','band','box')
    const duplex=assembly.things.filter(o=>o.duplex)[1]
    if(duplex.duplex.ends.join(',')!=='0,3,2,0'||!exportSvg(assembly).includes('Base pairs'))throw Error('DNA composition failed')
    openPanel('graphs')
    if(document.querySelectorAll('.graphGallery svg').length!==10)throw Error('Chart gallery failed')
    const waitDrawing=async(fn)=>{
      for(let i=0;i<100;i++){
        if(fn())return
        await new Promise(resolve=>setTimeout(resolve,80))
      }
      throw Error('Drawing editor failed '+(document.querySelector('#chError, #eqError, #pfError')?.textContent||''))
    }
    acts.figureStudio()
    await waitDrawing(()=>document.querySelector('#apPaper svg'))
    if(!document.querySelector('#apStudio[open] [data-ap=presets]'))throw Error('Missing panel assembly')
    document.querySelector('[data-ap=presets]').click()
    await waitDrawing(()=>dialog.open&&document.querySelector('#plotPreview svg'))
    dialog.close()
    const brush=makeStrand([[50,50],[150,125],[250,50]],brushDefaults)
    const drawing=engine.validate({...doc,things:[brush]})
    if(!exportSvg(drawing).includes('<use href="#stamp'))throw Error('Brush export failed')
    const tools34=engine.author
    const drawing34=tools34.edit({name:'Patterns',w:900,h:600,things:[]},[
      {op:'icon',options:{key:'flat_t',id:'cell'}},
      {op:'patternBrush',options:{id:'row',sources:['cell'],form:'bend',values:{count:11,jitter:.1}}},
      {op:'brushEdit',ids:['row'],options:{action:'cut',at:.5}},
      {op:'ink',options:{points:[[321,222],[390,273],[311,212]],symmetry:{spokes:4,mirror:true}}}
    ]).doc
    if(!info.tools.includes('inspect_resources')||typeof Publication!=='object'||!PatternUI.open)throw Error('Missing layout features')
    const package34=await ProjectPackage.collect(drawing34,tools34,{credits,svg:exportSvg},{includeSources:true,previews:false})
    const restored34=engine.validate(ProjectPackage.read(package34.data))
    const marks34=restored34.things.filter(x=>x.motif).map(o=>tools34.inspectBrush(o,{}).total)
    if(marks34.length!==2||marks34[0]+marks34[1]!==11||restored34.things.filter(x=>x.sequence).length!==7)throw Error('Incomplete pattern or symmetry after reopening a package')
    counts.patterns=marks34
    if(patterns.some(([key])=>!byId[key])||assets.filter(o=>o.simple).length<44)throw Error('Missing artwork')
    openPanel('icons')
    if(document.querySelector('#nav [data-a="panel-templates"],#nav [data-a="panel-personal"]'))throw Error('Sidebar still has nested pages')
    document.querySelector('[data-library="personal"]').click()
    if(!document.querySelector('.personalGrid'))throw Error('My icons switch failed')
    document.querySelector('[data-library="bio"]').click()
    if(document.querySelector('[data-a="panel-models"]')||iconLibraries.bio.items.length!==6204)throw Error('Unexpected ML navigation')
    document.querySelector('[data-library="ml"]').click()
    if(activeLibrary.items.length!==342||!document.querySelector('[data-icon="ml_mlp"]')||!document.querySelector('[data-a="modelGallery"]'))throw Error('Missing ML icons')
    document.querySelector('[data-library="bio"]').click()
    if(document.querySelector('#category').value!=='Proteins'||!proteinResults().length||proteinResults().some(o=>o.category!=='Proteins'))throw Error('Lost bio filters')
    document.querySelector('[data-library="ml"]').click()
    acts.newChart()
    if(!document.querySelector('#plotPreview svg'))throw Error('Chart preview failed')
    dialog.close()
    if(${process.env.CELLFOLIO_IMPORT_TEST === '1'}){
      for(const app of ['pymol','chemdraw']){
        async function send(q){
          const res=await fetch('/api/live',{method:'POST',headers:{'Content-Type':'application/json','X-Cellfolio-Import':'1'},body:JSON.stringify({app,...q})})
          const v=await res.json()
          if(v.error)throw Error(app+' '+v.error)
          return v
        }
        const list=await send({action:'list'})
        const view=app==='pymol'?{pid:list.pid}:{document:${JSON.stringify(process.env.CELLFOLIO_TEST_CHEM_ID || '')}}
        const image=new Image()
        image.src=(await send({...view,action:'render'})).src
        await image.decode()
        if(!image.naturalWidth)throw Error(app+' image missing')
      }
    }
    const cell=pic('tc',250,250,390)
    await replaceDoc(engine.validate({name:'Parts',w:650,h:600,things:[cell]}))
    setSelection([cell.id])
    await acts.parts()
    if(document.querySelector('#peTitle')?.textContent!=='Nucleus')throw Error('Missing cell layers')
    document.querySelector('[data-swatch]').click()
    document.querySelector('#peApply').click()
    if(Object.keys(engine.validate(doc).things[0].parts).length!==95)throw Error('Missing layer edits')
    await new Promise((resolve,reject)=>{
      const editedImage=new Image()
      const timer=setTimeout(()=>reject(Error('Timed out rendering edited cell')),15000)
      editedImage.onload=()=>{
        clearTimeout(timer)
        if(editedImage.naturalWidth && editedImage.naturalHeight)resolve()
        else reject(Error('Empty edited cell'))
      }
      editedImage.onerror=()=>{clearTimeout(timer);reject(Error('Cannot render edited cell'))}
      editedImage.src=partURI(one())
    })
    const pair=[item('rect',140,140,200,200,{color:'#225588'}),item('ellipse',220,140,200,200,{color:'#227777'})]
    await replaceDoc(engine.validate({name:'Tools',w:600,h:500,things:pair}))
    setSelection(pair.map(o=>o.id));acts.unite()
    if(one()?.kind!=='path')throw Error('Shape union failed')
    acts.nodes()
    if(!document.querySelector('#curveDone'))throw Error('Missing node editor')
    dialog.close()
    const unet=engine.fromTemplate('unet',undefined,{mode:'bold'})
    const layered=await layeredSVG(unet)
    const {project}=await importLayeredSVG(layered,'unet.svg')
    if(project.things.filter(o=>o.kind==='text').length!==21||project.things.filter(o=>o.kind==='rect').length!==21)throw Error('Missing layers')
    const nativeDrawing=async(body)=>{const response=await fetch('/api/affinity-document',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return response.json()}
    const af=await nativeDrawing({op:'export',project:unet})
    if(!af.bytes||af.report.totals.labels!==21||af.report.totals.curves<1)throw Error(af.error||'Incomplete Affinity file')
    const decoded=await nativeDrawing({file:{name:'unet.af',bytes:af.bytes}})
    if(!decoded.spreads?.length||!decoded.preview)throw Error(decoded.error||'Unreadable Affinity file')
    const afDrawing=engine.validate(AffinityDocuments.convert(decoded,'Reopened.af').project)
    if(afDrawing.things.filter(o=>o.kind==='text').length!==21)throw Error('Affinity text did not round trip')
    acts.chemistry()
    document.querySelector('#chSmiles').value='CC(=O)O'
    document.querySelector('[data-ch="from-smiles"]').click()
    await waitDrawing(()=>document.querySelector('#chStats strong')?.textContent==='C2H4O2')
    document.querySelector('[data-ch="apply"]').click()
    await waitDrawing(()=>!dialog.open&&one()?.chemical?.atoms?.length===4)
    if(engine.validate(doc).things.at(-1)?.chemical?.bonds?.length!==3)throw Error('Lost chemical graph')
    const fixture=new File([Uint8Array.from(atob(${JSON.stringify(sessionFixture)}),ch=>ch.charCodeAt(0))],'Session.pze')
    SessionUI.open(fixture)
    await waitDrawing(()=>document.querySelector('#ssPreview svg')||document.querySelector('#ssMessage.ss-error'))
    if(!document.querySelector('#ssPreview svg')||document.querySelectorAll('[data-ss]').length!==2)throw Error('Saved session worker failed '+document.querySelector('#ssMessage')?.textContent)
    document.querySelector('#ssStyle').click()
    await waitDrawing(()=>document.querySelector('#prScene svg'))
    dialog.close()
    await waitDrawing(()=>!dialog.open)
    acts.addEquation()
    await waitDrawing(()=>document.querySelector('#eqPreview path')&&!document.querySelector('[data-eq=apply]').disabled)
    document.querySelector('[data-eq=apply]').click()
    await waitDrawing(()=>one()?.equation&&!document.querySelector('#eqStudio'))
    if(!one().equation.d.startsWith('M')||!engine.validate(doc).things.at(-1)?.equation)throw Error('Missing equation')
    counts.formula=one().equation.tex.slice(0,22)
    acts.newPictureFrame()
    document.querySelector('[data-pf=icons]').click()
    document.querySelector('#pfGrid button').click()
    await waitDrawing(()=>!document.querySelector('[data-pf=clear]').disabled)
    document.querySelector('[data-pf=shape-oval]').click()
    document.querySelector('[data-pf=apply]').click()
    await waitDrawing(()=>one()?.picture?.shape==='oval'&&!document.querySelector('#pfStudio'))
    counts.frame=one().key
    if(!NativeFiles.enabled||!await NativeFiles.save(true))throw Error('Could not create native document '+$('#toast')?.textContent)
    change(()=>doc.name='Saved directly')
    if(!NativeFiles.link()?.dirty||!await NativeFiles.save()||NativeFiles.link()?.dirty)throw Error('Direct save failed')
    change(()=>doc.name='Draft only')
    if(!await NativeFiles.open()||doc.name!=='Saved directly'||NativeFiles.link()?.dirty)throw Error('Independent file and draft failed '+$('#toast')?.textContent)
    counts.projectFile=NativeFiles.link()?.name
    return {counts,layers:project.things.length,ai,modelMs,icons:assets.length,saved:read.doc.name,objects:read.doc.things.length,decoded:samples,origin:location.href}
  })().catch(error=>({error:String(error?.message||error),location:String(error?.stack||'').slice(0,600)}))`)
  if(summary?.error)throw Error(summary.error+' '+summary.location)
  console.log('Cellfolio desktop test', JSON.stringify(summary))
}
