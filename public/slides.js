// An OOXML package with editable text runs, shapes and connectors. Individual
// drawings carry an SVG plus a PNG fallback for older PowerPoint readers.
async function createSlides(lib, project, pages, a, report, nav) {
  const { archive, xml, visible, special, layer, raster, bytes, vectors, credits, renderer, check } = lib
  const out = archive()
  const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  const main = 'http://schemas.openxmlformats.org/presentationml/2006/main'
  const drawing = 'http://schemas.openxmlformats.org/drawingml/2006/main'
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const container = 'http://schemas.openxmlformats.org/package/2006'
  const ns = ' xmlns:a="' + drawing + '" xmlns:p="' + main + '" xmlns:r="' + rel + '"'
  const ppt = 'application/vnd.openxmlformats-officedocument.presentationml.'
  const tile = 'application/vnd.openxmlformats-officedocument.'
  const custom = []
  const file = (path, body, type) => {
    out.put(path, declaration + body)
    if (type) custom.push('<Override PartName="/' + path + '" ContentType="' + type + '"/>')
  }
  const rels = (path, items) =>
    file(
      path,
      '<Relationships xmlns="' +
        container +
        '/relationships">' +
        items
          .map(
            ([t, to], i) =>
              '<Relationship Id="rId' +
              (i + 1) +
              '" Type="' +
              (t.startsWith('http') ? t : rel + '/' + t) +
              '" Target="' +
              xml(to) +
              (t === 'hyperlink' ? '" TargetMode="External' : '') +
              '"/>',
          )
          .join('') +
        '</Relationships>',
    )
  const data = (name, text) => '<' + name + '>' + xml(text) + '</' + name + '>'
  const emptyGroup =
    '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>'
  const map =
    '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>'
  const inherited = '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>'
  const color = (rgb, opacity = 1) =>
    '<a:srgbClr val="' +
    (rgb || '#232638').slice(1).toUpperCase() +
    '">' +
    (opacity < 1 ? '<a:alpha val="' + Math.round(100000 * opacity) + '"/>' : '') +
    '</a:srgbClr>'
  const solid = (rgb, opacity = 1) => '<a:solidFill>' + color(rgb, opacity) + '</a:solidFill>'
  const nofill = '<a:noFill/>'
  const emptyLine = '<a:ln>' + nofill + '</a:ln>'
  const angle = (v) => Math.round(((((v || 0) % 360) + 360) % 360) * 60000)
  const title = (o) =>
    (o.layerName || o.iconName || o.text || o.table?.title || o.chart?.title || o.key || o.kind).slice(
      0,
      125,
    )
  const themeColors = {
    dk1: '#22283d',
    lt1: '#ffffff',
    dk2: '#4c5061',
    lt2: '#f0effb',
    accent1: '#6646dc',
    accent2: '#197d92',
    accent3: '#e3734e',
    accent4: '#4f91cc',
    accent5: '#197e61',
    accent6: '#ac5094',
    hlink: '#3755c8',
    folHlink: '#764298',
  }
  const scheme = Object.entries(themeColors)
    .map(([k, v]) => '<a:' + k + '>' + color(v) + '</a:' + k + '>')
    .join('')
  const face = '<a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/>'
  const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'
  const style =
    '<a:fillStyleLst>' +
    fill.repeat(3) +
    '</a:fillStyleLst><a:lnStyleLst>' +
    [6350, 12700, 19050]
      .map((n) => '<a:ln w="' + n + '">' + fill + '<a:prstDash val="solid"/></a:ln>')
      .join('') +
    '</a:lnStyleLst><a:effectStyleLst>' +
    '<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3) +
    '</a:effectStyleLst><a:bgFillStyleLst>' +
    fill.repeat(3) +
    '</a:bgFillStyleLst>'
  file(
    'ppt/theme/theme1.xml',
    '<a:theme xmlns:a="' +
      drawing +
      '" name="Cellfolio"><a:themeElements><a:clrScheme name="Cellfolio">' +
      scheme +
      '</a:clrScheme><a:fontScheme name="Cellfolio"><a:majorFont>' +
      face +
      '</a:majorFont><a:minorFont>' +
      face +
      '</a:minorFont></a:fontScheme><a:fmtScheme name="Cellfolio">' +
      style +
      '</a:fmtScheme></a:themeElements></a:theme>',
    tile + 'theme+xml',
  )
  file(
    'ppt/slideMasters/slideMaster1.xml',
    '<p:sldMaster' +
      ns +
      '><p:cSld><p:spTree>' +
      emptyGroup +
      '</p:spTree></p:cSld>' +
      map +
      '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>',
    ppt + 'slideMaster+xml',
  )
  rels('ppt/slideMasters/_rels/slideMaster1.xml.rels', [
    ['slideLayout', '../slideLayouts/slideLayout1.xml'],
    ['theme', '../theme/theme1.xml'],
  ])
  file(
    'ppt/slideLayouts/slideLayout1.xml',
    '<p:sldLayout' +
      ns +
      ' type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>' +
      emptyGroup +
      '</p:spTree></p:cSld>' +
      inherited +
      '</p:sldLayout>',
    ppt + 'slideLayout+xml',
  )
  rels('ppt/slideLayouts/_rels/slideLayout1.xml.rels', [
    ['slideMaster', '../slideMasters/slideMaster1.xml'],
  ])
  const first = pages[0],
    ratio = first.w / first.h
  const W = Math.round(Math.max(914400, Math.min(12192000, 12192000 * ratio)))
  const H = Math.round(Math.max(914400, Math.min(12192000, 12192000 / ratio)))
  const slideIds = pages
    .map((p, i) => '<p:sldId id="' + (256 + i) + '" r:id="rId' + (i + 2) + '"/>')
    .join('')
  file(
    'ppt/presentation.xml',
    '<p:presentation' +
      ns +
      '><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>' +
      slideIds +
      '</p:sldIdLst><p:sldSz cx="' +
      W +
      '" cy="' +
      H +
      '" type="custom"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle/></p:presentation>',
    ppt + 'presentation.main+xml',
  )
  rels('ppt/_rels/presentation.xml.rels', [
    ['slideMaster', 'slideMasters/slideMaster1.xml'],
    ...pages.map((_, i) => ['slide', 'slides/slide' + (i + 1) + '.xml']),
  ])
  file(
    'docProps/core.xml',
    '<cp:coreProperties xmlns:cp="' +
      container +
      '/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">' +
      data('dc:title', project.name) +
      data('dc:creator', 'Cellfolio') +
      data('dc:description', credits(pages)) +
      '</cp:coreProperties>',
    'application/vnd.openxmlformats-package.core-properties+xml',
  )
  file(
    'docProps/app.xml',
    '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Cellfolio</Application><Slides>' +
      pages.length +
      '</Slides></Properties>',
    tile + 'extended-properties+xml',
  )
  rels('_rels/.rels', [
    ['officeDocument', 'ppt/presentation.xml'],
    [container + '/relationships/metadata/core-properties', 'docProps/core.xml'],
    ['extended-properties', 'docProps/app.xml'],
  ])

  function paragraphs(o, pt, tableCell = false) {
    const flags = (o.bold ? 1 : 0) | (o.italic ? 2 : 0) | (o.underline ? 4 : 0)
    const runs = o.runs?.length ? o.runs : [[0, o.text.length, flags]]
    const wrap = new Set(o.wraps || [])
    const lines = [[]]
    const sz = Math.max(100, Math.min(400000, Math.round(o.fs * pt * 100)))
    const spacing = o.tracking ? ' spc="' + Math.round(o.fs * pt * o.tracking * 100) + '"' : ''
    for (const [from, to, f] of runs) {
      const offset = f & 8 ? ' baseline="35000"' : f & 16 ? ' baseline="-20000"' : ''
      const style =
        ' lang="en-US" sz="' +
        (offset ? Math.max(100, Math.round(sz * 0.7)) : sz) +
        '" b="' +
        (f & 1 ? 1 : 0) +
        '" i="' +
        (f & 2 ? 1 : 0) +
        '" u="' +
        (f & 4 ? 'sng' : 'none') +
        '"' +
        spacing +
        offset
      let buffer = ''
      const flush = () => {
        if (buffer)
          lines
            .at(-1)
            .push(
              '<a:r><a:rPr' +
                style +
                '>' +
                solid(o.color, o.opacity) +
                '<a:latin typeface="' +
                xml(o.family || 'Arial') +
                '"/></a:rPr>' +
                data('a:t', buffer) +
                '</a:r>',
            )
        buffer = ''
      }
      for (let i = from; i < to; i++) {
        if (o.text[i] === '\n' || wrap.has(i)) {
          flush()
          lines.push([])
        }
        if (o.text[i] !== '\n') buffer += o.text[i]
      }
      flush()
    }
    const align = { start: 'l', end: 'r', middle: 'ctr' }[o.align] || 'ctr'
    const lineSpace = Math.min(158400, Math.round(sz * (o.leading || 1.25)))
    const props =
      '<a:pPr algn="' +
      align +
      '"><a:lnSpc><a:spcPts val="' +
      lineSpace +
      '"/></a:lnSpc><a:spcBef><a:spcPts val="0"/></a:spcBef><a:spcAft><a:spcPts val="0"/></a:spcAft><a:buNone/></a:pPr>'
    return (
      (tableCell
        ? '<a:txBody><a:bodyPr wrap="square"/><a:lstStyle/>'
        : '<p:txBody><a:bodyPr wrap="none" lIns="0" rIns="0" tIns="0" bIns="0" anchor="ctr" vertOverflow="overflow" horzOverflow="overflow"><a:noAutofit/></a:bodyPr><a:lstStyle/>') +
      lines
        .map((row) => '<a:p>' + props + row.join('') + '<a:endParaRPr sz="' + sz + '"/></a:p>')
        .join('') +
      (tableCell ? '</a:txBody>' : '</p:txBody>')
    )
  }
  let serial = 0,
    chartSerial = 0
  if (a.editableCharts) {
    report.charts = 0
    report.chartPictures = 0
  }
  for (const [index, p] of pages.entries()) {
    a.progress?.(index, pages.length, p.name)
    const scale = Math.min(W / p.w, H / p.h),
      x = (W - p.w * scale) / 2,
      y = (H - p.h * scale) / 2
    const to = (v) => Math.round(v * scale)
    const links = [['slideLayout', '../slideLayouts/slideLayout1.xml']]
    const media = (type, data) => {
      const name = 'illustration' + ++serial + '.' + type
      out.put('ppt/media/' + name, data, type === 'png' ? 0 : 6)
      links.push(['image', '../media/' + name])
      return 'rId' + links.length
    }
    const transform = (o, extra = '') =>
      '<a:xfrm rot="' +
      angle(o.rot) +
      '"' +
      extra +
      '><a:off x="' +
      Math.round(x + scale * o.x) +
      '" y="' +
      Math.round(y + scale * o.y) +
      '"/><a:ext cx="' +
      Math.max(1, to(o.w)) +
      '" cy="' +
      Math.max(1, to(o.h)) +
      '"/></a:xfrm>'

    const graphicFrame = (o, id, uri, content) => {
      const box =
        '<p:xfrm><a:off x="' +
        Math.round(x + scale * o.x) +
        '" y="' +
        Math.round(y + scale * o.y) +
        '"/><a:ext cx="' +
        Math.max(1, to(o.w)) +
        '" cy="' +
        Math.max(1, to(o.h)) +
        '"/></p:xfrm>'
      return (
        '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="' +
        id +
        '" name="' +
        xml(title(o)) +
        '"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>' +
        box +
        '<a:graphic><a:graphicData uri="' +
        uri +
        '">' +
        content +
        '</a:graphicData></a:graphic></p:graphicFrame>'
      )
    }
    function slideTable(o, id) {
      if (o.rot || o.clips || o.plane || o.skew || o.appearance || special(o)) return ''
      const t = o.table
      // DrawingML cannot place pictures alongside text within a cell, or
      // reproduce a data bar behind its value. Use the existing vector path.
      if (t.rules.some((r) => r.mode === 'bar') || Object.values(t.styles).some((s) => s.icon)) return ''
      const scene = FigureTables.layout(o, null)
      if (scene.clipped.length) return ''
      const { xs, ys, segments, regions, data: cells, cover } = scene
      const lookup = Object.fromEntries(regions.map((v) => [v.key, v]))
      const [W, H] = FigureTables.dimensions(t)
      const unit = Math.min(o.w / W, o.h / H)
      const borders = new Map()
      for (const rule of segments) {
        const w = Math.min(20116800, Math.max(1, to(rule.width * unit)))
        const pen =
          ' w="' +
          w +
          '" cap="' +
          (rule.dash === 'dot' ? 'rnd' : 'flat') +
          '">' +
          solid(rule.color, o.opacity) +
          '<a:prstDash val="' +
          rule.dash +
          '"/>'
        for (let i = rule.start; i < rule.end; i++)
          borders.set((rule.vertical ? 'v' : 'h') + rule.axis + ':' + i, pen)
      }
      const border = (side, axis, i) => {
        const k = 'a:ln' + side
        const value = borders.get(('LR'.includes(side) ? 'v' : 'h') + axis + ':' + i)
        return '<' + k + (value || ' w="0">' + nofill) + '</' + k + '>'
      }
      const cell = (r, c) => {
        const key = FigureTables.address(r, c),
          name = cover[key] || key
        const {
            area: [a, b, d, e],
            style: s,
            text,
          } = cells[name],
          region = lookup[name]
        const span =
          (c === b && e > b ? ' gridSpan="' + (e - b + 1) + '"' : '') +
          (r === a && d > a ? ' rowSpan="' + (d - a + 1) + '"' : '') +
          (c > b ? ' hMerge="1"' : '') +
          (r > a ? ' vMerge="1"' : '')
        const pad = to(Math.min(unit * s.pad, region.w * 0.44, region.h * 0.33))
        const vertical = { top: 't', middle: 'ctr', bottom: 'b' }[s.vertical]
        const marks =
          '<a:tcPr marL="' +
          pad +
          '" marR="' +
          pad +
          '" marT="' +
          pad +
          '" marB="' +
          pad +
          '" anchor="' +
          vertical +
          '">' +
          border('L', c, r) +
          border('R', c + 1, r) +
          border('T', r, c) +
          border('B', r + 1, c) +
          (s.fill === 'none' ? nofill : solid(s.fill, o.opacity)) +
          '</a:tcPr>'
        const body = paragraphs(
          {
            text: name === key ? text : '',
            color: s.ink,
            fs: region.fs || unit * s.fs,
            bold: s.bold,
            italic: s.italic,
            underline: s.underline,
            align: s.align,
            leading: 1.15,
            family: TypeLayout.fonts[s.font],
            opacity: o.opacity,
          },
          scale / 12700,
          true,
        )
        return '<a:tc' + span + '>' + body + marks + '</a:tc>'
      }
      const delta = (stops, i) => Math.max(1, to(stops[i + 1]) - to(stops[i]))
      const props =
        '<a:tblPr firstRow="' +
        Number(t.head > 0) +
        '" firstCol="' +
        Number(t.stub > 0) +
        '" lastRow="' +
        Number(t.foot > 0) +
        '" bandRow="' +
        Number(t.band) +
        '"/>'
      const cols = t.widths.map((_, i) => '<a:gridCol w="' + delta(xs, i) + '"/>').join('')
      const rows = t.rows
        .map((v, r) => '<a:tr h="' + delta(ys, r) + '">' + v.map((_, c) => cell(r, c)).join('') + '</a:tr>')
        .join('')
      return graphicFrame(
        o,
        id,
        'http://schemas.openxmlformats.org/drawingml/2006/table',
        '<a:tbl>' + props + '<a:tblGrid>' + cols + '</a:tblGrid>' + rows + '</a:tbl>',
      )
    }
    function slideChart(o, id) {
      const result = o.drawProgress != null || o.frameCursor
        ? { reason: o.frameCursor ? 'synchronized image marker' : 'partial chart in presentation' }
        : special(o) ? { reason: 'raster effects' } : SlideCharts.plan(o, renderer.plotPalettes)
      if (result.reason) {
        report.chartPictures++
        if (report.notes.length < 100)
          report.notes.push(p.name + ' · ' + title(o) + ' stayed a picture (' + result.reason + ').')
        return ''
      }
      const part = SlideCharts.create(result, o, { archive, xml, solid, nofill, emptyLine, scale })
      const n = ++chartSerial
      const workbook = 'Data' + n + '.xlsx'
      const name = 'chart' + n + '.xml'
      file('ppt/charts/' + name, part.body, tile + 'drawingml.chart+xml')
      rels('ppt/charts/_rels/' + name + '.rels', [['package', '../embeddings/' + workbook]])
      out.put('ppt/embeddings/' + workbook, part.workbook, 0)
      custom.push(
        '<Override PartName="/ppt/embeddings/' +
          workbook +
          '" ContentType="' +
          tile +
          'spreadsheetml.sheet"/>',
      )
      links.push(['chart', '../charts/' + name])
      report.charts++
      return graphicFrame(
        o,
        id,
        SlideCharts.ns,
        '<c:chart xmlns:c="' + SlideCharts.ns + '" r:id="rId' + links.length + '"/>',
      )
    }
    const native = (o, id) => {
      if (o.chart && a.editableCharts) return slideChart(o, id)
      if (o.drawProgress != null || o.frameCursor) return ''
      if (o.table) return slideTable(o, id)
      const isLine = ['line', 'arrow', 'leader'].includes(o.kind)
      if (
        special(o) ||
        o.appearance ||
        o.brush ||
        o.bend ||
        o.controls ||
        o.picture ||
        o.crop ||
        o.textPath ||
        o.typeset ||
        (o.glyphWidth && o.glyphWidth !== 100) ||
        o.slant ||
        o.route ||
        o.plane ||
        o.skew ||
        (!isLine && !['rect', 'ellipse', 'text'].includes(o.kind))
      )
        return ''
      const text = o.kind === 'text'
      const head = '<p:cNvPr id="' + id + '" name="' + xml(title(o)) + '"/>'
      const pen = solid(isLine ? o.color : o.stroke, o.opacity)
      const width = Math.max(1, Math.min(20116800, to(o.weight ?? 3)))
      const dash = '<a:prstDash val="' + (o.dashed ? 'dash' : 'solid') + '"/>'
      if (isLine) {
        const flip = (o.rx ? ' flipH="1"' : '') + (o.ry ? ' flipV="1"' : '')
        const end =
          o.kind === 'leader'
            ? 'oval'
            : o.kind === 'arrow'
              ? o.tip === 'open'
                ? 'arrow'
                : o.tip === 'bar'
                  ? 'none'
                  : 'triangle'
              : 'none'
        if (o.tip === 'bar') return ''
        const markers =
          '<a:headEnd type="' + (o.tip === 'double' ? end : 'none') + '"/><a:tailEnd type="' + end + '"/>'
        return (
          '<p:cxnSp><p:nvCxnSpPr>' +
          head +
          '<p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>' +
          transform(o, flip) +
          '<a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="' +
          width +
          '" cap="rnd">' +
          pen +
          dash +
          markers +
          '</a:ln></p:spPr></p:cxnSp>'
        )
      }
      const radius = o.kind === 'rect' ? (o.radius ?? 6) : 0
      const geom = radius ? 'roundRect' : o.kind === 'ellipse' ? 'ellipse' : 'rect'
      const adjust = radius
        ? '<a:gd name="adj" fmla="val ' +
          Math.min(50000, Math.round((100000 * radius) / Math.max(1, Math.min(o.w, o.h)))) +
          '"/>'
        : ''
      const outline = !text && o.stroke ? '<a:ln w="' + width + '">' + pen + dash + '</a:ln>' : emptyLine
      const geometry = '<a:prstGeom prst="' + geom + '"><a:avLst>' + adjust + '</a:avLst></a:prstGeom>'
      if (o.gradient?.ramp === 'radial') return ''
      let paint = text || o.noFill ? nofill : solid(o.color, o.opacity)
      if (o.gradient && !text && !o.noFill)
        paint =
          '<a:gradFill><a:gsLst><a:gs pos="0">' +
          color(o.gradient.fill, o.opacity) +
          '</a:gs><a:gs pos="100000">' +
          color(o.gradient.end, o.opacity) +
          '</a:gs></a:gsLst><a:lin ang="' +
          angle(o.gradient.angle) +
          '" scaled="1"/></a:gradFill>'
      return (
        '<p:sp><p:nvSpPr>' +
        head +
        '<p:cNvSpPr' +
        (text ? ' txBox="1"' : '') +
        '/><p:nvPr/></p:nvSpPr><p:spPr>' +
        transform(o) +
        geometry +
        paint +
        outline +
        '</p:spPr>' +
        (text ? paragraphs(o, scale / 12700) : '') +
        '</p:sp>'
      )
    }
    const picture = async (frame, o, id, allowVector) => {
      const preview = await raster(frame.d, a.ratio || 2, true)
      const fallback = media('png', bytes(preview.bytes))
      let vector = ''
      if (allowVector) {
        const art = vectors(await renderer.svg(frame.d, true))
        const ref = media('svg', art)
        vector =
          '<a:extLst><a:ext uri="{96DAC541-7B7A-43D3-8B79-37D633B846F1}"><asvg:svgBlip xmlns:asvg="http://schemas.microsoft.com/office/drawing/2016/SVG/main" r:embed="' +
          ref +
          '"/></a:ext></a:extLst>'
      } else report.rasterLayers++
      return (
        '<p:pic><p:nvPicPr><p:cNvPr id="' +
        id +
        '" name="' +
        xml(title(o)) +
        '" descr="' +
        xml(o.resource?.description || title(o)) +
        '"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="' +
        fallback +
        '">' +
        vector +
        '</a:blip><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>' +
        transform(frame) +
        '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' +
        emptyLine +
        '</p:spPr></p:pic>'
      )
    }
    const interactions = nav?.[index]?.links || []
    const byId = new Map(interactions.filter((v) => !v.row).map((v) => [v.layer, v]))
    const attached = new Set()
    function action(link) {
      const { dest, url, title } = link
      links.push(dest ? ['slide', 'slide' + (dest.page + 1) + '.xml'] : ['hyperlink', url])
      return (
        '<a:hlinkClick r:id="rId' +
        links.length +
        '"' +
        (dest ? ' action="ppaction://hlinksldjump"' : '') +
        ' tooltip="' +
        xml(title) +
        '"/>'
      )
    }
    function withJump(o, shape) {
      const link = byId.get(o.id)
      if (!link) return shape
      return shape.replace(/<p:cNvPr\b[^>]*\/>/, (tag) => {
        attached.add(link)
        return tag.slice(0, -2) + '>' + action(link) + '</p:cNvPr>'
      })
    }
    const things = visible(p)
    let serialId = 1
    const body = []
    if (a.flatten || things.some((o) => o.blend)) {
      report.rasterPages++
      if (a.editableCharts) {
        const n = things.filter((o) => o.chart).length
        report.chartPictures += n
        if (n && report.notes.length < 100)
          report.notes.push(p.name + ' · ' + n + ' graphs flattened with the slide.')
      }
      body.push(
        await picture({ x: 0, y: 0, w: p.w, h: p.h, d: p }, { layerName: p.name }, ++serialId, false),
      )
    } else {
      check(things.length < 1501, 'Use 1,500 layers or fewer per slide.')
      for (const o of things) {
        const frame = layer(p, o)
        if (!frame) continue
        const direct = native(o, ++serialId)
        if (direct) {
          body.push(withJump(o, direct))
          report.editable++
          continue
        }
        const vector = !special(o) && (o.kind !== 'image' || o.trace || o.vector || o.chemical)
        body.push(withJump(o, await picture(frame, o, serialId, vector)))
      }
    }
    // A flat slide and individual contents rows have no native shape to link.
    for (const link of interactions) {
      if (attached.has(link)) continue
      body.push(
        '<p:sp><p:nvSpPr><p:cNvPr id="' +
          ++serialId +
          '" name="Link to ' +
          xml(link.title) +
          '">' +
          action(link) +
          '</p:cNvPr><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>' +
          transform(link.bounds) +
          '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' +
          solid('#ffffff', 0) +
          emptyLine +
          '</p:spPr></p:sp>',
      )
    }
    const background = '<p:bg><p:bgPr>' + solid(p.paper || '#ffffff') + '<a:effectLst/></p:bgPr></p:bg>'
    file(
      'ppt/slides/slide' + (index + 1) + '.xml',
      '<p:sld' +
        ns +
        '><p:cSld name="' +
        xml(p.name) +
        '">' +
        background +
        '<p:spTree>' +
        emptyGroup +
        body.join('') +
        '</p:spTree></p:cSld>' +
        inherited +
        '</p:sld>',
      ppt + 'slide+xml',
    )
    rels('ppt/slides/_rels/slide' + (index + 1) + '.xml.rels', links)
  }
  const types = {
    rels: 'application/vnd.openxmlformats-package.relationships+xml',
    xml: 'application/xml',
    svg: 'image/svg+xml',
    png: 'image/png',
  }
  file(
    '[Content_Types].xml',
    '<Types xmlns="' +
      container +
      '/content-types">' +
      Object.entries(types)
        .map(([k, v]) => '<Default Extension="' + k + '" ContentType="' + v + '"/>')
        .join('') +
      custom.join('') +
      '</Types>',
  )
  if (report.charts)
    report.notes.unshift(
      'Editable charts include a workbook of plotted values only. PowerPoint controls layout, axes and label placement.',
    )
  return out.finish()
}
