// A peak review uses the selected, linked measurement and stored controls.
// Follow-ups change a single setting or a directly related pair of settings.
const AssistantPeaks = (() => {
  const defaults = {
    peakBase: 'constant',
    baseline: 0,
    peakFirst: 1,
    peakLast: 0,
    peakClip: false,
    peakFrom: 0,
    peakTo: 10,
    peakSide: 'both',
    peakMinimum: 0,
    peakRelative: false,
    peakReference: 'excursion',
    peakPoints: 1,
    peakWidth: 0,
    peakInclude: true,
    peakOverlay: false,
  }
  const choices = {
    peakBase: ['constant', 'column', 'ends', 'edgeMean', 'first', 'min', 'median'],
    peakSide: ['both', 'high', 'low'],
    peakReference: ['excursion', 'range'],
  }
  const natural = ['peakFirst', 'peakLast', 'peakPoints']
  function change(q) {
    const s = q
      .replace(
        /^(?:(?:use|set|choose|try|keep|include|apply|restrict to|switch to|change|show|count) (?:only )?)?(?:the |a )?/,
        '',
      )
      .replace(/−/g, '-')
    let m
    if (
      (m =
        /^(first observation|join endpoints|median|minimum|column after x)(?: (?:for|as) (?:the )?baseline)?$/.exec(
          s,
        ))
    )
      return {
        peakBase: {
          'first observation': 'first',
          'join endpoints': 'ends',
          median: 'median',
          minimum: 'min',
          'column after x': 'column',
        }[m[1]],
      }
    if ((m = /^(?:constant |fixed )?baseline (?:of |at |to )?(-?\d*\.?\d+)$/.exec(s)))
      return { peakBase: 'constant', baseline: Number(m[1]) }
    if (
      (m =
        /^(?:average |mean of )?(?:the )?first (\d+) and (?:the )?last (\d+) (?:points|readings|observations)(?: (?:for|as) (?:the )?baseline)?$/.exec(
          s,
        ))
    )
      return { peakBase: 'edgeMean', peakFirst: +m[1], peakLast: +m[2] }
    if (
      (m = /^(?:x |range |x range |interval )?(?:from )?(-?\d*\.?\d+) (?:to|through) (-?\d*\.?\d+)$/.exec(
        s,
      ))
    )
      return { peakClip: true, peakFrom: +m[1], peakTo: +m[2] }
    if (/^(?:full (?:x )?(?:interval|range)|all x values)$/.test(s)) return { peakClip: false }
    if (
      (m =
        /^(?:min(?:imum)? )?(?:peak )?height (?:of |to |at least )?(\d*\.?\d+)(?:% of (?:the )?(signal range|largest (?:distance|excursion)(?: from (?:the )?baseline)?))?$/.exec(
          s,
        ))
    )
      return {
        peakMinimum: +m[1],
        peakRelative: !!m[2],
        ...(m[2] ? { peakReference: m[2] === 'signal range' ? 'range' : 'excursion' } : {}),
      }
    if ((m = /^(?:min(?:imum)? )?(?:peak )?width (?:of |to |at least )?(\d*\.?\d+)(?: in x)?$/.exec(s)))
      return { peakWidth: +m[1] }
    if ((m = /^(?:at least |a minimum of )?(\d+) (?:readings|samples|points) per (?:peak|region)$/.exec(s)))
      return { peakPoints: +m[1] }
    if ((m = /^(?:peaks |regions )?(above|below|above and below) (?:the )?baseline(?: only)?$/.exec(s)))
      return { peakSide: m[1] === 'above' ? 'high' : m[1] === 'below' ? 'low' : 'both' }
    if (/^(?:partial|edge|open) (?:peaks|regions)$/.test(s)) return { peakInclude: true }
    if (
      /^(?:(?:omit|exclude) (?:partial|edge|open) (?:peaks|regions)|(?:closed|complete) (?:peaks|regions)(?: only)?)$/.test(
        s,
      )
    )
      return { peakInclude: false }
  }
  function intent(q) {
    const match = q.match(
      /^(?:check|show|preview|inspect|measure|review|plot|compare|calculate|recalculate|prepare|arrange) (?:me )?(?:the |my )?(?:peak areas?|peak regions)(?: (?:results?|panels|page|table and graph))?(?: (?:for|from|on) (?:this |the |selected )*(?:graph|chart|plot|table|signal))?(?: (.+))?$/,
    )
    if (!match) return
    const peaks = match[1] ? change(match[1].replace(/^with /, '')) : {}
    if (peaks) return { new: true, collection: 'peaks', peaks }
  }
  function revision(q) {
    const peaks = change(q)
    if (peaks) return { peaks }
    const m = q.match(
      /^(add|remove|keep|show|use) (?:only )?(?:the )?(?:peak )?(regions table|areas table|settings table|settings|area totals|regions)$/,
    )
    if (m)
      return {
        named: {
          action: m[1],
          selected: [
            m[2].startsWith('region') ? 'Regions' : m[2].startsWith('setting') ? 'Peak settings' : 'Areas',
          ],
        },
      }
  }
  function settings(method, options, prior, delta) {
    if (method !== 'peak_area') throw Error('Select a plot or table from Measure peak areas.')
    const fail = () => {
      throw Error('Review the baseline, interval and peak settings.')
    }
    const out = {}
    for (const [k, v] of Object.entries(defaults)) out[k] = options[k] ?? v
    if (prior != null && !Object.keys(defaults).every((k) => Object.hasOwn(prior, k))) fail()
    for (const patch of [prior, delta]) {
      if (patch == null) continue
      if (typeof patch !== 'object' || Array.isArray(patch)) fail()
      for (const [k, v] of Object.entries(patch)) {
        if (!Object.hasOwn(defaults, k)) fail()
        if (typeof v !== typeof defaults[k]) fail()
        if (choices[k] && !choices[k].includes(v)) fail()
        if (
          typeof v === 'number' &&
          (!Number.isFinite(v) ||
            Math.abs(v) > 1e100 ||
            (!['baseline', 'peakFrom', 'peakTo'].includes(k) && v < 0))
        )
          fail()
        if (natural.includes(k) && (!Number.isInteger(v) || v > 100000)) fail()
        out[k] = v
      }
    }
    if (
      out.peakPoints < 1 ||
      (out.peakClip && out.peakFrom >= out.peakTo) ||
      (out.peakRelative && out.peakMinimum > 100) ||
      (out.peakBase === 'edgeMean' && !out.peakFirst && !out.peakLast)
    )
      fail()
    return out
  }
  function describe(r) {
    const rows = r.tables.find((t) => t.name === 'Areas')?.rows || []
    const fmt = (n) => (n == null ? '—' : Number(n.toPrecision(5)))
    return rows
      .slice(0, 5)
      .map((row) => row[0] + ' · ' + row[7] + ' kept · net ' + fmt(row[10]) + ' · absolute ' + fmt(row[11]))
      .concat(rows.length > 5 ? ['The area table contains all ' + rows.length + ' signals.'] : [])
  }
  return { settings, intent, revision, describe }
})()
