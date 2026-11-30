import assert from 'node:assert/strict'
import { test } from 'node:test'
import { WebSocketServer } from 'ws'
import {
  RemoteLink,
  connectClaim,
  createLinkKeys,
  linkUrlAllowed,
  signedConnectUrl,
  verifyConnectUrl
} from '../src/remote-link.js'

const url = 'wss://polen.example.com/gateway/browser/connect'

function nonceBook() {
  const seen = new Set()
  return async nonce => {
    if (seen.has(nonce)) return false
    seen.add(nonce)
    return true
  }
}

test('a link address must live on the site that asked for it', () => {
  assert.equal(linkUrlAllowed('https://polen.example.com', url), true)
  assert.equal(linkUrlAllowed('https://polen.example.com', 'wss://evil.example.com/gateway'), false)
  assert.equal(linkUrlAllowed('https://polen.example.com', 'ws://polen.example.com/gateway'), false)
  assert.equal(linkUrlAllowed('https://polen.example.com', `${url}?device=x`), false)
  assert.equal(linkUrlAllowed('https://polen.example.com', 'wss://user:pass@polen.example.com/gateway'), false)
  assert.equal(linkUrlAllowed('http://localhost:5199', 'ws://localhost:5199/gateway'), true)
  assert.equal(linkUrlAllowed('http://polen.example.com', 'ws://polen.example.com/gateway'), false)
  assert.equal(linkUrlAllowed('not a url', url), false)
})

test('the claim names the protocol, the address, the device, the time and the nonce', () => {
  assert.equal(connectClaim({ url, device: 'brw_1', ts: 1700000000, nonce: 'n1' }), 'canopy-link/v1\npolen.example.com/gateway/browser/connect\nbrw_1\n1700000000\nn1')
})

test('a signed address passes once and only for its own device and path', async () => {
  const keys = await createLinkKeys()
  const now = Date.now()
  const signed = await signedConnectUrl({ url, device: 'brw_1', privateKey: keys.privateKey, now })
  const publicKeyFor = async device => (device === 'brw_1' ? keys.publicKey : null)
  const firstUse = nonceBook()
  assert.deepEqual(await verifyConnectUrl({ url: signed, publicKeyFor, firstUse, now }), { ok: true, device: 'brw_1' })
  assert.equal((await verifyConnectUrl({ url: signed, publicKeyFor, firstUse, now })).reason, 'replayed')

  const moved = signed.replace('/gateway/browser/connect', '/gateway/other')
  assert.equal((await verifyConnectUrl({ url: moved, publicKeyFor, firstUse: nonceBook(), now })).reason, 'bad_signature')

  const other = await createLinkKeys()
  const forged = await signedConnectUrl({ url, device: 'brw_1', privateKey: other.privateKey, now })
  assert.equal((await verifyConnectUrl({ url: forged, publicKeyFor, firstUse: nonceBook(), now })).reason, 'bad_signature')

  const stranger = await signedConnectUrl({ url, device: 'brw_2', privateKey: keys.privateKey, now })
  assert.equal((await verifyConnectUrl({ url: stranger, publicKeyFor, firstUse: nonceBook(), now })).reason, 'unknown_device')

  const late = now + 5 * 60 * 1000
  assert.equal((await verifyConnectUrl({ url: signed, publicKeyFor, firstUse: nonceBook(), now: late })).reason, 'expired')
  assert.equal((await verifyConnectUrl({ url: 'wss://polen.example.com/x', publicKeyFor, firstUse: nonceBook(), now })).reason, 'malformed')
})

async function server(onConnection) {
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' })
  await new Promise(resolve => wss.once('listening', resolve))
  wss.on('connection', onConnection)
  return { wss, url: `ws://127.0.0.1:${wss.address().port}/gateway/browser/connect` }
}

function nextMessage(socket) {
  return new Promise(resolve => socket.once('message', raw => resolve(JSON.parse(String(raw)))))
}

test('a linked browser says hello with its tools and answers the calls of its server', async () => {
  const keys = await createLinkKeys()
  const seen = { verified: null, sessions: [] }
  const controller = { listTabs: session => { seen.sessions.push(session); return [{ id: 't1' }] } }
  let link
  const done = new Promise(resolve => {
    server(async (socket, request) => {
      seen.verified = await verifyConnectUrl({
        url: `ws://${request.headers.host}${request.url}`,
        publicKeyFor: async device => (device === 'brw_1' ? keys.publicKey : null),
        firstUse: nonceBook()
      })
      const hello = await nextMessage(socket)
      socket.send(JSON.stringify({ t: 'ping' }))
      const pong = await nextMessage(socket)
      socket.send(JSON.stringify({ t: 'call', id: 'c1', tool: 'browser_tabs', args: {}, session: 'chat-9' }))
      const result = await nextMessage(socket)
      socket.send(JSON.stringify({ t: 'call', id: 'c2', tool: 'browser_act', args: { tab: 't1', action: 'hover' } }))
      const refused = await nextMessage(socket)
      resolve({ hello, pong, result, refused })
    }).then(({ wss, url: address }) => {
      link = new RemoteLink({ url: address, device: 'brw_1', privateKey: keys.privateKey, controller, browser: 'Chrome/140', version: '0.6.0' })
      link.start()
      done.finally(() => {
        link.stop()
        wss.close()
      })
    })
  })
  const { hello, pong, result, refused } = await done
  assert.deepEqual(seen.verified, { ok: true, device: 'brw_1' })
  assert.equal(hello.t, 'hello')
  assert.equal(hello.protocol, 'canopy-link/v1')
  assert.equal(hello.version, '0.6.0')
  assert.ok(hello.tools.some(tool => tool.name === 'browser_open'))
  assert.deepEqual(pong, { t: 'pong' })
  assert.equal(result.id, 'c1')
  assert.equal(result.isError, false)
  assert.deepEqual(seen.sessions, ['chat-9'])
  assert.equal(refused.id, 'c2')
  assert.equal(refused.isError, true)
  assert.match(refused.content[0].text, /action must be one of/)
})

test('a server that revokes the browser ends the link for good', async () => {
  const keys = await createLinkKeys()
  let connections = 0
  const { wss, url: address } = await server(socket => {
    connections++
    socket.close(4401, 'removed')
  })
  const link = new RemoteLink({ url: address, device: 'brw_1', privateKey: keys.privateKey, controller: {} })
  const revoked = new Promise(resolve => link.once('revoked', resolve))
  link.start()
  assert.equal(await revoked, 4401)
  await new Promise(resolve => setTimeout(resolve, 1500))
  assert.equal(connections, 1)
  assert.equal(link.state, 'revoked')
  link.stop()
  wss.close()
})
