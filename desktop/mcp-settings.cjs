'use strict'
// Invoked only by the native Help menu. Never read or edit a client's settings.
const path = require('node:path')
function settings(executable, platform = process.platform) {
  const paths = platform === 'win32' ? path.win32 : path.posix
  if (!paths.isAbsolute(executable) || /[\u0000-\u001f\u007f]/.test(executable))
    throw Error('Open Cellfolio from its installed location before copying settings.')
  if (
    platform === 'darwin' &&
    (/\/AppTranslocation\//.test(executable) || /^\/Volumes\/Install Cellfolio( \d+)?\//.test(executable))
  )
    throw Error('Copy Cellfolio to Applications, then launch it from there to get a permanent path.')
  const command =
    platform === 'win32' ? paths.join(paths.dirname(executable), 'CellfolioMCP.exe') : executable
  const args = ['--mcp']
  return {
    command,
    json: JSON.stringify({ mcpServers: { 'cellfolio-desktop': { command, args } } }, null, 2),
    toml: [
      '[mcp_servers.cellfolio-desktop]',
      'command = ' + JSON.stringify(command),
      'args = ["--mcp"]',
    ].join('\n'),
  }
}
async function prompt({ parent, dialog, clipboard, executable, available, platform }) {
  try {
    const { command, json, toml } = settings(executable, platform)
    if (!(await available(command)))
      throw Error('The local project server is missing. Reinstall the full desktop app.')
    const { response } = await dialog.showMessageBox(parent, {
      type: 'info',
      title: 'Cellfolio · MCP settings',
      message: 'Connect a trusted assistant to saved projects',
      detail:
        'The project server can read and change saved projects and reusable artwork. Your open draft stays in the editor. The in-app chat works without this setup.\n\nCopy the format your client accepts and paste it into the client’s MCP settings. If it asks for a command, use the path below and add --mcp as the only argument.\n\n' +
        command,
      buttons: ['Copy JSON', 'Copy TOML', 'Copy path', 'Cancel'],
      noLink: true,
      defaultId: 0,
      cancelId: 3,
    })
    if (response === 0 || response === 1 || response === 2) {
      clipboard.writeText([json, toml, command][response])
      return true
    }
    return false
  } catch (e) {
    dialog.showErrorBox('Could not copy MCP settings', e.message)
    return false
  }
}
module.exports = { settings, prompt }
