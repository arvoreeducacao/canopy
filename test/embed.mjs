import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { test, after } from 'node:test'
import { WebSocketServer } from 'ws'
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

test('closing the daemon also drops its connection to the remote debugging port', async () => {
  const cdp = new WebSocketServer({ port: 0, host: '127.0.0.1' })
  await new Promise(resolve => cdp.once('listening', resolve))
  const connected = new Promise(resolve => cdp.once('connection', resolve))
  const version = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ Browser: 'Fake/1.0', webSocketDebuggerUrl: `ws://127.0.0.1:${cdp.address().port}/devtools/browser/fake` }))
  })
  await new Promise(resolve => version.listen(0, '127.0.0.1', resolve))
  const daemon = await startDaemon({ port: 0, bind: '127.0.0.1', dataDir: tempDir(), cdpUrl: `http://127.0.0.1:${version.address().port}` })
  const socket = await connected
  const dropped = new Promise(resolve => socket.once('close', resolve))
  await daemon.close()
  await dropped
  version.close()
  cdp.close()
})

test('the package names its entry points for an app to import', () => {
  const home = tempDir()
  fs.mkdirSync(path.join(home, '.config', 'google-chrome'), { recursive: true })
  const result = installNativeHost({ platform: 'linux', home, env: {}, cliPath: '/app/canopy.js', nodePath: '/app/polen', nodeEnv: { ELECTRON_RUN_AS_NODE: '1' } })
  assert.deepEqual(result.browsers, ['Google Chrome'])
  assert.ok(fs.existsSync(path.join(home, '.config', 'google-chrome', 'NativeMessagingHosts', `${nativeHostName}.json`)))
})
