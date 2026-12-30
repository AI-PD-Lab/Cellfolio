// Make each model a normal library icon, searchable alongside its peers.
for (const { key, title, family, tags, category } of BioDesign.list()) {
  const target = family === 'particle' && tags.includes('virus') ? 'Viruses' : category
  addArt(key, title, target, 256, 256, BioDesign.paint(key).body, 'adjustable illustration ' + tags)
  own.at(-1).adjustable = family
  if (family === 'cell') own.at(-1).simple = true
}
