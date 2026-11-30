import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { test, after } from 'node:test'
import { startDaemon } from '@arvoretech/canopy/daemon'
import { installNativeHost, nativeHostName } from '@arvoretech/canopy/native-host'

const scratch = []
const tempDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canopy-embed-'))
  scratch.push(dir)
  return dir
}
after(() => {
  for (const dir of scratch) fs.rmSync(dir, { recursive: true, force: true })
})

const refusesConnections = port => new Promise(resolve => {
  const socket = net.connect(port, '127.0.0.1')
  socket.once('connect', () => { socket.destroy(); resolve(false) })
  socket.once('error', () => resolve(true))
})

test('an app starts the daemon inside its own process and closes it again', async () => {
  const logBefore = console.log
  const errorBefore = console.error
  const daemon = await startDaemon({ port: 0, bind: '127.0.0.1', dataDir: tempDir(), cdpUrl: null })
  assert.equal(console.log, logBefore)
  assert.equal(console.error, errorBefore)
  assert.equal(daemon.port, daemon.server.address().port)
  const status = await fetch(`http://127.0.0.1:${daemon.port}/status`, { headers: { Authorization: `Bearer ${daemon.token}` } })
  assert.equal(status.status, 200)
  const closing = daemon.close()
  assert.equal(daemon.close(), closing)
  await closing
  assert.equal(await refusesConnections(daemon.port), true)
})

test('with no CDP address the daemon waits for the extension alone', async () => {
  const daemon = await startDaemon({ port: 0, bind: '127.0.0.1', dataDir: tempDir(), cdpUrl: null })
  assert.deepEqual(daemon.controller.transports.map(transport => transport.kind), ['extension'])
  await daemon.close()
})

test('the package names its entry points for an app to import', () => {
  const home = tempDir()
  fs.mkdirSync(path.join(home, '.config', 'google-chrome'), { recursive: true })
  const result = installNativeHost({ platform: 'linux', home, env: {}, cliPath: '/app/canopy.js', nodePath: '/app/polen', nodeEnv: { ELECTRON_RUN_AS_NODE: '1' } })
  assert.deepEqual(result.browsers, ['Google Chrome'])
  assert.ok(fs.existsSync(path.join(home, '.config', 'google-chrome', 'NativeMessagingHosts', `${nativeHostName}.json`)))
})
