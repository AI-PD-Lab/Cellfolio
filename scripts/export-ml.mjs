// Bundle the Cellfolio-authored ML icons only. Imported collections have their own licensing terms.
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { read } from './common.mjs'
const out = process.argv[2] || 'output/Cellfolio-ML'
const { own, art } = vm.runInNewContext(
  read('public/art.js') + ';' + read('public/ml-art.js') + ';({own,art})',
)
const icons = own.filter((o) => o.mlTopic)
const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
const groups = new Map()
for (const { mlTopic: topic, name, tags, id } of icons) {
  const group = topic.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  fs.mkdirSync(path.join(out, group), { recursive: true })
  const file = group + '/' + id.slice(3).replaceAll('_', '-') + '.svg'
  const svg = decodeURIComponent(art[id].slice(art[id].indexOf(',') + 1))
  fs.writeFileSync(path.join(out, file), svg)
  if (!groups.has(topic)) groups.set(topic, [])
  groups
    .get(topic)
    .push(`<a href="${file}" data-tags="${escape(tags)}"><img src="${file}" alt="">${escape(name)}</a>`)
}
fs.writeFileSync(
  path.join(out, 'index.html'),
  `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Cellfolio • Machine learning</title>
<style>
*{box-sizing:border-box}body{max-width:1180px;margin:auto;padding:20px 4%;font:16px/1.5 system-ui;color:#243456;background:#f7f8fc}
strong{color:#6947dc}h1{font-size:clamp(28px,5vw,44px);margin:0}h2{font-size:21px;margin:36px 0 12px}
header{display:flex;align-items:center;gap:14px;position:sticky;top:0;padding:12px 0;background:#f7f8fc}
input{border-radius:10px;border:1px solid #bac5dd;padding:12px;font:inherit;width:min(530px,70%)}div{display:grid;grid-template-columns:repeat(auto-fill,minmax(141px,1fr));gap:10px}
a{background:white;border:1px solid #e1e6f4;border-radius:12px;text-align:center;padding:12px 6px;font-size:14px;color:inherit;text-decoration:none}
a:hover,a:focus{border-color:#7353d5;color:#6947dc}img{margin:0 auto 10px;display:block;width:94px}
</style>
<strong>Cellfolio</strong><h1>Machine learning</h1>
<p>Choose an icon to open the SVG, or drag it into your figure. Original artwork by Cellfolio.</p>
<header><input type="search" aria-label="Find an icon" placeholder="Search by name, topic or keyword"><output>${icons.length} icons</output></header>
${Array.from(groups, ([title, links]) => `<section><h2>${escape(title)}</h2><div>${links.join('\n')}</div></section>`).join('\n')}
<script>
document.querySelector('input').oninput=e=>{
 const words=e.target.value.toLowerCase().split(/[ _-]+/)
 let found=0
 for(const section of document.querySelectorAll('section')){
   const before=found
   for(const a of section.querySelectorAll('a')){
     const text=(a.textContent+' '+a.dataset.tags).toLowerCase()
     a.hidden=!words.every(w=>text.includes(w))
     if(!a.hidden)found++
   }
   section.hidden=before===found
 }
 document.querySelector('output').value=found+' icons'
}
</script></html>`,
)
console.log(icons.length + ' icons in ' + groups.size + ' folders')
