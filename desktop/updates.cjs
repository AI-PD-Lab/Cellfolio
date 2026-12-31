'use strict'
// A native menu click is the only entry point. No scheduled checks, tokens,
// application data or executable launches. Construct links from known names.
const files = {
  'darwin-arm64': ['Cellfolio-macOS-Apple-silicon.dmg'],
  'darwin-x64': ['Cellfolio-macOS-Intel.dmg'],
  'win32-x64': ['Cellfolio-Windows-x64.exe'],
  'linux-x64': ['Cellfolio-Linux-amd64.deb', 'Cellfolio-Linux-x86_64.rpm'],
  'linux-arm64': ['Cellfolio-Linux-arm64.deb', 'Cellfolio-Linux-aarch64.rpm'],
}
const releases = 'https://github.com/Jetzu/Cellfolio/releases'
const api = 'https://api.github.com/repos/Jetzu/Cellfolio/releases/latest'
function parse(value) {
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d{0,6})(?:\.(?:0|[1-9]\d{0,6})){2}$/.test(value))
    throw Error('Unknown version')
  return value.split('.').map(Number)
}
function describe(body, installed, platform = process.platform, arch = process.arch, translated = false) {
  if (
    body?.draft !== false ||
    body.prerelease !== false ||
    typeof body.tag_name !== 'string' ||
    !body.tag_name.startsWith('v')
  )
    throw Error('Not a stable release')
  const version = body.tag_name.slice(1)
  const dev = typeof installed === 'string' && installed.endsWith('-dev')
  const before = parse(dev ? installed.slice(0, -4) : installed),
    after = parse(version)
  const delta = after.map((n, i) => n - before[i]).find((n) => n !== 0) || (dev ? 1 : 0)
  const label =
    delta > 0
      ? 'Cellfolio ' + version + ' is available'
      : delta === 0
        ? 'Cellfolio is up to date'
        : 'You have a newer build'
  const nativeMac = platform === 'darwin' && translated
  const target = platform + '-' + (nativeMac ? 'arm64' : arch)
  const names = files[target] || []
  const migrate = delta === 0 && nativeMac && arch === 'x64'
  const links = []
  let detail = 'Installed · ' + installed + '\nLatest release · ' + version
  if (delta > 0 || migrate) {
    for (const name of names) {
      const asset = body.assets?.filter((a) => a.name === name)
      const entry = asset?.[0]
      if (
        asset?.length !== 1 ||
        entry.state !== 'uploaded' ||
        !Number.isSafeInteger(entry.size) ||
        entry.size <= 0 ||
        entry.size >= 2 ** 31 ||
        !/^sha256:[a-f0-9]{64}$/.test(entry.digest)
      )
        continue
      const type =
        platform === 'linux'
          ? name.split('.').at(-1).toUpperCase()
          : platform === 'darwin'
            ? target.endsWith('arm64')
              ? 'Apple silicon'
              : 'Intel Mac'
            : 'Windows x64'
      links.push({ button: 'Download ' + type, url: releases + '/download/v' + version + '/' + name })
    }
    if (links.length) {
      if (migrate) detail += '\nA native Apple silicon edition is available for this Mac.'
      if (platform === 'linux') detail += '\nUse DEB for Debian or Ubuntu and RPM for Fedora.'
      detail +=
        '\n\nA download opens in your browser. Save your figures and quit Cellfolio before installing.'
    } else detail += '\n\nCheck the release notes for compatible downloads.'
  }
  links.push({ button: 'Release notes', url: releases + '/tag/v' + version })
  return { label, detail, links }
}
async function check({ parent, dialog, open, installed, platform, arch, translated, request = fetch }) {
  let card
  try {
    const reply = await request(api, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Cellfolio-Desktop' },
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    })
    if (!reply.ok) throw Error('Unavailable')
    card = describe(await reply.json(), installed, platform, arch, translated)
  } catch {
    card = {
      label: 'Couldn’t check for updates',
      detail:
        'You have Cellfolio ' +
        installed +
        '. Keep working offline or check the official releases page in your browser.',
      links: [{ button: 'Open releases', url: releases + '/latest' }],
    }
  }
  if (parent?.isDestroyed?.()) return
  const { response } = await dialog.showMessageBox(parent, {
    type: 'info',
    title: 'Cellfolio updates',
    message: card.label,
    detail: card.detail,
    buttons: [...card.links.map((x) => x.button), 'Close'],
    noLink: true,
    defaultId: card.links.length,
    cancelId: card.links.length,
  })
  const chosen = card.links[response]
  if (chosen) {
    try {
      await open(chosen.url)
    } catch {
      dialog.showErrorBox(
        'Unable to open the browser',
        'Find the latest version at ' + releases + '/latest',
      )
    }
  }
}
module.exports = { files, check, describe }
