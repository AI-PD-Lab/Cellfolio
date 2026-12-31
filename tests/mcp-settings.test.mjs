import assert from 'node:assert/strict'
import test from 'node:test'
import options from '../desktop/mcp-settings.cjs'

test('Connection settings keep the exact local program and never include a project or a credential', () => {
  for (const [platform, executable] of [
    ['darwin', '/Applications/Cellfolio.app/Contents/MacOS/Cellfolio'],
    ['linux', '/opt/cellfolio/Cellfolio'],
    ['darwin', '/Volumes/Science δ/Cellfolio "Trial".app/Contents/MacOS/Cellfolio'],
    ['win32', 'C:\\Users\\Guest user δ\\AppData\\Local\\Programs\\Cellfolio\\Cellfolio.exe'],
  ]) {
    const { command, json, toml } = options.settings(executable, platform)
    const expected =
      platform === 'win32' ? executable.replace('Cellfolio.exe', 'CellfolioMCP.exe') : executable
    assert.equal(command, expected)
    assert.deepEqual(JSON.parse(json), {
      mcpServers: { 'cellfolio-desktop': { command: expected, args: ['--mcp'] } },
    })
    const [table, program, args] = toml.split('\n')
    assert.equal(table, '[mcp_servers.cellfolio-desktop]')
    assert.equal(JSON.parse(program.split(' = ')[1]), expected)
    assert.equal(args, 'args = ["--mcp"]')
  }
  for (const name of [
    'Cellfolio',
    '/Applications/Test\ninvalid',
    '/Volumes/Install Cellfolio/Cellfolio.app/Contents/MacOS/Cellfolio',
    '/private/xyz/AppTranslocation/ABC/Cellfolio',
  ])
    assert.throws(() => options.settings(name, 'darwin'))
})

test('Only the chosen setting reaches the clipboard, and cancel and missing hosts leave it unchanged', async () => {
  const copies = [],
    errors = []
  const executable = '/opt/cellfolio/Cellfolio'
  const { command, json, toml } = options.settings(executable, 'linux')
  const run = (response, exists = true) =>
    options.prompt({
      platform: 'linux',
      executable,
      available: async (k) => k === command && exists,
      dialog: {
        showMessageBox: async (_parent, config) => {
          assert.ok(config.detail.includes('saved projects'))
          assert.equal(config.buttons[config.cancelId], 'Cancel')
          return { response }
        },
        showErrorBox: (title, message) => errors.push([title, message]),
      },
      clipboard: { writeText: (s) => copies.push(s) },
    })
  for (const id of [0, 1, 2]) assert.equal(await run(id), true)
  assert.equal(await run(3), false)
  assert.equal(await run(0, false), false)
  assert.equal(errors.length, 1)
  assert.deepEqual(copies, [json, toml, command])
})
